"""Reel «15. Januar: du fehlst»: Bild für Bild"""
from luft import *
from festkamera import fest
from staub import verwehe
from werkzeug import stelle, matte
from karte import karte
from scipy.interpolate import PchipInterpolator
cv2.setNumThreads(1)
SCHLAG = 10.4                                        # Bilder je Schlag: 173 Schritte in der Minute, gemessen im Originalton
def g(k): return 12 + k * SCHLAG                     # Raster: Schlag 0 ist der Schnitt auf die Strasse, genau auf einem Aufsetzer
STRASSE, EIN, DU, FEHLST, WIND, WALD, SO, WIEDER, EIN2, NOCH, DA, KARTE, ENDE = 12, 33, 38, 44, 53, 74, 121, 168, 178, 214, 221, 241, 300
ANFANG = [('w-dein', 0), ('w-vorsatz', 5), ('w-laufen3', 21)]      # mit der Stimme, über den Schnitt hinweg. Steht, bis das Datum einrastet: Dann ist alles weg, auch die Musik
WORTE = [('w-so', 121), ('w-dass', 127), ('w-du', 132), ('w-noch', 136), ('w-reden', 141), ('w-kannst', 149)]
MALT = [('t-fang', 73, 77.5), ('t-lang', 79, 87.5), ('t-an', 92, 95.5)]
# Zeitkurven: Bild im Reel -> Stelle im Clip. Die Aufsetzer liegen auf den Schlägen.
T_SCHUH = lambda n: 71 + 1.5 * n
T_WEG = lambda n: 15.0 + (n - STRASSE)
_wald = PchipInterpolator([70, 74.4, 84.8, 105.6, 112.5, 121.5, 136.8, 162.8, 169], [53, 57.4, 67.8, 78.2, 81.4, 134, 140.6, 151, 153.4])
# Wo ein Fuss schnell schwingt, verschmiert das Zwischenbild. Dort stehen ausgesuchte Stellen: echte Bilder oder solche, die in halber Grösse gerechnet sauber sind (HALB)
AUSGESUCHT = {109: 79.34, 110: 79.66, 111: 80.0, 137: 140.7, 144: 143.8, 145: 144.0, 148: 145.0, 149: 146.0, 150: 146.8, 151: 147.0, 152: 147.3, 153: 147.4, 163: 151.0, 164: 151.3, 165: 151.8}; HALB = {137, 144, 152, 153, 164, 165}
T_WALD = lambda n: AUSGESUCHT.get(n, _wald(n))
# Beim zweiten Durchlauf schwingt der hintere Fuss zwischen Clipbild 20 und 23 zu schnell für gerechnete Zwischenbilder: dort Echtzeit, je Bild ein echtes. Mit «NOCH» beginnt die Zeitlupe. In Clipbild 11 kommt die Person ins Bild: Auf 190 steht darum genau dieses
_da = PchipInterpolator([190, 200, 207, 208, 209, 210, 211, 212], [11, 15.5, 18.77, 19.28, 20, 21, 22, 23])
_lupe = {213: 23.69, 214: 24, **{n: round(24.12 + .03 * (n - 215), 2) for n in range(215, KARTE)}}      # läuft langsam weiter, bis die Karte kommt: Die Tage rasen, die Person ist noch da, mit beiden Füssen im Bild. Gleich vor und nach einem echten Bild rechnet das Modell fast keine Bewegung, darum springt die Zeitlupe von 24 auf 24.12: Sonst stockt sie dort
T_DA = lambda n: 2 if n < 190 else 14.2 if n == 197 else _lupe[n] if n in _lupe else _da(n)      # vorher leere Strasse; 14.2: dort ist die Schuhspitze ganz
# Zählwerk: Bild im Reel -> Zahl
def zug(von, bis, *mitte):
    """Ein Durchlauf in einem Zug: die Kurve und für den Ton, wann welche Zahl vorbeikommt"""
    n, z = zip(von, *mitte, bis); k = PchipInterpolator(n, z); f = np.linspace(n[0], n[-1], 400); return k, n[0], n[-1], [(float(np.interp(i, k(f), f)), i) for i in range(int(np.ceil(z[0])), 16)]
