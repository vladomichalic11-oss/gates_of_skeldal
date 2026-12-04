# Helpers for the mod's wall textures (same as in tools/mkdolytex.py).
import struct, math
import numpy as np
from PIL import Image
from scipy import ndimage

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


def floor_picture(rgba, W=88, H=66, bold=0):
    """picture of a small thing lying on the floor (PCX 8-bit, 0 = transparent):
    bigger than the original small items, with a dark outline and a light
    halo so that it can be seen on grass and rocks"""
    s = min((W - 10) / rgba.width, (H - 10) / rgba.height)
    img = rgba.resize((max(1, round(rgba.width * s)), max(1, round(rgba.height * s))), Image.LANCZOS)
    canvas = Image.new('RGBA', (W, H), (0, 0, 0, 0))
    canvas.paste(img, ((W - img.width) // 2, (H - img.height) // 2), img)
    a = np.asarray(canvas).astype(float)
    alpha = a[..., 3] / 255
    m = alpha > 0.3
    rgb = (a[..., :3] * alpha[..., None] + 40 * (1 - alpha[..., None])).astype(float)
    for _ in range(bold):                    # thin things (strings, hair) get thicker
        grown = ndimage.binary_dilation(m) & ~m
        for c in range(3):
            v = np.where(m, rgb[..., c], 0)
            rgb[..., c] = np.where(grown, ndimage.maximum_filter(v, 3) * 0.85, rgb[..., c])
        m = m | grown
    d1 = ndimage.binary_dilation(m, iterations=1)
    d2 = ndimage.binary_dilation(m, iterations=3)
    d3 = ndimage.binary_dilation(m, iterations=4)
    rgb[d3 & ~d2] = (176, 160, 104)          # halo, outer
    rgb[d2 & ~d1] = (252, 240, 186)          # halo, bright
    rgb[d1 & ~m] = (22, 18, 12)              # outline
    q = Image.fromarray(np.clip(rgb, 0, 255).astype(np.uint8)).quantize(colors=255, method=Image.MEDIANCUT)
    idx = np.asarray(q).astype(int) + 1
    idx[~d3] = 0
    pal = (q.getpalette() + [0] * 768)[:255 * 3]
    pal = [(0, 0, 0)] + [tuple(pal[i * 3:i * 3 + 3]) for i in range(255)]
    ys, xs = np.where(idx > 0)
    return idx[ys.min():ys.max() + 1, xs.min():xs.max() + 1], pal
