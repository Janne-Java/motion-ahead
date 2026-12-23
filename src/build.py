"""Rebuild Motion Ahead from this checkout, using Python 3.10+ and no network."""
from pathlib import Path
import argparse, base64, gzip, re
src=Path(__file__).resolve().parent
repo=src.parent
site=repo/'docs'
def read(name):return (src/name).read_text(encoding='utf-8')
def bundle(m):
    key=m[1]
    name='exercise' if key=='exercise-data' else key.split('-')[1]
    wrapper=(site/'models'/(name+'.js')).read_text(encoding='utf-8')
    match=re.fullmatch(r'document\.getElementById\("'+key+r'"\)\.textContent="([A-Za-z0-9+/=]+)";\s*',wrapper)
    if not match:raise ValueError('Malformed resource '+name)
    blob=base64.b64decode(match[1],validate=True)
    if name=='exercise':
        if blob!=(site/'samples/ColorBlock.webm').read_bytes():raise ValueError('Video mismatch')
    elif not gzip.decompress(blob):raise ValueError('Empty resource '+name)
    return m[0].replace('></script>','>'+match[1]+'</script>')
def build(offline):
    data=read('resources.html.in')
    embedded,n=re.subn(r'<script id="([^"]+)" type="application/octet-stream"></script>',bundle,data)
    if n!=8:raise ValueError('Missing resources')
    page=read('page.html.in').replace('/*STYLE*/',read('style.css'))
    code='\n'.join(read(name+'.js') for name in ['resources','motion','engine','objects','activities','vision','render','media','guide','app','start'])
    if offline:
        dest=repo/'dist/MotionAhead.html'
        data=embedded
        dest.parent.mkdir(exist_ok=True)
    else:
        page=page.replace("script-src 'unsafe-inline'", "script-src 'self' 'unsafe-inline'")
        dest=site/'app.html'
    dest.write_bytes(page.replace('/*CODE*/',code).replace('<!--ASSETS-->',data).encode('utf-8'))
    print(dest.relative_to(repo),dest.stat().st_size,'bytes')
if __name__=='__main__':
    args=argparse.ArgumentParser(description=__doc__)
    args.add_argument('--offline',action='store_true',help='Create dist/MotionAhead.html with all resources embedded')
    build(args.parse_args().offline)
