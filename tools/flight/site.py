"""Build the public MineCGS Pages tree from explicit, verified runtime assets."""
import argparse
import base64
import hashlib
import json
from pathlib import Path
import re
import shutil

ROOT = Path(__file__).resolve().parents[2]
FLIGHT = ROOT / 'flight'
ATLAS = ROOT / 'atlas'
EDITION = ATLAS / 'edition'
SITE = """gallery.html gallery.css gallery.js route.js live.js index.html install.html start.js ui.js guide.js components.js copy.js
i18n.js install-copy.js records.js facade.js roof.js positions.js player.js
decoder.js arrival.js sound.js flight.js base.css journey.css guide.css apple-touch-icon.png
favicon.png minecgs-modpack.mrpack""".split()
FONTS = """bodoni.woff2 jinshu-light.woff2 jinshu-regular.woff2 source-serif4-latin.woff2
Chill-JinshuSong-OFL.txt OFL-Bodoni-Moda.txt Source-Serif-4-OFL.txt""".split()
PICTURES = """gate gate-tall court clock school gallery gallery-10 gallery-68 west west-tall
senior track aerial evenfall night lights return plan""".split()
PICTURES += [f'plate-{i:02d}{suffix}' for i in range(1, 17) for suffix in ('', '-sm')]
THUMBNAILS = "gate court portico clock gallery west senior track aerial doorway".split()
CLIENT = """index.html app.js atlas.css gpu.js displays.js decode.js unpack.js timing.js materials.js
terrain.wgsl camera.js plan.html plan.js seus-sky.webp""".split()


def check(ok, message):
    if not ok:
        raise ValueError(message)


def digest(data):
    return hashlib.sha256(data).hexdigest()


def media(name):
    index = FLIGHT / 'media' / (name + '.json')
    meta = json.loads(index.read_bytes())
    offsets = meta['offsets']
    av1 = name.endswith('-av')
    span = meta.get('span', 30)
    check(span == (60 if av1 else 30), 'Invalid clip length')
    expected = (3, 60, 60, 2551, 43) if av1 else (2, 60, 10, 2551, 85)
    check((meta['version'], meta['fps'], meta['gop'], len(offsets), len(meta['clips']))
          == expected, 'Invalid film index')
    check(all(a < b for a, b in zip(offsets, offsets[1:])), 'Invalid frame positions')
    header = base64.b64decode(meta['header'], validate=True)
    check(len(header) == offsets[0] and header[4:8] == b'ftyp' and header[-4:] == b'mdat'
          and int.from_bytes(header[-8:-4], 'big') == offsets[-1]-offsets[0]+8, 'Invalid MP4 header')
    movie = hashlib.sha256(header)
    yield index
    for i, (filename, head) in enumerate(meta['clips']):
        check(re.fullmatch(fr'{name}-{i:03d}-[0-9a-f]{{16}}\.mp4', filename), filename)
        file = index.parent / filename
        data = file.read_bytes()
        check(digest(data)[:16] == filename[-20:-4], 'Changed film clip ' + filename)
        check(data[4:8] == b'ftyp' and data[head-4:head] == b'mdat' and
              len(data) == head + offsets[min((i+1)*span, 2550)] - offsets[i*span], filename)
        movie.update(data[head:])
        yield file
    check(movie.hexdigest() == meta['sha256'], 'MP4 reconstruction failed for ' + name)


def atlas_files(manifest, folder):
    check(manifest['format'] == 4 and len(manifest['tiles']) == 240 and
          re.fullmatch('[0-9a-f]{20}', manifest['version']), 'Invalid Atlas edition')
    files = {manifest[k] for k in ('base', 'texture', 'light', 'patterns')}
    if 'vanilla' in manifest:
        check(re.fullmatch(r'[0-9a-f]{24}\.png', manifest['vanilla']), 'Invalid vanilla surface')
        files.add(manifest['vanilla'])
    if 'opening' in manifest:
        preview = manifest['opening']
        ids = preview['ids']
        check(ids == sorted(set(ids)) and ids and all(0 <= i < 240 for i in ids), 'Invalid opening tiles')
        check(re.fullmatch(r'[0-9a-f]{24}\.webp', preview['texture']) and
              re.fullmatch(r'[0-9a-f]{24}\.pack', preview['base']), 'Invalid opening files')
        files.update((preview['texture'], preview['base']))
    files.update(manifest['pages'].values())
    files.update(t[i] for t in manifest['tiles'] for i in (7, 10))
    for filename in sorted(files):
        check(re.fullmatch(r'[0-9a-f]{24}\.(mq|pack|png|sun|mat|uv|webp)', filename), filename)
        file = folder / filename
        check(not file.is_symlink() and file.is_file() and
              digest(file.read_bytes())[:24] == filename[:24], 'Bad Atlas payload ' + filename)
        yield file


