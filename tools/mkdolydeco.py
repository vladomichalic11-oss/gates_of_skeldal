# Decorated walls of Zapomenuté doly: the player's pictures of objects (GPT,
# magenta background) put on the mine's walls - a lamp, a torch, a tool rack,
# a mine cart, barrels, rubble and a dead miner. Objects that stand on the
# floor are drawn against the wall, their bottom on the floor line.
#   python3 tools/mkdolydeco.py assets/doly
# Writes DOLYE01A/B .. DOLYE07A/B (front 500x320, side 250x320) and _ozdoby.png.
import sys, os, math
import numpy as np
from PIL import Image, ImageFilter
from scipy import ndimage
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from texlib import indexed, write_pcx, side_from_front

OUT = sys.argv[1]
U = '/mnt/user-data/uploads/'
WALLS = {'W01': '040fc2a9', 'W02': '0b5931bb', 'W03': '9fed1672'}

def wall(n):
    """the wall as in mkdolytex.py: upright 500x320"""
    im = Image.open(U + WALLS[n] + '-image.png').convert('RGB')
    return im.crop((0, 8, im.width, im.height - 8)).resize((500, 320), Image.LANCZOS)

def cut(path):
    """RGBA of the object: magenta around it (and in its holes) removed"""
    a = np.asarray(Image.open(path).convert('RGB')).astype(int)
    r, g, b = a[..., 0], a[..., 1], a[..., 2]
    mag = (r > 170) & (b > 170) & (g < 100)
    lab, n = ndimage.label(mag)
    border = set(lab[0, :]) | set(lab[-1, :]) | set(lab[:, 0]) | set(lab[:, -1]); border.discard(0)
    bg = np.isin(lab, list(border)) | ((r > 225) & (b > 225) & (g < 45))
    near = ndimage.binary_dilation(bg, iterations=3) & ~bg
    fringe = near & (r - g > 60) & (b - g > 60)            # pink edge pixels: towards the dark outline
    rgb = a.copy(); rgb[fringe] = (rgb[fringe] * 0.3).astype(int)
    alpha = np.where(bg, 0, 255).astype(np.uint8)
    lab, n = ndimage.label(alpha > 0)
    sizes = ndimage.sum(alpha > 0, lab, range(1, n + 1))
    alpha = np.where(np.isin(lab, [i + 1 for i, s in enumerate(sizes) if s > 150]), 255, 0).astype(np.uint8)
    img = Image.fromarray(np.dstack([np.clip(rgb, 0, 255).astype(np.uint8), alpha]), 'RGBA')
    ys, xs = np.where(alpha > 0)
    return img.crop((xs.min(), ys.min(), xs.max() + 1, ys.max() + 1))

def glow(base, cx, cy, radius, strength):
    """warm light of a flame on the wall"""
    a = np.asarray(base).astype(np.float32)
    yy, xx = np.mgrid[0:a.shape[0], 0:a.shape[1]]
    g = np.exp(-((xx - cx) ** 2 + (yy - cy) ** 2) / (2 * radius ** 2)) * strength
    a = a * (1 + g[..., None] * np.array([1.0, 0.75, 0.35])) + g[..., None] * np.array([60, 35, 8])
    return Image.fromarray(np.clip(a, 0, 255).astype(np.uint8))

def contact_shadow(base, x0, x1, y, depth=22, strength=0.55):
    """darker floor line behind an object standing at the wall"""
    a = np.asarray(base).astype(np.float32)
    w = x1 - x0; cx = (x0 + x1) / 2
    yy, xx = np.mgrid[0:a.shape[0], 0:a.shape[1]]
    d = np.clip(1 - ((xx - cx) / (w * 0.62)) ** 2, 0, 1) * np.clip(1 - (y - yy) / depth, 0, 1) * (yy <= y + 2)
    a *= (1 - strength * d)[..., None]
    return Image.fromarray(np.clip(a, 0, 255).astype(np.uint8))

