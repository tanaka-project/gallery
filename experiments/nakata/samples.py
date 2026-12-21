"""Download the first 100 portraits from Huggan's public dataset viewer."""
import json
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from subprocess import check_output

def get(url):
    return check_output(['curl','-fsSL','--retry','2','--max-time','30',url])

def save(row):
    i = row['row_idx']
    url = row['row']['image']['src']
    assert url.startswith('https://datasets-server.huggingface.co/assets/huggan/anime-faces/')
    dest = Path(f'out/anime/{i:03}.jpg')
    if not dest.exists():
        dest.write_bytes(get(url))

if __name__ == '__main__':
    Path('out/anime').mkdir(parents=True, exist_ok=True)
    data = get('https://datasets-server.huggingface.co/first-rows?dataset=huggan%2Fanime-faces&config=default&split=train')
    with ThreadPoolExecutor(4) as pool:
        list(pool.map(save, json.loads(data)['rows'][:100]))