ROLLE1 = zug((22.5, 1), (EIN, 15), (25, 3), (30, 11.5))                # «1.» steht, bis der Satz fertig ist. Erst dann rasen die Tage: Vorher liest das Auge
ROLLE2 = zug((WIEDER, 2.4), (EIN2, 15), (171, 7), (175, 13))           # beim zweiten Mal läuft die Zahl schon beim Schnitt und rastet ein, während die Stimme «Fünfzehnter» sagt
def rolle(plan, n):
    """Stellung des Zählwerks am Anfang und am Ende der Belichtung"""
    k, von, bis, _ = plan
    if n < von: return (float(k(von)),) * 2
    if n < bis: z = round(float(k(n + .3))); return z - .20, z + .05                             # je Bild eine ganze Zahl, nur leicht verwischt: So liest man, dass Tage vergehen
    return (15 + dict(zip((1, 2, 3), (.07, .03, -.015))).get(n - bis, 0),) * 2                  # rastet ein: einmal kurz darüber hinaus
_f, _h, _m = {}, {}, {}
def clip(n):
    if n not in _f: _f[n] = lade(n)
    return _f[n]
def roh(n): return lambda i: clip(n)[i]
# ---------------------------------------------------------------- das Datum auf der Strasse
YO, YU, FUGE, ANTEIL, BR = 1022, 1398, .10, .57, 820
class Rad:
    """Die Zahl als Zählwerk, auf den Boden gemalt: 15 Zahlen auf einem Band, das unter einem Fenster durchläuft"""
    RAND = 130
    def __init__(s):
        a15 = zuschnitt('z-15'); ym = YO + (YU - YO) * ANTEIL; s.z = Schriftzug('z-15', 380, 505, 505, BR * .56, ym - (YU - YO) * FUGE, YO); s.th, s.tw = s.z.a.shape; s.band = []
        for k in range(1, 16):
            a = zuschnitt(f'z-{k}'); b = min(s.tw, int(s.tw * (a.shape[1] / a.shape[0]) / (a15.shape[1] / a15.shape[0]))); q = np.zeros((s.th, s.tw), np.float32); x = (s.tw - b) // 2; x0, x1 = max(0, x), min(s.tw, x + b); t = cv2.resize(a, (b, s.th), interpolation=cv2.INTER_AREA).astype(np.float32) / 255; q[:, x0:x1] = t[:, x0 - x:x0 - x + x1 - x0]; s.band.append(cv2.GaussianBlur(q, (0, 0), 1.1))
        s.n = rauschen(s.th + 2 * s.RAND, s.tw); s.P = s.z.P @ np.array([[1, 0, 0], [0, 1, -s.RAND], [0, 0, 1.0]]); y = np.arange(s.th + 2 * s.RAND); s.w = (np.clip(y / s.RAND, 0, 1) * np.clip((len(y) - 1 - y) / s.RAND, 0, 1))[:, None] ** .7
    def bei(s, p0, p1):
        k = max(1, int(np.ceil(abs(p1 - p0) * 14))); aus = np.zeros((s.th + 2 * s.RAND, s.tw), np.float32); schritt = int(s.th * 1.24)
        for p in np.linspace(p0, p1, k):
            for i in (int(np.floor(p)), int(np.floor(p)) + 1):
                if not 1 <= i <= 15: continue
                o = int(round((p - i) * schritt)) + s.RAND; a, b = max(0, o), min(aus.shape[0], o + s.th)
                if b > a: aus[a:b] += s.band[i - 1][a - o:b - o]
        z = object.__new__(Schriftzug); z.a = (aus / k * (s.w if p1 != p0 or p0 % 1 else 1)).clip(0, 1); z.n, z.P = s.n, s.P; return z
_r = {}
def datum(q, plan, n, deck=1.0):
    """malt «n. JANUAR» auf den Boden; die Zahl steht oder läuft"""
    if not _r: _r['rad'] = Rad(); _r['j'] = Schriftzug('t-januar', 380, 505, 505, BR, YU, YO + (YU - YO) * ANTEIL)
    return lege(q, [(_r['rad'].bei(*rolle(plan, n)), deck), (_r['j'], deck)], np.eye(3))
