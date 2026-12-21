#!/bin/sh
set -eu
uv venv --python 3.12
uv pip install numpy==2.5.5 pillow==13.0.0 onnxruntime==1.32.0
mkdir -p models
fetch() {
  curl -fsSL "https://huggingface.co/$2" -o "models/$1.onnx"
  echo "$3  models/$1.onnx" | shasum -a 256 -c -
}
fetch eyes RoBorg/anime-face-hrnetv2-onnx/resolve/ea96bf499bcf3a56e8a2531d83debd3cc7be68b0/anime-face_hrnetv2.onnx bfee98eefbff86838e58b753849766498e77a0abf47cb6a6619620e2ed4137fb
fetch face deepghs/anime_face_detection/resolve/784dc4c0bb692351ddcdbe6131a050b17d3025d5/face_detect_v1.1_n/model.onnx 5b9f7b350dc16bef6d43dcd84f8b7043dc9b96a87ced7c5d019cb23cd42f95e6