def drop_shadow(base, obj, x, y, dx=6, dy=8, strength=0.5):
    """a soft shadow of a thing hanging on the wall"""
    al = np.zeros((base.height, base.width), np.float32)
    m = np.asarray(obj)[..., 3].astype(np.float32) / 255
    h, w = m.shape
    x0, y0 = x + dx, y + dy
    xs0, ys0 = max(0, x0), max(0, y0)
    xs1, ys1 = min(base.width, x0 + w), min(base.height, y0 + h)
    al[ys0:ys1, xs0:xs1] = m[ys0 - y0:ys1 - y0, xs0 - x0:xs1 - x0]
    al = ndimage.gaussian_filter(al, 5) * strength
    a = np.asarray(base).astype(np.float32) * (1 - al[..., None])
    return Image.fromarray(np.clip(a, 0, 255).astype(np.uint8))

def place(base, obj, cx, bottom=None, top=None, height=None, width=None, shade=1.0):
    if height: obj = obj.resize((max(1, round(obj.width * height / obj.height)), height), Image.LANCZOS)
    else: obj = obj.resize((width, max(1, round(obj.height * width / obj.width))), Image.LANCZOS)
    if shade != 1.0:
        a = np.asarray(obj).astype(np.float32); a[..., :3] *= shade
        obj = Image.fromarray(np.clip(a, 0, 255).astype(np.uint8), 'RGBA')
    x = int(cx - obj.width / 2)
    y = int(bottom - obj.height) if bottom is not None else int(top)
    return obj, x, y

PROPS = [
    # name, source, wall, how
    ('E01', '679bc9cf', 'W01', 'lamp'),
    ('E02', '2a1c0394', 'W02', 'torch'),
    ('E03', 'e7f067d3', 'W01', 'rack'),
    ('E04', '8dc2569a', 'W03', 'cart'),
    ('E05', '3432114f', 'W01', 'barrels'),
    ('E06', '40c42018', 'W02', 'rubble'),
    ('E07', 'e190adc0', 'W02', 'skeleton'),
]

preview = Image.new('RGB', (4 * 520, 2 * 340), (20, 16, 12))
for i, (name, src, wname, kind) in enumerate(PROPS):
    base = wall(wname)
    obj = cut(U + src + '-image.png')
    if kind == 'lamp':        # hangs under the top beam of the timber frame
        o, x, y = place(base, obj, 250, top=20, height=140, shade=0.95)
        base = glow(base, 250, y + o.height * 0.72, 75, 0.85)
        base = drop_shadow(base, o, x, y, 5, 7, 0.45)
    elif kind == 'torch':
        o, x, y = place(base, obj, 250, top=48, height=135)
        base = glow(base, 250, y + o.height * 0.22, 85, 1.0)
        base = drop_shadow(base, o, x, y, 6, 9, 0.5)
    elif kind == 'rack':
        o, x, y = place(base, obj, 250, bottom=318, width=230, shade=0.9)
        base = contact_shadow(base, x, x + o.width, 318)
        base = drop_shadow(base, o, x, y, 7, 4, 0.4)
    elif kind == 'cart':
        o, x, y = place(base, obj, 245, bottom=319, width=215, shade=0.92)
        base = contact_shadow(base, x, x + o.width, 319, 30, 0.65)
    elif kind == 'barrels':
        o, x, y = place(base, obj, 255, bottom=319, width=265, shade=0.9)
        base = contact_shadow(base, x, x + o.width, 319, 30, 0.65)
    elif kind == 'rubble':
        o, x, y = place(base, obj, 250, bottom=320, width=330, shade=0.85)
        base = contact_shadow(base, x, x + o.width, 319, 20, 0.5)
    elif kind == 'skeleton':
        o, x, y = place(base, obj, 245, bottom=319, height=190, shade=0.9)
        base = contact_shadow(base, x, x + o.width, 319, 25, 0.6)
    base.paste(o, (x, y), o)
    stored = base.transpose(Image.FLIP_TOP_BOTTOM)           # the game keeps walls upside down
    idx, pal = indexed(stored)
    write_pcx(f'{OUT}/DOLY{name}A.PCX', idx, pal)
    side, m = side_from_front(stored, H=319, VP_Y=213.0, outw=250)
    sidx, spal = indexed(side, m)
    write_pcx(f'{OUT}/DOLY{name}B.PCX', sidx, spal)
    px, py = (i % 4) * 520 + 10, (i // 4) * 340 + 10
    preview.paste(base, (px, py))
preview.save(f'{OUT}/_ozdoby.png')
print('ok')
