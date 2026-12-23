import path from "node:path";

import { defineConfig } from "vite-plus";

export default defineConfig({
  root: import.meta.dirname,
  resolve: {
    alias: [
      {
        find: /^stacksindex$/u,
        replacement: path.resolve(import.meta.dirname, "../stacksindex/src/index.ts"),
      },
      {
        find: /^stacksindex\/effect$/u,
        replacement: path.resolve(import.meta.dirname, "../stacksindex/src/effect.ts"),
      },
      {
        find: /^stacksindex\/clarity$/u,
        replacement: path.resolve(import.meta.dirname, "../stacksindex/src/clarity.ts"),
      },
    ],
  },
  run: {
    tasks: {
      // Uncached: it tests a live devnet, and cached tasks do not receive
      // `DOCKER_*` or `STACKS_DEVNET_API_URL`.
      "test:devnet": { command: "vp test", cache: false },
    },
  },
  test: {
    // Every file shares one devnet chain and the same sender accounts.
    fileParallelism: false,
    testTimeout: 180000,
    hookTimeout: 180000,
    globalSetup: "./src/global-setup.ts",
  },
});
