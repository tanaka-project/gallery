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

## Local shell comparison

With the client dependencies installed and Node 24, run
`node experiments/nakata/compare.mjs` from the repository root. Open
`experiments/nakata/out/Comparison.html` locally. It embeds private crops and
derived coordinates. Keep it in the ignored output directory.

Rigid rotates one shell under weak perspective. Flexible adds limited
bridge, cheek and temple adjustments. Lids fits the apertures in shell
coordinates and backs off if a previously visible lid sample is lost.
The console counts projected eyelid samples inside the corresponding
openings, out of 12. This measures geometric coverage only. Compare the
silhouette and eye visibility at 36px. Reference handles are optional
visual context. Only the corrected-points switch changes the inputs.
The phone example is excluded from counts. The extreme profile is separate
from the shape group. The Lids geometry and style functions are shared with Private session.

The same command builds `out/Styles.html` with the original Lids projection,
a styled version and 36px previews. Keep this file local too. The automatic
palette samples the JPEG just outside the rim in the browser. The hard shadow
is a projected silhouette clipped to approximate jaw landmarks, including
a shorter cast around the eye openings. Compare it with the flat shadow
using “Porovnat jen stín”. The sparkle plays on demand unless reduced motion
is enabled. This experiment uses no additional inference or server calls.
