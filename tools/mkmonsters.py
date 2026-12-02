# Monsters of Zapomenuté doly from the player's sprite sheets (GPT):
# 4 rows x 3 columns on magenta - front (stand, step, step), side facing left,
# back, and attack (wind-up, strike) + hit. Writes for every monster:
#   NAMEnn.PCX frames (8-bit, colour 0 transparent), NAME.SEQ, NAME.COL
# into <out>/mobs, and DOLYMOBS.BIN - their records (legacy 376-byte format)
# made from similar monsters of the game with new names and stats.
#   python3 tools/mkmonsters.py <game MAPS dir> <out dir>
import sys, os, struct
import numpy as np
from PIL import Image, ImageDraw
MAPS, OUT = sys.argv[1], sys.argv[2]
os.makedirs(OUT + '/mobs', exist_ok=True)
U = '/mnt/user-data/uploads/'

K2W = [(0xA0,0xE1),(0x87,0xE8),(0x83,0xEF),(0x82,0xE9),(0x88,0xEC),(0xA1,0xED),(0x8D,0xE5),(0x8C,0xBE),(0xA4,0xF2),
       (0xA2,0xF3),(0xAA,0xE0),(0xA9,0xF8),(0xA8,0x9A),(0x9f,0x9D),(0xA3,0xFA),(0x96,0xF9),(0x98,0xFD),(0x91,0x9E),
       (0x8F,0xC1),(0x80,0xC8),(0x85,0xCF),(0x90,0xC9),(0x89,0xCC),(0x8B,0xCD),(0x8A,0xC5),(0x9C,0xBC),(0xA5,0xD2),
       (0x95,0xD3),(0xAB,0xC0),(0x9E,0xD8),(0x9B,0x8A),(0x86,0x8D),(0x97,0xDA),(0xA6,0xD9),(0x9D,0xDD),(0x92,0x8E)]
W2K = {w: k for k, w in K2W}
def kam(text): return bytes(W2K.get(b, b) for b in text.encode('cp1250'))

# name in the game, file base (6 chars), sheet, height of the figure in the
# game (a wall is 320), template monster in ENEMY.DAT, stats
MONSTERS = [
    dict(name='Prokletý horník', base='HORNIK', sheet='11be0e62-image.png', height=245, tpl=8,
         st=dict(sila=55, pohyb=20, obrat=22, hp=90, obrana=(5, 11), utok=(14, 24), reg=3, dmg=0,
                 res=(0, 0, 10, 0, 10), exp=450, bonus=50, money=35, stay=0x07), snd=(5, 74, 32)),     # steps of a man, own pickaxe, a ghostly groan
    dict(name='Důlní zlobr', base='ZLOBR_', sheet='bee82d2d-image.png', height=275, tpl=21,
         st=dict(sila=110, pohyb=14, obrat=14, hp=150, obrana=(7, 12), utok=(20, 32), reg=3, dmg=5,
                 res=(0, 0, 15, 0, 0), exp=650, bonus=70, money=55, stay=0x0f, dohled=3), snd=(45, 39, 42)),    # attacks on sight (the tworg only when attacked)
    dict(name='Krystalový pavouk', base='KRYPAV', sheet='98155405-image.png', height=150, tpl=7,
         st=dict(sila=60, pohyb=35, obrat=30, hp=80, obrana=(8, 14), utok=(14, 22), reg=4, dmg=8,
                 res=(0, 0, 25, 0, 0), exp=550, bonus=60, money=20, stay=0x0f), snd=(2, 6, 8)),       # the giant spider
    dict(name='Strážce hlubin', base='STRAZC', sheet='bc6ebb4d-image.png', height=315, tpl=12,
         st=dict(sila=250, pohyb=12, obrat=15, hp=600, obrana=(12, 20), utok=(30, 45), reg=5, dmg=15,
                 res=(20, 20, 40, 20, 20), exp=3000, bonus=300, money=400, stay=0x0e), snd=(33, 34, 35)),   # the golem; guards its hall
]
ANIMS = [4, 4, 4, 4, 3, 2]                 # front, side, back, (mirror), attack, hit
SEQ = ['01020', '01020', '01020', '01020', '1122', '011']
HIT_POS = 2                                 # the strike frame of the attack

