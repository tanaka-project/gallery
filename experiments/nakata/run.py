import csv
import json
import resource
import sys
from pathlib import Path
from time import perf_counter

import numpy as np
from PIL import Image, ImageOps

from vision import detect, load, locate


def cases():
    with open('anchors.csv') as file:
        labels = {int(i): np.array(xy, float).reshape(2, 2) / 64
                  for i, *xy in list(csv.reader(file))[1:]}
    for path in sorted(Path('out/anime').glob('*.jpg')):
        avatar = Image.open(path).convert('RGB').resize((256, 256))
        i = int(path.stem)
        truth = labels.get(i)
        yield 'Anime', path.stem, avatar, truth
        if truth is not None:
            # Off-centre portraits with known transformed eye positions.
            angle = 22 if i % 2 else -22
            c, s = np.cos(np.radians(angle)), np.sin(np.radians(angle))
            offset = np.array([24 if i % 3 else 72, 56])
            canvas = Image.new('RGB', (256, 256), '#303755')
            canvas.paste(avatar.resize((160, 160)), tuple(offset))
            target = ((truth * 160 + offset) / 256 - .5) @ [[c, -s], [s, c]] + .5
            yield 'Tilt', path.stem, canvas.rotate(angle, Image.Resampling.BICUBIC), target
            if i < 10:
                pair = Image.new('RGB', (256, 256), '#303755')
                pair.paste(avatar.resize((128,128)), (0,64))
                pair.paste(ImageOps.mirror(avatar).resize((128,128)), (128,64))
                yield 'Pair', path.stem, pair, None
    for path in sorted(Path('../../tools/demo-board/.cache/images').glob('*.jpg')):
        yield 'Met', path.stem, ImageOps.fit(Image.open(path).convert('RGB'), (256, 256)), None


def benchmark(mode):
    start = perf_counter()
    eyes = load('eyes')
    face = load('face') if mode in ('cascade', 'bounded') else None
    init = perf_counter() - start
    rows = []
    for group, key, avatar, truth in cases():
        name = group + key
        start = perf_counter()
        result = detect(face, eyes, avatar, mode == 'bounded') if face else locate(eyes, avatar)
        ms = (perf_counter() - start) * 1000
        if truth is not None:
            result['truth'] = truth.tolist()
            if not result['reason']:
                distances = np.linalg.norm(np.array(result['eyes']) - truth, axis=1)
                result['error'] = round(float(distances.max() * 36), 3)
        rows.append(dict(group=group, name=name, ms=round(ms, 2), **result))
        avatar.save(f'out/{name}.png')
    rss = resource.getrusage(resource.RUSAGE_SELF).ru_maxrss / (1024**2 if sys.platform == 'darwin' else 1024)
    print(mode, 'load ms', round(init*1000), 'peak MiB', round(rss))
    for group in sorted({r['group'] for r in rows}):
        part = [r for r in rows if r['group'] == group]
        errors = [r['error'] for r in part if 'error' in r]
        print(group, sum(not r['reason'] for r in part), '/', len(part),
              'ms p50/95', np.percentile([r['ms'] for r in part], [50,95]).round(2),
              'labelled', len(errors), 'max-eye px p50/max',
              np.percentile(errors,[50,100]).round(2) if errors else '-')
    Path(f'out/{mode}.json').write_text(json.dumps(rows, indent=2))


if __name__ == '__main__':
    benchmark(sys.argv[1])
