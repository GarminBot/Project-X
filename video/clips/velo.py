"""Reel «Laufen oder Velo?»: Bild für Bild"""
from malen import *
cv2.setNumThreads(1)
SCHLAG = 10.8                                         # 167 Schritte in der Minute, am Schuh gemessen (Bild 7, 17.8, 28.6 …)
g = lambda b: int(round(2.8 + b * SCHLAG))
SZENEN = [(0, 'schuh', 15), (g(2), 'rad', 60), (g(4), 'schuh', 38), (g(5), 'rad', 20), (g(6), 'schuh', 28), (g(6.5), 'rad', 72), (g(7), 'schuh', 17), (g(7.5), 'rad', 104)]
JA, HOCH, EINS, ANTWORT, KARTE, ENDE = g(8), g(11.5), g(14), g(16), g(22), g(27)
_f = {}
def clip(n):
    if n not in _f: _f[n] = lade(n)
    return _f[n]
def farbe(f, hell=1.0, satt=1.06, kon=1.0):
    """leichte Bearbeitung: etwas dunkler in den Mitten, etwas mehr Farbe"""
    x = f.astype(np.float32) / 255 * hell; x = x + kon * .10 * (x - .5) * (1 - np.abs(2 * x - 1)) * 2; y = (x @ np.float32([.0722, .7152, .2126]))[..., None]; return (y + (x - y) * satt).clip(0, 1)
def einblenden(b, name, hoehe, x, y, deck=1.0, schatten=.55):
    """Text als Einblendung: Höhe der Versalien in Pixeln, Mitte x, Mitte y"""
    t = zuschnitt(name); m = hoehe / t.shape[0]; t = cv2.resize(t, None, fx=m, fy=m, interpolation=cv2.INTER_AREA).astype(np.float32); t /= max(1.0, t.max()); h, w = t.shape; v = np.zeros((H, B), np.float32); x0, y0 = int(x - w / 2), int(y - h / 2); v[y0:y0 + h, x0:x0 + w] = t
    s = cv2.GaussianBlur(v, (0, 0), 26) * schatten + cv2.GaussianBlur(v, (0, 0), 7) * .28; return (b * (1 - (s * deck).clip(0, .8))[..., None]) * (1 - v * deck)[..., None] + (v * deck)[..., None] * .985
def schuh(l): return farbe(clip('IMG_1395')[l], .86)
def rad(r): return farbe(clip('IMG_1001')[r], .92)
def sanft(t): t = float(np.clip(t, 0, 1)); return t * t * (3 - 2 * t)
def bremse(k, bis, weich=16):
    """läuft in Echtzeit und kommt weich zum Stehen: gibt die Stelle im Clip zurück"""
    v = bis - weich / 2
    if k <= v: return k
    u = min(1.0, (k - v) / weich); return v + weich * (u - u * u / 2)
def hol(n, p):
    F = clip(n); a = int(np.floor(p)); t = p - a; a = min(a, len(F) - 1)
    if t < .04 or a + 1 >= len(F): return F[a].astype(np.float32)
    ga, gc = [cv2.cvtColor(F[j], cv2.COLOR_BGR2GRAY) for j in (a, a + 1)]; d = cv2.DISOpticalFlow_create(cv2.DISOPTICAL_FLOW_PRESET_MEDIUM); v = cv2.GaussianBlur(d.calc(ga, gc, None), (0, 0), 3); r = cv2.GaussianBlur(d.calc(gc, ga, None), (0, 0), 3)
    X, Y = np.meshgrid(np.arange(B, dtype=np.float32), np.arange(H, dtype=np.float32)); z = lambda q, fl, s: cv2.remap(q, X - fl[..., 0] * s, Y - fl[..., 1] * s, cv2.INTER_LINEAR, borderMode=cv2.BORDER_REFLECT).astype(np.float32)
    u = sanft((t - .25) / .5); return z(F[a], v, t) * (1 - u) + z(F[a + 1], r, 1 - t) * u
def seite(f, mitte, zoom, um, dy, ziel_x):
    """eine Bildhälfte: Ausschnitt um mitte, vergrössert um den Punkt um (x, y), senkrecht verschoben"""
    M = np.float32([[zoom, 0, ziel_x - um[0] * zoom - (mitte - um[0]) * zoom], [0, zoom, um[1] * (1 - zoom) + dy]]); return cv2.warpAffine(f, M, (B, H), flags=cv2.INTER_CUBIC, borderMode=cv2.BORDER_REFLECT)
L_ENDE, R_ENDE = 125, 103                              # hier bleiben die beiden Kameras stehen
def doppel(n):
    k = n - JA; l = bremse(39 + k, L_ENDE, 10); r = bremse(9 + k, R_ENDE); z = 1.0 + .085 * sanft((n - EINS) / 40) * max(0, (n - EINS)) / (KARTE - EINS)
    u = sanft((n - HOCH - 14) / 34); yl, yr = 862, 880; ziel = 880
    a = seite(farbe(hol('IMG_1395', l), .86), 535, 1.08 * z, (535, yl), (ziel - yl) * u, 270 * 1.0); b = seite(farbe(hol('IMG_1266', r), .92), 520 + 20 * u, 1.10 * z, (540, yr), (ziel - yr) * u, 810)
    w = sanft((n - EINS) / 22); d = 1.5 + 190 * w; x = np.arange(B, dtype=np.float32); m = np.clip((x - 540 + d) / (2 * d), 0, 1); m = (m * m * (3 - 2 * m))[None, :, None]; o = a * (1 - m) + b * m
    if w < 1: li = np.clip(3.2 - np.abs(x - 539.5), 0, 1)[None, :, None] * (1 - w) * .95; o = o * (1 - li) + li
    return o, u, z
def bild(n):
    if n >= KARTE: return cv2.imread(daten('schlusskarte.png')).astype(np.float32) / 255
    if n >= JA:
        o, u, z = doppel(n)
        if n < g(12): o = einblenden(o, 'o-ja', 330, 540, 900, 1 - sanft((n - g(12) + 5) / 5))
        if n >= ANTWORT: o = antwort(o, n, z)
        return o
    k = max(i for i, q in enumerate(SZENEN) if q[0] <= n); v, art, c = SZENEN[k]; o = schuh(c + n - v) if art == 'schuh' else rad(c + n - v)
    if art == 'schuh': return einblenden(o, 'o-laufen', 220, 540, 700)
    if k == 1: return einblenden(einblenden(o, 'o-oder', 220, 540, 575), 'o-velo', 220, 540, 832)
    return einblenden(o, 'o-velo', 220, 540, 700)
def antwort(o, n, z):
    t = sanft((n - ANTWORT) / 6); q = o
    for name, h, y in (('t-mein', 128, 1030), ('t-zaehlt', 128, 1186), ('t-beides', 184, 1374)): q = einblenden(q, name, h, 505, y, t)
    return q
def fertig(n): return (bild(n) * 255 + .5).clip(0, 255).astype(np.uint8)
if __name__ == '__main__': film(fertig, 'velo', dict(szenen=[q[0] for q in SZENEN], JA=JA, HOCH=HOCH, EINS=EINS, ANTWORT=ANTWORT, KARTE=KARTE, ENDE=ENDE, s=round(ENDE / 30, 2)))
