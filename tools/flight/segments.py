"""Repackage one approved H.264 master into 30-frame, independently playable MP4s."""
from pathlib import Path
import base64
import hashlib
import json
import subprocess
import tempfile

MEDIA = Path(__file__).resolve().parents[2] / 'flight/media'


def split(name):
    index = MEDIA / (name + '.json')
    meta = json.loads(index.read_bytes())
    offsets = meta['offsets']
    frames = meta['gop'] * 3
    if (meta['fps'], frames, len(offsets)) != (60, 30, 2551):
        raise ValueError('Unexpected timeline')
    master = MEDIA / (name + '.mp4')
    raw = master.read_bytes()
    if offsets[-1] != len(raw) or base64.b64decode(meta['avcC']) not in raw[:offsets[0]]:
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
            pos, end = offsets[i*frames], offsets[(i+1)*frames]
            head = len(data) - (end-pos)
            if head < 8 or data[head-4:head] != b'mdat' or data[head:] != raw[pos:end]:
                raise ValueError(f'Changed frame payload in {name} {i}')
            if base64.b64decode(meta['avcC']) not in data[:head]:
                raise ValueError(f'Changed decoder configuration in {name} {i}')
            digest = hashlib.sha256(data).hexdigest()[:16]
            clips.append([f'{name}-{i:03d}-{digest}.mp4', head])
        if len(clips) * frames != len(offsets) - 1:
            raise ValueError('Missing clips')
        for i, (filename, _) in enumerate(clips):
            payload = (Path(work) / f'{i:03d}.mp4').read_bytes()
            out = MEDIA / filename
            if not out.exists():
                out.write_bytes(payload)
            elif out.read_bytes() != payload:
                raise ValueError(f'Conflicting clip {filename}')
    meta.update(version=2, clips=clips)
    tmp = index.with_suffix('.json.tmp')
    tmp.write_bytes(json.dumps(meta, separators=(',', ':')).encode())
    tmp.replace(index)
    print(name, len(clips), 'verified clips, max bytes', max((MEDIA / f).stat().st_size for f, _ in clips))


if __name__ == '__main__':
    for rendition in ('wide', 'tall'):
        split(rendition)
