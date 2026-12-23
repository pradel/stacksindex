// oxlint-disable typescript/no-unsafe-member-access
// oxlint-disable typescript/no-unsafe-type-assertion
// oxlint-disable typescript/no-unsafe-return
// oxlint-disable typescript/no-explicit-any
// oxlint-disable jest/no-conditional-in-test
// oxlint-disable vitest/no-conditional-in-test
import { Effect, Layer, Match, References } from "effect";
import { HttpClient, HttpClientError, HttpClientRequest, HttpClientResponse } from "effect/http";
import { RateLimiter } from "effect/persistence";
import { afterAll, beforeEach, describe, expect, test, vi } from "vite-plus/test";

import { StacksClient } from "../datasources/api/index.ts";
import { MAINNET_CHAIN_ID, TESTNET_CHAIN_ID } from "../lib/network.ts";
import { expectStatusError } from "../test-utils/http-errors.ts";
import {
  buildLogsCursor,
  buildTransactionCursor,
  getContractEventsFirstCursor,
  parseLogsCursor,
  parseTransactionCursor,
} from "./cursor.ts";

const mockRequest = vi.fn();

const toUrlString = (request: HttpClientRequest.HttpClientRequest): string =>
  Effect.runSync(HttpClientRequest.toWeb(request)).url;

const mockHandler = vi.fn(async (request: HttpClientRequest.HttpClientRequest) => {
  const url = toUrlString(request);
  let res: any;

  try {
    res = await mockRequest(url);
  } catch (err: any) {
    if (url.includes("/extended/v1/tx/")) {
      const txId = url.split("/").pop()?.split("?")[0] ?? "tx-1";

      return new Response(
        JSON.stringify({
          tx_id: txId,
          block_height: 100,
          tx_index: 0,
          microblock_sequence: 0,
        }),
        { status: 200, headers: { "content-type": "application/json" } },
      );
    }

    throw err;
  }

  if (!res) {
    throw new Error(`mockRequest returned undefined for ${url}`);
  }

  if (res instanceof Response) {
    return res;
  }

  const status = res.statusCode ?? 200;

  const statusText =
    res.statusText ??
    Match.value(status).pipe(
      Match.when(200, () => "OK"),
      Match.when(404, () => "Not Found"),
      Match.orElse(() => String(status)),
    );

  const data = res.body?.json ? await res.body.json() : (res.body ?? res);

  return new Response(JSON.stringify(data), {
    status,
    statusText,
    headers: { "content-type": "application/json", ...res.headers },
  });
});

const httpClient = HttpClient.make((request) =>
  Effect.tryPromise({
    try: async () => HttpClientResponse.fromWeb(request, await mockHandler(request)),
    catch: (cause) =>
      new HttpClientError.HttpClientError({
        reason: new HttpClientError.TransportError({ request, cause }),
      }),
  }),
);

const stacksClientLayer = Layer.effect(
  StacksClient,
  StacksClient.make({ baseUrl: "https://api.hiro.so" }),
).pipe(
  Layer.provide(
    Layer.mergeAll(
      Layer.succeed(HttpClient.HttpClient, httpClient),
      RateLimiter.layer.pipe(Layer.provide(RateLimiter.layerStoreMemory)),
    ),
  ),
);

const runRequest = <A, E>(effect: Effect.Effect<A, E, StacksClient>) =>
  Effect.runPromise(
    effect.pipe(
      Effect.provide(stacksClientLayer),
      Effect.provideService(References.MinimumLogLevel, "None"),
    ),
  );

const runRequestExit = <A, E>(effect: Effect.Effect<A, E, StacksClient>) =>
  Effect.runPromiseExit(
    effect.pipe(
      Effect.provide(stacksClientLayer),
      Effect.provideService(References.MinimumLogLevel, "None"),
    ),
  );

const contractId = "SP123.token";

/** Last mainnet Bitcoin height before epoch 2.5, where microblocks were still allowed. */
const PRE_EPOCH_2_5 = { height: 840_359 };

