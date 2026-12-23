---
"stacksindex": patch
---

Upgrade `drizzle-orm` to 1.0.0-rc.6. The peer range is now `^1.0.0-rc.6`, so upgrade `drizzle-orm` and `drizzle-kit` in your application too, and run `drizzle-kit up` if `drizzle-kit generate` reports outdated snapshots.

Drizzle now throws when it reads a non-null value from a column type that its Effect drivers cannot decode correctly. Check your own tables for these types:

- PGlite: `timestamp` without time zone, and `timestamp` with time zone in `string` mode.
- Postgres: `timestamp` with time zone in `string` mode, `geometry(point)`, `vector`, `halfvec`, `sparsevec`, `macaddr`, `macaddr8` and enum arrays.

Raw `db.execute` results now follow the driver's configuration.
