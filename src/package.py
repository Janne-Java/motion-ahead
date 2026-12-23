"""Rebuild both editions. Package the full, allowlisted source and standalone app."""
from pathlib import Path
import hashlib
import json
import sys
import zipfile
sys.dont_write_bytecode = True
from build import build, repo, site, src
from inventory import inventory, manifest

VERSION = '2.3.0'

def local_links(data):
    return data.replace(b'href="app.html', b'href="MotionAhead.html')

def package():
    if inventory() != json.loads(manifest.read_text(encoding='utf-8')):
        raise ValueError('Inventory mismatch. Check src/inventory.py and review the resources.')
    if (repo/'LICENSE').read_bytes() != (site/'licenses/Motion-Ahead.txt').read_bytes():
        raise ValueError('Check that the public and archived license texts match.')
    build(False)
    build(True)
    dist = repo/'dist'
    files = {'MotionAhead.html': (dist/'MotionAhead.html').read_bytes(),
             'START-HERE.html': local_links((src/'START-HERE.html.in').read_bytes()),
             'LICENSE': (repo/'LICENSE').read_bytes()}
    for name in ['Demo-Guide.pdf','Project.html','User-Test.html','Validation.html','samples/ColorBlock.webm']:
        data = (site/name).read_bytes()
        files[name] = local_links(data) if name.endswith('.html') else data
    for name in (repo/'DISTRIBUTION.txt').read_text(encoding='utf-8').splitlines():
        p = repo/name
        if not name or Path(name).as_posix() != name or not p.resolve().is_relative_to(repo) or p.is_symlink() or set(Path(name).parts) & {'..','.git','dist','__pycache__','node_modules'}:
            raise ValueError('Unexpected path '+name)
        if 'Source/'+name in files:
            raise ValueError('Duplicate path '+name)
        data = p.read_bytes()
        files['Source/'+name] = data
        if name.startswith('docs/licenses/'):
            files[name[5:]] = data
    files['COMMERCIAL.md'] = (repo/'COMMERCIAL.md').read_bytes().replace(b'](COMPONENTS.md)',b'](Source/COMPONENTS.md)')
    files['SHA256SUMS.txt'] = ''.join(hashlib.sha256(files[n]).hexdigest()+'  '+n+'\n' for n in sorted(files)).encode()
    stem = 'MotionAhead_'+VERSION
    dest = dist/(stem+'.zip')
    with zipfile.ZipFile(dest, 'w') as archive:
        for name in sorted(files):
            header = zipfile.ZipInfo(stem+'/'+name,(2026,12,22,0,0,0))
            header.create_system = 3
            header.external_attr = 0o100644 << 16
            archive.writestr(header,files[name],compress_type=zipfile.ZIP_DEFLATED,compresslevel=8)
    with zipfile.ZipFile(dest) as archive:
        if archive.testzip() is not None:
            raise ValueError('Damaged archive')
        print(dest.relative_to(repo),len(archive.namelist()),'files',dest.stat().st_size,'bytes')
    print(hashlib.sha256(dest.read_bytes()).hexdigest(),dest.name)

if __name__ == '__main__':
    package()
