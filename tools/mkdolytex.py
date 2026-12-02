# Textures of Zapomenuté doly from the player's pictures (GPT):
#   walls DOLYW01..04 (front A 500x320, side B 250x320), floor DOLYF01A/B
#   (640x199) and ceiling DOLYC01A/B (640x93) drawn in the perspective of the
#   engine, and the mine portal on the Plains DOLYVA (500x750) / DOLYVB (150x750).
#   python3 tools/mkdolytex.py <output dir> [ddl tools dir]
import sys, io, struct, math
import numpy as np
from PIL import Image
OUT = sys.argv[1]
sys.path.insert(0, sys.argv[2] if len(sys.argv) > 2 else '/home/claude/tools')
U = '/mnt/user-data/uploads/'
SRC = {
    'W01': U + '040fc2a9-image.png',      # rock with timber
    'W02': U + '0b5931bb-image.png',      # bare rock
    'W03': U + '9fed1672-image.png',      # ore vein
    'W04': U + '4da7c45a-image.png',      # cave-in
    'FC':  U + '7e199d05-image.png',      # floor (left) and ceiling (right)
    'PORTAL': U + '8bb01b6d-image.png',   # the mine entrance in the cliff of the Plains
}

def write_pcx(path, idx, pal):
    h, w = idx.shape; px = idx.astype(np.uint8).tobytes()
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

def indexed(rgb, mask=None):
    """254 colours from index 2; for sloping walls 1 ends a row, 0 is a hole"""
    q = Image.fromarray(np.asarray(rgb).astype(np.uint8)).quantize(colors=254, method=Image.MEDIANCUT)
    idx = np.asarray(q).astype(int) + 2
    if mask is not None:
        for y in range(idx.shape[0]):
            xs = np.where(mask[y])[0]
            last = xs.max() if len(xs) else -1
            cols = np.arange(idx.shape[1])
            idx[y][(~mask[y]) & (cols < last)] = 0
            idx[y][cols > last] = 1
    p = q.getpalette()[:254 * 3]
    pal = [(172, 0, 0), (255, 255, 0)] + [tuple(p[i * 3:i * 3 + 3]) for i in range(254)]
    return idx, pal

def side_from_front(front, H, VP_Y, outw, W=77, VP_X=256.0):
    """side wall (perspective trapezoid) from a front texture; rows: 0 = floor"""
    a = np.asarray(front).astype(np.float32)
    h, w = a.shape[:2]
    out = np.zeros((h, outw, 3), np.float32); mask = np.zeros((h, outw), bool)
    zr = VP_X / (VP_X - W)
    for x in range(W):
        s = x / W * (1 - 1 / zr); z = 1 / (1 - s); t = (z - 1) / (zr - 1)
        u = min(w - 1, int(t * w))
        k = (VP_X - x) / VP_X
        top = VP_Y - VP_Y * k; bot = VP_Y + (H - VP_Y) * k
        for y in range(int(math.ceil(top)), int(bot) + 1):
            v = (y - top) / (bot - top) * (h - 1)
            out[y, x] = a[int(v), u]; mask[y, x] = True
    return out.astype(np.uint8), mask

def save_wall(name, upright):
    stored = upright.transpose(Image.FLIP_TOP_BOTTOM)          # the game keeps walls upside down
    idx, pal = indexed(stored)
    write_pcx(f'{OUT}/{name}A.PCX', idx, pal)
    if upright.height == 320:
        side, m = side_from_front(stored, H=319, VP_Y=213.0, outw=250)
    else:
        side, m = side_from_front(stored, H=746, VP_Y=215.0, outw=150)
    sidx, spal = indexed(side, m)
    write_pcx(f'{OUT}/{name}B.PCX', sidx, spal)
    return Image.fromarray(side).transpose(Image.FLIP_TOP_BOTTOM)

# ------------------------------------------------------------------ walls
previews = []
for n in ('W01', 'W02', 'W03', 'W04'):
    im = Image.open(SRC[n]).convert('RGB')
    im = im.crop((0, 8, im.width, im.height - 8)).resize((500, 320), Image.LANCZOS)
    side = save_wall('DOLY' + n, im)
    previews.append((im, side))

# stairs / shaft: the timber frame with a tunnel into the dark (from the portal picture)
frame = previews[0][0].copy()
tun = Image.open(SRC['PORTAL']).convert('RGB').crop((470, 330, 1070, 880)).resize((420, 285), Image.LANCZOS)
t = np.asarray(tun).astype(np.float32)
grey = t.mean(axis=2, keepdims=True)
t = (t * 0.45 + grey * 0.55) * 0.8                    # less sand-yellow, a bit darker
frame.paste(Image.fromarray(np.clip(t, 0, 255).astype(np.uint8)), (40, 35))
side = save_wall('DOLYS01', frame)
previews.append((frame, side))

# the way out, seen from inside the mine: daylight of the Plains
ex = Image.open(U + '13e8529c-image.png').convert('RGB')
ew = ex.width * 500 / 640; ex0 = (ex.width - ew) / 2
exit_wall = ex.crop((int(ex0), 0, int(ex0 + ew), 830)).resize((500, 320), Image.LANCZOS)
previews.append((exit_wall, save_wall('DOLYX01', exit_wall)))

