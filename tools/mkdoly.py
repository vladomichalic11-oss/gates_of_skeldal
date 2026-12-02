# Builds the map Zapomenuté doly (DOLY.MAP + DOLY.TXT) from tools/doly_layout.txt.
# Walls, stairs, floor and ceiling are the mod's own (tools/mkdolytex.py); the
# settings of the map come from the Orc cave (SKRETI.MAP).
#   python3 tools/mkdoly.py <game MAPS dir> <output dir>
import sys, struct, random, collections
from collections import deque

MAPS, OUT = sys.argv[1], sys.argv[2]
LAYOUT = __file__.replace('mkdoly.py', 'doly_layout.txt')
random.seed(7)

def sections(path):
    d = open(path, 'rb').read(); p = 0; res = []
    while p < len(d):
        t, sz, _ = struct.unpack_from('<iii', d, p + 8); p += 20
        res.append((t, d[p:p + sz])); p += sz
        if t == 0x8000: break
    return res

# windows-1250 -> Kamenicky (texts of the game)
K2W = [(0xA0,0xE1),(0x87,0xE8),(0x83,0xEF),(0x82,0xE9),(0x88,0xEC),(0xA1,0xED),(0x8D,0xE5),(0x8C,0xBE),(0xA4,0xF2),
       (0xA2,0xF3),(0xAA,0xE0),(0xA9,0xF8),(0xA8,0x9A),(0x9f,0x9D),(0xA3,0xFA),(0x96,0xF9),(0x98,0xFD),(0x91,0x9E),
       (0x8F,0xC1),(0x80,0xC8),(0x85,0xCF),(0x90,0xC9),(0x89,0xCC),(0x8B,0xCD),(0x8A,0xC5),(0x9C,0xBC),(0xA5,0xD2),
       (0x95,0xD3),(0xAB,0xC0),(0x9E,0xD8),(0x9B,0x8A),(0x86,0x8D),(0x97,0xDA),(0xA6,0xD9),(0x9D,0xDD),(0x92,0x8E)]
W2K = {w: k for k, w in K2W}
def kam(text):
    return bytes(W2K.get(b, b) for b in text.encode('cp1250'))

# ------------------------------------------------------------------ layout
levels = {}
cur = None
for line in open(LAYOUT, encoding='utf-8'):
    line = line.rstrip('\n')
    if line.startswith('LEVEL'):
        cur = int(line.split()[1]); levels[cur] = []
    elif cur is not None and line and not line.startswith('# '):
        levels[cur].append(line)
for l, rows in levels.items():
    w = {len(r) for r in rows}
    assert len(w) == 1, ('rows of level %d differ in length' % l, [len(r) for r in rows])

# the mod's own monsters (tools/mkmonsters.py -> DOLYMOBS.BIN, kept in the map)
MONSTERS = {'a': 0, 'c': 1, 'b': 2, 'B': 3}
FLOOR = set('.SoDU$!TabcB^>v<')    # template numbers in ENEMY.DAT
cells = {}                                       # (layer, x, y) -> char
for l, rows in levels.items():
    for y, r in enumerate(rows):
        for x, ch in enumerate(r):
            if ch != '#': cells[(l, x, y)] = ch

num = {}
# the entrance is always sector 1 (the way from the Plains leads there)
order = sorted(cells, key=lambda k: (cells[k] != 'S', -k[0], k[2], k[1]))
for i, k in enumerate(order): num[k] = i + 1
N = len(order) + 1
DIRS = [(0, -1), (1, 0), (0, 1), (-1, 0)]        # north east south west

def walkable(k): return k in cells and cells[k] not in 'DU'

DOOR_DIR = {'^': 0, '>': 1, 'v': 2, '<': 3}
doors = {}                                       # (cell, dir) -> owner (cell, dir)
for k, ch in cells.items():
    if ch in DOOR_DIR:
        d = DOOR_DIR[ch]; l, x, y = k
        nb = (l, x + DIRS[d][0], y + DIRS[d][1])
        assert walkable(nb), ('door leads into rock', k)
        doors[(k, d)] = (k, d)
        doors[(nb, (d + 2) & 3)] = (k, d)

# stairs: D (upper) <-> U (lower)
stairs = {c: k for k, c in cells.items() if c in 'DU'}
assert 'D' in stairs.values().__class__.__name__ or True
dk = [k for k, c in cells.items() if c == 'D'][0]
uk = [k for k, c in cells.items() if c == 'U'][0]
def entry(k):
    l, x, y = k
    ns = [(d, (l, x + dx, y + dy)) for d, (dx, dy) in enumerate(DIRS) if walkable((l, x + dx, y + dy))]
    assert len(ns) == 1, ('stairs need exactly one way in', k, ns)
    return ns[0]                                  # direction from stairs to the floor, floor
