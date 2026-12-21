"""One JPEG on stdin, one alignment result on stdout. No persistent state."""
import io
import json
import sys
from time import perf_counter

from PIL import Image
from vision import detect, load

avatar = Image.open(io.BytesIO(sys.stdin.buffer.read()), formats=['JPEG'])
if avatar.size != (256, 256):
    raise ValueError('Expected a 256px avatar')
avatar = avatar.convert('RGB')
face, eyes = load('face'), load('eyes')
start = perf_counter()
result = detect(face, eyes, avatar, bounded=True)
result['ms'] = round((perf_counter() - start) * 1000)
if result['reason']:
    result.pop('eyes', None)
print(json.dumps(result, allow_nan=False))
