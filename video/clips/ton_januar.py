"""Mischung «15. Januar: du fehlst»: Stimme, Musik, Zählwerk, Schritte auf den Schlägen, Wind und Grillen über der leeren Strasse"""
from klang import *
from januar import ANFANG, ROLLE1, ROLLE2, EIN, DU, FEHLST, WIND, WALD, MALT, WORTE, EIN2, NOCH, DA, KARTE, ENDE
ZIEL = arbeit('ton', 'januar.wav'); D = ENDE / 30; SCH = 10.4 / 30; B = lambda n: n / 30; g = lambda k: .4 + k * SCH
# (von, bis) in der Lesung, Zeit im Film. «Du» fällt mit dem Einschlag des Worts zusammen, ebenso «So», «Noch» und «da».
SAETZE = [(.05, 1.28, 0), (1.66, 2.52, 1.21), (2.88, 4.12, 2.31), (4.25, 5.70, 3.923), (5.98, 7.19, 5.58), (7.38, 8.06, 7.08)]
spricht = stimme('stimme-januar', SAETZE, D)
v = sf.read(arbeit('ton', 'januar-vorne.wav'))[0]; w = sf.read(arbeit('ton', 'januar-wald.wav'))[0]
musik = Spur(D).dazu(bandstopp(v, B(24), B(EIN + 1)), 0, db(-2.0)).dazu(w, 0, db(-1.0))
tritte = Spur(D); klang = Spur(D)
for n, a, p in ((12, 0, -.2), (22.4, 0, .5)): tritte.dazu(schritt(int(n)), B(n) - .004, db(a - 4), p)                    # über die Strasse
for n, a, t in ((74.4, -11, 1), (84.8, -9, 1), (105.6, -8, .6), (136.8, -2, .55), (162.8, -3, .55)): tritte.dazu(schritt(int(n), t), B(n) - .004, db(a - 2), .1)      # im Wald, in der Zeitlupe tief und lang
for n, a, p in ((189, -7, -.8), (200, 0, -.4), (215.5, -2, .5)): tritte.dazu(schritt(int(n), .7), B(n) - .004, db(a - 4), p)      # wieder da: erst neben dem Bild, dann genau dort, wo der Fuss aufsetzt
for i, k in enumerate((22, 23, 24, 25, 26, 27)): tritte.dazu(schritt(i), g(k) - .004, db(-9 - 2.2 * i), -.35)           # und läuft davon
tritte.x = raum(tritte.x)
for plan, a in ((ROLLE1, -11), (ROLLE2, -12)):
    for n, z in plan[3]:
        if 1 < z < 15: klang.dazu(tick(2300 + 75 * z), B(n) - .003, db(a + .22 * z), -.15 if z % 2 else .15)
klang.dazu(tick(900, True), B(ANFANG[1][1]) - .004, db(-19)).dazu(wucht(80, .5), B(ANFANG[2][1]) - .004, db(-11))          # «Vorsatz:» und «Laufen.»
klang.dazu(tick(1500, True), B(EIN) - .003, db(-5)).dazu(wucht(70, .5), B(EIN) - .003, db(-9)).dazu(tick(1500, True), B(EIN2) - .003, db(-6))
for n, f, a in ((DU, 84, -5), (FEHLST, 70, -4), (NOCH, 92, -8), (DA, 78, -6)): klang.dazu(raum(np.repeat(wucht(f)[:, None], 2, 1), .5, 2600, .2), B(n) - .006, db(a))
luft = wind(1.75); h = np.interp(np.arange(len(luft)) / SR, [0, .2, 1.2, 1.75], [0, 1, 1, 0]); klang.dazu(luft * h[:, None], B(EIN) - .1, db(-35))
for t, a in ((1.42, 0), (1.80, -1), (2.14, -2)): klang.dazu(raum(np.repeat(grille()[:, None], 2, 1) * [1.0, .55], .4, 7000, .35), t, db(a - 19))
for t, a in ((1.61, -6), (1.98, -7)): klang.dazu(np.repeat(grille(4900, 2)[:, None], 2, 1) * [.35, 1.0], t, db(a - 19))
def boe(sek):
    """Windstoss mit Sand, zieht von links nach rechts"""
    n = int(sek * SR); u = np.linspace(0, 1, n); o = wisch(sek, 380, 2100, .8) + .5 * filt(R.normal(size=n), 3600, 11000) * np.sin(np.pi * u ** .7) ** 1.6; p = -.8 + 1.6 * u; return np.stack([o * np.cos((p + 1) * np.pi / 4), o * np.sin((p + 1) * np.pi / 4)], 1)
klang.dazu(boe(B(WALD + 3 - WIND)), B(WIND - 2), db(-13))                                                                  # das «DU» verweht
for _, n0, n1 in MALT: klang.dazu(wisch(B(n1 - n0) + .05, 1400, 3600), B(n0) - .02, db(-20), 0)                             # Farbe auf die Strasse
klang.dazu(wisch(.36, 260, 4200, .6), B(110.5), db(-9)).dazu(wucht(60, .7), B(121.2) - .004, db(-6))                      # Zeitraffer bis zur Person
for w_, n0 in WORTE[1:]: klang.dazu(wucht(80, .5) if w_ == 'w-reden' else tick(900, True), B(n0) - .004, db(-11 if w_ == 'w-reden' else -19))
rausch = wisch(.5, 700, 2200, .7); klang.dazu(rausch, B(201), db(-21), -.1)
lauf = wisch(.95, 500, 2600, .5); klang.dazu(lauf, B(212), db(-24), .2)                                                    # die Tage rasen weiter, die Person bleibt
summe = musik.x * weiche(SAETZE, D, -9) + tritte.x * weiche(SAETZE, D, -4) + klang.x * weiche(SAETZE, D, -3) + spricht; aus = np.ones(len(summe)); e = int(.12 * SR); aus[-e:] = np.linspace(1, 0, e) ** 1.5
print('LUFS, wahre Spitze:', fertig(summe * aus[:, None], ZIEL))
if __name__ == '__main__':
    for n, a, b in (('Anlauf', 0, 1.1), ('Stille', 1.15, 2.4), ('Wald', 2.48, 4.0), ('Reden', 4.04, 5.55), ('Auflösung', 5.6, 8.0), ('Schluss', 8.03, 10)): print(n, messe(ZIEL, a, b))