def cells(path):
    im = Image.open(U + path).convert('RGB')
    cw, ch = im.width // 3, im.height // 4
    out = []
    for r in range(4):
        row = []
        for c in range(3):
            row.append(im.crop((c * cw, r * ch, (c + 1) * cw, (r + 1) * ch)))
        out.append(row)
    return out

def cut(cell):
    """RGBA of the figure: magenta background (and its pink fringe) removed"""
    a = np.asarray(cell).astype(int)
    r, g, b = a[..., 0], a[..., 1], a[..., 2]
    bg = (r > 150) & (b > 150) & (g < 140) & (np.abs(r - b) < 90)
    fringe = (r - g > 60) & (b - g > 60) & ~bg                 # pinkish edge pixels
    rgb = a.copy()
    # pull the fringe towards the dark outline colour
    rgb[fringe] = (rgb[fringe] * 0.35).astype(int)
    alpha = np.where(bg, 0, 255).astype(np.uint8)
    from scipy import ndimage
    lab, n = ndimage.label(alpha > 0)
    if n:
        sizes = ndimage.sum(alpha > 0, lab, range(1, n + 1))
        keep = np.isin(lab, [i + 1 for i, s in enumerate(sizes) if s > 40])
        alpha = np.where(keep, 255, 0).astype(np.uint8)
    return np.dstack([np.clip(rgb, 0, 255).astype(np.uint8), alpha])

def bbox(rgba):
    ys, xs = np.where(rgba[..., 3] > 0)
    return xs.min(), ys.min(), xs.max() + 1, ys.max() + 1

