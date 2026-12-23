"""List, hash and verify external resources and pre-built assets, offline."""
from pathlib import Path
from io import BytesIO
from hashlib import sha256
from zipfile import ZipFile, is_zipfile
import argparse
import base64
import gzip
import json
import re

root = Path(__file__).resolve().parents[1]
docs = root / 'docs'
licenses = docs / 'licenses'
manifest = licenses / 'Components.json'
package = 'https://registry.npmjs.org/@mediapipe/tasks-vision/-/tasks-vision-0.10.35.tgz'
base = 'https://storage.googleapis.com/mediapipe-models/'
assets = {
    'mp': ('vision_bundle.mjs', package),
    'loader': ('vision_wasm_internal.js', package),
    'wasm': ('vision_wasm_internal.wasm', package),
    'hand': ('hand_landmarker.task', base + 'hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task'),
    'pose': ('pose_landmarker_lite.task', base + 'pose_landmarker/pose_landmarker_lite/float16/1/pose_landmarker_lite.task'),
    'face': ('face_landmarker.task', base + 'face_landmarker/face_landmarker/float16/1/face_landmarker.task'),
    'object': ('efficientdet_lite0.tflite', base + 'object_detector/efficientdet_lite0/int8/1/efficientdet_lite0.tflite'),
}

def record(data):
    return {'bytes': len(data), 'sha256': sha256(data).hexdigest()}

def parts(data):
    if not is_zipfile(BytesIO(data)):
        return []
    with ZipFile(BytesIO(data)) as archive:
        result = []
        for name in archive.namelist():
            part = archive.read(name)
            result.append(dict(name=name, **record(part), members=parts(part)))
        return result

def inventory():
    sources = (licenses / 'SOURCES.txt').read_text(encoding='utf-8')
    data = []
    for key, (name, url) in assets.items():
        path = 'docs/models/' + key + '.js'
        wrapper = (root / path).read_text(encoding='utf-8')
        raw = gzip.decompress(base64.b64decode(wrapper.split('textContent="')[1].split('"')[0], validate=True))
        if record(raw)['sha256'] + '  ' + name not in sources:
            raise ValueError('Original SHA-256 mismatch for ' + name)
        data.append(dict(name=name, source=url, path=path, license='Apache-2.0',
                         version='0.10.35' if url == package else '1',
                         **record(raw), members=parts(raw)))
    font_files = re.findall('base64,([A-Za-z0-9+/=]+)', (root/'src/resources.html.in').read_text(encoding='utf-8'))
    if len(font_files) != 2:
        raise ValueError('Expected two embedded fonts')
    for encoded, (name, version) in zip(font_files, [('Manrope variable','4.505'), ('IBM Plex Mono Medium','2.3')]):
        data.append(dict(name=name, version=version, license='OFL-1.1', path='src/resources.html.in',
                         **record(base64.b64decode(encoded, validate=True))))
    for path in sorted((root / 'tools/fonts').glob('*.ttf')):
        data.append(dict(name=path.name, version='4.505' if 'Manrope' in path.name else '3.201',
                         license='OFL-1.1', path=path.relative_to(root).as_posix(), **record(path.read_bytes())))
    if len(data) != 12:
        raise ValueError('Missing PDF fonts')
    for name in ['samples/ColorBlock.webm','forecast.svg','Preview.png','Demo-Guide.pdf']:
        data.append(dict(name=name, path='docs/'+name, license='See LICENSE and separate third-party rights',
                         **record((docs/name).read_bytes())))
    notices = (licenses/'Third-Party-Notices.txt').read_text(encoding='utf-8')
    headings = [x.strip().splitlines()[0] for x in re.split('^=================$', notices, flags=re.M) if x.strip()]
    return dict(project='Motion Ahead', version='2.3.0', hash_scope='Decoded payloads and named files. No changes to the upstream model weights.',
                resources=data, supplemental_notice_source='MediaPipe Tasks Vision 1.5.0, separate distribution. Headings are not verified dependencies.',
                supplemental_notice_headings=headings)

if __name__ == '__main__':
    args = argparse.ArgumentParser(description=__doc__)
    args.add_argument('--write',action='store_true',help='Refresh inventory after reviewing provenance and changes')
    values = inventory()
    if args.parse_args().write:
        manifest.write_bytes((json.dumps(values, indent=2, ensure_ascii=False)+'\n').encode())
    if values != json.loads(manifest.read_text(encoding='utf-8')):
        raise ValueError('Component inventory changed. Review before publishing.')
    print('Verified', len(values['resources']), 'assets and',len(values['supplemental_notice_headings']), 'supplemental notice headings.')
