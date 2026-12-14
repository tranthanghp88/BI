import os
import argparse
import shutil
import subprocess
import struct
import zipfile
from pathlib import Path
from icon import install_icon

here = Path(__file__).resolve().parent
root = here.parent
output = root / 'outputs'
output.mkdir(exist_ok=True)
archive = here / 'payload.zip'
bundles = {name: here / f'{name}.zip' for name in ('engine', 'dependencies', 'app')}
target = output / 'BI-Suc-khoe-sieu-thi.exe'
parser = argparse.ArgumentParser()
parser.add_argument('--reuse', action='store_true')
parser.add_argument('--name', default='BI-Suc-khoe-sieu-thi-Desktop-History.exe',
                    choices=['BI-Suc-khoe-sieu-thi-Desktop-History.exe', 'BI-Suc-khoe-sieu-thi-Desktop-KPI.exe',
                             'BI-Suc-khoe-sieu-thi-Desktop-DanhSach.exe'])
args = parser.parse_args()
staged = output / args.name


def reuse_payload():
    data = target.read_bytes()
    end = data.rfind(b'PK\x05\x06')
    size, offset = struct.unpack_from('<II', data, end + 12)
    archive.write_bytes(data[end - size - offset:end + 22])


def split_payload():
    with zipfile.ZipFile(archive) as source, \
            zipfile.ZipFile(bundles['engine'], 'w', zipfile.ZIP_DEFLATED, compresslevel=3) as engine, \
            zipfile.ZipFile(bundles['dependencies'], 'w', zipfile.ZIP_DEFLATED, compresslevel=3) as dependencies, \
            zipfile.ZipFile(bundles['app'], 'w', zipfile.ZIP_DEFLATED, compresslevel=3) as app:
        sdk = 'node_modules/@supabase/supabase-js/dist/umd/supabase.js'
        for entry in source.infolist():
            filename = entry.filename
            if filename == sdk:
                app.writestr('public/supabase.js', source.read(entry))
            elif filename == 'node.exe':
                engine.writestr(entry, source.read(entry))
            elif filename.startswith(('node_modules/', 'ocr-data/')):
                dependencies.writestr(entry, source.read(entry))
            else:
                app.writestr(entry, source.read(entry))


try:
    if args.reuse:
        reuse_payload()
    with zipfile.ZipFile(archive, 'a' if args.reuse else 'w', zipfile.ZIP_DEFLATED, compresslevel=3) as payload:
        if args.reuse:
            for file in [root / 'server.js', *(root / 'public').glob('*'), *(root / 'src').glob('*.js')]:
                relative = file.relative_to(root).as_posix()
                previous = payload.NameToInfo.pop(relative, None)
                if previous:
                    payload.filelist.remove(previous)
                payload.write(file, relative)
            sdk = 'node_modules/@supabase/supabase-js/dist/umd/supabase.js'
            payload.write(root / sdk, sdk)
        populate = not args.reuse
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
    split_payload()
    env = {**os.environ, 'GOOS': 'windows', 'GOARCH': 'amd64', 'CGO_ENABLED': '0',
           'GOCACHE': str(here / '.go-cache'), 'GOMODCACHE': str(here / '.go-mod')}
    subprocess.run(['go', 'build', '-ldflags=-s -w -H=windowsgui', '-o',
                    str(staged), 'main.go'],
                   cwd=here, env=env, check=True)
    install_icon(staged)
finally:
    archive.unlink(missing_ok=True)
    for bundle in bundles.values():
        bundle.unlink(missing_ok=True)
