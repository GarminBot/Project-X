"""Reel «1. Januar / 15. Januar»: Bild für Bild"""
from malen import *
from festkamera import fest
from scipy.interpolate import PchipInterpolator
cv2.setNumThreads(1)
SCHLAG = 10.4                                        # Bilder je Schlag: 173 Schritte in der Minute, gemessen im Originalton
def g(k): return int(round(7.2 + k * SCHLAG))        # Raster: Schlag 0 ist der erste Schritt im Bild
B0, Z0, D0, E0, L0, K0, ENDE = 32, 52, g(7), g(13), g(25.5), g(33), g(38)
A_AB, B_AB, E_AB, L_AB, E_BIS = 12, 25, 47, 177, 214
LUPE = PchipInterpolator([L0 - 12, L0, 7.2 + 27 * SCHLAG, 7.2 + 29 * SCHLAG, 7.2 + 31 * SCHLAG, 7.2 + 33 * SCHLAG + .1], [L_AB - 12, L_AB, 183.3, 193.2, 203.7, 213.95])
_f, _h, _m = {}, {}, {}
def clip(n):
    if n not in _f: _f[n] = lade(n); _h[n] = spur(n)
    return _f[n], _h[n]
def pose(n, p):
    _, h = clip(n); a = int(np.floor(p)); c = min(a + 1, max(h)); t = p - a; q = h[a] * (1 - t) + h[c] * t; return q / q[2, 2]
def zug(zahl, yh, y0, y1, xb=505, br=850, fuge=.10, anteil=.57):
    a, r = zuschnitt(zahl), zuschnitt('z-15'); ym = y0 + (y1 - y0) * anteil; brz = br * .56 * (a.shape[1] / a.shape[0]) / (r.shape[1] / r.shape[0])
    return [Schriftzug(zahl, yh, 505, 505, brz, ym - (y1 - y0) * fuge, y0), Schriftzug('t-januar', yh, 505, xb, br, y1, ym)]
_z = {}
def schrift(name):
    if name not in _z:
        if name[0] in 'AB': _z[name] = zug('z-' + name[1:], 380, 1030, 1455)
        elif name == 'E1': _z[name] = (70, [Schriftzug('t-fang', 330, 505, 505, 455, 975, 800), Schriftzug('t-lang', 330, 505, 505, 800, 1215, 1003), Schriftzug('t-an', 330, 505, 505, 385, 1455, 1248)])
        elif name == 'E2': _z[name] = (201, zug('z-15', 340, 935, 1430, br=770))
    return _z[name]
def male(g, n, p, name, zusatz=None):
    ref, zz = schrift(name); H_ = pose(n, p) @ np.linalg.inv(pose(n, ref))
    if zusatz is not None: H_ = zusatz @ H_
    return lege(g, [(z, 1) for z in zz], H_)
def waldmaske(i):
    """Jacke und Schuhe im Waldclip, je Bild (halbe Grösse). Wie sie entstand: ../CLIPS.md"""
    if not _m: q = np.load(daten('IMG_7456.jacke.npz')); _m.update({int(k): q[k] for k in q.files})
    return cv2.GaussianBlur(cv2.resize(_m[i], (B, H), interpolation=cv2.INTER_CUBIC).astype(np.float32) / 255, (0, 0), 1.6).clip(0, 1)