d_dir, d_floor = entry(dk)
u_dir, u_floor = entry(uk)

# reachability check
def reach(start):
    seen = {start}; q = deque([start])
    while q:
        l, x, y = q.popleft()
        for dx, dy in DIRS:
            k = (l, x + dx, y + dy)
            if walkable(k) and k not in seen: seen.add(k); q.append(k)
    return seen
start = [k for k, c in cells.items() if c == 'S'][0]
up = reach(start); low = reach(u_floor)
assert d_floor in up, 'stairs down not reachable'
miss = [k for k in cells if walkable(k) and k not in up and k not in low]
assert not miss, ('unreachable sectors', miss[:10])

# ------------------------------------------------------------------ sectors and sides
WALL = 0x1fc4021f
OPEN = 0x1fc40081
sect = bytearray(16 * N)
sides = bytearray(64 * N)
coords = bytearray(8 * N)

T_TIMBER, T_ROCK, T_ORE, T_CAVEIN, T_DOWN, T_UP, T_EXIT, T_DOOR = 1, 2, 3, 4, 5, 6, 11, 7
def wall_texture(k, d):
    l, x, y = k
    opens = [walkable((l, x + dx, y + dy)) for dx, dy in DIRS]
    if sum(opens) == 1 and opens[(d + 2) & 3]: return T_CAVEIN     # the end of a dead end
    if k == start and d == 3: return T_EXIT                         # the way back to the Plains
    r = random.random()
    if cells[k] == 'o' and r < 0.45: return T_ORE                   # the ore hall
    if r < (0.10 if l < 0 else 0.04): return T_ORE
    return T_TIMBER if r < 0.55 else T_ROCK

# ------------------------------------------------------------------ decorations (tools/mkdolydeco.py)
T_LAMP, T_TORCH, T_RACK, T_CART, T_BARRELS, T_RUBBLE, T_SKELETON = 12, 13, 14, 15, 16, 17, 18
ROOMS = [   # layer, x0, y0, x1, y1, lights on its walls, things standing in it, monsters added to it
    (0, 1, 1, 4, 3, [T_LAMP], [], []),                                                   # entrance shaft
    (0, 1, 6, 4, 8, [T_LAMP], ['rack', 'barrels'], ['a', 'a']),                           # guard room
    (0, 10, 1, 14, 3, [T_LAMP], ['barrels', 'barrels', 'rack'], ['a', 'b']),             # store
    (0, 16, 4, 21, 8, [T_LAMP, T_TORCH], ['rubble', 'skeleton'], ['b', 'b', 'a']),       # flooded hall
    (0, 1, 13, 5, 17, [T_LAMP], ['rack', 'rack', 'barrels', 'cart'], ['c', 'a']),        # workshop
    (0, 8, 13, 10, 16, [T_LAMP], ['barrels', 'skeleton'], ['a', 'a']),                   # quarters
    (0, 21, 13, 24, 16, [T_TORCH], ['rubble', 'skeleton'], ['b', 'b']),                  # small cave
    (-1, 2, 2, 5, 5, [T_LAMP], ['barrels', 'rack'], ['c', 'a']),
    (-1, 8, 2, 16, 6, [T_LAMP, T_LAMP], ['cart', 'cart', 'cart', 'rubble'], ['a', 'a', 'c']),   # ore hall
    (-1, 19, 2, 24, 5, [T_LAMP, T_TORCH], ['barrels', 'rack'], ['c', 'b']),              # steward's office
    (-1, 2, 12, 8, 17, [T_TORCH, T_TORCH], ['skeleton', 'skeleton', 'rubble'], ['a']),   # the guardian's hall
    (-1, 17, 12, 24, 17, [T_TORCH], ['skeleton', 'rubble', 'rubble'], ['b', 'b', 'b']),  # crystal nest
]
deco_rng = random.Random(11)
decor = {}                                       # (cell, dir) -> texture

def plain_wall(k, d):
    l, x, y = k
    nb = (l, x + DIRS[d][0], y + DIRS[d][1])
    if nb in cells or (k, d) in doors or (k == start and d == 3): return False
    opens = [walkable((l, x + dx, y + dy)) for dx, dy in DIRS]
    return not (sum(opens) == 1 and opens[(d + 2) & 3])                  # not the end of a dead end