# ---------------------------------------------------------------- 1. der Schuh
def fuss(q): return q * (1 - .55 * sm(np.arange(H, dtype=np.float32), 1430, 1760))[:, None]      # unten liegen die Beschriftung und die Knöpfe der App
def schuhmaske(f):
    """nur der rote Schuh und die Bändel, nicht die Haut"""
    k = cv2.GaussianBlur(f, (0, 0), 1.2).astype(np.float32) / 255; mx, mn = k.max(2), k.min(2); sat = (mx - mn) / (mx + 1e-5); r, gr, b = k[..., 2], k[..., 1], k[..., 0]
    m = sm(sat, .56, .68) * sm(r, .28, .42) * sm(r - gr, .26, .38); n, lab, st, _ = cv2.connectedComponentsWithStats((m > .5).astype(np.uint8)); gross = np.isin(lab, [c for c in range(1, n) if st[c, 4] > 9000]).astype(np.uint8)
    zu = cv2.morphologyEx(gross, cv2.MORPH_CLOSE, np.ones((41, 41), np.uint8)); nah = cv2.GaussianBlur(cv2.dilate(gross, np.ones((9, 9), np.uint8)).astype(np.float32), (0, 0), 2)
    innen = cv2.GaussianBlur(cv2.erode(zu, np.ones((13, 13), np.uint8)).astype(np.float32), (0, 0), 3) * sm(sat, .28, .45) * sm(r - gr, .10, .2)
    # weiter unten ist nur noch Schuh, keine Hand: Dort zählt alles innerhalb der Umrisse, auch der helle Streifen und die überstrahlte Kante der Sohle
    hell = cv2.morphologyEx(((r > .5) & (cv2.dilate(gross, np.ones((61, 61), np.uint8)) > 0) & (np.arange(H)[:, None] > 430)).astype(np.uint8), cv2.MORPH_OPEN, np.ones((9, 9), np.uint8))
    voll = cv2.drawContours(np.zeros_like(zu), cv2.findContours(zu | hell, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_NONE)[0], -1, 1, -1); voll = cv2.GaussianBlur(cv2.erode(voll, np.ones((5, 5), np.uint8)).astype(np.float32), (0, 0), 1.5)
    tief = sm(np.arange(H, dtype=np.float32), 400, 470)[:, None]; return np.maximum(m * nah, innen * (1 - tief) + voll * tief).clip(0, 1)
def schuh(n):
    """ganz nah: Der vordere Schuh allein füllt mehr als 40 % des Bildes. Die Kamera geht ihm nach und weiter heran"""
    z = 1.70 + .008 * n; o = cv2.warpAffine(stelle('IMG_7448', roh('IMG_7448'), T_SCHUH(n)), np.float32([[z, 0, 540 - z * (525 + 4.5 * n)], [0, z, 1086 - z * (1270 - 3.4 * n)]]), (B, H), flags=cv2.INTER_CUBIC, borderMode=cv2.BORDER_REPLICATE)
    m = schuhmaske(o); q = kontrast(grau(o)); q = fuss(q)
    if n < 4: y = (110, 72, 52, 46)[n]; k = cv2.GaussianBlur(o[:y, 700:], (0, 0), 1.2).astype(np.float32) / 255; m[:y, 700:] *= 1 - sm(k[..., 1], .08, .16) * sm(k[..., 0] - k[..., 1], -.07, -.02) * (1 - sm(np.arange(700, B, dtype=np.float32), 930, 950) * sm(np.arange(y, dtype=np.float32), 40, 55)[:, None])      # die Finger vor dem zweiten Schuh leuchten sonst rot
    vor = cv2.GaussianBlur(cv2.dilate((m > .5).astype(np.uint8), np.ones((5, 5), np.uint8)).astype(np.float32), (0, 0), 1.5); d = datum(q, ROLLE1, n); q = d * (1 - vor) + q * vor
    return misch(q, o, m)