DIS = None
def zwischen(n, p, maske):
    """Zwischenbild: erst die Kamerabewegung (Strasse), dann der Rest (Läufer, Büsche) mit Bewegungsfluss"""
    global DIS
    F, h = clip(n); a = int(np.floor(p)); t = p - a
    if t < .02 or a + 1 >= len(F): return F[a], maske(a)
    Hp = pose(n, p); w = []
    for k in (a, a + 1):
        M = Hp @ np.linalg.inv(h[k]); w.append((cv2.warpPerspective(F[k], M, (B, H), flags=cv2.INTER_CUBIC, borderMode=cv2.BORDER_REFLECT), cv2.warpPerspective(maske(k), M, (B, H), flags=cv2.INTER_LINEAR, borderMode=cv2.BORDER_REFLECT)))
    (fa, ma), (fc, mc) = w; ga, gc = [cv2.cvtColor(q, cv2.COLOR_BGR2GRAY) for q in (fa, fc)]
    if DIS is None: DIS = cv2.DISOpticalFlow_create(cv2.DISOPTICAL_FLOW_PRESET_MEDIUM); DIS.setFinestScale(1)
    v = DIS.calc(ga, gc, None); r = DIS.calc(gc, ga, None); v, r = cv2.GaussianBlur(v, (0, 0), 3), cv2.GaussianBlur(r, (0, 0), 3)
    X, Y = np.meshgrid(np.arange(B, dtype=np.float32), np.arange(H, dtype=np.float32))
    def zieh(q, fl, s): return cv2.remap(q, X - fl[..., 0] * s, Y - fl[..., 1] * s, cv2.INTER_LINEAR, borderMode=cv2.BORDER_REFLECT)
    u = float(sm(np.float32(t), .3, .7)); f = zieh(fa, v, t).astype(np.float32) * (1 - u) + zieh(fc, r, 1 - t).astype(np.float32) * u; m = zieh(ma, v, t) * (1 - u) + zieh(mc, r, 1 - t) * u
    return f.clip(0, 255).astype(np.uint8), m
def lupe(z, x=505, y=1150): return np.array([[z, 0, x * (1 - z)], [0, z, y * (1 - z)], [0, 0, 1.0]])
ZAEHL = [(3, 3), (4, 2), (5, 2), (6, 2), (7, 2), (8, 2), (9, 2), (10, 2), (11, 2), (12, 2), (13, 3), (14, 4)]   # zusammen 28 Bilder: Z0 bis D0
def zahl_bei(n):
    s = Z0
    for z, d in ZAEHL:
        s += d
        if n < s: return z
    return 15
def bild(n):
    if n < B0:
        f = fest('A').bild(A_AB + n); return misch(lege(kontrast(grau(f)), [(z, 1) for z in schrift('A1')], np.eye(3)), f, laeufer_maske(f))
    if n < E0:
        i = B_AB + n - B0
        if i <= 45: f = fest('B').bild(i); return misch(lege(kontrast(grau(f)), [(z, 1) for z in schrift('B2')], np.eye(3)), f, laeufer_maske(f))
        t = (i - 45) / (B_AB + E0 - B0 - 45); f = fest('B').mitte(45 + t * 26.5)             # die leere Strasse, langsamer abgespielt
        L = lupe(1 + .075 * float(sm(np.float32((n - Z0) / (E0 - Z0)), 0, 1.2))); f = cv2.warpPerspective(f, L, (B, H), flags=cv2.INTER_CUBIC, borderMode=cv2.BORDER_REFLECT)
        return np.repeat(lege(kontrast(grau(f)), [(z, 1) for z in schrift(f'B{2 if n < Z0 else zahl_bei(n)}')], L)[..., None], 3, 2)
    if n < K0:
        p = E_AB + n - E0 if n < L0 else float(LUPE(n))
        f, m = zwischen('IMG_7456', min(p, E_BIS), waldmaske); q = kontrast(grau(f) * .93)
        if p < 150: q = male(q, 'IMG_7456', min(p, E_BIS), 'E1')
        if p > 160: q = male(q, 'IMG_7456', min(p, E_BIS), 'E2')
        return misch(q, f, m)
    return cv2.imread(daten('schlusskarte.png')).astype(np.float32) / 255
def fertig(n): return (bild(n) * 255 + .5).clip(0, 255).astype(np.uint8)
if __name__ == '__main__': film(fertig, 'januar', dict(B0=B0, Z0=Z0, D0=D0, E0=E0, L0=L0, K0=K0, ENDE=ENDE, s=round(ENDE / 30, 2)))