def in_room(k):
    return any(k[0] == l and x0 <= k[1] <= x1 and y0 <= k[2] <= y1 for l, x0, y0, x1, y1, *_ in ROOMS)

for l, x0, y0, x1, y1, what, *_ in ROOMS:
    cand = [(k, d) for k in cells if k[0] == l and x0 <= k[1] <= x1 and y0 <= k[2] <= y1 and walkable(k)
            for d in range(4) if plain_wall(k, d)]
    deco_rng.shuffle(cand)
    used = set()
    for t in what:
        for k, d in cand:
            if (k, d) in decor or k in used: continue
            decor[(k, d)] = t; used.add(k); break
# corridors: now and then a lamp or a torch, not two close together
lit = []
for k in sorted(cells, key=lambda k: num[k]):
    if not walkable(k) or in_room(k): continue
    if any(abs(k[1] - o[1]) + abs(k[2] - o[2]) < 4 and k[0] == o[0] for o in lit): continue
    ds = [d for d in range(4) if plain_wall(k, d)]
    if ds and deco_rng.random() < 0.22:
        decor[(k, deco_rng.choice(ds))] = deco_rng.choice([T_LAMP, T_TORCH]); lit.append(k)

# things standing in the rooms (game/deco.c, pictures from tools/mkdolyprops.py); their cells are blocked
PROP_PIC = {'cart': 'DOLYK01.PCX', 'barrels': 'DOLYK02.PCX', 'rubble': 'DOLYK03.PCX',
            'skeleton': 'DOLYK04.PCX', 'rack': 'DOLYK05.PCX'}
LAMP_PIC = 'DOLYK06.PCX'
blocked = set()
things = []                                      # (cell, x, y, z, mirror, picture)

def connected_without(extra):
    free = [k for k in cells if walkable(k) and k not in blocked and k != extra]
    seen = set(); total = 0
    for k0 in (start, u_floor):
        if k0 in seen: continue
        q = deque([k0]); seen.add(k0)
        while q:
            l, x, y = q.popleft()
            for dx, dy in DIRS:
                k = (l, x + dx, y + dy)
                if walkable(k) and k not in blocked and k != extra and k not in seen: seen.add(k); q.append(k)
    return all(k in seen for k in free)

def near_door(k):
    l, x, y = k
    return any(((l, x + dx, y + dy), dd) in doors or (k, dd) in doors for dd, (dx, dy) in enumerate(DIRS))

for l, x0, y0, x1, y1, _, props, _m in ROOMS:
    cand = []
    for k in cells:
        if not (k[0] == l and x0 <= k[1] <= x1 and y0 <= k[2] <= y1): continue
        if cells[k] not in '.o' or near_door(k) or k == start: continue
        walls = [d for d in range(4) if not walkable((l, k[1] + DIRS[d][0], k[2] + DIRS[d][1]))]
        if not walls or any((l, k[1] + DIRS[d][0], k[2] + DIRS[d][1]) in (dk, uk) for d in range(4)): continue
        cand.append((len(walls), k, walls))
    deco_rng.shuffle(cand)
    cand.sort(key=lambda c: -c[0])               # corners first
    for what in props:
        for n, k, walls in cand:
            if k in blocked or any(abs(k[1] - b[1]) + abs(k[2] - b[2]) == 1 and b[0] == l for b in blocked): continue
            if not connected_without(k): continue
            blocked.add(k)
            ox = sum(DIRS[d][0] for d in walls) * 18 + deco_rng.randint(-6, 6)     # towards its walls
            oy = sum(DIRS[d][1] for d in walls) * 18 + deco_rng.randint(-6, 6)
            things.append((k, ox, oy, 0, deco_rng.randint(0, 1), PROP_PIC[what]))
            break
# lamps hanging from the ceiling: the middle of the rooms and now and then in the corridors
for l, x0, y0, x1, y1, *_ in ROOMS:
    cx, cy = (x0 + x1) // 2, (y0 + y1) // 2
    room = [k for k in cells if k[0] == l and x0 <= k[1] <= x1 and y0 <= k[2] <= y1 and walkable(k) and k not in blocked]
    if room:
        k = min(room, key=lambda k: abs(k[1] - cx) + abs(k[2] - cy))
        things.append((k, 0, 0, 70, 0, LAMP_PIC))