# ---------------------------------------------------------------- 2. die Strasse, einmal leer und einmal nicht
T_WOLKEN = PchipInterpolator([12, 21, 25, 32, 36, 74, 168, 178, 190, 200, 213, 220, 241], [0, 60, 330, 1080, 1290, 1390, 2300, 3200, 3860, 4110, 4180, 4400, 5900])      # rasen, solange die Zahl läuft, und nochmals, während die Person in Zeitlupe weiterläuft
_s = {}
def wolken(q, f, m, n):
    """Die Tage rasen vorbei: Der Himmel aus demselben Clip zieht im Zeitraffer, und Licht und Schatten laufen über Feld und Strasse"""
    y = np.arange(H, dtype=np.float32)[:, None]; x = np.arange(B)
    if not _s:                                       # bis Zeile 300 ist nur Himmel, darunter gespiegelt weitergeführt; seitlich gespiegelt, damit er ohne Naht umläuft
        g = kontrast(grau(fest('A').platte.clip(0, 255).astype(np.uint8)))[:300]; t = cv2.GaussianBlur(np.vstack([g, g[:-161:-1]]), (0, 0), 9); t -= t.mean(); z = cv2.GaussianBlur(np.tile(np.hstack([t, t[:, ::-1]]).mean(0)[None], (1, 3)), (0, 0), 70)[0, 2 * B:4 * B]
        _s.update(alt=t, fern=np.hstack([t, t[:, ::-1]]), nah=np.hstack([t[::-1, ::-1], t[::-1]]), licht=z / np.abs(z).max())
    o = float(T_WOLKEN(n)); neu = 1.4 * _s['fern'][:, (x - int(o)) % (2 * B)] + 1.0 * _s['nah'][:, (x - int(o * 1.4) - 500) % (2 * B)]
    a = sm(cv2.GaussianBlur(grau(f)[:460], (0, 0), 1), .48, .58) * sm(-y[:460], -440, -400) * (1 - m[:460]); q = q.copy(); q[:460] += a * (neu - _s['alt'])
    l = 1.2 * min(o, 4180 + .35 * (o - 4180))        # in der Zeitlupe rast nur noch der Himmel: Zögen auch die Schatten so schnell, flackerte die Strasse
    return q * (1 + .10 * _s['licht'][(x[None] - int(l) + (y / 2).astype(int)) % (2 * B)] * sm(y, 380, 620))
def farbig(f):
    """Jacke und Schuhe. Vor Himmel und Wald entscheidet der Abstand zur leeren Platte: Die Jacke ist wärmer als alles dahinter, auch wo sie im Gegenlicht fast weiss ist"""
    m = laeufer_maske(f); warm = lambda q: np.subtract(*cv2.split(cv2.GaussianBlur(q[:460].astype(np.float32) / 255, (0, 0), 1))[::-2]); nah = cv2.dilate((m[:460] > .5).astype(np.uint8), np.ones((61, 61), np.uint8))
    m[:460] = np.maximum(m[:460], sm(warm(f) - warm(fest('A').platte.clip(0, 255)), .10, .28) * nah * sm(-np.arange(460, dtype=np.float32)[:, None], -440, -410)); return m
def strasse(n, p, plan, dunkel=0.0, f=None):
    if f is None: f = fest('A').stelle(p) if p < 43 else fest('A').platte.clip(0, 255).astype(np.uint8)
    m = farbig(f); q = fuss(wolken(kontrast(grau(f)), f, m, n) * (.90 - dunkel))
    return misch(datum(q, plan, n), f, m), f
def bild(n):
    if n < STRASSE: return vorsatz(schuh(n), n)
    if n < WALD:
        d = float(sm(np.float32(n), DU - 2.5, DU + 2)) * (.40 + .001 * (n - DU)); o, _ = strasse(n, T_WEG(n), ROLLE1, d)
        o = vorsatz(o, n)
        for name, n0, h, x, y in (('w-du', DU, 430, 505, 706), ('w-fehlst', FEHLST, 205, 505, 952)):
            if name == 'w-du' and n >= WIND: o = verwehe(o, n, name, h, x, y, WIND, WIND + 13); continue      # der Wind trägt das «DU» fort, übrig bleibt «FEHLST.»
            a = wortbild(n, n0, name, h, x, y, atmen=0 if name == 'w-du' else .0009)
            if a is not None: o = setze(o, a, spiegel=(y, .30, 60) if name == 'w-fehlst' else None)
        return zoom(ruck(o, n, [(21, .6), (EIN, .45), (DU, 1.0), (FEHLST, .8)]), 1 + .05 * (n - STRASSE) / (WALD - STRASSE))
    if n < WIEDER: return wald(n)
    if n < KARTE: return wieder(n)
    return karte(davon(n), n, KARTE, SCHLAG)
