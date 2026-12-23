# stacksindex

## 0.2.0

### Minor Changes

- [#87](https://github.com/pradel/stacksindex/pull/87) [`969550b`](https://github.com/pradel/stacksindex/commit/969550bdcc821d2ba1a6f7b779a294e2d0d02188) Thanks [@pradel](https://github.com/pradel)! - `run` and `live` fail with `ConfigurationError` when the contracts changed in a way that would leave events unindexed: adding a contract whose events are in blocks that were already processed, or changing the `startBlock` or `endBlock` of a contract after indexing started. Before, those events were silently skipped. The contracts are recorded in a new `stacksindex.meta` table; an existing database records its current contracts on the first run. Removing or renaming a contract is still accepted.

- [#91](https://github.com/pradel/stacksindex/pull/91) [`94884e3`](https://github.com/pradel/stacksindex/commit/94884e31618d0118139e5f669b4ab795944d7c40) Thanks [@pradel](https://github.com/pradel)! - `drizzle-orm` is now only a peer dependency (`^1.0.0-rc.5`), so stacksindex and your tables share your application's copy. `effect`, `@effect/sql-pg` and `@effect/sql-pglite` stay dependencies, but now use `^4.1.4` ranges instead of exact pins, so they dedupe with your application's Effect 4 packages instead of installing a second copy. With Yarn PnP, add `effect`, `@effect/sql-pg` and `@effect/sql-pglite` to your application, because drizzle-orm loads them as its own peers.

- [#97](https://github.com/pradel/stacksindex/pull/97) [`bf85f14`](https://github.com/pradel/stacksindex/commit/bf85f143e83655c5d5d342a0497eac804c6256ca) Thanks [@pradel](https://github.com/pradel)! - Breaking: `run` and `live` reject with the new `IndexerBusyError` when another `run` or `live` of the same indexer is in progress. Overlapping passes previously ran handlers for the same events twice. Run one indexer per database: separate `create` or `layer` calls on the same database are not coordinated, even within one process.

### Patch Changes

- [#93](https://github.com/pradel/stacksindex/pull/93) [`4304652`](https://github.com/pradel/stacksindex/commit/4304652785a57a8f27b466b5e7d774173ffd6f43) Thanks [@pradel](https://github.com/pradel)! - `decodeClarityWithSchema` from `stacksindex/clarity` now fails with a typed error. Malformed hex fails with the new `ClarityDecodeError` (carrying `hex` and the codec's `cause`) instead of the raw codec error, and the Effect's error and requirements types are `ClarityDecodeError | SchemaError` and the schema's decoding services instead of `unknown`.

- [#89](https://github.com/pradel/stacksindex/pull/89) [`8639014`](https://github.com/pradel/stacksindex/commit/8639014eb9c54aacd34c46dc9e81e9c41d32f31a) Thanks [@pradel](https://github.com/pradel)! - Request only `contract_log` events from `GET /extended/v3/transactions/{tx_id}/events` with the `type` filter that Stacks API 9.10.0 adds, in cursor discovery and in live per-block sync. Token, STX and lock events no longer fill event pages, so a transaction with many transfers before its print costs one events request instead of several. Requires Stacks API 9.10.0+. Upgrades `@stacks/blockchain-api-client` to 9.10.0 and `@stacks/codec` to 2.2.0.

- [#84](https://github.com/pradel/stacksindex/pull/84) [`5e65b41`](https://github.com/pradel/stacksindex/commit/5e65b4163157c4e676ee2bb2ced8a02a93dc22c2) Thanks [@pradel](https://github.com/pradel)! - Use the `event_count` that Stacks API 9.7.0 adds to v3 transaction summaries. Cursor discovery reads it from the principal transactions page and no longer requests `GET /extended/v3/transactions/{tx_id}` for each scanned transaction. Live per-block sync requests events only for contract calls and deployments that have events, skipping token transfers, coinbases, tenure changes and poison microblocks, which never carry contract logs near the chain tip. Requires Stacks API 9.7.0+. Upgrades `@stacks/blockchain-api-client` to 9.7.0.

- [#95](https://github.com/pradel/stacksindex/pull/95) [`638cc43`](https://github.com/pradel/stacksindex/commit/638cc433616e2b1f592e1959308263a809cfbfd4) Thanks [@pradel](https://github.com/pradel)! - Index `stacksindex.transactions` by block height. Every pass, including each new block in `live`, deletes transactions above the anchor, which scanned the whole table. The index is built once when the database opens; on a large Postgres sync store this can take a while.

- [#85](https://github.com/pradel/stacksindex/pull/85) [`4343e3f`](https://github.com/pradel/stacksindex/commit/4343e3f126b07d0c485b38bb57696b74f4171925) Thanks [@pradel](https://github.com/pradel)! - Cursor discovery no longer calls the deprecated `GET /extended/v1/tx/{tx_id}` when a contract's first event is at or after epoch 2.5 (Bitcoin height 840,360 on mainnet, 6 on testnet). Blocks cannot confirm microblocks from then on, so the cursor's `microblock_sequence` is always `2147483647`. Older events and other chains still look it up.

- [#82](https://github.com/pradel/stacksindex/pull/82) [`fbed2a7`](https://github.com/pradel/stacksindex/commit/fbed2a7a2c3bf9c41b45bf001c4648d660ec85a9) Thanks [@pradel](https://github.com/pradel)! - Upgrade dependencies: `effect`, `@effect/sql-pg` and `@effect/sql-pglite` 4.0.5, and `@stacks/blockchain-api-client` 9.6.0.

- [#105](https://github.com/pradel/stacksindex/pull/105) [`c962c08`](https://github.com/pradel/stacksindex/commit/c962c087d000b7af4add19983d3111e34eec77aa) Thanks [@pradel](https://github.com/pradel)! - Upgrade `drizzle-orm` to 1.0.0-rc.6. The peer range is now `^1.0.0-rc.6`, so upgrade `drizzle-orm` and `drizzle-kit` in your application too, and run `drizzle-kit up` if `drizzle-kit generate` reports outdated snapshots.

  Drizzle now throws when it reads a non-null value from a column type that its Effect drivers cannot decode correctly. Check your own tables for these types:

  - PGlite: `timestamp` without time zone, and `timestamp` with time zone in `string` mode.
  - Postgres: `timestamp` with time zone in `string` mode, `geometry(point)`, `vector`, `halfvec`, `sparsevec`, `macaddr`, `macaddr8` and enum arrays.

  Raw `db.execute` results now follow the driver's configuration.

- [#90](https://github.com/pradel/stacksindex/pull/90) [`70f54e1`](https://github.com/pradel/stacksindex/commit/70f54e1a0b45836e95e817bc3a8ffd2a6611b9e6) Thanks [@pradel](https://github.com/pradel)! - Upgrade dependencies: `effect`, `@effect/sql-pg` and `@effect/sql-pglite` 4.1.4, `drizzle-orm` 1.0.0-rc.5 and `@stacks/transactions` 7.7.0. The `drizzle-orm` peer range is now `^1.0.0-rc.5`. `IndexerDb` is now drizzle's shared Effect Postgres database type instead of a union of the PGlite and Postgres ones; raw `db.execute` results stay untyped.

- [#105](https://github.com/pradel/stacksindex/pull/105) [`c962c08`](https://github.com/pradel/stacksindex/commit/c962c087d000b7af4add19983d3111e34eec77aa) Thanks [@pradel](https://github.com/pradel)! - Upgrade dependencies: `effect`, `@effect/sql-pg` and `@effect/sql-pglite` 4.2.1. Their ranges are now `^4.2.1`.

- [#100](https://github.com/pradel/stacksindex/pull/100) [`80df660`](https://github.com/pradel/stacksindex/commit/80df66054c9200dae78832bc3caa6f52eb81420e) Thanks [@pradel](https://github.com/pradel)! - Upgrade dependencies: `@stacks/blockchain-api-client` 9.10.2, `@stacks/codec` 2.3.0 and `@stacks/transactions` 7.8.0.

## 0.1.0

### Minor Changes

- [#77](https://github.com/pradel/stacksindex/pull/77) [`4a42df2`](https://github.com/pradel/stacksindex/commit/4a42df25a89b5798fe8dbb243781a45e6dddcd67) Thanks [@pradel](https://github.com/pradel)! - Breaking: new 0.1.0 API. `defineIndexer` declares named contracts and takes one handler each, replacing `createIndexer` and the filters passed to `run`/`live`. Handlers receive decoded events typed by optional `print` schemas, and results and status are keyed by contract name.

- [#78](https://github.com/pradel/stacksindex/pull/78) [`2e0251c`](https://github.com/pradel/stacksindex/commit/2e0251c89193a5d2eb68014737da0251978b0394) Thanks [@pradel](https://github.com/pradel)! - Breaking: `network` is renamed `chain` and takes `"mainnet"`, `"testnet"` or `{ id, apiUrl }` for any other chain, and `api.baseUrl` is renamed `api.url`. `resolveNetwork`, `NetworkOption`, `MAINNET_API_BASE_URL` and `TESTNET_API_BASE_URL` become `resolveChain`, `ChainOption`, `MAINNET_API_URL` and `TESTNET_API_URL`.

- [#78](https://github.com/pradel/stacksindex/pull/78) [`2e0251c`](https://github.com/pradel/stacksindex/commit/2e0251c89193a5d2eb68014737da0251978b0394) Thanks [@pradel](https://github.com/pradel)! - Breaking: the Clarity codec (`decodeHex`, `cvToJSON`, `decodeClarityValue`, `decodeClarityWithSchema`, `encodeUint`, `ClarityTypeID`, `ClarityJsonValue`, `ClarityValue`) moves from `stacksindex` and `stacksindex/effect` to `stacksindex/clarity`.

- [#79](https://github.com/pradel/stacksindex/pull/79) [`0bb4df8`](https://github.com/pradel/stacksindex/commit/0bb4df808bbfc65c2f2c4f841d79fd1ba7168c86) Thanks [@pradel](https://github.com/pradel)! - Breaking: build the database with `pglite(directory?)` or `postgres(connectionString)` (the `DatabaseConfig` type is now `Database`), and pass your drizzle-kit migrations folder as `migrations` to `createIndexer` or `Indexer.layerWithDatabase`; it is applied when the database opens. `indexer.migrate()` and the Effect `migrate` are removed.

- [#67](https://github.com/pradel/stacksindex/pull/67) [`28ef595`](https://github.com/pradel/stacksindex/commit/28ef595b82c26e3158973f11f7589b300c728770) Thanks [@pradel](https://github.com/pradel)! - Add live sync: `indexer.live(filters)` runs the historical sync, then indexes new blocks as they arrive, detected by polling (default) or the API websocket (`live.transport`). Breaking: `createHistoricalRuntime` and `HistoricalRuntime` are renamed to `createIndexer` and `Indexer`, `finality` defaults to `6`, and Node.js 22 or later is required.

- [#68](https://github.com/pradel/stacksindex/pull/68) [`bf35ef6`](https://github.com/pradel/stacksindex/commit/bf35ef68f8f4a5f7f9a926d30fc5cb324882a632) Thanks [@pradel](https://github.com/pradel)! - Add monitoring: `telemetry.otlp` pushes metrics for the Stacks API, sync, indexing, live sync and reorgs over OTLP, and `indexer.status()` reports the phase, readiness and progress. Breaking: `stacksindex.index.batch_duration` is renamed to `stacksindex.indexing.batch.duration`, and every metric now carries a `chain_id` attribute.

- [#71](https://github.com/pradel/stacksindex/pull/71) [`6641492`](https://github.com/pradel/stacksindex/commit/6641492ab4a5f087dec205baaa0bbf0e6df14e47) Thanks [@pradel](https://github.com/pradel)! - Fix `callReadOnly` reading the chain head instead of the event's block. Breaking: `tip` takes an index block hash (`event.index_block_hash` for the event's block), and existing indexer databases must be re-synced.

- [#74](https://github.com/pradel/stacksindex/pull/74) [`32e6052`](https://github.com/pradel/stacksindex/commit/32e6052bf6ce7ae60fe90e29a9d35b515bbb4543) Thanks [@pradel](https://github.com/pradel)! - Breaking: the indexer's tables move to a `stacksindex` Postgres schema, leaving `public` to your tables, and are created when the database opens. `migrate({ migrationsFolder })` now only applies your migrations. `makeDatabase` and `getMigrationsFolder` are removed. Existing indexer databases must be deleted and re-synced.

- [#79](https://github.com/pradel/stacksindex/pull/79) [`0bb4df8`](https://github.com/pradel/stacksindex/commit/0bb4df808bbfc65c2f2c4f841d79fd1ba7168c86) Thanks [@pradel](https://github.com/pradel)! - Breaking: the public exports are trimmed to the indexer API. Removed: `resolveChain` and the chain/API URL constants, `loggerLayer`, `StacksClient`, `readOnly` and their types, the read-only call parameter types, and the `FilterValidationError`, `SyncStoreError`, `InvalidCursorError` and `TransactionBatchError` classes (still reachable as `cause`). `IndexerError` is now exported from `stacksindex` too.

- [#75](https://github.com/pradel/stacksindex/pull/75) [`898c9dd`](https://github.com/pradel/stacksindex/commit/898c9dd681b107bf65c853eae491bad7b07faa62) Thanks [@pradel](https://github.com/pradel)! - Write your tables through `context.db`: handler writes commit with the indexing checkpoint, so a crash or a failed batch never applies an event twice. Pass Drizzle `relations` to `createIndexer` or `Indexer.layerWithDatabase` for typed `db.query` (`EventHandler<typeof relations>`).

### Patch Changes

- [#64](https://github.com/pradel/stacksindex/pull/64) [`7d0a03d`](https://github.com/pradel/stacksindex/commit/7d0a03dab5a022469700743939f88ca31b7820ed) Thanks [@pradel](https://github.com/pradel)! - Fix historical sync missing up to 99 of a contract's newest events by finishing each contract from its newest logs page. A caught-up contract is now checked with a single request instead of re-running first-event discovery. Re-sync from an empty indexer database to recover events skipped by previous versions.

- [#66](https://github.com/pradel/stacksindex/pull/66) [`1744ff0`](https://github.com/pradel/stacksindex/commit/1744ff02cc7341643e267fd861502b0d489bb03e) Thanks [@pradel](https://github.com/pradel)! - Detect reorgs by checking the previous run's chain tip against the canonical chain instead of replaying the finality window on every run. Only a reorged range is refetched and replayed, and a reorg that replaces a finalized block now fails with `ReorgError`.

- [#73](https://github.com/pradel/stacksindex/pull/73) [`7c7f195`](https://github.com/pradel/stacksindex/commit/7c7f1956e5163915ff0032ca27ea6500d5ac5d28) Thanks [@pradel](https://github.com/pradel)! - Run awaited `context.db` queries in promise handlers inside the batch transaction. They previously ran outside it: on PGlite they deadlocked, and on Postgres they committed on a separate connection instead of with the batch checkpoint. Awaiting `insert`, `update`, `delete`, `execute`, `$count` and relational queries is now typed as well, not only `select`.

- [#79](https://github.com/pradel/stacksindex/pull/79) [`0bb4df8`](https://github.com/pradel/stacksindex/commit/0bb4df808bbfc65c2f2c4f841d79fd1ba7168c86) Thanks [@pradel](https://github.com/pradel)! - Reject filters that repeat a contract id, which previously kept only the last handler and silently dropped the others, and contract ids that are not `<principal>.<contract-name>`. Both fail `run`/`live` with `FilterValidationError` before any request.

## 0.0.8

### Patch Changes

- [#62](https://github.com/pradel/stacksindex/pull/62) [`9f5081c`](https://github.com/pradel/stacksindex/commit/9f5081c1b20b3452b5245aa9c716a93c0079eba3) Thanks [@pradel](https://github.com/pradel)! - Initialize contracts concurrently instead of sequentially. Cursor discovery is network-bound, so runs with multiple caught-up contracts now overlap their initialization requests (bounded to 8 at a time) instead of paying for them one after another.

## 0.0.7

### Patch Changes

- [#59](https://github.com/pradel/stacksindex/pull/59) [`6890510`](https://github.com/pradel/stacksindex/commit/689051088358f67c7164ab127c4a8bd1ab095f93) Thanks [@pradel](https://github.com/pradel)! - Improved crash recovery by committing each indexed event batch and its checkpoint in a single database transaction. A crash while processing a batch no longer replays events that were already handled.

- [#55](https://github.com/pradel/stacksindex/pull/55) [`1992f67`](https://github.com/pradel/stacksindex/commit/1992f678e8266d0b407830aab6da77ab3759be36) Thanks [@pradel](https://github.com/pradel)! - Replace the consola logger with Effect's native logging and expose the runtime, indexing, and database as Effect services, with the promise API rebuilt as a boundary adapter.

- [#56](https://github.com/pradel/stacksindex/pull/56) [`3fb992e`](https://github.com/pradel/stacksindex/commit/3fb992ecc7d7575113da5851c5e20087ecc84196) Thanks [@pradel](https://github.com/pradel)! - Split the package into two entrypoints and redesign the public API. `stacksindex` is now the promise-native API and `stacksindex/effect` is the Effect-native API.

- [#60](https://github.com/pradel/stacksindex/pull/60) [`83422ec`](https://github.com/pradel/stacksindex/commit/83422ec44549687f0b382ceef52e761403be305f) Thanks [@pradel](https://github.com/pradel)! - Added a `finality` option that keeps a configurable number of trailing blocks unfinalized. Checkpoints now track a finalized block height, `RunResult` exposes it as `finalizedBlockHeight`, and unfinalized data is discarded and replayed after a restart so reorgs are handled automatically. Replayed handlers must be idempotent.

- [#61](https://github.com/pradel/stacksindex/pull/61) [`dd03780`](https://github.com/pradel/stacksindex/commit/dd0378068472ef47aa4104d73962c835e8d711da) Thanks [@pradel](https://github.com/pradel)! - Improved historical sync logging with `debug`-level page detail, periodic `Historical sync progress` lines with percent and ETA, slow-operation warnings, and a completion summary with run totals.

- [#58](https://github.com/pradel/stacksindex/pull/58) [`c5d2cc2`](https://github.com/pradel/stacksindex/commit/c5d2cc2316928188132a2ed55fcf47e3b513a73c) Thanks [@pradel](https://github.com/pradel)! - Build the promise entrypoint with `ManagedRuntime` and capture service dependencies when constructing `HistoricalRuntime` and `Indexing`, so `run` and `executeEvent` no longer require services.

- [#53](https://github.com/pradel/stacksindex/pull/53) [`0e654cf`](https://github.com/pradel/stacksindex/commit/0e654cfc9e24950fe3bbff49d3d8199f185b1654) Thanks [@pradel](https://github.com/pradel)! - Rework the Stacks API datasource around a single Effect-native `StacksClient`.

- [#60](https://github.com/pradel/stacksindex/pull/60) [`83422ec`](https://github.com/pradel/stacksindex/commit/83422ec44549687f0b382ceef52e761403be305f) Thanks [@pradel](https://github.com/pradel)! - Added Effect metrics for historical sync and indexing (`stacksindex.sync.pages`, `stacksindex.sync.events`, `stacksindex.sync.errors`, `stacksindex.index.batch_duration`), per-phase log annotations (`fetch`, `store`, `index`, `checkpoint`), and `pagesFetched`/`transactionsFetched` counters on `ContractRunResult`.

- [#57](https://github.com/pradel/stacksindex/pull/57) [`e0e83d8`](https://github.com/pradel/stacksindex/commit/e0e83d8978e8ad767cd91799b9a92dc2e5379f54) Thanks [@pradel](https://github.com/pradel)! - Decode runtime boundaries with Schema and replace `unknown` layer errors with typed `ConfigurationError`, `DatabaseError`, `MigrationError`, and `InvalidCursorError` failures.

## 0.0.6

### Patch Changes

- [#46](https://github.com/pradel/stacksindex/pull/46) [`10ea79e`](https://github.com/pradel/stacksindex/commit/10ea79e3dbb5bd28718d787184df3933204f593c) Thanks [@pradel](https://github.com/pradel)! - Migrate to Effect v4 and Drizzle ORM 1.0.

  - Replace `better-result` with Effect services, tagged errors, and schemas.
  - Upgrade to `drizzle-orm`/`drizzle-kit` 1.0 with the `@effect/sql` adapters and the new migration folder format.
  - Add `SyncStoreError`, run event handlers in a database transaction, and use `fetch` for Stacks API requests.
  - Support both Effect and Promise consumption (`toThenable`, `createHistoricalRuntimePromise`).

## 0.0.5

### Patch Changes

- [#42](https://github.com/pradel/stacksindex/pull/42) [`14a5b6d`](https://github.com/pradel/stacksindex/commit/14a5b6dc15aae08c2e6962441bc389b69d85e898) Thanks [@pradel](https://github.com/pradel)! - Replace deprecated `/extended/v1/status` endpoint with `/extended`.

- [#45](https://github.com/pradel/stacksindex/pull/45) [`7a6c31a`](https://github.com/pradel/stacksindex/commit/7a6c31ac295b564a511fafe7944046a68c770fac) Thanks [@pradel](https://github.com/pradel)! - Extract block data from transaction batch responses in memory instead of calling the block API. This eliminates all block network requests during historical sync, drastically reducing total HTTP calls by 10% to 54.5% and preventing API rate-limit bottlenecks.

- [#44](https://github.com/pradel/stacksindex/pull/44) [`79956f1`](https://github.com/pradel/stacksindex/commit/79956f1cb969356e76fd3d2d1f37ac5331c1fe0c) Thanks [@pradel](https://github.com/pradel)! - Replace deprecated `/extended/v1/contract/{contract_id}` endpoint with `/extended/v3/smart-contracts/{contract_id}`.

## 0.0.4

### Patch Changes

- [#39](https://github.com/pradel/stacksindex/pull/39) [`bc79d17`](https://github.com/pradel/stacksindex/commit/bc79d17a977072c6812f606405dc872a8edcda3c) Thanks [@pradel](https://github.com/pradel)! - Fix "Cursor not found" error during initial historical sync by querying the transaction's true `microblock_sequence` from `GET /extended/v1/tx/{tx_id}` instead of hardcoding `0`.

## 0.0.3

### Patch Changes

- [#34](https://github.com/pradel/stacksindex/pull/34) [`0b4ed4a`](https://github.com/pradel/stacksindex/commit/0b4ed4aef96fff31d8a509ee6c0b68456110da7a) Thanks [@pradel](https://github.com/pradel)! - Fetch missing transactions with the new `GET /extended/v3/transactions/batch` endpoint (up to 20 per request) instead of one request each. Backfills finish faster with far fewer API calls (119 to 42 in e2e) and less rate-limit pressure. Requires Stacks API 9.2.0+.

- [#37](https://github.com/pradel/stacksindex/pull/37) [`74a605b`](https://github.com/pradel/stacksindex/commit/74a605b8078b1fdd17bb0ba93372a26e2b7ff226) Thanks [@pradel](https://github.com/pradel)! - Replace the `chainId` runtime option with `network`: pass `"mainnet"` (default), `"testnet"`, or a custom chain ID number. The Stacks API endpoint now defaults per network (`https://api.hiro.so`, `https://api.testnet.hiro.so`) and `api.baseUrl` overrides it.

- [#36](https://github.com/pradel/stacksindex/pull/36) [`fc8f778`](https://github.com/pradel/stacksindex/commit/fc8f778a0729525048b36e6bbdb3dc021d259ccc) Thanks [@pradel](https://github.com/pradel)! - Remove the `canonical` column from the `transactions` table and all related handling. The Hiro v3 API only returns canonical chain data and no longer exposes a `canonical` field, so storing it was dead weight. Existing databases migrate automatically via `ALTER TABLE "transactions" DROP COLUMN "canonical"`.

## 0.0.2

### Patch Changes

- [`085bf86`](https://github.com/pradel/stacksindex/commit/085bf863cb286cdb81842eaae20b31fca43b990b) Thanks [@pradel](https://github.com/pradel)! - Automate CI publishing process.

## 0.0.1

### Patch Changes

- [#27](https://github.com/pradel/stacksindex/pull/27) [`97b5d79`](https://github.com/pradel/stacksindex/commit/97b5d79bb0a7e8542892b5212a50fe6f90b55ba0) Thanks [@pradel](https://github.com/pradel)! - Initial v0.0.1 release of `stacksindex`, a simple and open-source historical indexer for the Stacks blockchain.

  ### Features
  - **Historical Backfill**: Cursor-based smart contract log indexing with automatic genesis cursor discovery
  - **Database Flexibility**: Support for embedded PGlite and PostgreSQL via Drizzle ORM
  - **Typed Read-Only Contract Calls**: Pinned time-travel state lookups with Clarity ABI support
  - **Clarity Value Codec**: Built-in decoding for Clarity values and hex strings (`decodeHex`, `cvToJSON`)
  - **Fault-Tolerant & Crash Recovery**: Checkpointing and resume from last indexed block height
  - **Multi-Network Support**: Configurable `chainId` and Stacks API endpoints
