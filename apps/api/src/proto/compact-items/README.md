# Prototype: the collection log in one row per player

Nothing uses this code. It holds the merge SQL and the measurements behind the design.

- `player-items.ts`: the table and one function per kind of write.
- `player-items.test.ts`: the rules, and 1,500 random writes against the current SQL (PGlite, Postgres 18).
- `seed.sql`, `formats.sql`, `sizes.sql`, `leaderboard.sql`, `dead-space.sh`, `bench.test.ts`, `read.test.ts`: measurements on a local Postgres. Load `seed.sql` first with `-v players=20000 -v ids=<comma separated collection log item ids>`.
- `overlap.sh`: overlapping writes of every kind while `copy-items.sh` runs, on a local Postgres.
