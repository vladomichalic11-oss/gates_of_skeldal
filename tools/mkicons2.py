# Second material library (materials 18..): the materials of Zapomenuté doly.
# Source: one picture with 4 icons in a 2x2 grid on magenta.
#   python3 tools/mkicons2.py assets/materials
# Writes MATERIA2.LIB (18 icons, unused ones empty) and MAT18.PCX.. (floor pictures).
import sys, os
import numpy as np
from PIL import Image, ImageDraw
from scipy import ndimage

U = '/mnt/user-data/uploads/'
SHEET = U + 'e8fa6a5e-image.png'
NAMES = ['Kahan', 'Kel', 'Krystal', 'Srdce']   # order in the grid: left-right, top-bottom
FIRST = 18
OUT = sys.argv[1]

# helpers copied from mkicons.py (that script builds the first library when run)
def fit(img, W, H):
    s = min(W / img.width, H / img.height)
    return img.resize((max(1, round(img.width * s)), max(1, round(img.height * s))), Image.LANCZOS)

def indexed(rgba, W, H):
    canvas = Image.new('RGBA', (W, H), (0, 0, 0, 0))
    canvas.paste(rgba, ((W - rgba.width) // 2, (H - rgba.height) // 2), rgba)
    a = np.asarray(canvas).astype(float)
    alpha = a[..., 3] / 255
    rgb = (a[..., :3] * alpha[..., None]).astype('uint8')
    opaque = alpha > 0.25
    q = Image.fromarray(rgb).quantize(colors=255, method=Image.MEDIANCUT)
    idx = np.asarray(q).astype(int) + 1
    idx[~opaque] = 0
    pal = q.getpalette()[:255 * 3]
    pal = [(0, 0, 0)] + [tuple(pal[i * 3:i * 3 + 3]) for i in range(255)]
    pal += [(0, 0, 0)] * (256 - len(pal))
    return idx, pal

def write_pcx(path, img, pal):
    import struct
    w, h = img.size; px = img.tobytes()
    hdr = bytearray(128)
    struct.pack_into('<BBBBHHHHHH', hdr, 0, 10, 5, 1, 8, 0, 0, w - 1, h - 1, 0, 0)
    hdr[65] = 1; struct.pack_into('<H', hdr, 66, w)
    out = bytearray(hdr)
    for y in range(h):
        row = px[y * w:(y + 1) * w]; x = 0
        while x < w:
            c = row[x]; n = 1
            while x + n < w and row[x + n] == c and n < 63: n += 1
            if n > 1 or c >= 0xC0: out += bytes([0xC0 | n, c])
            else: out.append(c)
            x += n
    out.append(12)
    for r, g, b in pal: out += bytes([r, g, b])
    open(path, 'wb').write(out)

def cut(cell):
    """RGBA: the magenta background connected to the border removed (purple inside stays)"""
    a = np.asarray(cell.convert('RGB')).astype(int)
    r, g, b = a[..., 0], a[..., 1], a[..., 2]
    mag = (r > 170) & (b > 170) & (g < 90)
    lab, n = ndimage.label(mag)
    border = set(lab[0, :]) | set(lab[-1, :]) | set(lab[:, 0]) | set(lab[:, -1])
    border.discard(0)
    bg = np.isin(lab, list(border))
    bg |= (r > 225) & (b > 225) & (g < 40)        # pure magenta in holes (the lamp's ring)
    # pinkish fringe right next to the background: darken towards the outline
    near = ndimage.binary_dilation(bg, iterations=2) & ~bg
    fringe = near & (r - g > 50) & (b - g > 50)
    rgb = a.copy()
    rgb[fringe] = (rgb[fringe] * 0.3).astype(int)
    alpha = np.where(bg, 0, 255).astype(np.uint8)
    lab, n = ndimage.label(alpha > 0)
    if n:
        sizes = ndimage.sum(alpha > 0, lab, range(1, n + 1))
        keep = np.isin(lab, [i + 1 for i, s in enumerate(sizes) if s > 200])
        alpha = np.where(keep, 255, 0).astype(np.uint8)
    img = Image.fromarray(np.dstack([np.clip(rgb, 0, 255).astype(np.uint8), alpha]), 'RGBA')
    ys, xs = np.where(alpha > 0)
    return img.crop((xs.min(), ys.min(), xs.max() + 1, ys.max() + 1))

import struct
sheet = Image.open(SHEET)
cw, ch = sheet.width // 2, sheet.height // 2
lib = bytearray()
prev = Image.new('RGB', (4 * 110, 150), (40, 36, 30)); d = ImageDraw.Draw(prev)
for k, name in enumerate(NAMES):
    src = cut(sheet.crop(((k % 2) * cw, (k // 2) * ch, (k % 2 + 1) * cw, (k // 2 + 1) * ch)))
    idx, pal = indexed(fit(src, 43, 53), 45, 55)
    lib += struct.pack('<3H', 45, 55, 8)
    lib += struct.pack('<256H', *[((r >> 3) << 10) | ((g >> 3) << 5) | (b >> 3) for r, g, b in pal])
    lib += bytes(idx.astype('uint8').flatten())
    fidx, fpal = indexed(fit(src, 40, 30), 40, 30)
    fl = Image.fromarray(fidx.astype('uint8'), 'P'); fl.putpalette([c for p in fpal for c in p])
    ys, xs = np.where(fidx > 0); fl = fl.crop((xs.min(), ys.min(), xs.max() + 1, ys.max() + 1))
    write_pcx(os.path.join(OUT, 'MAT%02d.PCX' % (FIRST + k)), fl, fpal)
    ic = Image.new('RGB', (45, 55)); ic.putdata([pal[i] for i in idx.flatten()])
    x = k * 110 + 10
    prev.paste(ic.resize((90, 110), Image.NEAREST), (x, 5)); d.text((x, 120), name, fill=(230, 200, 120))
# the library always has 18 icons: the rest are empty
empty = struct.pack('<3H', 45, 55, 8) + bytes(512) + bytes(45 * 55)
for k in range(len(NAMES), 18): lib += empty
open(os.path.join(OUT, 'MATERIA2.LIB'), 'wb').write(lib)
prev.save(os.path.join(OUT, '_nahled2.png'))
print(len(lib))
