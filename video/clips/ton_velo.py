"""Mischung «Velo oder Laufen? Mach beides.»: Stimme, Musik, Schritte und Freilauf, dazu der Aufprall und das Splittern"""
from klang import *
from velo import PRALL, BRUCH, MACH, BEIDES, PLAN, SATZ, BEIDE, LOEST, ZAEHLEN, SUMME, HEUTE, MORGEN, KARTE, ENDE
ZIEL = arbeit('ton', 'velo.wav'); D = ENDE / 30; SCH = .36; B = lambda n: n / 30; g = lambda b: 2.8 / 30 + b * SCH
SAETZE = [(0, 1.16, .05), (1.39, 2.36, 1.19), (2.46, 4.42, 2.28), (4.58, 5.62, 4.33), (5.74, 7.10, 5.49)]
spricht = stimme('stimme-velo', SAETZE, D)
musik = Spur(D).dazu(sf.read(arbeit('ton', 'velo-musik.wav'))[0], 0, db(-1.5)); tritte = Spur(D); klang = Spur(D)
for b in range(2, 8): tritte.dazu(schritt(b), g(b) - .004, db(-7 - 1.2 * max(0, b - 5)), -.55)                               # links läuft es
for b, a in ((12, 0), (13, 0), (14, -1)): tritte.dazu(schritt(b), g(b) - .004, db(a - 2), (-.1, .1, -.1)[b - 12])           # «heute hart»
tritte.x = raum(tritte.x, .4, 4000, .14)
def freilauf(sek, takt=SCH / 8, laut=1.0):
    """das Ticken der Freilaufnabe, im Raster des Schlags"""
    n = int(sek * SR); o = np.zeros(n); t0 = 0.0; k = 0
    while t0 < sek - .02:
        m = int(.022 * SR); t = np.arange(m) / SR; f = 3300 * (1 + .03 * R.normal()); q = np.sin(2 * np.pi * f * t) * np.exp(-t / .0022) + .7 * np.sin(2 * np.pi * f * 1.83 * t) * np.exp(-t / .0014) + .5 * filt(R.normal(size=m), 1800, 9000) * np.exp(-t / .0018)
        a = int(t0 * SR); q = q[:n - a]; o[a:a + len(q)] += q * (1.0 if k % 4 == 0 else .62 + .12 * R.random()); t0 += takt; k += 1
    return o * laut
klang.dazu(freilauf(B(PRALL)), 0, db(-14), .05)
q = freilauf(B(PLAN + 3 - PRALL)); q *= np.interp(np.arange(len(q)) / SR, [0, .9, len(q) / SR], [1, .8, .05]); klang.dazu(q, B(PRALL), db(-19), .55)
q = freilauf(B(KARTE + 14 - MORGEN), SCH / 4); q *= np.interp(np.arange(len(q)) / SR, [0, .1, 1.3, len(q) / SR], [.3, 1, .9, 0]); klang.dazu(raum(np.repeat(q[:, None], 2, 1), .5, 6000, .2), g(15), db(-14))          # «morgen locker»: es rollt aus
klang.dazu(wisch(B(PRALL - 17), 220, 3200, .6), B(17), db(-13), -.5)                                                          # die zweite Bildhälfte schiebt sich herein
klang.dazu(wucht(64, .8), B(PRALL) - .004, db(-3)).dazu(knacks(), B(PRALL) + .004, db(-9))
for seite, a in ((-.7, -8), (.7, -8), (0, -11)): klang.dazu(raum(np.repeat(splittern(1.5, 150, .2)[:, None], 2, 1) * [1 - .45 * max(0, seite), 1 + .45 * min(0, seite)], .7, 7000, .24), B(BRUCH) - .004 + .012 * abs(seite), db(a))      # das ganze Bild zerspringt: links, rechts und in der Mitte
klang.dazu(wisch(.5, 900, 160, .8), B(BRUCH + 1), db(-11))                                                                    # die grossen Scherben fliegen an der Kamera vorbei
for n, s in ((PLAN - 3, -.7), (PLAN - 1, .7)): klang.dazu(wisch(.22, 300, 2400, .6), B(n), db(-15), s).dazu(tick(900, True), B(n + 4.6) - .004, db(-13), s)      # die zwei Tage schieben sich von links und rechts herein, der erste sitzt auf Schlag 6
for i in (0, 1): klang.dazu(wisch(.17, 700, 3200, .5), B(LOEST + i), db(-20), -.5 + i).dazu(tick(1100 + 250 * i, True), B(LOEST + 5 + i) - .003, db(-13), -.5 + i)      # die zwei Zeiten lösen sich aus den Karten
klang.dazu(wisch(.13, 900, 4200, .7), B(SUMME - 4), db(-18)).dazu(raum(np.repeat(tick(1500, True)[:, None], 2, 1), .35, 5200, .25), B(SUMME) - .003, db(-8))      # und rasten zur Summe zusammen
klang.dazu(tick(1500, True), B(ZAEHLEN) - .003, db(-9))
for n, f, a in ((MACH, 88, -8), (BEIDES, 74, -7), (BEIDE, 80, -10), (ZAEHLEN, 72, -8), (HEUTE, 84, -10), (139, 80, -10), (148, 70, -9), (190, 66, -13)): klang.dazu(wucht(f), B(n) - .006, db(a))
for n, a in [(n, -20) for _, n in SATZ[:4]] + [(167, -23), (178, -23)]: klang.dazu(tick(900, True), B(n) - .004, db(a))
klang.dazu(wisch(.3, 2600, 500, .6), B(60), db(-20)).dazu(wisch(.2, 900, 3000), B(165), db(-18), -.4).dazu(wisch(.26, 400, 3600, .6), B(158.5), db(-17))
summe = musik.x * weiche(SAETZE, D, -9) + tritte.x * weiche(SAETZE, D, -4) + klang.x * weiche(SAETZE, D, -3) + spricht; e = int(.12 * SR); aus = np.ones(len(summe)); aus[-e:] = np.linspace(1, 0, e) ** 1.5
print('LUFS, wahre Spitze:', fertig(summe * aus[:, None], ZIEL))
if __name__ == '__main__':
    for n, a, b in (('Frage', 0, .86), ('Aufprall', .86, 1.2), ('Mach beides', 1.2, 2.2), ('Plan', 2.1, 4.3), ('hart', 4.4, 5.45), ('locker', 5.5, 6.9), ('Schluss', 6.94, 8.9)): print(n, messe(ZIEL, a, b))
