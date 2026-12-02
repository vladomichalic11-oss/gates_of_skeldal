# Things standing in the rooms of Zapomenuté doly (drawn in perspective like
# monsters, game/deco.c), from the player's pictures on magenta.
# Sizes are in the units of the walls: 320 = from the floor to the ceiling.
#   python3 tools/mkdolyprops.py assets/doly/deco
# Writes DOLYK01.PCX .. (8-bit, index 0 transparent) and _veci.png.
import sys, os
import numpy as np
from PIL import Image, ImageDraw
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from texlib import write_pcx, cut

OUT = sys.argv[1]
U = '/mnt/user-data/uploads/'

def sprite(img, shadow=True):
    """RGBA -> indexed (0 = transparent) with a dark spot under it"""
    w, h = img.size
    pad = 10 if shadow else 0
    canvas = Image.new('RGBA', (w + 2 * pad, h + pad), (0, 0, 0, 0))
    if shadow:
        d = ImageDraw.Draw(canvas)
        d.ellipse((pad + w * 0.04, h - 10, pad + w * 0.96, h + pad - 1), fill=(14, 11, 9, 255))
    canvas.paste(img, (pad, 0), img)
    a = np.asarray(canvas)
    opaque = a[..., 3] > 110
    q = Image.fromarray(a[..., :3]).quantize(colors=255, method=Image.MEDIANCUT)
    idx = np.asarray(q).astype(int) + 1
    idx[~opaque] = 0
    p = q.getpalette()[:255 * 3]
    pal = [(0, 0, 0)] + [tuple(p[i * 3:i * 3 + 3]) for i in range(255)]
    pal += [(0, 0, 0)] * (256 - len(pal))
    return idx, pal

def scaled(img, height=None, width=None, shade=1.0):
    if height: img = img.resize((max(1, round(img.width * height / img.height)), height), Image.LANCZOS)
    else: img = img.resize((width, max(1, round(img.height * width / img.width))), Image.LANCZOS)
    a = np.asarray(img).astype(np.float32); a[..., :3] *= shade
    a[..., 3] = np.where(a[..., 3] > 110, 255, 0)
    return Image.fromarray(np.clip(a, 0, 255).astype(np.uint8), 'RGBA')

def hanging_lamp(src):
    """the lantern without its wall bracket, on a chain up to the ceiling"""
    im = cut(src)
    a = np.asarray(im)
    h = a.shape[0]
    top = int(h * 0.235)                       # the ring under the hook
    lamp = scaled(im.crop((0, top, im.width, h)), height=92, shade=0.95)
    chain_h = 320 - 175 - lamp.height          # bottom of the lamp 175 above the floor
    out = Image.new('RGBA', (lamp.width, lamp.height + chain_h), (0, 0, 0, 0))
    d = ImageDraw.Draw(out)
    cx = lamp.width // 2
    for y in range(0, chain_h + 4, 7):         # links of the chain
        if y % 14 == 0: d.ellipse((cx - 3, y, cx + 3, y + 9), outline=(52, 44, 36, 255), width=2)
        else: d.rectangle((cx - 1, y, cx + 1, y + 9), fill=(70, 60, 48, 255))
    out.paste(lamp, (0, chain_h), lamp)
    return out, 175

PROPS = [   # file, picture, height, standing on the floor (z) or hanging
    ('DOLYK01', '8dc2569a', 165, 0.92),        # mine cart
    ('DOLYK02', '3432114f', 150, 0.9),         # barrels and a crate
    ('DOLYK03', '40c42018', 118, 0.85),        # rubble
    ('DOLYK04', 'e190adc0', 175, 0.9),         # dead miner
    ('DOLYK05', 'e7f067d3', 195, 0.9),         # tool rack
]
os.makedirs(OUT, exist_ok=True)
prev = Image.new('RGB', (1500, 360), (30, 26, 22)); x = 10
for name, src, height, shade in PROPS:
    img = scaled(cut(U + src + '-image.png'), height=height, shade=shade)
    idx, pal = sprite(img)
    write_pcx(f'{OUT}/{name}.PCX', idx, pal)
    pv = Image.new('RGB', (idx.shape[1], idx.shape[0])); pv.putdata([pal[i] for i in idx.flatten()])
    prev.paste(pv, (x, 330 - idx.shape[0]), Image.fromarray(((idx > 0) * 255).astype(np.uint8))); x += idx.shape[1] + 15
lamp, z = hanging_lamp(U + '679bc9cf-image.png')
idx, pal = sprite(lamp, shadow=False)
write_pcx(f'{OUT}/DOLYK06.PCX', idx, pal)
pv = Image.new('RGB', (idx.shape[1], idx.shape[0])); pv.putdata([pal[i] for i in idx.flatten()])
prev.paste(pv, (x, 330 - z - idx.shape[0]), Image.fromarray(((idx > 0) * 255).astype(np.uint8)))
Image.Image.paste(prev, (60, 50, 40), (0, 330, 1500, 332))
prev.save(f'{OUT}/../_veci.png')
print('ok')
