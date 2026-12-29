"""Feste Kamera aus einem Schwenk"""
from malen import *
from werkzeug import matte, schreibe, stelle
X, Y = np.meshgrid(np.arange(B, dtype=np.float32), np.arange(H, dtype=np.float32))
class Fest:
    """Feste Kamera aus einem geschwenkten Clip. Strasse, Feld und Bäume liegen verschieden weit weg und haben je ihre Homographie, dazwischen geht die Verschiebung weich über.
    Alles, was stillsteht, kommt aus einer festen Platte (leere Bilder desselben Clips); aus dem laufenden Bild kommt nur der Läufer mit weichem Rand.
    So wandert keine Naht durchs Bild."""
    def __init__(s, clip, band, platten, himmel=0):
        s.clip = clip; s.F = lade(clip); d = json.load(open(daten(f'{clip}.hinter.json'))); s.ref = d['ref']; s.hg = {int(k): np.array(v) for k, v in d['H'].items()}
        sp = spur(clip); s.str = {k: v @ np.linalg.inv(sp[s.ref]) for k, v in sp.items()}; s.w = sm(Y, *band); bild = None
        s.baum = {int(k): [np.array(q) for q in v] for k, v in json.load(open(daten(f'{clip}.baum.json'))).items()}; s.wb = 1 - sm(Y, 590, 640)      # baum.py: Lage der Kamera und je eine Kurve für den Rest
        for i in platten:                                              # der Reihe nach: jede Platte füllt nur, was noch fehlt
            i, von, bis = i if isinstance(i, tuple) else (i, None, None); f, m = s.roh(i)
            if von is not None: m = m * sm(Y, von, von + 60)
            if bis is not None: m = m * (1 - sm(Y, bis - 60, bis))
            if bild is None: bild, gew = f, m; continue
            f = s.angleich(bild, f, (gew > .05) & (gew < .98) & (m > .6)); w = (1 - gew) * m
            bild = (bild * (gew + 1e-4)[..., None] + f * w[..., None]) / (gew + w + 1e-4)[..., None]; gew = gew + w
        if himmel:                                                     # oberster Rand: der Himmel darunter, gespiegelt
            o = bild[himmel:2 * himmel][::-1]; w = (1 - sm(Y[:himmel], himmel * .4, himmel * .98))[..., None]; bild[:himmel] = bild[:himmel] * (1 - w) + o * w
        s.platte, s.luecke, s.schuhe = bild, float((gew < .02).mean()), {}
    def karte(s, i):
        def k(M, cx=[0], cy=[0]): v = np.polynomial.polynomial.polyval; t = X / (B / 2) - 1; x, y = X + v(t, cx), Y + v(t, cy); z = M[2, 0] * x + M[2, 1] * y + M[2, 2]; return (M[0, 0] * x + M[0, 1] * y + M[0, 2]) / z, (M[1, 0] * x + M[1, 1] * y + M[1, 2]) / z
        (a, b), (c, d), (e, f) = k(s.hg[i]), k(s.str[i]), k(*s.baum.get(i, [s.hg[i]])); a, b = a + (e - a) * s.wb, b + (f - b) * s.wb; return (a * (1 - s.w) + c * s.w).astype(np.float32), (b * (1 - s.w) + d * s.w).astype(np.float32)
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
        if not gr: return p.clip(0, 255).astype(np.uint8)               # leere Strasse: nur die Platte. Das laufende Bild darin liess eine Grenze scharf/unscharf über den Asphalt wandern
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
    def echt(s, i):                                                    # wie bild(i), einmal gerechnet und dann von der Platte gelesen
        d = arbeit('zw', f'{s.clip}-fest-{i}.npy')
        if not os.path.exists(d): schreibe(d, s.bild(i))
        return np.load(d)
    def stelle(s, p):
        """auch zwischen zwei Bildern, für Zeitlupen. Wo ein Fuss schnell nach vorne schwingt, sind Schuh und Socke in halber Grösse gerechnet sauberer als in voller: Dort, und nur um sie herum, zählt diese"""
        p = min(p, len(s.F) - 1); f = stelle(f'{s.clip}-fest', s.echt, p)
        if (11 < p < 16 or 23.4 < p < 25.1) and .04 <= p % 1 <= .96:
            h = stelle(f'{s.clip}-fest', s.echt, p, True); w = np.zeros((H, B), np.float32); hoch = 27 if p < 16 else 150      # so weit über den Schuh hinauf
            w[780 - hoch:1100] = cv2.dilate(cv2.copyMakeBorder(np.maximum(*[(rot(q[780:1100]) > .3).astype(np.float32) for q in (f, h)]), hoch, 0, 0, 0, cv2.BORDER_CONSTANT), np.ones((hoch + 28, 55), np.uint8), anchor=(27, 27)); w = cv2.GaussianBlur(w, (0, 0), 9)[..., None]; f = (f * (1 - w) + h * w + .5).astype(np.uint8)
            if 24 < p < 25: f = s.schwung(f, int(p), p % 1)
        return f
    def schuh(s, i):
        """der vordere Schuh im echten Bild i: Farbe, weiche Maske, Mitte und Winkel"""
        if i not in s.schuhe:
            f = s.echt(i); m = np.zeros((H, B), np.float32); m[780:1100] = rot(f[780:1100]); n, lab, st, c = cv2.connectedComponentsWithStats((m > .5).astype(np.uint8)); k = max((k for k in range(1, n) if st[k, 4] > 2000), key=lambda k: c[k][0]); e = (lab == k).astype(np.uint8)
            voll = cv2.drawContours(np.zeros_like(e), cv2.findContours(cv2.morphologyEx(e, cv2.MORPH_CLOSE, np.ones((9, 9), np.uint8)), cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_NONE)[0], -1, 1, -1); m = np.maximum(m * cv2.dilate(e, np.ones((7, 7), np.uint8)), cv2.erode(voll, np.ones((3, 3), np.uint8)))
            y, x = e.nonzero(); v = np.linalg.eigh(np.cov(np.stack([x, y])))[1][:, 1]; s.schuhe[i] = f.astype(np.float32), m.astype(np.float32), np.array([x.mean(), y.mean()]), (np.degrees(np.arctan2(v[1], v[0])) + 90) % 180 - 90
        return s.schuhe[i]
    def schwung(s, f, i, t):
        """Von einem Bild zum nächsten schiebt und dreht sich der vordere Schuh nur. Das Modell verwischt ihn trotzdem an Spitze und Ferse: Darum kommt er aus den beiden echten Bildern, mitgedreht, und die roten Reste daneben verschwinden"""
        (_, _, ca, wa), (_, _, cb, wb) = s.schuh(i), s.schuh(i + 1); c, w = ca * (1 - t) + cb * t, wa * (1 - t) + wb * t; farbe, a = 0, 0
        for (q, m, c0, w0), g in ((s.schuh(i), 1 - t), (s.schuh(i + 1), t)):
            M = cv2.getRotationMatrix2D(tuple(c0), w0 - w, 1); M[:, 2] += c - c0; q, m = [cv2.warpAffine(k, M, (B, H), flags=cv2.INTER_CUBIC) for k in (q * m[..., None], m)]; farbe, a = farbe + g * q, a + g * m
        a = a.clip(0, 1); f = f.astype(np.float32); n, lab, st, mitte = cv2.connectedComponentsWithStats((rot(f) > .5).astype(np.uint8)); hinten = np.isin(lab, [k for k in range(1, n) if st[k, 4] > 2000 and mitte[k][0] < c[0] - 110]).astype(np.uint8)
        x = f[780:1100] / 255; weiss = np.zeros((H, B), np.uint8); weiss[780:1100] = cv2.morphologyEx(((x.min(2) > .72) & (np.ptp(x, 2) < .16)).astype(np.uint8), cv2.MORPH_OPEN, np.ones((7, 7), np.uint8)); oben = np.flatnonzero((a > .5).any(1))[0] - 12      # Socke und schwarzer Kragen bleiben, und das Bein darüber erst recht
        rest = cv2.dilate((rot(f, .05, .14) > .2).astype(np.uint8), np.ones((9, 9), np.uint8)) & cv2.dilate((a > .5).astype(np.uint8), cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (111, 111))) & (1 - cv2.dilate(hinten, np.ones((9, 9), np.uint8))) & (1 - cv2.dilate(weiss, np.ones((25, 25), np.uint8))); rest[:oben] = 0
        w = cv2.GaussianBlur(rest.astype(np.float32), (0, 0), 1.5)[..., None]; f = f * (1 - w) + s.grund(f, 1 - rest) * w; return (f * (1 - a[..., None]) + farbe).clip(0, 255).astype(np.uint8)
    def grund(s, f, frei):
        """die Platte, dazu von f nur der grobe Unterschied, also Schatten und Spiegelung: So behält der Asphalt sein Korn. frei: wo f Hintergrund zeigt"""
        g = (frei * (np.abs(f - s.platte).max(2) < 45)).astype(np.float32); u = lambda q: cv2.GaussianBlur(q, (0, 0), 9); return s.platte + u((f - s.platte) * g[..., None]) / (u(g) + .02)[..., None]
    def gruen(s, i):
        """die Person im echten Bild i vor reinem Grün"""
        a = sm(matte(f'{s.clip}-fest', s.echt, i, s.stelle), .25, .85)[..., None]; return (s.echt(i) * a + np.float32([0, 255, 0]) * (1 - a) + .5).clip(0, 255).astype(np.uint8)
    def lupe(s, p):
        """Bild der Zeitlupe und die Maske der Person: sie eng freigestellt, alles andere von der Platte. Sonst liegt um sie herum ein weicher Hof.
        Jacke und Hose sind vor reinem Grün zwischengerechnet, vor Tannen und Himmel wird ihr Rand durchsichtig. Für die schnellen Füsse taugt das Grün nicht, sie kommen aus stelle()"""
        f = s.stelle(p).astype(np.float32); m = matte(f'{s.clip}-fest', s.echt, p, s.stelle); r = np.zeros((H, B), np.float32); r[780:1100] = rot(f[780:1100]); a = np.maximum(sm(m, .35, .9), r); k = f * a[..., None]
        g = stelle(f'{s.clip}-gruen', s.gruen, p).astype(np.float32); b = (1 - (g[..., 1] - np.maximum(g[..., 0], g[..., 2])) / 255).clip(0, 1); g[..., 1] -= 255 * (1 - b); c = sm(b, .06, .96); g = g.clip(0, 255) * (c / np.maximum(b, .05))[..., None]
        u = sm(Y, 610, 670); a, k = a * u + c * (1 - u), k * u[..., None] + g * (1 - u)[..., None]; h = s.platte + (s.grund(f, cv2.dilate(np.maximum(m, r), np.ones((9, 9), np.uint8)) < .05) - s.platte) * sm(Y, 640, 760)[..., None]; return (k + h * (1 - a[..., None])).clip(0, 255).astype(np.uint8), a
def rot(q, von=.14, bis=.26): q = q.astype(np.float32) / 255; return sm(q[..., 2] - q[..., :2].max(2), von, bis)
PLATTEN = {'A': ('IMG_7455', (700, 960), [(17, 1130, None), 44, 0, 2, 50], 44)}
def fest(c, _c={}):
    if c not in _c: _c[c] = Fest(*PLATTEN[c])
    return _c[c]