def export(source, date):
    # Export only the immutable material, lighting and geometry referenced by
    # this revision. Never copy the working directory, cache or ready signal.
    check(re.fullmatch(r'\d{4}\.\d{2}\.\d{2}', date), 'Use YYYY.MM.DD')
    raw = (source / 'atlas.json').read_bytes()
    source_index = json.loads(raw)
    check((source / 'revision.txt').read_text().strip() == source_index['version'], 'Not published')
    keys = 'format version patterns samples slots pages unlit origin size texture light base tiles'.split()
    index = {k: source_index[k] for k in keys}
    if source_index.get('plains') is True:
        index['plains'] = True
    if 'vanilla' in source_index:
        index['vanilla'] = source_index['vanilla']
    index['edition'] = date
    check(not index['unlit'], 'Incomplete bake')
    EDITION.mkdir(exist_ok=True)
    for file in atlas_files(index, source):
        dest = EDITION / file.name
        if not dest.exists():
            shutil.copyfile(file, dest)
    check(raw == (source / 'atlas.json').read_bytes(), 'Revision changed while exporting')
    check(list(atlas_files(index, EDITION)), 'Empty export')
    (EDITION / 'atlas.json').write_bytes(json.dumps(index, separators=(',', ':')).encode())
    print('Packaged Atlas', date, index['version'])
    print('Run node tools/flight/opening.cjs with sharp installed to generate the fast opening.')


def sources():
    for name in ('CNAME', '.nojekyll', 'favicon.ico'):
        yield name, ROOT / name
    for name in SITE:
        yield name, FLIGHT / name
    for file in FONTS:
        yield 'fonts/' + file, FLIGHT / 'fonts' / file
    for pic in PICTURES + ['thumb-' + n for n in THUMBNAILS]:
        name = 'media/' + pic + '.webp'
        file = FLIGHT / name
        if pic in ('school', 'gallery-10', 'gallery-68'):
            img = file.read_bytes()
            check(img[8:12] == b'WEBP' and b'EXIF' not in img and b'XMP ' not in img, name)
        yield name, file
    for variant in ('wide', 'tall', 'wide-av', 'tall-av'):
        for file in media(variant):
            yield 'media/' + file.name, file
    for name in CLIENT:
        yield 'atlas/' + name, ATLAS / name
    manifest = EDITION / 'atlas.json'
    index = json.loads(manifest.read_bytes())
    check(re.fullmatch(r'\d{4}\.\d{2}\.\d{2}', index['edition']), 'Unnamed edition')
    check('snapshots' not in index and not index['unlit'], 'Not a public Atlas export')
    for file in atlas_files(index, EDITION):
        yield 'atlas/data/' + file.name, file
    yield 'atlas/data/atlas.json', manifest


def build(out):
    check(not out.exists() or not any(out.iterdir()), 'Select an empty output directory')
    count = total = 0
    for name, file in sources():
        check(file.resolve(strict=True) == file and file.is_file(), name)
        data = file.read_bytes()
        check(len(data) <= 10 * 1024**2 and not data.startswith(b'version https://git-lfs'), name)
        if file.suffix in {'.html', '.css', '.js', '.wgsl'}:
            text = data.decode('utf8').replace('\r\n', '\n')
            check(not re.search(r'\w:[/\\](?:Users|新建文件夹)|\.workbuddy/|\.minecraft/|\.codex-remote-attachments/', text), name)
            if name == 'atlas/app.js':
                text = text.replace("const test=params.has('bench');", "const test=false;")
                text = text.replace("const {attach}=await import('./bench.js');", "const attach=()=>{};")
                check('bench.js' not in text, 'Unexpected benchmark import')
            data = text.encode('utf8')
        dest = out / name
        dest.parent.mkdir(parents=True, exist_ok=True)
        dest.write_bytes(data)
        total += len(data)
        count += 1
    check((out / 'CNAME').read_text().strip() == 'minecgs.com', 'Domain changed')
    check((out / 'minecgs-modpack.mrpack').read_bytes() == (ROOT / 'minecgs-modpack.mrpack').read_bytes(), 'Unexpected modpack')
    print('Published tree:', count, 'files,', total, 'bytes')


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    mode = parser.add_mutually_exclusive_group(required=True)
    mode.add_argument('--out', type=Path)
    mode.add_argument('--list', action='store_true')
    mode.add_argument('--export-atlas', nargs=2, metavar=('DATA', 'YYYY.MM.DD'))
    args = parser.parse_args()
    if args.export_atlas:
        export(Path(args.export_atlas[0]), args.export_atlas[1])
    elif args.list:
        for _, src in sources():
            print(src.relative_to(ROOT).as_posix())
    else:
        build(args.out)