const mockBody = <T>(data: T) => ({
  json: () => Promise.resolve(data),
});

describe("contract events first cursor", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterAll(() => {
    vi.restoreAllMocks();
  });

  test("returns error when getContract fails", async () => {
    mockRequest.mockReturnValue({
      statusCode: 404,
      statusText: "Not Found",
      body: mockBody({ error: "Contract not found" }),
      headers: { "content-type": "application/json" },
    });

    const result = await runRequestExit(
      getContractEventsFirstCursor(contractId, { chainId: MAINNET_CHAIN_ID }),
    );

    await expectStatusError(result, {
      status: 404,
      path: `/extended/v3/smart-contracts/${contractId}`,
      body: { error: "Contract not found" },
    });
  });

  test("returns null when contract has no transactions", async () => {
    mockRequest.mockImplementation((url: string) => {
      if (url.includes(`/extended/v3/smart-contracts/${contractId}`)) {
        return {
          statusCode: 200,
          body: mockBody({
            contract_id: contractId,
            block: { height: 100 },
            tx_id: "tx-deploy",
          }),
        };
      }

      if (url.includes(`/extended/v3/principals/${contractId}/transactions`)) {
        return {
          statusCode: 200,
          body: mockBody({
            limit: 50,
            total: 0,
            cursor: { next: null, previous: null, current: "" },
            results: [],
          }),
        };
      }

      throw new Error(`Unexpected URL: ${url}`);
    });

    const result = await runRequest(
      getContractEventsFirstCursor(contractId, { chainId: MAINNET_CHAIN_ID }),
    );

    expect(result).toBeNull();
  });

  test("returns cursor for first contract event in oldest transaction", async () => {
    mockRequest.mockImplementation((url: string) => {
      if (url.includes(`/extended/v3/smart-contracts/${contractId}`)) {
        return {
          statusCode: 200,
          body: mockBody({
            contract_id: contractId,
            block: { height: 100 },
            tx_id: "tx-deploy",
          }),
        };
      }

      if (url.includes(`/extended/v3/principals/${contractId}/transactions`)) {
        return {
          statusCode: 200,
          body: mockBody({
            limit: 50,
            total: 3,
            cursor: { next: null, previous: null, current: "curr" },
            results: [
              {
                transaction: {
                  tx_id: "tx-3",
                  event_count: 1,
                  block: { height: 100, tx_index: 2 },
                  bitcoin_block: PRE_EPOCH_2_5,
                },
              },
              {
                transaction: {
                  tx_id: "tx-2",
                  event_count: 1,
                  block: { height: 100, tx_index: 1 },
                  bitcoin_block: PRE_EPOCH_2_5,
                },
              },
              {
                transaction: {
                  tx_id: "tx-1",
                  event_count: 2,
                  block: { height: 100, tx_index: 0 },
                  bitcoin_block: PRE_EPOCH_2_5,
                },
              },
            ],
          }),
        };
      }

      if (url.includes("/extended/v3/transactions/tx-1/events")) {
        return {
          statusCode: 200,
          body: mockBody({
            total: 2,
            limit: 50,
            cursor: { next: null, previous: null, current: "0" },
            results: [
              { event_index: 0, type: "stx_asset" },
              {
                event_index: 2,
                type: "contract_log",
                contract_log: {
                  contract_id: contractId,
                  topic: "print",
                  value: { hex: "", repr: "" },
                },
              },
            ],
          }),
        };
      }

      throw new Error(`Unexpected URL: ${url}`);
    });

    const result = await runRequest(
      getContractEventsFirstCursor(contractId, { chainId: MAINNET_CHAIN_ID }),
    );

    expect(result).toBe("100:0:0:2");
  });

  test("skips transactions with no matching contract events", async () => {
    mockRequest.mockImplementation((url: string) => {
      if (url.includes(`/extended/v3/smart-contracts/${contractId}`)) {
        return {
          statusCode: 200,
          body: mockBody({
            contract_id: contractId,
            block: { height: 200 },
            tx_id: "tx-deploy",
          }),
        };
      }

      if (url.includes(`/extended/v3/principals/${contractId}/transactions`)) {
        return {
          statusCode: 200,
          body: mockBody({
            limit: 50,
            total: 2,
            cursor: { next: null, previous: null, current: "curr" },
            results: [
              {
                transaction: {
                  tx_id: "tx-2",
                  event_count: 1,
                  block: { height: 200, tx_index: 1 },
                  bitcoin_block: PRE_EPOCH_2_5,
                },
              },
              {
                transaction: {
                  tx_id: "tx-1",
                  event_count: 1,
                  block: { height: 200, tx_index: 0 },
                  bitcoin_block: PRE_EPOCH_2_5,
                },
              },
            ],
          }),
        };
      }

      if (url.includes("/extended/v3/transactions/tx-1/events")) {
        return {
          statusCode: 200,
          body: mockBody({
            total: 1,
            limit: 50,
            cursor: { next: null, previous: null, current: "0" },
            results: [
              {
                event_index: 0,
                type: "contract_log",
                contract_log: {
                  contract_id: "SP456.other-contract",
                  topic: "print",
                  value: { hex: "", repr: "" },
                },
              },
            ],
          }),
        };
      }

      if (url.includes("/extended/v3/transactions/tx-2/events")) {
        return {
          statusCode: 200,
          body: mockBody({
            total: 1,
            limit: 50,
            cursor: { next: null, previous: null, current: "0" },
            results: [
              {
                event_index: 1,
                type: "contract_log",
                contract_log: {
                  contract_id: contractId,
                  topic: "print",
                  value: { hex: "", repr: "" },
                },
              },
            ],
          }),
        };
      }

      throw new Error(`Unexpected URL: ${url}`);
    });

    const result = await runRequest(
      getContractEventsFirstCursor(contractId, { chainId: MAINNET_CHAIN_ID }),
    );

    expect(result).toBe("200:0:1:1");
  });

  test("returns null when all transactions have event_count 0", async () => {
    mockRequest.mockImplementation((url: string) => {
      if (url.includes(`/extended/v3/smart-contracts/${contractId}`)) {
        return {
          statusCode: 200,
          body: mockBody({
            contract_id: contractId,
            block: { height: 200 },
            tx_id: "tx-deploy",
          }),
        };
      }

      if (url.includes(`/extended/v3/principals/${contractId}/transactions`)) {
        return {
          statusCode: 200,
          body: mockBody({
            limit: 50,
            total: 2,
            cursor: { next: null, previous: null, current: "curr" },
            results: [
              {
                transaction: {
                  tx_id: "tx-2",
                  event_count: 0,
                  block: { height: 201, tx_index: 0 },
                  bitcoin_block: PRE_EPOCH_2_5,
                },
              },
              {
                transaction: {
                  tx_id: "tx-1",
                  event_count: 0,
                  block: { height: 200, tx_index: 3 },
                  bitcoin_block: PRE_EPOCH_2_5,
                },
              },
            ],
          }),
        };
      }

      throw new Error(`Unexpected URL: ${url}`);
    });

    const result = await runRequest(
      getContractEventsFirstCursor(contractId, { chainId: MAINNET_CHAIN_ID }),
    );

    expect(result).toBeNull();
  });

  test("paginates forward across multiple pages from oldest to newest", async () => {
    mockRequest.mockImplementation((url: string) => {
      if (url.includes(`/extended/v3/smart-contracts/${contractId}`)) {
        return {
          statusCode: 200,
          body: mockBody({
            contract_id: contractId,
            block: { height: 1 },
            tx_id: "tx-deploy",
          }),
        };
      }

      if (
        url.includes(`/extended/v3/principals/${contractId}/transactions?limit=50&cursor=1%3A0%3A0`)
      ) {
        return {
          statusCode: 200,
          body: mockBody({
            limit: 50,
            total: 60,
            cursor: { next: null, previous: "page_2_cursor", current: "1:0:0" },
            results: [
              {
                transaction: {
                  tx_id: "tx-none",
                  event_count: 0,
                  block: { height: 1, tx_index: 0 },
                  bitcoin_block: PRE_EPOCH_2_5,
                },
              },
            ],
          }),
        };
      }

      if (
        url.includes(
          `/extended/v3/principals/${contractId}/transactions?limit=50&cursor=page_2_cursor`,
        )
      ) {
        return {
          statusCode: 200,
          body: mockBody({
            limit: 50,
            total: 60,
            cursor: { next: "1:0:0", previous: null, current: "page_2_cursor" },
            results: [
              {
                transaction: {
                  tx_id: "tx-1",
                  event_count: 1,
                  block: { height: 2, tx_index: 0 },
                  bitcoin_block: PRE_EPOCH_2_5,
                },
              },
            ],
          }),
        };
      }

      if (url.includes("/extended/v3/transactions/tx-1/events")) {
        return {
          statusCode: 200,
          body: mockBody({
            total: 1,
            limit: 50,
            cursor: { next: null, previous: null, current: "0" },
            results: [
              {
                event_index: 0,
                type: "contract_log",
                contract_log: {
                  contract_id: contractId,
                  topic: "print",
                  value: { hex: "", repr: "" },
                },
              },
            ],
          }),
        };
      }

      throw new Error(`Unexpected URL: ${url}`);
    });

    const result = await runRequest(
      getContractEventsFirstCursor(contractId, { chainId: MAINNET_CHAIN_ID }),
    );

    expect(result).toBe("2:0:0:0");
  });

  test("returns error when getPrincipalTransactions fails", async () => {
    mockRequest.mockImplementation((url: string) => {
      if (url.includes(`/extended/v3/smart-contracts/${contractId}`)) {
        return {
          statusCode: 200,
          body: mockBody({
            contract_id: contractId,
            block: { height: 100 },
            tx_id: "tx-deploy",
          }),
        };
      }

      if (url.includes(`/extended/v3/principals/${contractId}/transactions`)) {
        return {
          statusCode: 400,
          statusText: "Bad Request",
          body: mockBody({ error: "API error" }),
          headers: { "content-type": "application/json" },
        };
      }

      throw new Error(`Unexpected URL: ${url}`);
    });

    const result = await runRequestExit(
      getContractEventsFirstCursor(contractId, { chainId: MAINNET_CHAIN_ID }),
    );

    await expectStatusError(result, {
      status: 400,
      path: `/extended/v3/principals/${contractId}/transactions`,
      body: { error: "API error" },
    });
  });

  test("returns error when getV1Transaction fails", async () => {
    mockRequest.mockImplementation((url: string) => {
      if (url.includes(`/extended/v3/smart-contracts/${contractId}`)) {
        return {
          statusCode: 200,
          body: mockBody({
            contract_id: contractId,
            block: { height: 100 },
            tx_id: "tx-deploy",
          }),
        };
      }

      if (url.includes(`/extended/v3/principals/${contractId}/transactions`)) {
        return {
          statusCode: 200,
          body: mockBody({
            limit: 50,
            total: 1,
            cursor: { next: null, previous: null, current: "curr" },
            results: [
              {
                transaction: {
                  tx_id: "tx-1",
                  event_count: 1,
                  block: { height: 100, tx_index: 0 },
                  bitcoin_block: PRE_EPOCH_2_5,
                },
              },
            ],
          }),
        };
      }

      if (url.includes("/extended/v3/transactions/tx-1/events")) {
        return {
          statusCode: 200,
          body: mockBody({
            total: 1,
            limit: 50,
            cursor: { next: null, previous: null, current: "0" },
            results: [
              {
                event_index: 0,
                type: "contract_log",
                contract_log: {
                  contract_id: contractId,
                  topic: "print",
                  value: { hex: "", repr: "" },
                },
              },
            ],
          }),
        };
      }

      if (url.includes("/extended/v1/tx/tx-1")) {
        return {
          statusCode: 400,
          statusText: "Bad Request",
          body: mockBody({ error: "v1 tx failed" }),
          headers: { "content-type": "application/json" },
        };
      }

      throw new Error(`Unexpected URL: ${url}`);
    });

    const result = await runRequestExit(
      getContractEventsFirstCursor(contractId, { chainId: MAINNET_CHAIN_ID }),
    );

    await expectStatusError(result, {
      status: 400,
      path: "/extended/v1/tx/tx-1",
      body: { error: "v1 tx failed" },
    });
  });

  test("constructs cursor with anchor block microblock_sequence 2147483647", async () => {
    mockRequest.mockImplementation((url: string) => {
      if (url.includes(`/extended/v3/smart-contracts/${contractId}`)) {
        return {
          statusCode: 200,
          body: mockBody({
            contract_id: contractId,
            block: { height: 132118 },
            tx_id: "tx-deploy",
          }),
        };
      }

      if (url.includes(`/extended/v3/principals/${contractId}/transactions`)) {
        return {
          statusCode: 200,
          body: mockBody({
            limit: 50,
            total: 1,
            cursor: { next: null, previous: null, current: "curr" },
            results: [
              {
                transaction: {
                  tx_id: "tx-anchor",
                  event_count: 1,
                  block: { height: 132191, tx_index: 6 },
                  bitcoin_block: PRE_EPOCH_2_5,
                },
              },
            ],
          }),
        };
      }

      if (url.includes("/extended/v3/transactions/tx-anchor/events")) {
        return {
          statusCode: 200,
          body: mockBody({
            total: 1,
            limit: 50,
            cursor: { next: null, previous: null, current: "0" },
            results: [
              {
                event_index: 0,
                type: "contract_log",
                contract_log: {
                  contract_id: contractId,
                  topic: "print",
                  value: { hex: "", repr: "" },
                },
              },
            ],
          }),
        };
      }

      if (url.includes("/extended/v1/tx/tx-anchor")) {
        return {
          statusCode: 200,
          body: mockBody({
            tx_id: "tx-anchor",
            block_height: 132191,
            tx_index: 6,
            microblock_sequence: 2147483647,
          }),
        };
      }

      throw new Error(`Unexpected URL: ${url}`);
    });

    const result = await runRequest(
      getContractEventsFirstCursor(contractId, { chainId: MAINNET_CHAIN_ID }),
    );

    expect(result).toBe("132191:2147483647:6:0");
  });

  test("constructs cursor with microblock sequence number", async () => {
    mockRequest.mockImplementation((url: string) => {
      if (url.includes(`/extended/v3/smart-contracts/${contractId}`)) {
        return {
          statusCode: 200,
          body: mockBody({
            contract_id: contractId,
            block: { height: 147278 },
            tx_id: "tx-deploy",
          }),
        };
      }

      if (url.includes(`/extended/v3/principals/${contractId}/transactions`)) {
        return {
          statusCode: 200,
          body: mockBody({
            limit: 50,
            total: 1,
            cursor: { next: null, previous: null, current: "curr" },
            results: [
              {
                transaction: {
                  tx_id: "tx-mb",
                  event_count: 1,
                  block: { height: 147279, tx_index: 161 },
                  bitcoin_block: PRE_EPOCH_2_5,
                },
              },
            ],
          }),
        };
      }

      if (url.includes("/extended/v3/transactions/tx-mb/events")) {
        return {
          statusCode: 200,
          body: mockBody({
            total: 1,
            limit: 50,
            cursor: { next: null, previous: null, current: "0" },
            results: [
              {
                event_index: 3,
                type: "contract_log",
                contract_log: {
                  contract_id: contractId,
                  topic: "print",
                  value: { hex: "", repr: "" },
                },
              },
            ],
          }),
        };
      }

      if (url.includes("/extended/v1/tx/tx-mb")) {
        return {
          statusCode: 200,
          body: mockBody({
            tx_id: "tx-mb",
            block_height: 147279,
            tx_index: 7,
            microblock_sequence: 14,
          }),
        };
      }

      throw new Error(`Unexpected URL: ${url}`);
    });

    const result = await runRequest(
      getContractEventsFirstCursor(contractId, { chainId: MAINNET_CHAIN_ID }),
    );

    expect(result).toBe("147279:14:161:3");
  });

  test.each([
    { name: "mainnet from epoch 2.5", chainId: MAINNET_CHAIN_ID, bitcoinHeight: 840_360 },
    { name: "testnet from epoch 2.5", chainId: TESTNET_CHAIN_ID, bitcoinHeight: 6 },
  ])("uses the anchor-block microblock_sequence without v1 on $name", async (chain) => {
    mockRequest.mockImplementation((url: string) => {
      if (url.includes(`/extended/v3/smart-contracts/${contractId}`)) {
        return { statusCode: 200, body: mockBody({ block: { height: 100 } }) };
      }

      if (url.includes(`/extended/v3/principals/${contractId}/transactions`)) {
        return {
          statusCode: 200,
          body: mockBody({
            cursor: { next: null, previous: null, current: "curr" },
            results: [
              {
                transaction: {
                  tx_id: "tx-1",
                  event_count: 1,
                  block: { height: 100, tx_index: 4 },
                  bitcoin_block: { height: chain.bitcoinHeight },
                },
              },
            ],
          }),
        };
      }

      if (url.includes("/extended/v3/transactions/tx-1/events")) {
        return {
          statusCode: 200,
          body: mockBody({
            cursor: { next: null, previous: null, current: "0" },
            results: [
              { event_index: 2, type: "contract_log", contract_log: { contract_id: contractId } },
            ],
          }),
        };
      }

      throw new Error(`Unexpected URL: ${url}`);
    });

    const result = await runRequest(
      getContractEventsFirstCursor(contractId, { chainId: chain.chainId }),
    );

    expect(result).toBe("100:2147483647:4:2");
    expect(mockRequest.mock.calls.map(([url]) => String(url))).not.toContainEqual(
      expect.stringContaining("/extended/v1/tx/"),
    );
  });

  test("looks up microblock_sequence on a chain with an unknown epoch 2.5 height", async () => {
    mockRequest.mockImplementation((url: string) => {
      if (url.includes(`/extended/v3/smart-contracts/${contractId}`)) {
        return { statusCode: 200, body: mockBody({ block: { height: 100 } }) };
      }

      if (url.includes(`/extended/v3/principals/${contractId}/transactions`)) {
        return {
          statusCode: 200,
          body: mockBody({
            cursor: { next: null, previous: null, current: "curr" },
            results: [
              {
                transaction: {
                  tx_id: "tx-1",
                  event_count: 1,
                  block: { height: 100, tx_index: 4 },
                  bitcoin_block: { height: 900_000 },
                },
              },
            ],
          }),
        };
      }

      if (url.includes("/extended/v3/transactions/tx-1/events")) {
        return {
          statusCode: 200,
          body: mockBody({
            cursor: { next: null, previous: null, current: "0" },
            results: [
              { event_index: 2, type: "contract_log", contract_log: { contract_id: contractId } },
            ],
          }),
        };
      }

      if (url.includes("/extended/v1/tx/tx-1")) {
        return { statusCode: 200, body: mockBody({ microblock_sequence: 14 }) };
      }

      throw new Error(`Unexpected URL: ${url}`);
    });

    const result = await runRequest(getContractEventsFirstCursor(contractId, { chainId: 12_345 }));

    expect(result).toBe("100:14:4:2");
  });

  test("uses startBlock when startBlock is greater than deployment block height", async () => {
    mockRequest.mockImplementation((url: string) => {
      if (url.includes(`/extended/v3/smart-contracts/${contractId}`)) {
        return {
          statusCode: 200,
          body: mockBody({
            contract_id: contractId,
            block: { height: 100 },
            tx_id: "tx-deploy",
          }),
        };
      }

      if (
        url.includes(
          `/extended/v3/principals/${contractId}/transactions?limit=50&cursor=150%3A0%3A0`,
        )
      ) {
        return {
          statusCode: 200,
          body: mockBody({
            limit: 50,
            total: 1,
            cursor: { next: null, previous: null, current: "150:0:0" },
            results: [
              {
                transaction: {
                  tx_id: "tx-150",
                  event_count: 1,
                  block: { height: 150, tx_index: 0 },
                  bitcoin_block: PRE_EPOCH_2_5,
                },
              },
            ],
          }),
        };
      }

      if (url.includes("/extended/v3/transactions/tx-150/events")) {
        return {
          statusCode: 200,
          body: mockBody({
            total: 1,
            limit: 50,
            cursor: { next: null, previous: null, current: "0" },
            results: [
              {
                event_index: 0,
                type: "contract_log",
                contract_log: {
                  contract_id: contractId,
                  topic: "print",
                  value: { hex: "", repr: "" },
                },
              },
            ],
          }),
        };
      }

      throw new Error(`Unexpected URL: ${url}`);
    });

    const result = await runRequest(
      getContractEventsFirstCursor(contractId, { chainId: MAINNET_CHAIN_ID, startBlock: 150 }),
    );

    expect(result).toBe("150:0:0:0");
  });

  test("uses deployment block height when startBlock is less than deployment block height", async () => {
    mockRequest.mockImplementation((url: string) => {
      if (url.includes(`/extended/v3/smart-contracts/${contractId}`)) {
        return {
          statusCode: 200,
          body: mockBody({
            contract_id: contractId,
            block: { height: 100 },
            tx_id: "tx-deploy",
          }),
        };
      }

      if (
        url.includes(
          `/extended/v3/principals/${contractId}/transactions?limit=50&cursor=100%3A0%3A0`,
        )
      ) {
        return {
          statusCode: 200,
          body: mockBody({
            limit: 50,
            total: 1,
            cursor: { next: null, previous: null, current: "100:0:0" },
            results: [
              {
                transaction: {
                  tx_id: "tx-100",
                  event_count: 1,
                  block: { height: 100, tx_index: 0 },
                  bitcoin_block: PRE_EPOCH_2_5,
                },
              },
            ],
          }),
        };
      }

      if (url.includes("/extended/v3/transactions/tx-100/events")) {
        return {
          statusCode: 200,
          body: mockBody({
            total: 1,
            limit: 50,
            cursor: { next: null, previous: null, current: "0" },
            results: [
              {
                event_index: 0,
                type: "contract_log",
                contract_log: {
                  contract_id: contractId,
                  topic: "print",
                  value: { hex: "", repr: "" },
                },
              },
            ],
          }),
        };
      }

      throw new Error(`Unexpected URL: ${url}`);
    });

    const result = await runRequest(
      getContractEventsFirstCursor(contractId, { chainId: MAINNET_CHAIN_ID, startBlock: 50 }),
    );

    expect(result).toBe("100:0:0:0");
  });
});

describe("cursor utilities", () => {
  test("builds and parses logs cursor", async () => {
    const cursor = buildLogsCursor({
      blockHeight: 123,
      microblockSequence: 0,
      txIndex: 4,
      eventIndex: 2,
    });

    expect(cursor).toBe("123:0:4:2");

    const parsed = await Effect.runPromise(parseLogsCursor("123:0:4:2"));

    expect(parsed).toStrictEqual({
      blockHeight: 123,
      microblockSequence: 0,
      txIndex: 4,
      eventIndex: 2,
    });
  });

  test("builds and parses transaction cursor", async () => {
    const cursor = buildTransactionCursor({
      blockHeight: 123,
      microblockSequence: 0,
      txIndex: 4,
    });

    expect(cursor).toBe("123:0:4");

    const parsed = await Effect.runPromise(parseTransactionCursor("123:0:4"));

    expect(parsed).toStrictEqual({
      blockHeight: 123,
      microblockSequence: 0,
      txIndex: 4,
    });
  });
});
