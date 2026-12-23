import { execFileSync, spawn, spawnSync } from "node:child_process";
import console from "node:console";
import { closeSync, mkdirSync, openSync, readFileSync, rmSync, writeSync } from "node:fs";
import path from "node:path";
import { setTimeout as sleep } from "node:timers/promises";

import { DEVNET_API_URL, LOCAL_DEVNET_API_URL, readChainTip, waitUntil } from "./chain.ts";
import { readSeedHistory, type SeedHistory } from "./seed.ts";

const CLARINET_VERSION = "4.3.0";

const PROJECT_DIR = path.resolve(import.meta.dirname, "../clarinet");

const LOG_FILE = path.join(PROJECT_DIR, ".cache", "devnet.log");

const CONTAINER_LOGS_DIR = path.join(PROJECT_DIR, ".cache", "containers");

/** Clarinet names its containers `<service>.<project name>.devnet`. */
const CONTAINER_FILTER = "name=.stacksindex-e2e-devnet.devnet";

/** CI pulls every Docker image and boots the chain in under two minutes. */
const STARTUP_TIMEOUT_MS = 5 * 60_000;

const SHUTDOWN_TIMEOUT_MS = 60_000;

const DOCKER_TIMEOUT_MS = 30_000;

const INSTALL_HINT = `Install clarinet ${CLARINET_VERSION}: https://github.com/stx-labs/clarinet/releases/tag/v${CLARINET_VERSION}`;

function readClarinetVersion(): string {
  try {
    return execFileSync("clarinet", ["--version"], { encoding: "utf8" }).trim();
  } catch (error) {
    throw new Error(`clarinet was not found on PATH. ${INSTALL_HINT}`, { cause: error });
  }
}

function logSeedReady(seed: SeedHistory): void {
  console.info(
    `[devnet] seed history ready: blocks ${seed.deployHeight}-${seed.endHeight} (${DEVNET_API_URL})`,
  );
}

/**
 * Clarinet imports its chain snapshot into the API about a second after the API
 * starts. When the API is still running its own migrations, the import fails;
 * Clarinet only logs a warning, and the API then rejects every new block.
 * The warning is in the log of Clarinet's working directory, not in its output.
 */
function snapshotImportFailed(): boolean {
  const workingDir = /working_dir: (?<dir>.+)\)$/mu.exec(readFileSync(LOG_FILE, "utf8"))?.groups
    ?.dir;

  return (
    workingDir !== undefined &&
    readFileSync(path.join(workingDir, "devnet.log"), "utf8").includes("Events import failed")
  );
}

/**
 * Checking the containers catches a devnet that is still booting and does not
 * serve the API yet; starting a second one would clash on container names and
 * tear the first down.
 */
function devnetContainersRunning(): boolean {
  try {
    return (
      execFileSync("docker", ["ps", "--quiet", "--filter", CONTAINER_FILTER], {
        encoding: "utf8",
      }).trim() !== ""
    );
  } catch {
    // Without Docker, starting the devnet below reports the actual problem.
    return false;
  }
}

/** Saves each container's status and output, exited containers included. */
function saveContainerLogs(): void {
  try {
    const containers = execFileSync(
      "docker",
      ["ps", "--all", "--filter", CONTAINER_FILTER, "--format", "{{.Names}}\t{{.Status}}"],
      { encoding: "utf8", timeout: DOCKER_TIMEOUT_MS },
    );

    rmSync(CONTAINER_LOGS_DIR, { recursive: true, force: true });
    mkdirSync(CONTAINER_LOGS_DIR, { recursive: true });

    for (const line of containers.split("\n").filter(Boolean)) {
      const [name = "", status = ""] = line.split("\t");
      const logFd = openSync(path.join(CONTAINER_LOGS_DIR, `${name}.log`), "w");

      try {
        writeSync(logFd, `${name}: ${status}\n`);
        // Unlike `execFileSync`, does not throw, so one stuck container keeps the others' logs.
        spawnSync("docker", ["logs", "--timestamps", name], {
          stdio: ["ignore", logFd, logFd],
          timeout: DOCKER_TIMEOUT_MS,
        });
      } finally {
        closeSync(logFd);
      }
    }
  } catch (error) {
    // Missing logs must not hide the failure they would explain.
    console.warn("[devnet] could not save the container logs", error);
  }
}