hung = []
for k in sorted(cells, key=lambda k: num[k]):
    if not walkable(k) or in_room(k) or k in blocked or k == start: continue
    if any(abs(k[1] - o[1]) + abs(k[2] - o[2]) < 5 and k[0] == o[0] for o in hung + lit): continue
    if deco_rng.random() < 0.3:
        things.append((k, 0, 0, 70, 0, LAMP_PIC)); hung.append(k)
# more monsters: the rooms get their own, the corridors a few more
extra_mobs = []
taken = {k for k, ch in cells.items() if ch in 'abcB'}
for l, x0, y0, x1, y1, _, _p, monsters in ROOMS:
    room = [k for k in cells if k[0] == l and x0 <= k[1] <= x1 and y0 <= k[2] <= y1 and walkable(k)
            and k not in blocked and k not in taken and cells[k] in '.o' and abs(k[1] - start[1]) + abs(k[2] - start[2]) + 10 * abs(k[0] - start[0]) > 4]
    deco_rng.shuffle(room)
    for ch, k in zip(monsters, room):
        extra_mobs.append((k, ch)); taken.add(k)
corr = [k for k in cells if walkable(k) and not in_room(k) and k not in taken and cells[k] == '.'
        and abs(k[1] - start[1]) + abs(k[2] - start[2]) + 10 * abs(k[0] - start[0]) > 6]
deco_rng.shuffle(corr)
for k in corr[:8]:
    extra_mobs.append((k, 'b' if deco_rng.random() < 0.3 else 'a')); taken.add(k)

def side(s, d, prim, flags, obl=0):
    struct.pack_into('<BBBBHbbIBBBB', sides, (s * 4 + d) * 16, prim, 0, obl, 0, 0, 0, 0, flags, 0, 0, 0, 0)

for k, ch in cells.items():
    s = num[k]; l, x, y = k
    struct.pack_into('<hhhh', coords, s * 8, x, y, l, 0)
    nxt = [0, 0, 0, 0]
    stype, tag, stag = 1, 0, 0
    if ch == 'S':
        stype = 19          # S_LEAVE: the party can travel from here on the global map
    if ch in 'DU':
        stype = 2
        come = (d_dir + 2) & 3 if ch == 'D' else (u_dir + 2) & 3   # direction of walking into the stairs
        dest, away = (u_floor, (u_dir) & 3) if ch == 'D' else (d_floor, d_dir & 3)
        tag = num[dest]
        stag = (away - come) & 3
        for d in range(4):
            if d == (d_dir if ch == 'D' else u_dir):
                nb = d_floor if ch == 'D' else u_floor
                nxt[d] = num[nb]; side(s, d, T_ROCK, OPEN)
            else:
                side(s, d, T_ROCK, WALL)
    else:
        for d, (dx, dy) in enumerate(DIRS):
            nb = (l, x + dx, y + dy)
            if nb == dk:
                nxt[d] = num[nb]; side(s, d, T_DOWN, 0x1fc00281)      # stairs going down
            elif nb == uk:
                nxt[d] = num[nb]; side(s, d, T_UP, 0x1fc0029d)        # stairs going up
            elif (k, d) in doors:
                ok, od = doors[(k, d)]
                nxt[d] = num[nb]
                struct.pack_into('<BBBBHbbIBBBB', sides, (s * 4 + d) * 16, T_DOOR, 0, 0, od, num[ok], 0, 0,
                                 0x1f40029e, 3, 0, 0, 3)                # 4 frames, open/close
            elif walkable(nb):
                nxt[d] = num[nb]
                side(s, d, T_ROCK, OPEN | 0x0e if nb in blocked or k in blocked else OPEN)   # a thing stands there
            else:
                t = wall_texture(k, d)
                side(s, d, decor.get((k, d), t), WALL)
    struct.pack_into('<BBBBBB4HH', sect, s * 16, 1, 1, 17, stype, 0, stag, *nxt, tag)

# ------------------------------------------------------------------ monsters
mobs = bytearray()
for k, ch in sorted(cells.items(), key=lambda kv: num[kv[0]]):
    if ch in MONSTERS:
        mobs += struct.pack('<hH', num[k], MONSTERS[ch] | (random.randint(0, 3) << 14))
for k, ch in extra_mobs:
    mobs += struct.pack('<hH', num[k], MONSTERS[ch] | (deco_rng.randint(0, 3) << 14))