def vorsatz(o, n):
    """DEIN VORSATZ: LAUFEN. steht vor der Person: Damit ist auch ohne Ton klar, wer am 15. fehlt. Die Abdunklung geht in die des «DU» über, sonst blitzt der Himmel dazwischen auf"""
    st = .16 if n < STRASSE else .34 * (1 - float(sm(np.float32(n), DU - 2.5, DU + 2)))
    if st > 0: o = o * (1 - st * sm(-np.arange(H, dtype=np.float32), -860, -620))[:, None, None]
    if n >= EIN: return o
    b = [breite(k, 112) for k, _ in ANFANG[:2]]; x = 505 - (sum(b) + 34) / 2
    for (k, n0), hh, x_, y in ((ANFANG[0], 112, x + b[0] / 2, 372), (ANFANG[1], 112, x + b[0] + 34 + b[1] / 2, 372), (ANFANG[2], 204, 505, 614)):
        a = wortbild(n, n0, k, hh, x_, y, hoch=1.4)
        if a is not None: o = setze(o, a, schatten=.6)
    return o
def pose(n, p):
    if n not in _h: _h[n] = spur(n)
    h = _h[n]; a = int(np.floor(p)); c = min(a + 1, max(h)); t = p - a; q = h[a] * (1 - t) + h[c] * t; return q / q[2, 2]
def waldclip(p, halb=False):
    """Bild aus dem Waldclip. An einer Stelle ist der hintere Schuh in halber Grösse gerechnet sauberer als in voller"""
    f = stelle('IMG_7456', roh('IMG_7456'), p, halb)
    if halb or abs(p - 144.36) > .02: return f
    w = np.zeros((H, B), np.float32); w[740:950, 500:660] = 1; w = cv2.GaussianBlur(w, (0, 0), 14)[..., None]; return (f * (1 - w) + stelle('IMG_7456', roh('IMG_7456'), p, True) * w + .5).astype(np.uint8)
def jacke(p, halb=False):
    """Jacke und Schuhe im Waldclip, je Bild (halbe Grösse). Wie sie entstand: ../CLIPS.md"""
    if not _m: q = np.load(daten('IMG_7456.jacke.npz')); _m.update({int(k): q[k] for k in q.files})
    klein = lambda i: np.repeat(cv2.resize(_m[i], (540, 960))[..., None], 3, 2); k = stelle('IMG_7456-jacke', klein, p, halb)[..., 0]
    k = cv2.GaussianBlur(cv2.resize(k, (B, H), interpolation=cv2.INTER_CUBIC).astype(np.float32) / 255, (0, 0), 1.6).clip(0, 1)
    if .04 <= p % 1 <= .96 and p > 112: a = int(p); k = schuhe(k, klein(a)[..., 0], klein(a + 1)[..., 0], waldclip(p, halb))
    return k
def schuhe(k, vor, nach, f):
    """zwischen zwei echten Bildern kommt die Maske der Schuhe aus der Farbe im Bild selbst: Die Füsse sind zu schnell, um die Maske zu verschieben. Wo der Schuh davor und danach steht, steht er auch dazwischen"""
    voll = np.flatnonzero((k > .3).sum(1) > 6); luecke = np.flatnonzero(np.diff(voll) > 40)
    if not len(luecke): return k
    y0 = int(voll[luecke[0]]) + 20; nah = cv2.dilate(cv2.resize(np.maximum(vor, nach), (B, H)), np.ones((61, 61), np.uint8)) > 100; kern = cv2.resize(np.minimum(vor, nach), (B, H)).astype(np.float32) / 255; q = cv2.GaussianBlur(f, (0, 0), 1).astype(np.float32) / 255; b, g, r = q[..., 0], q[..., 1], q[..., 2]
    m = (sm(r - np.maximum(g, b), .14, .26) * sm(b - g, -.05, .0) * nah).astype(np.float32); m = np.maximum(m, kern * sm(r - np.maximum(g, b), .14, .26)); m = cv2.morphologyEx(m, cv2.MORPH_CLOSE, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (27, 27))); m = cv2.GaussianBlur(m, (0, 0), 1.6); return np.concatenate([k[:y0], m[y0:]])
