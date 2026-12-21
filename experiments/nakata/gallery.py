"""Generate a local static review page. No web server or remote requests."""
import json
from pathlib import Path

out = Path('out')
variants = {key: json.loads((out / f'{key}.json').read_text())
            for key in ('bounded', 'direct', 'cascade')}
mask = Path('../../client/src/icons/mode/disguise.svg').read_text()
paths = mask.split('>', 1)[1].split('</svg>')[0]
template = Path('review.html').read_text()
(out / 'index.html').write_text(template.replace('/*RESULTS*/', json.dumps(variants))
                               .replace('<!--MASK-->', paths))
