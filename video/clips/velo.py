"""Reel «Velo oder Laufen? Mach beides.»: Bild für Bild"""
from luft import *
from karte import karte
from scherben import Scheibe
from scipy.interpolate import PchipInterpolator
cv2.setNumThreads(1)
SCHLAG = 10.8                                         # 167 Schritte in der Minute, am Schuh gemessen
def g(b): return 2.8 + b * SCHLAG
VELO, ODER, LAUFEN, PRALL, BRUCH, MACH, BEIDES, PLAN, HEUTE, MORGEN, KARTE, ENDE = 2, 13, 20, 26, 29, 37, 46, 64, 132, 165, 208, 267
SATZ = [('w-dein', 71), ('w-plan', 77), ('w-muss', 85), ('w-nur', 91), ('w-beides2', 100), ('w-zaehlen', 111)]; BEIDE, ZAEHLEN = 100, 111      # «beides» und «zählen» fallen auf Schlag 9 und 10
_f = {}
def clip(n):
    if n not in _f: _f[n] = lade(n)
    return _f[n]
def farbe(f, hell=1.0, satt=1.06, kon=1.0):
    """leichte Bearbeitung: etwas dunkler in den Mitten, etwas mehr Farbe"""
    x = f.astype(np.float32) / 255 * hell; x = x + kon * .10 * (x - .5) * (1 - np.abs(2 * x - 1)) * 2; y = (x @ np.float32([.0722, .7152, .2126]))[..., None]; return (y + (x - y) * satt).clip(0, 1)
def sanft(t): t = float(np.clip(t, 0, 1)); return t * t * (3 - 2 * t)
def seite(f, mitte, zoom, um, dy, ziel_x):
    """eine Bildhälfte: Ausschnitt um mitte, vergrössert um den Punkt um (x, y), senkrecht verschoben"""
    M = np.float32([[zoom, 0, ziel_x - um[0] * zoom - (mitte - um[0]) * zoom], [0, zoom, um[1] * (1 - zoom) + dy]]); return cv2.warpAffine(f, M, (B, H), flags=cv2.INTER_CUBIC, borderMode=cv2.BORDER_REFLECT)
def fuss(q, von=1430, bis=1760): return q * (1 - .45 * sm(np.arange(H, dtype=np.float32), von, bis))[:, None, None]      # unten liegen die Beschriftung und die Knöpfe der App
def rampe(x): return np.clip(x + .5, 0, 1)[None, :, None]
X = np.arange(B, dtype=np.float32)
# ---------------------------------------------------------------- 1. die Frage: zwei Bilder prallen zusammen
def frage(n):
    r = farbe(clip('IMG_1001')[n], .92); d = 540 * (max(0, n - 18) / (PRALL - 18)) ** 1.7; r = seite(r, 540, 1.04 + .004 * n, (540, 900), 0, 540 + d / 2)
    if d > 0: l = seite(farbe(clip('IMG_1395')[n + 4], .86), 535, 1.08, (535, 862), 0, d - 270); m = rampe(d - X); r = l * m + r * (1 - m); li = np.clip(3.2 - np.abs(X - d), 0, 1)[None, :, None] * .95; r = r * (1 - li) + li
    return r
def doppel(n):
    """beide Hälften laufen weiter: links die Füsse, rechts das Rad. In der Plan-Szene steht rechts wieder das erste Rad, links beginnt der Clip von vorn: So sind dort immer Füsse zu sehen"""
    k = n - BRUCH; a = seite(farbe(clip('IMG_1395')[33 + k if n < PLAN else 3 + n - PLAN], .76 if n < PLAN else .86), 535, 1.08, (535, 862), 0, 270); b = seite(farbe(clip('IMG_1266')[k], .92), 520, 1.10, (540, 880), 0, 810) if n < PLAN else seite(farbe(clip('IMG_1001')[n - PLAN + 27], .92), 600, 1.05, (540, 900), 0, 810); m = rampe(539.5 - X); o = a * m + b * (1 - m); li = np.clip(3.2 - np.abs(X - 539.5), 0, 1)[None, :, None] * .95; return o * (1 - li) + li
