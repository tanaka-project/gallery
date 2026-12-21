"""Worst eye per 36px avatar. Rejected fits use the existing placement."""
import json
from pathlib import Path
import numpy as np

a = np.radians(-9)
rotation = [[np.cos(a), np.sin(a)], [-np.sin(a), np.cos(a)]]
fixed = (np.array([[7.5, 12.25], [16.5, 12.25]]) - 12) @ rotation / 24 + .5
rows = json.loads(Path('out/bounded.json').read_text())
for group in ['Anime', 'Tilt']:
    labelled = [r for r in rows if r['group'] == group and 'truth' in r]
    for fitted in [False, True]:
        distances = []
        for row in labelled:
            points = row['eyes'] if fitted and not row['reason'] else fixed
            delta = np.asarray(row['truth']) - points
            distances.append(np.linalg.norm(delta, axis=1).max() * 36)
        print(group, 'fit' if fitted else 'fixed', len(distances),
              'p50/p90/max px', np.percentile(distances, [50, 90, 100]).round(2))
