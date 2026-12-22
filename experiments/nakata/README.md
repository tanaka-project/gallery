# Nakata

Vision, model manifests, CPU benchmarks and the anime landmark pilot live
in the separate Nakata repository. Keep it alongside the gallery checkout.
The pilot runs in Nakata's experiments/anime-landmarks directory.

## Local avatar preview

From the Nakata checkout, run `uv sync --locked` and
`uv run nakata models pull vision` with Python 3.14. Leave loopback port
8097 free. Run `./dev start` from Tanaka. The launcher manages the optional
worker with a fresh shared token. Check `./dev status` and
`.dev/nakata.log`. Without Nakata the normal avatar flow still works.

To test a separate worker, run the pilot first. Start Nakata on an unused
loopback port with a test NAKATA_TOKEN. In server/ run
`NAKATA_TEST_URL=http://127.0.0.1:8098 go test -count=1 -run TestNakata -v`
with the same token exported in the shell.

See [viewer notes](../../docs/technical/viewer.md#local-nakata-experiment)
for the Kitchen workflow. Production can opt in by setting NAKATA_URL to
the private service origin and NAKATA_TOKEN to its shared secret. Keep
NAKATA_DEV and TANAKA_NAKATA_PREVIEW unset in production. Do not expose
Nakata to browsers.

## Existing avatars

After migration, run `go run . nakata:backfill-avatars` from `server/` with
the target database and private worker configured. In a deployed container
use the Tanaka executable in place of `go run .`. The command only fills
missing geometry. Both successful fits and unsupported images are complete.
Use `--refresh` to reprocess all avatars after changing models. Worker errors
leave any existing result intact and the command exits nonzero. Repeat the
same command to retry. The next account read picks up changes.

For a separate local run while `./dev` is active, start a second worker
with `uv run nakata serve --port 8098` from Nakata. Set the same temporary
`NAKATA_TOKEN` in both shells and set `NAKATA_URL=http://127.0.0.1:8098`
for the Tanaka command. The dev launcher's token is private to its children.
