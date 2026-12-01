import ctypes as ct
from ctypes import wintypes as wt
import struct
from pathlib import Path
from PIL import Image, ImageDraw


def install_icon(executable):
    image = Image.new('RGBA', (256, 256))
    draw = ImageDraw.Draw(image)
    draw.rounded_rectangle((5, 5, 250, 250), radius=48, fill='#102337')
    draw.line((48, 201, 210, 201), fill='#C3D6E7', width=8)
    for x, y in ((57, 128), (113, 94), (169, 53)):
        draw.rounded_rectangle((x, y, x + 36, 190), radius=7, fill='#84E3A0')
    icon = Path(__file__).with_name('bi.ico')
    image.save(icon, sizes=[(16, 16), (32, 32), (48, 48), (256, 256)])
    data = icon.read_bytes()
    count = struct.unpack_from('<H', data, 4)[0]
    dll = ct.WinDLL('kernel32', use_last_error=True)
    begin, update, end = dll.BeginUpdateResourceW, dll.UpdateResourceW, dll.EndUpdateResourceW
    begin.argtypes, begin.restype = [wt.LPCWSTR, wt.BOOL], wt.HANDLE
    update.argtypes = [wt.HANDLE, ct.c_void_p, ct.c_void_p, wt.WORD, ct.c_void_p, wt.DWORD]
    end.argtypes = [wt.HANDLE, wt.BOOL]
    handle = begin(str(executable), False)
    if not handle:
        raise ct.WinError(ct.get_last_error())

    def write(kind, identifier, content):
        buffer = ct.create_string_buffer(content)
        if not update(handle, kind, identifier, 0, buffer, len(content)):
            raise ct.WinError(ct.get_last_error())

    try:
        group = bytearray(data[:6])
        for index in range(count):
            offset = 6 + 16 * index
            size, start = struct.unpack_from('<II', data, offset + 8)
            write(3, index + 1, data[start:start + size])
            group.extend(data[offset:offset + 12] + struct.pack('<H', index + 1))
        write(14, 1, bytes(group))
    except Exception:
        end(handle, True)
        raise
    if not end(handle, False):
        raise ct.WinError(ct.get_last_error())
