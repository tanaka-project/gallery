# Nakata Vision · avatar alignment

Local CPU experiment only. No account data, app dependency, database or API.
Run from this directory on macOS with uv and curl. Setup and sample collection
need network access. The rest runs offline.

```sh
sh setup.sh
.venv/bin/python samples.py
for variant in direct cascade bounded; do
  .venv/bin/python run.py "$variant" || break
done
.venv/bin/python compare.py
.venv/bin/python gallery.py
open out/index.html
```

The generated page needs the adjacent PNG files. Hold a portrait to hide the
overlay. Compare the experimental cutouts, fitted Tanaka artwork, fixed -9°
placement and eye centres at full size or 36 px. Rejected fits use the fixed
artwork. JSON files include diagnostic estimates even for rejected eye fits.
Only use coordinates when reason is null. Left is the viewer's left.

## Inputs

- First 100 [Huggan anime faces](https://huggingface.co/datasets/huggan/anime-faces)
  train thumbnails (64 px upsampled to 256). Approximate hand-picked eye centres
  in anchors.csv for the first 20, in source pixels. The dataset viewer is live,
  so recheck row order before reusing labels on a fresh download.
- Synthetic ±22° off-centre versions of those 20 and ten mirrored pairs.
- Optional 40 centred crops from the local Met demo board cache. Out-of-domain
  controls only. Neither pairs nor rotated copies are independent portraits.
- [Anime face detector v1.1 n](https://huggingface.co/deepghs/anime_face_detection)
  and [HRNetV2 ONNX](https://huggingface.co/RoBorg/anime-face-hrnetv2-onnx).
  Setup pins revisions and checks hashes. Keep weights and samples local.
  Distribution rights have not been reviewed.

## Pilot on Apple Silicon

Two CPU threads, separate Python processes, one run. Median anime time starts
with decoded 256px RGB and excludes session startup, image I/O and reporting.
RSS is the whole benchmark process including PNG generation.

| Method | Anime accepted | Tilt | Pairs | Met | Median | Peak RSS |
| --- | --- | --- | --- | --- | --- | --- |
| HRNet alone | 99/100 | 7/20 | 4/10 | 0/40 | 79 ms | 156 MiB |
| Face then 1.25× square with black padding | 94/100 | 17/20 | 0/10 | 0/40 | 91 ms | 166 MiB |
| Same square constrained to avatar | 99/100 | 18/20 | 0/10 | 0/40 | 91 ms | 168 MiB |

Acceptance is a heuristic, not accuracy. Require one face after duplicate
suppression, both six-point eye averages above threshold and plausible geometry.
The bounded variant uses about 49 MiB of weights and took 94 ms at p95 on
portraits. For each labelled image compare the worse eye at 36 px, including
fallbacks. Median error on the 20 originals went from 3.93 px fixed to 1.10 px
bounded. On the transformed set it went from 5.70 to 0.77 px, worst case 5.68 px.
Labels are approximate and the pipeline was tuned on this sample.

Prefer bounded detection in an optional worker if this progresses. First test
independent real crops including profiles, bangs, glasses, logos and close-ups,
and measure cold CLI startup vs a resident worker on the deployment CPU.

## Local avatar preview

The scripts above preserve the standalone pilot. The live preview now runs
from a separate sibling checkout at `../nakata` relative to the Tanaka root.
Run `sh setup.sh` in that checkout once, then `./dev start` from Tanaka.
The launcher starts the optional service on loopback port 8097. Keep that
port free. The local service owns its models, diagnostics and Python environment.
The old preview.py is a standalone CLI reference only.

After building the gallery, run the opt-in integration check from server/
with both services up:

```sh
TANAKA_NAKATA_PREVIEW=1 go test -count=1 -v -run '^TestNakataPreview$'
```

See [the viewer notes](../../docs/technical/viewer.md#local-nakata-experiment)
for the diagnostic workflow.