# doors: the timber frame, inside it the door opening on its hinges in 4 frames
# (0 closed .. 3 open); the opening is see-through (colour 0)
DOOR = U + '5deb0cff-image.png'
dimg = Image.open(DOOR).convert('RGB')
da = np.asarray(dimg).astype(int).sum(axis=2)
ys, xs = np.where(da > 60)
slab = dimg.crop((xs.min(), ys.min(), xs.max() + 1, ys.max() + 1))
base = np.asarray(previews[0][0]).copy()                      # timber frame wall, upright
IX0, IX1, IY0 = 34, 466, 36                                   # inside of the frame
for f, frac in enumerate((1.0, 0.62, 0.3, 0.0)):
    rgb = base.copy(); alpha = np.full(rgb.shape[:2], 255, np.uint8)
    alpha[IY0:, IX0:IX1] = 0
    w = int((IX1 - IX0) * frac)
    if w > 4:
        d = np.asarray(slab.resize((w, 320 - IY0), Image.LANCZOS))
        if f: d = (d * (0.85 - 0.1 * f)).astype(np.uint8)    # the turning door gets darker
        rgb[IY0:, IX0:IX0 + w] = d; alpha[IY0:, IX0:IX0 + w] = 255
    up_rgb = Image.fromarray(rgb); stored = up_rgb.transpose(Image.FLIP_TOP_BOTTOM)
    st_alpha = np.flipud(alpha)
    idx, pal = indexed(stored)
    idx[st_alpha == 0] = 0
    write_pcx(f'{OUT}/DOLYD{f}A.PCX', idx, pal)
    side, m = side_from_front(stored, H=319, VP_Y=213.0, outw=250)
    sa, _ = side_from_front(Image.fromarray(np.dstack([st_alpha] * 3)), H=319, VP_Y=213.0, outw=250)
    m = m & (sa[:, :, 0] > 0)
    sidx, spal = indexed(side, m)
    write_pcx(f'{OUT}/DOLYD{f}B.PCX', sidx, spal)
    if f in (0, 2): previews.append((up_rgb, Image.fromarray(side).transpose(Image.FLIP_TOP_BOTTOM)))

# ------------------------------------------------------------------ floor and ceiling
fc = Image.open(SRC['FC']).convert('RGB')
a = np.asarray(fc).astype(int).sum(axis=2)
def square(x0, x1):
    cols = np.where(a[:, x0:x1].max(axis=0) > 60)[0] + x0
    rows = np.where(a[:, x0:x1].max(axis=1) > 60)[0]
    return fc.crop((cols.min() + 6, rows.min() + 6, cols.max() - 6, rows.max() - 6)).resize((256, 256), Image.LANCZOS)
floor_tile = np.asarray(square(0, fc.width // 2)).astype(np.float32)
ceil_tile = np.asarray(square(fc.width // 2, fc.width)).astype(np.float32)

MIDDLE_X, MIDDLE_Y = 320, 112
def plane(tile, rows, below, flip=False):
    """perspective of the engine: sector boundaries at y = Y0 * 0.7^t, lateral linear"""
    Y0 = 305.0 if below else 150.0
    out = np.zeros((rows, 640, 3), np.float32)
    f = 1 - 1 / 3.33
    for r in range(rows):
        y = (r + 161 - MIDDLE_Y) if below else (MIDDLE_Y - r)
        if y <= 1: continue
        t = math.log(y / Y0) / math.log(f)                   # depth in sectors (0 = under the eye)
        v = (t % 1.0)
        if not below: v = 1 - v
        shade = max(0.35, 1.0 - 0.11 * max(0.0, t - 1.0))
        x = np.arange(640) - MIDDLE_X + 0.5
        L = x * Y0 / (max(y, 1) * 714.0) + 0.5               # lateral, sector boundaries at whole numbers
        u = (L % 1.0)
        if flip: u = 1 - u
        tx = np.clip((u * 255).astype(int), 0, 255); ty = min(255, int(v * 255))
        out[r] = tile[ty, tx] * shade
    return np.clip(out, 0, 255).astype(np.uint8)

for suffix, flip in (('A', False), ('B', True)):
    fl = plane(floor_tile, 199, True, flip)
    idx, pal = indexed(fl); write_pcx(f'{OUT}/DOLYF01{suffix}.PCX', idx, pal)
    ce = plane(ceil_tile, 93, False, flip)
    idx, pal = indexed(ce); write_pcx(f'{OUT}/DOLYC01{suffix}.PCX', idx, pal)
    if suffix == 'A': view = (fl, ce)

# ------------------------------------------------------------------ the portal on the Plains
from ddl import get
cliff = Image.open(io.BytesIO(get('PLANW07A.PCX'))).convert('RGB').transpose(Image.FLIP_TOP_BOTTOM)  # upright 500x750
pic = Image.open(SRC['PORTAL']).convert('RGB')
# the picture shows the whole view (640 px of the game): the wall in front is its middle 500
pw = pic.width * 500 / 640; x0 = (pic.width - pw) / 2
part = pic.crop((int(x0), 0, int(x0 + pw), 880)).resize((500, 345), Image.LANCZOS)
up = cliff.copy()
top = 750 - 345
up.paste(part, (0, top))
# soft seam into the original cliff above
cl = np.asarray(cliff).astype(np.float32); res = np.asarray(up).astype(np.float32)
for i in range(40):
    w = i / 40.0
    res[top + i] = cl[top + i] * (1 - w) + res[top + i] * w
portal = Image.fromarray(res.astype(np.uint8))
pside = save_wall('DOLYV', portal)

# ------------------------------------------------------------------ preview
pv = Image.new('RGB', (1900, 700), (20, 16, 12))
for i, (im, side) in enumerate(previews):
    pv.paste(im.resize((250, 160)), (10 + i * 310, 10)); pv.paste(side.resize((125, 160)), (262 + i * 310 - 70, 180))
pv.paste(Image.fromarray(view[1]), (10, 360)); pv.paste(Image.fromarray(view[0]), (10, 360 + 93 + 49))
pv.paste(portal.resize((200, 300)), (700, 360)); pv.paste(pside.resize((60, 300)), (910, 360))
pv.save(f'{OUT}/_nahled.png')
print('ok')