_z = {}
def male(q, p, n):
    """FANG LANGSAMER AN. auf die Waldstrasse, Wort für Wort aufgewalzt"""
    if not _z: _z.update({k: Schriftzug(k, 330, 505, 492, b, yb, yt) for k, b, yb, yt in (('t-fang', 435, 960, 790), ('t-lang', 756, 1196, 987), ('t-an', 372, 1415, 1229))})
    H_ = pose('IMG_7456', p) @ np.linalg.inv(pose('IMG_7456', 70)); zz = []
    for k, a, b in MALT:
        t = (n - a) / (b - a)
        if t <= 0: continue
        z = _z[k]
        if t < 1: y = object.__new__(Schriftzug); w = z.a.shape[1]; y.a = z.a * np.clip((t * 1.12 * w - np.arange(w)) / (.10 * w), 0, 1)[None]; y.n, y.P = z.n, z.P; z = y
        zz.append((z, 1))
    return lege(q, zz, H_) if zz else q
def nur_orange(m, f):
    """In der Jacke liegen die schwarzen Handschuhe, vom Stoff violett angeleuchtet: Dort bleibt es schwarzweiss. Auch der Stoff ist im Schatten violett, aber viel röter als der Handschuh. Die Schuhe weiter unten sind selbst rosa und bleiben, wie sie sind"""
    voll = np.flatnonzero((m > .3).sum(1) > 6); luecke = np.flatnonzero(np.diff(voll) > 40)
    if not len(luecke): return m
    y0 = int(voll[luecke[0]]) + 20; q = cv2.GaussianBlur(f[:y0], (0, 0), 1.2).astype(np.float32) / 255; m = m.copy(); m[:y0] *= np.maximum(sm(q[..., 1] - q[..., 0], .0, .07), sm(q[..., 2] - q[..., 1], .30, .40)); return m
def waldbild(p, n, halb=False, schrift=None):
    f = waldclip(p, halb); m = nur_orange(jacke(p, halb), f); q = fuss(kontrast(grau(f) * .93) * .66)
    return misch(male(q, p if schrift is None else schrift, n), f, m)
def raffer(n):
    """Zeitraffer bis zur Person: die Stellen, die während der Belichtung vorbeiziehen"""
    a, b = float(T_WALD(n)), float(T_WALD(n + .85)); return sorted({round(q * 2) / 2 for q in np.linspace(a, b, 15)})
HUB = PchipInterpolator([112, 117, 122, 126, 134, 146, 150, 154, 158, 162, 168], [0, 25, 78, 100, 118, 126, 132, 152, 164, 188, 200])      # so weit rückt das Bild nach oben: Die Füsse bleiben über Zeile 930, darunter ist Platz für den Satz
def wald(n):
    if 112 < n < 122: o = np.mean([waldbild(q, n, True, r) for q in raffer(n) for r in (q - .125, q + .125)], 0)
    else: p = float(T_WALD(n)); o = waldbild(p, n, n in HALB)
    if n > 112: o = cv2.warpAffine(o, np.float32([[1, 0, 0], [0, 1, -float(HUB(n))]]), (B, H), flags=cv2.INTER_LINEAR, borderMode=cv2.BORDER_REFLECT)
    return ruck(worte(o, n), n, [(SO, .5), (dict(WORTE)['w-reden'], .8)]) if n >= SO - 2 else o
