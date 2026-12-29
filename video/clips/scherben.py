"""Das ganze Bild zerspringt wie eine Scheibe: erst laufen Risse vom Einschlag nach aussen, dann fliegen die Scherben mit dem Bild darauf auseinander, auf die Kamera zu"""
from luft import *
class Scheibe:
    """q: das Bild, das zerspringt (0..1). ort: wo es einschlägt"""
    STRAHLEN, RINGE = 17, (0, 75, 185, 340, 560, 860, 1240, 2100)
    def __init__(s, q, ort, keim=5):
        s.q, s.ort = q, np.float64(ort); r = np.random.default_rng(keim); N = s.STRAHLEN; w = np.sort((np.arange(N) + r.uniform(-.30, .30, N)) * 2 * np.pi / N)
        s.netz = np.array([[s.ort + rad * (1 + (r.uniform(-.17, .17) if 0 < k < len(s.RINGE) - 1 else 0)) * np.array([np.cos(a), np.sin(a)]) for a in w + r.uniform(-.055, .055, N) * (k > 0)] for k, rad in enumerate(s.RINGE)]); s.teile = []
        for k in range(len(s.RINGE) - 1):
            for i in range(N):
                j = (i + 1) % N; a, b, c, d = s.netz[k, i], s.netz[k, j], s.netz[k + 1, j], s.netz[k + 1, i]; ecken = [[a, c, d]] if k == 0 else [[a, b, c], [a, c, d]] if r.random() < .34 else [[a, b, c, d]]
                for e in ecken: s.stueck(np.array(e), r)
    def stueck(s, e, r):
        x0, y0 = np.maximum(np.floor(e.min(0)) - 4, 0).astype(int); x1, y1 = np.minimum(np.ceil(e.max(0)) + 5, (B, H)).astype(int)
        if x1 - x0 < 6 or y1 - y0 < 6: return
        p = np.round((e - (x0, y0)) * 16).astype(np.int32); m = np.zeros((y1 - y0, x1 - x0), np.uint8); cv2.fillPoly(m, [p], 255, cv2.LINE_AA, 4)
        if m.max() < 200: return
        rand = np.zeros_like(m); mitte = e.mean(0); licht = np.zeros_like(m)
        for a, b in zip(e, np.roll(e, -1, 0)):                                             # Schnittkanten: Wo das Licht hinfällt, blitzt der Rand
            t = b - a; norm = np.array([t[1], -t[0]]); norm = norm / (np.hypot(*norm) + 1e-6); norm = norm if norm @ ((a + b) / 2 - mitte) > 0 else -norm; hell = float(np.clip(.35 + .65 * (norm @ np.array([-.6, -.8])), .06, 1))
            z = np.zeros_like(m); cv2.line(z, *[tuple(int(v) for v in np.round((c - (x0, y0)) * 16)) for c in (a, b)], 255, 5, cv2.LINE_AA, 4); licht = np.maximum(licht, (z * hell).astype(np.uint8)); rand = np.maximum(rand, z)
        m = m.astype(np.float32) / 255; licht = licht.astype(np.float32) / 255 * m; f = s.q[y0:y1, x0:x1] * (1 - .35 * (rand.astype(np.float32) / 255 * m))[..., None]; f = f + (1 - f) * licht[..., None] * .95
        if min(e[:, 0].max(), B) <= 0 or mitte[0] < -500: return
        weg = mitte - s.ort; ab = np.hypot(*weg) + 1e-6; achse = np.append(r.normal(size=2), r.normal() * .35); innen = np.array([(x0 + x1) / 2, (y0 + y1) / 2]) if ab > 1300 else mitte
        s.teile.append(dict(x0=x0, y0=y0, f=np.dstack([f * m[..., None], m]).astype(np.float32), ecken=e, mitte=innen, warte=min(3.2, ab / 420) + r.uniform(0, .7), v=weg / ab * r.uniform(17, 34) + r.normal(0, 4, 2), nah=r.uniform(.018, .052), achse=achse / np.linalg.norm(achse), dreh=np.radians(r.uniform(3.5, 11)) * r.choice([-1, 1]), versatz=r.normal(0, 3.2, 2), ton=r.normal(0, .05)))
    def risse(s, t):
        """t 0..1: so weit sind die Risse gelaufen. Jede Scherbe sitzt schon ein wenig schief"""
        o = s.q.copy(); weit = 90 + 1500 * t ** 1.25
        for p in s.teile:
            if np.hypot(*(p['mitte'] - s.ort)) > weit: continue
            h, w = p['f'].shape[:2]; dx, dy = p['versatz'] * min(1, t * 1.4); q = s.q[p['y0']:p['y0'] + h, p['x0']:p['x0'] + w]; q = cv2.warpAffine(q, np.float32([[1, 0, dx], [0, 1, dy]]), (w, h), borderMode=cv2.BORDER_REPLICATE); m = p['f'][..., 3:]; z = o[p['y0']:p['y0'] + h, p['x0']:p['x0'] + w]; z[:] = z * (1 - m) + (q * (1 + p['ton'])).clip(0, 1) * m
        l = np.zeros((H, B), np.uint8); K = len(s.RINGE); r = np.random.default_rng(9); pt = lambda a: tuple(int(v) for v in np.round(a * 16))
        for i in range(s.STRAHLEN):
            for k in range(K - 1):
                a, b = s.netz[k, i], s.netz[k + 1, i]; ra, rb = [np.hypot(*(c - s.ort)) for c in (a, b)]
                hell, dick, quer = int(r.uniform(120, 255)), int(r.integers(2, 6)), int(r.uniform(50, 235))          # jeder Riss anders dick und hell, sonst sieht es nach Spinnennetz aus
                if ra < weit: cv2.line(l, pt(a), pt(a + (b - a) * min(1, (weit - ra) / (rb - ra + 1e-6))), hell, dick, cv2.LINE_AA, 4)
                if k and ra < weit * .8: cv2.line(l, pt(a), pt(s.netz[k, (i + 1) % s.STRAHLEN]), quer, 2 + (quer > 190), cv2.LINE_AA, 4)
        l = l.astype(np.float32) / 255; schatten = np.roll(l, (3, 3), (0, 1)); o = o * (1 - .55 * schatten)[..., None]; glanz = cv2.GaussianBlur(l, (0, 0), 5) * .5; return o + (1 - o) * np.maximum(l * .96, glanz)[..., None]
    def flug(s, o, t):
        """die Scherben t Bilder nach dem Bruch vor dem Bild o"""
        L = []
        for p in s.teile:
            if t + .5 <= p['warte'] - 1.2: L.append((0, p, [0.0])); continue
            schnell = max(0.0, t - p['warte'] + 1.2); L.append((p['nah'], p, [max(0.0, t + u - p['warte'] + 1.2) for u in np.linspace(0, .5, int(np.clip(3 + schnell * (1 + max(p['f'].shape[:2]) / 260), 3, 15)))]))
        F = np.zeros((H, B, 4), np.float32); schatten = np.zeros((H // 4, B // 4), np.float32); brenn = 1500.0
        for nah, p, zeiten in sorted(L, key=lambda q: q[0]):
            tau = zeiten[-1]; deck = float(np.clip((19 - tau) / 5, 0, 1))
            if deck <= 0: continue
            proben = []; h, w = p['f'].shape[:2]
            for z in zeiten:
                g = z * z / (z + 1.6); sk = 1 / max(.25, 1 - p['nah'] * g); ort = p['mitte'] + p['v'] * g; ort = s.ort + (ort - s.ort) * sk + np.array([0, .62 * g * g]); a = p['dreh'] * g; k = p['achse']; K_ = np.array([[0, -k[2], k[1]], [k[2], 0, -k[0]], [-k[1], k[0], 0]]); R_ = np.eye(3) + np.sin(a) * K_ + (1 - np.cos(a)) * K_ @ K_
                M = np.array([[1, 0, p['x0'] - p['mitte'][0]], [0, 1, p['y0'] - p['mitte'][1]], [0, 0, 1.0]]); P = np.array([[sk * R_[0, 0], sk * R_[0, 1], 0], [sk * R_[1, 0], sk * R_[1, 1], 0], [-R_[2, 0] / brenn, -R_[2, 1] / brenn, 1]]); P = np.array([[1, 0, ort[0]], [0, 1, ort[1]], [0, 0, 1.0]]) @ P @ M; proben.append((P, R_[2]))
            e = np.concatenate([cv2.perspectiveTransform(np.float64([[[0, 0], [w, 0], [w, h], [0, h]]]), P)[0] for P, _ in proben]); x0, y0 = np.maximum(np.floor(e.min(0)) - 2, 0).astype(int); x1, y1 = np.minimum(np.ceil(e.max(0)) + 3, (B, H)).astype(int)
            if x1 - x0 < 2 or y1 - y0 < 2 or (x1 - x0) > 3 * B: continue
            q = np.zeros((y1 - y0, x1 - x0, 4), np.float32)
            for P, nz in proben:
                hell = 1 + .55 * float(nz[0] * -.5 + nz[1] * -.6); blitz = max(0.0, float(nz @ np.array([-.33, -.40, .855]))) ** 40 * (0 if zeiten[0] == 0 else .55); c = cv2.warpPerspective(p['f'], np.array([[1, 0, -x0], [0, 1, -y0], [0, 0, 1.0]]) @ P, (x1 - x0, y1 - y0), flags=cv2.INTER_LINEAR); c[..., :3] = c[..., :3] * hell + (c[..., 3:] - c[..., :3]) * blitz; q += c
            q = (q / len(proben) * deck).clip(0, 1); z = F[y0:y1, x0:x1]; z[:] = z * (1 - q[..., 3:]) + q
        a = F[..., 3]; k = cv2.GaussianBlur(cv2.resize(a, (B // 4, H // 4), interpolation=cv2.INTER_AREA), (0, 0), 8); k = cv2.warpAffine(k, np.float32([[1, 0, 5], [0, 1, 9]]), (B // 4, H // 4)); return o * (1 - .5 * cv2.resize(k, (B, H)))[..., None] * (1 - a)[..., None] + F[..., :3]