def weg(name, hoehe, x, y, t, vy):
    """das Wort fällt aus dem Bild"""
    return np.mean([ebene(name, hoehe, x, y + vy * max(0, t + u) ** 2) for u in np.linspace(0, .5, 5 + int(min(24, abs(vy) * max(0, t) / 5)))], 0)
def fragewort(o, n):
    for name, n0, h, y, hoch in (('w-velo', VELO, 290, 620, 1.4), ('w-laufen', LAUFEN, 192, 1200, 1.6), ('w-oder', ODER, 290, 960, 1.9)):
        a = wortbild(n, n0, name, h, 505, y, hoch=hoch) if n >= n0 - 3 else None
        if a is not None: o = setze(o, a, schatten=.6)
    return o
def blitz(o, n):
    """der Aufprall: Licht entlang der Naht"""
    t = n - PRALL
    if not 0 <= t < 6: return o
    st = (1, .62, .36, .2, .1, .04)[t]; q = np.exp(-np.abs(X - 540) / (36 + 26 * t)) * st; return 1 - (1 - o) * (1 - q[None, :, None] * np.float32([.86, .95, 1.0]))
_s = []
def scheibe():
    """das Bild im Moment des Aufpralls, samt der Frage darauf: Es zerspringt als Ganzes"""
    if not _s: _s.append(Scheibe(fragewort(dunkel(frage(PRALL), .20), PRALL), (540, 905)))
    return _s[0]
# ---------------------------------------------------------------- 2. die Antwort
def reihe(o, n, worte, hoehe, y, luecke=None, ab=None, **k):
    """eine Zeile, Wort für Wort; ab: ab diesem Bild kippt sie mit der Kamera nach unten weg"""
    luecke = luecke or .30 * hoehe; b = [breite(w, hoehe) for w, _ in worte]; x = 505 - (sum(b) + luecke * (len(b) - 1)) / 2
    for (w, n0), br in zip(worte, b):
        a = weg(w, hoehe, x + br / 2, y, n - ab, 32) if ab is not None and n >= ab else wortbild(n, n0, w, hoehe, x + br / 2, y, **k); x += br + luecke
        if a is not None and a.max() > .01: o = setze(o, a, schatten=.6)
    return o
def antwort(o, n):
    o = reihe(o, n, [('w-mach', MACH)], 250, 850, ab=61); return reihe(o, n, [('w-beides', BEIDES)], 230, 1130, ab=60)
# ---------------------------------------------------------------- der Plan: die echte Ansicht aus der App
SCHIRM = ('..', '..', 'public', 'screens', 'plan-desktop.png'); _p = {}
def karteiform(w, h, r=22):
    v = np.zeros((h * 4, w * 4), np.uint8); r *= 4; cv2.rectangle(v, (r, 0), (w * 4 - r, h * 4), 255, -1); cv2.rectangle(v, (0, r), (w * 4, h * 4 - r), 255, -1); [cv2.circle(v, c, r, 255, -1) for c in ((r, r), (w * 4 - r, r), (r, h * 4 - r), (w * 4 - r, h * 4 - r))]; return cv2.resize(v, (w, h), interpolation=cv2.INTER_AREA).astype(np.float32) / 255
SPALTE = {'do': 1236, 'fr': 1632}; ZEILE = (1614, 1868); OBEN = 206; MASS = 1.5      # Donnerstag und Freitag im Bildschirmfoto: der Lauf und das Rennrad, in der App nebeneinander. Rechts läuft der Block aus der Karte, so ist die Schrift grösser
def einheit(name):
    """ein Tag aus dem Wochenplan als Karte mit runden Ecken, unverändert geschnitten"""
    if name not in _p: x0 = SPALTE[name]; q = cv2.imread(daten(*SCHIRM))[ZEILE[0]:ZEILE[1], x0:x0 + round(512 / MASS)]; h = round(len(q) * MASS); _p[name] = cv2.resize(q, (512, h), interpolation=cv2.INTER_CUBIC).astype(np.float32) / 255, karteiform(512, h)
    return _p[name]
