"""Package the approved H.264 masters or --av1 DIR containing {wide,tall}-av.mp4."""
from pathlib import Path
import argparse
import base64
import hashlib
import json
import subprocess
import tempfile

MEDIA = Path(__file__).resolve().parents[2] / 'flight/media'


def av1_index(master, raw):
    # SVT-AV1, 8-bit main profile, fixed 60-frame closed GOP, no overlays.
    probe = json.loads(subprocess.check_output([
        'ffprobe', '-v', 'error', '-select_streams', 'v:0', '-show_entries',
        'stream=codec_name,width,height:packet=pos,size,pts_time,flags', '-of', 'json', str(master)]))
    stream, packets = probe['streams'][0], probe['packets']
    if stream['codec_name'] != 'av1' or len(packets) != 2550:
        raise ValueError('Invalid AV1 master')
    offsets = [int(packets[0]['pos'])]
    for n, p in enumerate(packets):
        if (int(p['pos']) != offsets[-1] or abs(float(p['pts_time'])*60-n) > .001
                or ('K' in p['flags']) != (n % 60 == 0)):
            raise ValueError(f'Unexpected AV1 sample {n}')
        if n % 60 == 0 and raw[offsets[-1]] != 0x0a:
            raise ValueError('Each keyframe must carry its AV1 sequence header')
        offsets.append(offsets[-1] + int(p['size']))
    config = raw.index(b'av1C', 0, offsets[0]) + 4
    if raw[config] != 0x81 or raw[config+1] >= 32 or raw[config+2] != 0x0c:
        raise ValueError('Expected 8-bit AV1 Main 4:2:0')
    return dict(fps=60, span=60, gop=60, codec=f'av01.0.{raw[config+1]:02}M.08',
                width=stream['width'], height=stream['height'], offsets=offsets)


def split(name, av1=None):
    if av1:
        name += '-av'
    index = MEDIA / (name + '.json')
    master = (av1 or MEDIA) / (name + '.mp4')
    raw = master.read_bytes()
    meta = av1_index(master, raw) if av1 else json.loads(index.read_bytes())
    offsets = meta['offsets']
    frames = meta.get('span', meta['gop'] * 3)
    if (meta['fps'], frames, len(offsets)) != (60, 60 if av1 else 30, 2551):
        raise ValueError('Unexpected timeline')
    config = b'av1C' if av1 else base64.b64decode(meta['avcC'])
    if offsets[-1] != len(raw) or config not in raw[:offsets[0]]:
        raise ValueError('The index and the master do not match')
    clips = []
    with tempfile.TemporaryDirectory() as work:
        pattern = str(Path(work) / '%03d.mp4')
        subprocess.run(['ffmpeg', '-nostdin', '-loglevel', 'error', '-i', str(master),
                        '-map', '0:v:0', '-an', '-map_metadata', '-1', '-c:v', 'copy',
                        '-f', 'segment', '-segment_time', str(frames / meta['fps']),
                        '-reset_timestamps', '1', '-segment_format_options', 'movflags=+faststart',
                        pattern], check=True)
        for i, file in enumerate(sorted(Path(work).glob('*.mp4'))):
            data = file.read_bytes()
            pos, end = offsets[i*frames], offsets[min((i+1)*frames, len(offsets)-1)]
            head = len(data) - (end-pos)
            if head < 8 or data[head-4:head] != b'mdat' or data[head:] != raw[pos:end]:
                raise ValueError(f'Changed frame payload in {name} {i}')
            if config not in data[:head]:
                raise ValueError(f'Changed decoder configuration in {name} {i}')
            digest = hashlib.sha256(data).hexdigest()[:16]
            clips.append([f'{name}-{i:03d}-{digest}.mp4', head])
        if len(clips) != (len(offsets) - 2) // frames + 1:
            raise ValueError('Missing clips')
        for i, (filename, _) in enumerate(clips):
            payload = (Path(work) / f'{i:03d}.mp4').read_bytes()
            out = MEDIA / filename
            if not out.exists():
                out.write_bytes(payload)
            elif out.read_bytes() != payload:
                raise ValueError(f'Conflicting clip {filename}')
    # Restore one seekable MP4 in the browser without a second download.
    meta.update(version=3 if av1 else 2, clips=clips,
                header=base64.b64encode(raw[:offsets[0]]).decode(),
                sha256=hashlib.sha256(raw).hexdigest())
    tmp = index.with_suffix('.json.tmp')
    tmp.write_bytes(json.dumps(meta, separators=(',', ':')).encode())
    tmp.replace(index)
    print(name, len(clips), 'verified clips, max bytes', max((MEDIA / f).stat().st_size for f, _ in clips))


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--av1', type=Path)
    args = parser.parse_args()
    for rendition in ('wide', 'tall'):
        split(rendition, args.av1)