def feet_x(rgba):
    x0, y0, x1, y1 = bbox(rgba)
    part = rgba[y1 - max(4, (y1 - y0) // 6):y1, :, 3] > 0
    xs = np.where(part.any(axis=0))[0]
    return (xs.min() + xs.max()) / 2.0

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

enemy = open(MAPS + '/ENEMY.DAT', 'rb').read()[8:]
col_header = None
from ddl import get as ddl_get
col_header = ddl_get('SKRET_.COL')[:8]

records = bytearray()
sheet_preview = []
for num, m in enumerate(MONSTERS):
    g = cells(m['sheet'])
    poses = {                                   # file letter + digit -> cell
        'F0': g[0][0], 'F1': g[0][1], 'F2': g[0][2],
        'L0': g[1][0], 'L1': g[1][1], 'L2': g[1][2],
        'B0': g[2][0], 'B1': g[2][1], 'B2': g[2][2],
        'C1': g[3][0], 'C2': g[3][1], 'H1': g[3][2],
    }
    figs = {k: cut(v) for k, v in poses.items()}
    # one scale for the monster: the height of the standing front figure
    x0, y0, x1, y1 = bbox(figs['F0'])
    scale = m['height'] / float(y1 - y0)
    scaled = {}
    for k, f in figs.items():
        bx0, by0, bx1, by1 = bbox(f)
        fx = feet_x(f)
        crop = Image.fromarray(f).crop((bx0, by0, bx1, by1))
        w, h = max(1, int(crop.width * scale)), max(1, int(crop.height * scale))
        scaled[k] = (crop.resize((w, h), Image.LANCZOS), (fx - bx0) * scale)
    # common canvas: the feet in the middle at the bottom
    half = int(max(max(fx, im.width - fx) for im, fx in scaled.values())) + 6
    W = half * 2
    H = max(im.height for im, _ in scaled.values()) + 14
    frames = {}
    for k, (im, fx) in scaled.items():
        canvas = Image.new('RGBA', (W, H), (0, 0, 0, 0))
        # shadow under the feet
        sh = Image.new('RGBA', (W, H), (0, 0, 0, 0))
        d = ImageDraw.Draw(sh)
        sw = int(im.width * (0.75 if m['base'] == 'KRYPAV' else 0.55)) // 2
        d.ellipse((half - sw, H - 16, half + sw, H - 4), fill=(12, 10, 8, 255))
        canvas.alpha_composite(sh)
        ox = int(round(half - fx)); oy = H - 8 - im.height
        a = np.asarray(im).copy(); a[..., 3] = np.where(a[..., 3] > 110, 255, 0)
        canvas.alpha_composite(Image.fromarray(a), (ox, oy))
        frames[k] = canvas
    # one palette for all frames: 255 colours, 0 = transparent
    keys = list(frames)
    strip = Image.new('RGB', (W * len(keys), H), (12, 10, 8))
    for i, k in enumerate(keys): strip.paste(frames[k].convert('RGB'), (i * W, 0), frames[k])
    q = strip.quantize(colors=255, method=Image.MEDIANCUT)
    pal = q.getpalette()[:255 * 3]
    pal = [(0, 0, 0)] + [tuple(pal[i * 3:i * 3 + 3]) for i in range(255)]
    qa = np.asarray(q).astype(int) + 1
    for i, k in enumerate(keys):
        idx = qa[:, i * W:(i + 1) * W].copy()
        idx[np.asarray(frames[k])[..., 3] == 0] = 0
        write_pcx(f"{OUT}/mobs/{m['base']}{k}.PCX", idx, pal)
    seq = b''.join(s.ljust(15, s[-1]).encode() + b'\r\n' for s in SEQ) + b'\r\n'
    open(f"{OUT}/mobs/{m['base']}.SEQ", 'wb').write(seq)
    open(f"{OUT}/mobs/{m['base']}.COL", 'wb').write(col_header + bytes(c for rgb in pal for c in rgb))

    # the record: a similar monster of the game with new name, look and stats
    r = bytearray(enemy[m['tpl'] * 376:(m['tpl'] + 1) * 376])
    st = m['st']
    r[0:30] = (kam(m['name']) + bytes(30))[:30]
    struct.pack_into('<96h', r, 32, *([half] * 96))                       # centre of the feet
    v = list(struct.unpack_from('<24h', r, 234))
    v[0], v[2], v[3], v[4] = st['sila'], st['pohyb'], st['obrat'], st['hp']
    v[7], v[8] = st['obrana']; v[9], v[10] = st['utok']
    v[11:16] = st['res']; v[16] = st['reg']; v[22] = st['dmg']
    struct.pack_into('<24h', r, 234, *v)
    struct.pack_into('<h', r, 314, st['hp'])                              # lives
    struct.pack_into('<h', r, 316, num)                                   # template number
    r[324] = st['stay']
    if 'dohled' in st: struct.pack_into('<h', r, 320, st['dohled'])     # how far it sees
    struct.pack_into('<H', r, 326, st['bonus'])
    r[329:335] = bytes(ANIMS)
    r[335:342] = (m['base'].encode() + b'\0')[:7]
    struct.pack_into('<i', r, 342, st['exp'])
    r[355] = HIT_POS
    r[364] = 0                                                            # one palette
    struct.pack_into('<H', r, 369, st['money'])
    struct.pack_into('<16h', r, 282, *([0] * 16))                         # no items of the template (loot: doly.c)
    struct.pack_into('<3H', r, 356, *m['snd'])                            # walk, attack, hit (numbers in the sound list,
                                                                          # 74 = HOR_ATT0.WAV added by DOLY.MAP)
    records += r
    sheet_preview.append(frames)
    print(m['base'], 'frame', W, 'x', H, 'scale %.2f' % scale)

open(OUT + '/DOLYMOBS.BIN', 'wb').write(bytes(records))

# preview of all frames on a dark background
rows = []
for frames in sheet_preview:
    W, H = next(iter(frames.values())).size
    row = Image.new('RGB', (W * 12, H), (40, 34, 28))
    for i, k in enumerate(['F0', 'F1', 'F2', 'L0', 'L1', 'L2', 'B0', 'B1', 'B2', 'C1', 'C2', 'H1']):
        row.paste(frames[k].convert('RGB'), (i * W, 0), frames[k])
    rows.append(row)
pv = Image.new('RGB', (max(r.width for r in rows), sum(r.height for r in rows)), (40, 34, 28))
y = 0
for r in rows: pv.paste(r, (0, y)); y += r.height
pv.thumbnail((1800, 1200)); pv.save(OUT + '/_prisery.png')