def lege_karte(o, st, x, y, z=1.0, rand=0.0, schatten=.5):
    """legt eine Karte mit der Mitte (x, y) in der Grösse z ins Bild, mit feinem weissem Rand"""
    q, m = st; h, w = m.shape; M = np.float32([[z, 0, x - z * w / 2], [0, z, y - z * h / 2]]); q, a = [cv2.warpAffine(t, M, (B, H), flags=cv2.INTER_LINEAR if z <= 1.02 else cv2.INTER_CUBIC).clip(0, 1) for t in (q * m[..., None], m)]
    s = cv2.GaussianBlur(cv2.resize(a, (B // 4, H // 4), interpolation=cv2.INTER_AREA), (0, 0), 9); o = o * (1 - schatten * cv2.resize(cv2.warpAffine(s, np.float32([[1, 0, 0], [0, 1, 4]]), (B // 4, H // 4)), (B, H)))[..., None]; o = o * (1 - a)[..., None] + q
    if rand: k = (cv2.dilate(a, np.ones((3, 3), np.uint8)) - cv2.erode(a, np.ones((5, 5), np.uint8))).clip(0, 1) * rand; o = o * (1 - k)[..., None] + k[..., None] * .96
    return o
def karten(o, n, hell=(1.0, 1.0), rand=(.55, .55), z=(1.0, 1.0)):
    """Jeder Tag steht über seiner Bildhälfte: links der Lauf, rechts das Rennrad. Sie schieben sich von den Seiten herein"""
    for i, name in enumerate(('do', 'fr')):
        e = [max(0.0, 1 - (n + u - PLAN + 3 - 2 * i) / 6) ** 2.2 for u in np.linspace(0, .5, 49)]; q, m = einheit(name)
        o = np.mean([lege_karte(o, (q * hell[i], m), 270 + 540 * i + (2 * i - 1) * 640 * v, OBEN + len(m) / 2, z[i], rand[i], .6) for v in (e if e[0] else e[:1])], 0)
    return o
MINUTEN = {'do': (55, 1266, 1331, 1810), 'fr': (60, 1662, 1706, 1796)}; LOEST, AUF, SUMME = 91, 97, 116; GROSS, ZEILE_ = 80, 778      # was in den zwei Karten steht, und wo (x von, x bis, y im Bildschirmfoto); ab wann es sich löst, wann die Karten aufleuchten und wann die Summe steht; Höhe und Grundlinie der Rechnung
def dauer(name):
    """Mitte und Unterkante der Dauer in der Karte"""
    _, a, b, y = MINUTEN[name]; x0 = 14 if name == 'do' else 554; return x0 + (a - SPALTE[name]) * MASS, x0 + (b - SPALTE[name]) * MASS, OBEN + (y - ZEILE[0]) * MASS
def strich(o, name, t):
    """unterstreicht die Dauer in der Karte: Sie wird gleich mitgezählt"""
    a, b, y = dauer(name); b = a + (b - a) * sanft(t / 4); Y = np.arange(H, dtype=np.float32)
    k = (np.clip(X - a + .5, 0, 1) * np.clip(b - X + .5, 0, 1))[None] * (np.clip(Y - y + .5, 0, 1) * np.clip(y + 5 - Y + .5, 0, 1))[:, None]; return o * (1 - k)[..., None] + k[..., None] * .985
def rechnung(o, n):
    """Bei «nur» lösen sich die zwei Dauern aus den Karten, bei «beides» stehen sie gross da, bei «zählen» rücken sie zur Summe zusammen. Rechnung und Summe stehen je eine halbe Sekunde, kürzer liest sie niemand"""
    assert sum(v[0] for v in MINUTEN.values()) == 115                                          # 1 Std 55 Min
    if n < LOEST: return o
    if n >= SUMME: t = n - SUMME; z = 1 + .16 * np.exp(-t / 2.0) * np.cos(t * 1.1); return pille(o, 'w-summe', z)
    b = {k: breite(k, GROSS) for k in ('w-55min', 'w-plus', 'w-1std')}; luecke = .32 * GROSS; x = 505 - (sum(b.values()) + 2 * luecke) / 2; a = 0
    for i, (k, name) in enumerate((('w-55min', 'do'), ('w-plus', None), ('w-1std', 'fr'))):
        ziel = x + b[k] / 2; x += b[k] + luecke; q = 0; proben = np.linspace(0, .5, 13)
        for u in proben:
            zu = max(0.0, (n + u - SUMME + 4) / 4) ** 2.2; m = ziel + (505 - ziel) * zu                                                  # rückt zusammen
            if name is None: h = GROSS * min(1.0, max(0.0, (n + u - LOEST - 5) / 1.5)) * (1 - zu); q = q + (ebene(k, h, m, ZEILE_ - (GROSS - h) / 2) if h > 4 else 0); continue
            t = min(1.0, max(0.0, (n + u - LOEST - i) / 5)); e = 1 - (1 - t) ** 3; x0, x1, y0 = dauer(name); h = 26 + (GROSS - 26) * e; q = q + ebene(k, h, (x0 + x1) / 2 + (m - (x0 + x1) / 2) * e, y0 - 8 + (ZEILE_ - y0 + 8) * e) * min(1.0, t * 3)
        a = np.maximum(a, q / len(proben))
    return setze(o, a, schatten=.7)
def pille(o, name, z):
    """die Summe, dunkel auf Weiss. Sie gehört nicht zur App-Ansicht und steht darum abgesetzt darunter"""
    r, halb, y = 66 * z, (breite(name, GROSS) / 2 - 26) * z, ZEILE_ - GROSS / 2; Y = np.arange(H, dtype=np.float32)[:, None]; d = np.sqrt(np.maximum(np.abs(X - 505)[None] - halb, 0) ** 2 + (Y - y) ** 2); a = np.clip(r - d + .5, 0, 1)
    s = np.clip(1 - (d - r) / 40, 0, 1) ** 2 * .5; o = o * (1 - s * (1 - a))[..., None]; o = o * (1 - a)[..., None] + a[..., None] * .985; k = (ebene(name, GROSS * z, 505, y + GROSS * z / 2) * a)[..., None]; return o * (1 - k) + np.float32([.055, .059, .102]) * k
def hinweis(o, st=1.0): return setze(o, ebene('k-demo', 24, 505, 628) * st * .9, schatten=2.0, weit=12)
def plan(n):
    """Die zwei Tage aus dem Plan der App, über den laufenden Hälften. Bei «beides» leuchten beide auf, bei «zählen» steht die Summe darunter"""
    o = fuss(doppel(n)) * (.60 - .22 * sanft((n - PLAN + 3) / 8)); t = [n - AUF - 2 * i for i in (0, 1)]; auf = [sanft((k + 3) / 3) for k in t]
    o = karten(o, n, rand=[.55 + .40 * k for k in auf], z=[1 + .02 * np.exp(-max(0, k) / 3.0) * np.cos(max(0, k) * .9) * a for k, a in zip(t, auf)])
    for i, name in enumerate(('do', 'fr')): k = n - LOEST - 2 * i + 3; o = strich(o, name, k) if k > 0 else o
    o = rechnung(hinweis(o, sanft((n - PLAN - 1) / 5)), n); zeit = dict(SATZ)
    for namen, hh, yy in ((('w-dein', 'w-plan', 'w-muss'), 98, 976), (('w-nur', 'w-beides2'), 147, 1154), (('w-zaehlen',), 176, 1428)): o = reihe(o, n, [(k, zeit[k]) for k in namen], hh, yy, luecke=.36 * hh if hh < 100 else .28 * hh, hoch=1.3)
    return o
# ---------------------------------------------------------------- 3. heute, morgen: drei Schläge, jeder näher, gegen eine ruhige Einstellung
def lauf(n):
    """Ein einziger Clip in Echtzeit: Seine Schritte fallen auf die Schläge, und auf jedem Schlag rückt das Bild näher. Mit zwei Clips hintereinander wechselte der Fuss mitten im Satz, das sah aus wie ein Stolperer"""
    z, um, dy = (1.14, (540, 1400), -40) if n < 143 else (1.40, (540, 1400), -60) if n < 154 else (1.76, (560, 1500), -240); return seite(farbe(clip('IMG_1395')[n - 113], .92), 540, z, um, dy, 540)
HEBT = PchipInterpolator([0, 10, 17, 31, 38, 46, 60, 106], [90, 150, 243, 243, 200, 60, -200, -270])
def ruhig(n):
    """Eine einzige Einstellung bis zum Schluss, in Echtzeit und nur mit echten Bildern: Zwischen zwei Bildern gerechnete Speichen flimmern. Das Rad rollt in der Abendsonne, dann hebt sich die Kamera zum Horizont"""
    p = n - MORGEN + 3; return seite(farbe(clip('IMG_1269')[p], .92), 540, 1.27, (540, 900), float(HEBT(p)), 540)
def tage(o, n):
    """Die zwei Tage bleiben stehen. Es leuchtet immer der, von dem die Stimme spricht"""
    m = sanft((n - MORGEN + 3) / 5); t = n - (HEUTE if n < MORGEN else MORGEN); p = 1 + .02 * np.exp(-max(0, t) / 2.6) * np.cos(max(0, t)); h = sanft((n - HEUTE + 1) / 3)
    o = karten(o, n, (1 - .62 * m, 1 - .62 * (1 - m) * h), (.95 - .70 * m, .25 + .70 * m), (p, 1) if n < MORGEN else (1, p)); o = hinweis(o)
    if n < MORGEN: o = reihe(o, n, [('w-heute', HEUTE), ('w-hart', 139)], 138, 830, hoch=1.35); return reihe(o, n, [('w-laufen2', 148)], 198, 1074, hoch=1.45)
    o = reihe(o, n, [('w-morgen', 167), ('w-locker', 178)], 104, 796, hoch=1.3); return reihe(o, n, [('w-velo2', 190)], 262, 1094, hoch=1.35)
def dunkel(o, st, y0=0, y1=H, weich=160): y = np.arange(H, dtype=np.float32); return o * (1 - st * sm(y, y0 - weich, y0 + 1) * (1 - sm(y, y1 - 1, y1 + weich)))[:, None, None]
def bild(n):
    if n < PRALL: return fragewort(dunkel(frage(n), .20), n)
    if n < BRUCH: return ruck(blitz(scheibe().risse((n - PRALL + 1) / 3), n), n, [(PRALL, 1.7)])
    if n < PLAN:
        o = fuss(dunkel(blitz(doppel(n), n), .20 + .5 * (1 - sanft((n - BRUCH) / 15)))); o = scheibe().flug(o, n - BRUCH) if n < BRUCH + 22 else o;      # hinter den Scherben ist es zuerst dunkel, sonst gehen die grauen links im grauen Asphalt unter
        return ruck(antwort(o, n), n, [(PRALL, 1.7), (MACH, .7), (BEIDES, .9)])
    if n < HEUTE: return ruck(plan(n), n, [(BEIDE, .6), (ZAEHLEN, .9)])
    if n < MORGEN: return ruck(tage(fuss(lauf(n) * .65, 1120, 1880), n), n, [(HEUTE, .8), (139, .7), (143, .5), (148, .8), (154, .5)])
    o = fuss(ruhig(n) * .76)
    if n < KARTE: return tage(o, n)
    u = sanft((n - KARTE + 1) / 7); return karte(o * (1 - u * (.12 + .52 * sm(np.arange(H, dtype=np.float32), 560, 900)))[:, None, None], n, KARTE, SCHLAG)
def bedarf(): return {}      # nichts für die Modelle (werkzeug.py): Dieser Reel steht nur auf echten Bildern
def fertig(n): return (korn(bild(n), n, .006) * 255 + .5).clip(0, 255).astype(np.uint8)
if __name__ == '__main__': film(fertig, 'velo', dict(PRALL=PRALL, BRUCH=BRUCH, MACH=MACH, BEIDES=BEIDES, PLAN=PLAN, HEUTE=HEUTE, MORGEN=MORGEN, KARTE=KARTE, ENDE=ENDE, s=round(ENDE / 30, 2)))