def worte(o, n):
    """SO, DASS DU NOCH REDEN KANNST. steht gross und frei unter den Füssen, Wort für Wort mit der Stimme"""
    luecke = 27; reihen = [(['w-so', 'w-dass', 'w-du', 'w-noch'], 1062, 95), (['w-reden'], 1296, 212), (['w-kannst'], 1424, 106)]; zeit = dict(WORTE)
    o = o * (1 - .42 * float(sm(np.float32(n), SO - 2, SO + 4)) * sm(np.arange(H, dtype=np.float32), 880, 1010))[:, None, None]
    for namen, y, hh in reihen:
        b = [breite(k, hh) for k in namen]; x = 505 - (sum(b) + luecke * (len(b) - 1)) / 2
        for k, w in zip(namen, b):
            a = wortbild(n, zeit[k], k, hh, x + w / 2, y, dauer=2.5, hoch=1.35); x += w + luecke
            if a is not None: o = setze(o, a, schatten=.45)
    return o
def wieder(n):
    A, p = fest('A'), float(T_DA(n)); f, vor = A.lupe(p) if n in _lupe else (None, None); o, f = strasse(n, p, ROLLE2, f=f)
    if n >= NOCH - 3:
        vor = np.maximum(matte('IMG_7455-fest', A.echt, p, A.stelle) if vor is None else vor, farbig(f)); d = float(sm(np.float32(n), NOCH - 2.5, NOCH + 3)) * .30; o = o * (1 - d * (1 - vor))[..., None]
        for name, n0, h, x, y in (('w-noch', NOCH, 214, 62 + breite('w-noch', 214) / 2, 490), ('w-da', DA, 320, 62 + breite('w-da', 320) / 2, 884)):      # links, damit die Person rechts daneben Platz hat: Der Punkt steht frei vor der Ferse
            a = wortbild(n, n0, name, h, x, y, hoch=1.45)
            if a is not None: o = setze(o, a, vor=vor, spiegel=(y, .3, 60) if name == 'w-da' else None)
    return zoom(ruck(o, n, [(EIN2, .45), (NOCH, 1.0), (DA, .8)]), 1 + .05 * (KARTE - 1 - n) / (WALD - STRASSE))      # die Kamera weicht zurück, so bleibt rechts Platz für die Person
def davon(n):
    """hinter der Schlusskarte läuft die Person weiter in den Wald"""
    p = min(214, 151 + n - KARTE); f = clip('IMG_7456')[p]; y = np.arange(H, dtype=np.float32); q = kontrast(grau(f) * .93) * (.62 - .40 * sm(y, 560, 900))[:, None]; return misch(q, f * (.92 - .72 * sm(y, 560, 800))[:, None, None], jacke(p))
def bedarf():
    """was die beiden Modelle vorrechnen müssen (werkzeug.py)"""
    A = fest('A'); wald_ = [float(T_WALD(n)) for n in [*range(WALD, 113), *range(122, WIEDER)]]; rafft = sorted({q for n in range(113, 122) for q in raffer(n)}); da = [float(T_DA(n)) for n in range(190, KARTE)]
    wald_ = [(p, n in HALB) for p, n in zip(wald_, [*range(WALD, 113), *range(122, WIEDER)])]
    zw = [lambda n=n: stelle('IMG_7448', roh('IMG_7448'), T_SCHUH(n)) for n in range(STRASSE)] + [lambda i=i: A.echt(i) for i in range(0, 32)] + [lambda p=p, h=h: (stelle('IMG_7456', roh('IMG_7456'), p, h), jacke(p, h)) for p, h in wald_] + [lambda p=p: (stelle('IMG_7456', roh('IMG_7456'), p, True), jacke(p, True)) for p in rafft] + [lambda p=p: A.stelle(p) for p in da]
    return dict(zw=zw, matte=[lambda p=p: matte('IMG_7455-fest', A.echt, p, A.stelle) for p in [*(float(T_DA(n)) for n in range(NOCH - 3, KARTE)), 25]], gruen=[lambda p=p: A.lupe(p) for p in _lupe.values()])
def fertig(n): return (korn(bild(n), n) * 255 + .5).clip(0, 255).astype(np.uint8)
if __name__ == '__main__': film(fertig, 'januar', dict(EIN=EIN, DU=DU, WALD=WALD, SO=SO, WIEDER=WIEDER, NOCH=NOCH, KARTE=KARTE, ENDE=ENDE, s=round(ENDE / 30, 2)))
