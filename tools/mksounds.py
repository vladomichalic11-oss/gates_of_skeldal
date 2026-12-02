# Sounds of the mine's monsters made for the mod (synthesized, no samples):
#   HOR_ATT0.WAV - the cursed miner's pickaxe: a swing and a strike on stone
#   python3 tools/mksounds.py assets/doly/sounds
import sys, os, wave
import numpy as np
from scipy import signal

SR = 22050
rng = np.random.default_rng(7)

def env(n, attack, decay):
    t = np.arange(n) / SR
    e = np.exp(-t / decay)
    a = int(attack * SR)
    if a: e[:a] *= np.linspace(0, 1, a)
    return e

def band(x, lo, hi, order=2):
    b, a = signal.butter(order, [lo / (SR / 2), hi / (SR / 2)], 'band')
    return signal.lfilter(b, a, x)

def pickaxe():
    out = np.zeros(int(0.85 * SR))
    # swing: a short whoosh of filtered noise getting louder
    n = int(0.22 * SR)
    w = band(rng.standard_normal(n), 300, 1800) * np.linspace(0, 1, n) ** 2 * 0.35
    out[:n] += w
    hit = n
    # strike: metal ringing (inharmonic modes of a bar) ...
    m = int(0.6 * SR); t = np.arange(m) / SR
    ring = np.zeros(m)
    for f, amp, dec in [(1180, 1.0, 0.16), (2630, 0.6, 0.09), (4170, 0.45, 0.06), (6020, 0.3, 0.04), (790, 0.35, 0.12)]:
        ring += amp * np.sin(2 * np.pi * f * t + rng.uniform(0, 6)) * np.exp(-t / dec)
    # ... a hard click and crumbling stone
    click = rng.standard_normal(m) * env(m, 0.0005, 0.006) * 1.6
    gravel = band(rng.standard_normal(m), 400, 3500) * env(m, 0.002, 0.11) * 0.55
    grains = np.zeros(m)
    for _ in range(26):          # small pieces falling
        p = int(rng.uniform(0.03, 0.45) * SR); L = int(0.012 * SR)
        if p + L < m: grains[p:p + L] += band(rng.standard_normal(L), 900, 5000) * np.hanning(L) * rng.uniform(0.1, 0.35)
    out[hit:hit + m] += ring * 0.45 + click + gravel + grains
    # a dull thud under it
    th = int(0.25 * SR); tt = np.arange(th) / SR
    out[hit:hit + th] += np.sin(2 * np.pi * 95 * tt) * np.exp(-tt / 0.05) * 0.8
    return out

def write(path, x):
    x = x / np.max(np.abs(x)) * 0.85
    pcm = (x * 32767).astype('<i2')
    with wave.open(path, 'wb') as w:
        w.setnchannels(1); w.setsampwidth(2); w.setframerate(SR); w.writeframes(pcm.tobytes())

OUT = sys.argv[1]
write(os.path.join(OUT, 'HOR_ATT0.WAV'), pickaxe())
print('ok')