/**
 * Starts a devnet with Clarinet and returns a function that stops it, or stops
 * it and returns `undefined` when Clarinet could not import its snapshot.
 */
async function startDevnet(): Promise<(() => Promise<void>) | undefined> {
  mkdirSync(path.dirname(LOG_FILE), { recursive: true });

  const logFd = openSync(LOG_FILE, "w");

  const devnet = spawn(
    "clarinet",
    ["devnet", "start", "--no-dashboard", "--use-on-disk-deployment-plan"],
    { cwd: PROJECT_DIR, stdio: ["ignore", logFd, logFd] },
  );

  const exit = Promise.withResolvers<number | null>();
  const exited = exit.promise;

  devnet.once("exit", exit.resolve);

  closeSync(logFd);
  console.info(`[devnet] starting clarinet devnet, logs in ${LOG_FILE}`);

  const stop = async (): Promise<void> => {
    // Clarinet removes the containers, and their logs, when it stops.
    saveContainerLogs();

    if (devnet.exitCode !== null) {
      return;
    }

    // Clarinet removes its containers and network on SIGINT.
    devnet.kill("SIGINT");

    const stopped = await Promise.race([
      exited.then(() => true),
      sleep(SHUTDOWN_TIMEOUT_MS, false, { ref: false }),
    ]);

    if (!stopped) {
      devnet.kill("SIGKILL");
      console.warn(`[devnet] clarinet did not stop within ${SHUTDOWN_TIMEOUT_MS}ms`);
    }
  };

  try {
    const outcome = await Promise.race([
      waitUntil(
        "the devnet snapshot import and seed deployment",
        async () => (snapshotImportFailed() ? "import-failed" : readSeedHistory()),
        STARTUP_TIMEOUT_MS,
      ),
      exited.then((code) => {
        throw new Error(`clarinet devnet exited with code ${code} before the seed was deployed`);
      }),
    ]);

    if (outcome === "import-failed") {
      await stop();

      return undefined;
    }

    logSeedReady(outcome);
  } catch (error) {
    await stop();
    const logTail = readFileSync(LOG_FILE, "utf8").split("\n").slice(-40).join("\n");

    throw new Error(`Devnet startup failed. Last log lines:\n${logTail}`, { cause: error });
  }

  return stop;
}

/**
 * Reuses a devnet that serves `DEVNET_API_URL` or is still booting; otherwise
 * starts one with Clarinet and stops it after the run.
 */
export default async function setup(): Promise<(() => Promise<void>) | undefined> {
  const reachable = await readChainTip().then(
    () => true,
    () => false,
  );

  // Only the local URL can be served by the devnet started below.
  if (!reachable && DEVNET_API_URL !== LOCAL_DEVNET_API_URL) {
    throw new Error(`STACKS_DEVNET_API_URL ${DEVNET_API_URL} is unreachable`);
  }

  if (reachable || devnetContainersRunning()) {
    console.info(`[devnet] reusing the devnet at ${DEVNET_API_URL}`);
    logSeedReady(
      await waitUntil("the devnet seed deployment", readSeedHistory, STARTUP_TIMEOUT_MS),
    );

    return undefined;
  }

  const version = readClarinetVersion();

  if (version !== `clarinet ${CLARINET_VERSION}`) {
    throw new Error(`Expected clarinet ${CLARINET_VERSION}, found "${version}". ${INSTALL_HINT}`);
  }

  const stop = await startDevnet();

  if (stop !== undefined) {
    return stop;
  }

  console.warn("[devnet] clarinet failed to import its chain snapshot, restarting the devnet once");

  const stopRestarted = await startDevnet();

  if (stopRestarted === undefined) {
    throw new Error(
      `Clarinet failed to import its chain snapshot twice. See "Events import failed" in ${path.dirname(LOG_FILE)}/stacks-devnet-*/devnet.log`,
    );
  }

  return stopRestarted;
}
