import os
import shutil
import subprocess
import struct
import sys
import zipfile
from pathlib import Path
from icon import install_icon

here = Path(__file__).resolve().parent
root = here.parent
output = root / 'outputs'
output.mkdir(exist_ok=True)
archive = here / 'payload.zip'
target = output / 'BI-Suc-khoe-sieu-thi.exe'
staged = output / 'BI-Suc-khoe-sieu-thi-Desktop-History.exe'


def reuse_payload():
    data = target.read_bytes()
    end = data.rfind(b'PK\x05\x06')
    size, offset = struct.unpack_from('<II', data, end + 12)
    archive.write_bytes(data[end - size - offset:end + 22])


try:
    if '--reuse' in sys.argv:
        reuse_payload()
    with zipfile.ZipFile(archive, 'a' if '--reuse' in sys.argv else 'w', zipfile.ZIP_DEFLATED, compresslevel=3) as payload:
        if '--reuse' in sys.argv:
            for file in [root / 'server.js', *(root / 'public').glob('*'), *(root / 'src').glob('*.js')]:
                relative = file.relative_to(root).as_posix()
                previous = payload.NameToInfo.pop(relative, None)
                if previous:
                    payload.filelist.remove(previous)
                payload.write(file, relative)
            sdk = 'node_modules/@supabase/supabase-js/dist/umd/supabase.js'
            payload.write(root / sdk, sdk)
        if '--reuse' not in sys.argv:
            populate = True
        else:
            populate = False
        if populate:
            payload.write(shutil.which('node'), 'node.exe')
        for name in (('server.js', 'public', 'src', 'ocr-data', 'node_modules') if populate else ()):
            entry = root / name
            files = entry.rglob('*') if entry.is_dir() else [entry]
            for file in files:
                relative = file.relative_to(root)
                if not file.is_file() or file.suffix == '.traineddata':
                    continue
                if relative.parts[0] == 'node_modules' and (
                    relative.parts[1] in ('@tesseract.js-data', '.bin') or
                    any(part.startswith('.sharp-') for part in relative.parts)
                ):
                    continue
                payload.write(file, relative.as_posix())
        config = root / 'bi-cloud.local.json'
        if config.is_file():
            payload.write(config, config.name)
    env = {**os.environ, 'GOOS': 'windows', 'GOARCH': 'amd64', 'CGO_ENABLED': '0',
           'GOCACHE': str(here / '.go-cache'), 'GOMODCACHE': str(here / '.go-mod')}
    subprocess.run(['go', 'build', '-ldflags=-s -w -H=windowsgui', '-o',
                    str(staged), 'main.go'],
                   cwd=here, env=env, check=True)
    install_icon(staged)
finally:
    archive.unlink(missing_ok=True)
