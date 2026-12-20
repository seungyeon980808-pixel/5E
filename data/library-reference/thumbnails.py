"""기존 기출 탐색기 카드 및 표지를 SHA 대조 후 연결한다."""
from pathlib import Path
import json,sys,gzip,hashlib
base,site,output=map(Path,sys.argv[1:4])
data=json.loads((base/'data/preview-assets.json').read_text())
files=json.load(gzip.open(site/'kice/index.json.gz'))
output.mkdir(parents=True,exist_ok=True)
def attach(item,sha,name):
    origin=base/item['path']
    if item['sourceHash']!=sha or not origin.resolve().is_relative_to((base/'previews').resolve()) or origin.stat().st_size!=item['bytes']: raise ValueError(origin)
    dest=output/(name+'.webp')
    if not dest.exists(): dest.symlink_to(origin.absolute())
    if dest.resolve()!=origin.resolve(): raise ValueError(dest)
for f in files:
    attach(data['files'][f['name']],f['sha'],f['sha'])
    for row in f['rows']: attach(data['questions'][row[0]],f['sha'],row[0])
print(len(list(output.glob('*.webp'))))
