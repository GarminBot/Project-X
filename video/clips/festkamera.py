"""Feste Kamera aus einem Schwenk"""
from malen import *
X, Y = np.meshgrid(np.arange(B, dtype=np.float32), np.arange(H, dtype=np.float32))
class Fest:
    """Feste Kamera aus einem geschwenkten Clip. Strasse und Hintergrund haben je ihre Homographie, dazwischen geht die Verschiebung weich über.
    Alles, was stillsteht, kommt aus einer festen Platte (leere Bilder desselben Clips); aus dem laufenden Bild kommt nur der Läufer mit weichem Rand.
    So wandert keine Naht durchs Bild."""
    def __init__(s, clip, band, platten, himmel=0):
        s.F = lade(clip); d = json.load(open(daten(f'{clip}.hinter.json'))); s.ref = d['ref']; s.hg = {int(k): np.array(v) for k, v in d['H'].items()}
        sp = spur(clip); s.str = {k: v @ np.linalg.inv(sp[s.ref]) for k, v in sp.items()}; s.w = sm(Y, *band); bild = None
        for i in platten:                                              # der Reihe nach: jede Platte füllt nur, was noch fehlt
            i, von, bis = i if isinstance(i, tuple) else (i, None, None); f, m = s.roh(i)
            if von is not None: m = m * sm(Y, von, von + 60)
            if bis is not None: m = m * (1 - sm(Y, bis - 60, bis))
            if bild is None: bild, gew = f, m; continue
            f = s.angleich(bild, f, (gew > .05) & (gew < .98) & (m > .6)); w = (1 - gew) * m
            bild = (bild * (gew + 1e-4)[..., None] + f * w[..., None]) / (gew + w + 1e-4)[..., None]; gew = gew + w
        if himmel:                                                     # oberster Rand: der Himmel darunter, gespiegelt
            o = bild[himmel:2 * himmel][::-1]; w = (1 - sm(Y[:himmel], himmel * .4, himmel * .98))[..., None]; bild[:himmel] = bild[:himmel] * (1 - w) + o * w
        s.platte, s.luecke = bild, float((gew < .02).mean())
    def karte(s, i):
        def k(M): z = M[2, 0] * X + M[2, 1] * Y + M[2, 2]; return (M[0, 0] * X + M[0, 1] * Y + M[0, 2]) / z, (M[1, 0] * X + M[1, 1] * Y + M[1, 2]) / z
        (a, b), (c, d) = k(s.hg[i]), k(s.str[i]); return (a * (1 - s.w) + c * s.w).astype(np.float32), (b * (1 - s.w) + d * s.w).astype(np.float32)
    def roh(s, i, karte=False):
        mx, my = s.karte(i); f = cv2.remap(s.F[i], mx, my, cv2.INTER_CUBIC, borderMode=cv2.BORDER_REPLICATE).astype(np.float32)
        m = sm(np.minimum(mx, B - 1 - mx), 3, 110) * sm(np.minimum(my, H - 1 - my), -1, 10); return (f, m, mx, my) if karte else (f, m)
    @staticmethod
    def angleich(ziel, f, wo, eng=.15):
        """Helligkeit und Farbe von f weich an ziel angleichen, gemessen dort, wo beide dasselbe zeigen: erst im Ganzen, dann örtlich in engen Grenzen"""
        g = wo.astype(np.float32)
        if g.sum() < 3000: return f
        k = lambda q: cv2.resize(q, (B // 8, H // 8), interpolation=cv2.INTER_AREA); aus = f.copy(); j = wo & (Y.astype(int) % 5 == 0)
        for c in range(3):
            r0 = float(np.median((ziel[..., c][j] + 4) / (f[..., c][j] + 4)).clip(.7, 1.4)); a, b = [k(q[..., c] * g) for q in (ziel, f)]; e = .02 * 110
            r = (cv2.GaussianBlur(a, (0, 0), 22) + e * r0) / (cv2.GaussianBlur(b, (0, 0), 22) + e); aus[..., c] = f[..., c] * cv2.resize(r.clip(r0 * (1 - eng), r0 * (1 + eng)), (B, H), interpolation=cv2.INTER_CUBIC)
        return aus
    def bild(s, i):
        f, m, mx, my = s.roh(i, True); p = s.platte; innen = sm(np.minimum(mx, B - 1 - mx), .5, 5)
        l = laeufer_maske(f.clip(0, 255).astype(np.uint8)); n, lab, st, _ = cv2.connectedComponentsWithStats((l > .7).astype(np.uint8)); gr = [c for c in range(1, n) if st[c, 4] > 500]
        if not gr:                                                     # leere Strasse: das laufende Bild selbst
            q = s.angleich(p, f, m > .95); return (q * m[..., None] + p * (1 - m[..., None])).clip(0, 255).astype(np.uint8)
        x0, x1 = min(st[c, 0] for c in gr), max(st[c, 0] + st[c, 2] for c in gr)
        frei = innen > .9; frei[:1130, max(0, x0 - 90):x1 + 90] = False; h = s.angleich(p, f, frei, .04); a, b = [cv2.GaussianBlur(q, (0, 0), 3) for q in (h, p)]; d = np.abs(a - b).max(2) * innen; d[:, :max(0, x0 - 230)] = 0; d[:, x1 + 230:] = 0; d[1130:] = 0
        k = cv2.morphologyEx((d > 26).astype(np.uint8), cv2.MORPH_OPEN, np.ones((9, 9), np.uint8)); n, lb, st, _ = cv2.connectedComponentsWithStats(k); k = np.isin(lb, [c for c in range(1, n) if st[c, 4] > 1800]) | np.isin(lab, gr)
        # Der Umriss je Höhenband statt einer grossen Hülle: weniger fremder Hintergrund, und nichts vom Läufer geht verloren
        z = np.zeros((H, B), np.uint8)
        for y in range(0, 1200, 60):
            t = np.argwhere(k[y:y + 120])
            if len(t) > 60: cv2.fillConvexPoly(z, cv2.convexHull((t[:, ::-1] + [0, y]).astype(np.int32)), 1)
        z = cv2.dilate(z, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (41, 41))); fuss = np.argwhere(z)[:, 0].max()
        z[min(fuss, H - 1):min(fuss + 70, H)] = z[max(0, fuss - 40)]                              # Spiegelung unter dem Schuh
        w = cv2.GaussianBlur(z.astype(np.float32), (0, 0), 11); ring = (cv2.dilate(z, np.ones((61, 61), np.uint8)) > 0) & (z == 0) & (innen > .9) & (d < 24)
        q = s.angleich(p, h, ring, .04); w = w * innen; return (q * w[..., None] + p * (1 - w[..., None])).clip(0, 255).astype(np.uint8)
    def mitte(s, p):                                                   # Zwischenbild einer leeren Strecke
        a = int(np.floor(p)); t = p - a; return s.bild(a) if t < .03 else (s.bild(a) * (1 - t) + s.bild(a + 1).astype(np.float32) * t).clip(0, 255).astype(np.uint8)
PLATTEN = {'A': ('IMG_7455', (700, 960), [(17, 1130, None), 44, 0, 2, 50], 44), 'B': ('IMG_7454', (640, 800), [50, 46, 60, 41], 0)}
def fest(c, _c={}):
    if c not in _c: k, band, pl, hi = PLATTEN[c]; _c[c] = Fest(k, band, pl, hi)
    return _c[c]
