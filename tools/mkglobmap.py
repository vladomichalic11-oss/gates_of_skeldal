# Label of Zapomenuté doly for the global map (ROVMAP21.PCX): text in the
# style of the labels of the game (black bold serif with a light halo), with
# a transparent background (index 0), drawn over the map by GLOBMAP script.
#   python3 tools/mkglobmap.py assets/globmap [ROVMAP00.PCX for a preview]
import sys, os, struct
import numpy as np
from PIL import Image, ImageDraw, ImageFont
from scipy import ndimage

OUT = sys.argv[1]
TEXT = 'Zapomenuté doly'
FONT = '/usr/share/fonts/truetype/liberation/LiberationSerif-Bold.ttf'
POS = (52, 156)          # where the picture goes on the map (see globmap.c)

f = ImageFont.truetype(FONT, 14)
W, H = 128, 22
mask = Image.new('L', (W * 4, H * 4), 0)
d = ImageDraw.Draw(mask)
f4 = ImageFont.truetype(FONT, 56)
tx, ty = 4 * 5, 4 * 1
d.text((tx, ty), TEXT, font=f4, fill=255)
tw = f4.getbbox(TEXT)[2]
cx, cy = tx + tw + 4 * 7, 4 * 11.5           # the dot after the name, like "Sídlo mága země •"
d.ellipse((cx - 11, cy - 11, cx + 11, cy + 11), fill=255)
ink = np.asarray(mask.resize((W, H), Image.LANCZOS)).astype(float) / 255
text = ink > 0.42
dist = ndimage.distance_transform_edt(~text)
idx = np.zeros((H, W), np.uint8)
pal = [(0, 0, 0)] * 256
pal[1] = (20, 20, 21)          # text
pal[2] = (70, 70, 74)          # soft edge of the text
pal[3] = (124, 124, 129)       # halo, inner
pal[4] = (148, 147, 150)       # halo
pal[5] = (134, 133, 128)       # halo, outer
idx[(dist > 0) & (dist <= 3.0)] = 5
idx[(dist > 0) & (dist <= 2.2)] = 4
idx[(dist > 0) & (dist <= 1.2)] = 3
idx[(ink > 0.2) & ~text] = 2
idx[text] = 1
ys, xs = np.where(idx > 0)
idx = idx[:, :xs.max() + 2]
H, W = idx.shape

def write_pcx(path, px, pal):
    h, w = px.shape
    hdr = bytearray(128)
    struct.pack_into('<BBBBHHHHHH', hdr, 0, 10, 5, 1, 8, 0, 0, w - 1, h - 1, 0, 0)
    hdr[65] = 1; struct.pack_into('<H', hdr, 66, w)
    out = bytearray(hdr)
    for y in range(h):
        row = px[y]; x = 0
        while x < w:
            c = int(row[x]); n = 1
            while x + n < w and row[x + n] == c and n < 63: n += 1
            if n > 1 or c >= 0xC0: out += bytes([0xC0 | n, c])
            else: out.append(c)
            x += n
    out.append(12)
    for r, g, b in pal: out += bytes([r, g, b])
    open(path, 'wb').write(out)

write_pcx(os.path.join(OUT, 'ROVMAP21.PCX'), idx, pal)
print('size', W, H, 'pos', POS, 'dot', POS[0] + int(cx / 4), POS[1] + int(cy / 4))
if len(sys.argv) > 2:          # preview over the map of the game (not part of the assets)
    base = Image.open(sys.argv[2]).convert('RGB')
    lab = Image.new('RGB', (W, H)); lab.putdata([pal[i] for i in idx.flatten()])
    base.paste(lab, POS, Image.fromarray(((idx > 0) * 255).astype(np.uint8)))
    base.save('/tmp/globprev.png')
