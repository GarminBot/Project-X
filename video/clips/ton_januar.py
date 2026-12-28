"""Mischung «1. Januar»: Musik, echte Schritte auf den Schlägen, Wind und Grillen in der leeren Strasse"""
from klang import *
ZIEL = arbeit('ton', 'januar.wav'); B = lambda n: n / 30; SCH = 10.4 / 30; g = lambda k: .24 + k * SCH; D = 402 / 30
v = sf.read(arbeit('ton', 'januar-vorne.wav'))[0]; w = sf.read(arbeit('ton', 'januar-wald.wav'))[0]; T = Spur(D)
musik = Spur(D).dazu(bandstopp(v, B(57), B(80)), 0, db(-2.0)).dazu(w, 0, db(-1.0))
tritte = Spur(D)
for k, a, p in ((0, 0, -.25), (1, -1, .25), (2, -9, .55), (3, 0, .25), (4, -2, -.3)): tritte.dazu(schritt(k), g(k) - .004, db(a - 5), p)
nah = {12: -20, 13: -15, 14: -13, 15: -11.5, 16: -10, 17: -8.5, 18: -7, 19: -5.5, 20: -4, 21: -2.5, 22: -1, 23: -1.5, 24: -4, 25: -7}
for k, a in nah.items(): tritte.dazu(schritt(k), g(k) - .004, db(a - 5), float(np.interp(k, [12, 17, 22, 25], [.35, .2, -.2, -.6])))
for k, a in ((27, -6), (29, -7), (31, -8)): tritte.dazu(schritt(k, .55), g(k) - .004, db(a - 5), -.4)
tritte.x = raum(tritte.x)
klang = Spur(D)
for i, n in enumerate((52, 55, 57, 59, 61, 63, 65, 67, 69, 71, 73, 76)): klang.dazu(tick(2500 + 60 * i), B(n), db(-12 - .25 * i), -.15 if i % 2 else .15)
klang.dazu(tick(1500, True), B(80), db(-8))
luft = wind(2.35); h = np.interp(np.arange(len(luft)) / SR, [0, .35, 1.6, 2.35], [0, 1, 1, 0]); klang.dazu(luft * h[:, None], B(76), db(-37))
for t, a in ((3.16, 0), (3.56, -1), (3.96, -2.5)): klang.dazu(raum(np.repeat(grille()[:, None], 2, 1) * [1.0, .55], .4, 7000, .35), t, db(a - 19))
for t, a in ((3.36, -6), (3.78, -7)): klang.dazu(np.repeat(grille(4900, 2)[:, None], 2, 1) * [.35, 1.0], t, db(a - 19))
rausch = filt(R.normal(size=int(.7 * SR)), 500, 2600); klang.dazu(rausch / np.abs(rausch).max() * np.hanning(len(rausch)) ** 1.5, B(236) - .35, db(-17), -.1)     # er läuft an der Kamera vorbei
summe = musik.x + tritte.x + klang.x; aus = np.ones(len(summe)); e = int(.35 * SR); aus[-e:] = np.linspace(1, 0, e) ** 1.5
print('LUFS, wahre Spitze:', fertig(summe * aus[:, None], ZIEL))
for n, a, b in (('Anlauf', 0, 1.7), ('Zählen', 1.7, 2.7), ('Stille', 2.75, 4.7), ('Wald 1', 4.75, 7), ('Wald 2', 7, 9.2), ('Auflösung', 9.25, 11.6), ('Schluss', 11.7, 13.4)): print(n, messe(ZIEL, a, b))
