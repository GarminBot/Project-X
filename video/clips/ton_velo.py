"""Mischung «Laufen oder Velo?»: Schritte und Freilauf wechseln sich ab, ab «Ja.» laufen sie zusammen"""
from klang import *
ZIEL = arbeit('ton', 'velo.wav'); D = 294 / 30; SCH = .36; g = lambda b: 2.8 / 30 + b * SCH; B = lambda n: n / 30
musik = Spur(D).dazu(sf.read(arbeit('ton', 'velo-musik.wav'))[0], 0, db(-1.5))
tritte = Spur(D)
for b, a, p in ((0, 0, -.1), (1, 0, .1), (4, 0, 0), (6, -1, -.1), (7, -1, .1)): tritte.dazu(schritt(int(b)), g(b) - .004, db(a - 4), p)
for b in range(8, 16): tritte.dazu(schritt(b), g(b) - .004, db(-6 - .5 * max(0, b - 11)), -.55)
tritte.dazu(schritt(3, .5), g(16) - .004, db(-9), -.4); tritte.x = raum(tritte.x, .4, 4000, .14)
def freilauf(sek, takt=SCH / 8, laut=1.0):
    """das Ticken der Freilaufnabe, im Raster des Schlags"""
    n = int(sek * SR); o = np.zeros(n); t0 = 0.0; k = 0
    while t0 < sek - .02:
        m = int(.022 * SR); t = np.arange(m) / SR; f = 3300 * (1 + .03 * R.normal()); q = np.sin(2 * np.pi * f * t) * np.exp(-t / .0022) + .7 * np.sin(2 * np.pi * f * 1.83 * t) * np.exp(-t / .0014) + .5 * filt(R.normal(size=m), 1800, 9000) * np.exp(-t / .0018)
        a = int(t0 * SR); q = q[:n - a]; o[a:a + len(q)] += q * (1.0 if k % 4 == 0 else .62 + .12 * R.random()); t0 += takt; k += 1
    return o * laut
rad = Spur(D)
for a, b, s0 in ((24, 46, 2), (57, 68, 5), (73, 78, 6.5), (84, 89, 7.5)):
    v = freilauf(B(b) - g(s0)); rad.dazu(v, g(s0), db(-12), .05); w = wind(B(b - a) + .05, 260, 1500); h = np.minimum(1, np.arange(len(w)) / (.03 * SR)) * np.minimum(1, np.arange(len(w))[::-1] / (.04 * SR)); rad.dazu(w * h[:, None], B(a) - .02, db(-29))
v = freilauf(g(16) - g(8)); v *= np.interp(np.arange(len(v)) / SR, [0, SCH * 4, SCH * 8], [1, .8, .12]); rad.dazu(v, g(8), db(-17), .55)
regen = np.stack([filt(R.normal(size=int(D * SR)), 3500, 9000) for _ in range(2)], 1); regen /= np.sqrt((regen ** 2).mean()); h = np.zeros(int(D * SR))
for a, b in ((0, 24), (46, 57), (68, 73), (78, 84)): h[int(B(a) * SR):int(B(b) * SR)] = 1
h = np.convolve(h, np.hanning(960) / np.hanning(960).sum(), 'same'); klang = Spur(D).dazu(regen * h[:, None], 0, db(-41))
summe = musik.x + tritte.x + rad.x + klang.x; e = int(.35 * SR); aus = np.ones(len(summe)); aus[-e:] = np.linspace(1, 0, e) ** 1.5
print('LUFS, wahre Spitze:', fertig(summe * aus[:, None], ZIEL))
for n, a, b in (('Frage', 0, 1.53), ('schneller', 1.53, 2.97), ('Ja', 2.98, 4.3), ('hoch', 4.3, 5.85), ('beides', 5.86, 7.95), ('Schluss', 8.02, 9.8)): print(n, messe(ZIEL, a, b))
