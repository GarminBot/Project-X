"""Ein Wort verweht: Der Wind trägt es von rechts her ab, Korn für Korn. Was schon weg ist, fliegt als Staub davon"""
from luft import *
_k = {}
def feld(form, zelle, keim):
    """weiches Rauschen, -1..1"""
    h, w = form; r = np.random.default_rng(keim).random((h // zelle + 3, w // zelle + 3)).astype(np.float32); return cv2.resize(r, (w, h), interpolation=cv2.INTER_CUBIC) * 2 - 1
def wehen(name, hoehe, x, y, ab, bis, schritt=2.5):
    """Wann sich jede Stelle des Worts löst, und wohin jedes Korn fliegt. Der Wind kommt von links: Zuerst löst sich, was rechts oben steht"""
    k = (name, ab, bis)
    if k in _k: return _k[k]
    a = ebene(name, hoehe, x, y); ys, xs = (a > .02).nonzero(); x0, x1, y0, y1 = xs.min(), xs.max(), ys.min(), ys.max(); yy, xx = np.mgrid[0:H, 0:B].astype(np.float32)
    u = (1 - (xx - x0) / (x1 - x0)) * .84 + .16 * (yy - y0) / (y1 - y0); T = ab + u * (bis - ab) + 2.4 * feld((H, B), 90, 1) + .8 * feld((H, B), 26, 2) + 1.0 * feld((H, B), 8, 7) + 1.3 * feld((H, B), 3, 8)
    r = np.random.default_rng(3); gx, gy = np.meshgrid(np.arange(x0, x1, schritt), np.arange(y0, y1, schritt)); px = (gx + r.uniform(0, schritt, gx.shape)).ravel(); py = (gy + r.uniform(0, schritt, gy.shape)).ravel()
    ix, iy = px.astype(int).clip(0, B - 1), py.astype(int).clip(0, H - 1); da = a[iy, ix]; w = da > .1; px, py, ix, iy, da = [q[w].astype(np.float32) if q.dtype != int else q[w] for q in (px, py, ix, iy, da)]; n = len(px)
    zug, heb, dreh = [f[iy, ix] for f in (feld((H, B), 120, 4), feld((H, B), 70, 5), feld((H, B), 45, 6))]      # was nah beieinander sitzt, fliegt ähnlich: Schwaden statt Streuung
    gross = r.random(n) < .05; _k[k] = dict(a=a, T=T, px=px, py=py, t0=T[iy, ix] + r.normal(0, .5, n), vx=31 + 13 * zug + r.normal(0, 5, n), vy=-7 - 9 * heb + r.normal(0, 2.6, n), welle=6.28 * dreh + r.normal(0, .5, n), amp=r.uniform(6, 20, n), leben=r.uniform(9, 19, n), gew=da * schritt ** 2 * np.where(gross, 2.6, 1) * r.uniform(.75, 1.05, n), gross=gross); return _k[k]
def verwehe(b, n, name, hoehe, x, y, ab, bis, farbe=(.985, .985, .985)):
    """legt Rest und Staub ins Bild b (0..1)"""
    s = wehen(name, hoehe, x, y, ab, bis); rest = s['a'] * sm(s['T'], n - .25, n + .55); b = setze(b, rest, farbe) if rest.max() > .02 else b
    fein, grob = [np.zeros((H, B), np.float32) for _ in range(2)]; teile = 9
    for q in np.linspace(0, .55, teile):
        t = n + q - s['t0']; w = (t > 0) & (t < s['leben']); t = t[w]; weg = t * t / (t + 4.0)                      # der Wind packt zu: erst langsam, dann schnell
        X = s['px'][w] + s['vx'][w] * weg; Y = s['py'][w] + s['vy'][w] * weg + s['amp'][w] * np.sin(s['welle'][w] + t * .5) * np.minimum(1, t / 5); g = s['gew'][w] * (1 - t / s['leben'][w]) ** .8 / teile
        for ziel, u in ((fein, ~s['gross'][w]), (grob, s['gross'][w])):
            i = (X > 0) & (X < B - 2) & (Y > 0) & (Y < H - 2) & u; xi, yi = X[i].astype(int), Y[i].astype(int); fx, fy = X[i] - xi, Y[i] - yi
            for dx, dy, f in ((0, 0, (1 - fx) * (1 - fy)), (1, 0, fx * (1 - fy)), (0, 1, (1 - fx) * fy), (1, 1, fx * fy)): np.add.at(ziel, (yi + dy, xi + dx), (g[i] * f).astype(np.float32))
    d = 1 - np.exp(-1.35 * (cv2.GaussianBlur(fein, (0, 0), .95) + cv2.GaussianBlur(grob, (0, 0), 1.7))); hauch = cv2.GaussianBlur(cv2.resize(fein + grob, (B // 4, H // 4), interpolation=cv2.INTER_AREA), (0, 0), 7)
    d = np.maximum(d, .55 * (1 - np.exp(-1.1 * cv2.resize(hauch, (B, H), interpolation=cv2.INTER_LINEAR)))) * (1 - rest); return b * (1 - d)[..., None] + np.float32(farbe) * .97 * d[..., None]