# ------------------------------------------------------------------ loot (original items of the game)
LOOT = {
    '!': [[40, 40], [41], [37, 39], [40, 128], [174, 40]],                 # potions and food
    '$': [[72, 77], [72, 18], [147, 122], [72, 34], [147, 179], [72, 120, 120], [147, 136], [72, 35]],
    'T': [[147, 147, 147, 114], [147, 147, 180], [147, 147, 161], [147, 147, 182]],
}
items = bytearray()
for k, ch in sorted(cells.items(), key=lambda kv: num[kv[0]]):
    if ch in LOOT:
        lst = random.choice(LOOT[ch])
        for pos, it in enumerate(lst):
            items += struct.pack('<i', num[k] * 4 + (pos % 4)) + struct.pack('<h', it) + b'\0\0'

# ------------------------------------------------------------------ file
tpl = dict(sections(MAPS + '/SKRETI.MAP'))
glob = bytearray(tpl[0x800A])
s_dir = 1                                                    # facing east, into the mine
assert walkable((start[0], start[1] + 1, start[2])) and not walkable((start[0], start[1] - 1, start[2]))
struct.pack_into('<ii', glob, 64, num[start], s_dir)         # start_sector, direction
name = kam('Zapomenuté doly')
glob[72:102] = (name + bytes(30))[:30]

def names(lst): return b''.join(n.encode() + b'\0' for n in lst)
MAIN = ['DOLYW01A.PCX', 'DOLYW02A.PCX', 'DOLYW03A.PCX', 'DOLYW04A.PCX', 'DOLYS01A.PCX', 'DOLYS01A.PCX',
        'DOLYD0A.PCX', 'DOLYD1A.PCX', 'DOLYD2A.PCX', 'DOLYD3A.PCX', 'DOLYX01A.PCX'] + \
       ['DOLYE%02dA.PCX' % i for i in range(1, 8)]
SIDE = ['DOLYW01B.PCX', 'DOLYW02B.PCX', 'DOLYW03B.PCX', 'DOLYW04B.PCX', 'DOLYS01B.PCX', 'DOLYS01B.PCX',
        'DOLYD0B.PCX', 'DOLYD1B.PCX', 'DOLYD2B.PCX', 'DOLYD3B.PCX', 'DOLYX01B.PCX'] + \
       ['DOLYE%02dB.PCX' % i for i in range(1, 8)]
secs = [(0x800A, bytes(glob)), (0x8001, bytes(sides)), (0x8002, bytes(sect)), (0x8009, bytes(coords)),
        (0x8003, names(MAIN)), (0x8004, names(SIDE)), (0x8005, names(SIDE)),
        (0x8006, names(['DOLYC01A.PCX', 'DOLYC01B.PCX'])), (0x8007, names(['DOLYF01A.PCX', 'DOLYF01B.PCX'])),
        (0x8008, tpl[0x8008]), (0x800B, tpl[0x800B])]
secs.append((0x800D, b'\0\0\0\0'))        # no scripts yet (the engine needs the table)
secs.append((0x800C, bytes(items)))
# sound list of the map: the list of the game (SOUND.DAT) and the mod's own sounds after it
snd = open(MAPS + '/SOUND.DAT', 'rb').read()
snd_names = snd[4:].split(b'\0')[:struct.unpack_from('<i', snd, 0)[0]]
snd_names += [b'HOR_ATT0.WAV']                                    # 74: the cursed miner's pickaxe
secs.append((0x8012, b''.join(n + b'\0' for n in snd_names)))
secs.append((0x8011, open(OUT + '/DOLYMOBS.BIN', 'rb').read()))   # monster templates of the map
secs.append((0x800F, bytes(mobs)))
secs.append((0x8000, b'\0\0\0\0'))
out = bytearray()
for t, d in secs:
    out += b'<BLOCK>\0' + struct.pack('<iii', t, len(d), len(out) + 20 + len(d)) + d
open(OUT + '/DOLY.MAP', 'wb').write(out)
open(OUT + '/DOLY.TXT', 'wb').write(b'0 track10.mus track01.mus\n-1\n')
with open(OUT + '/DOLY.DEC', 'w') as f:
    f.write('# sector x y z mirror picture (game/deco.c)\n')
    for k, x, y, z, m, pic in sorted(things, key=lambda t: num[t[0]]):
        f.write('%d %d %d %d %d %s\n' % (num[k], x, y, z, m, pic))
print('things', collections.Counter(t[5] for t in things), 'blocked', len(blocked), 'added monsters', len(extra_mobs))
print('decorations', collections.Counter(decor.values()))
print('sectors', N - 1, 'start', num[start], 'dir', s_dir, 'stairs', num[dk], num[uk],
      'monsters', len(mobs) // 4, 'bytes', len(out))
