"""Richtet die Baumreihe jedes Bildes an der festen Platte aus. Bäume und Feld liegen verschieden weit weg, eine gemeinsame Homographie (hinter.py) trifft darum nur das Feld genau:
Die Bäume sprangen um über 30 Pixel, sobald die Person in ihre Nähe kam. Zwei Durchgänge:
1. Je Bild eine affine Korrektur, der Reihe nach vom Bezugsbild aus. Sie stimmt dort, wo Bäume frei zu sehen sind, und läuft auf der anderen Seite der Person davon.
2. Von dieser Lage bleibt darum nur, was eine Drehung der Kamera erklärt. Den Rest misst ein Vergleich mit der Platte, Spalte für Spalte auf beiden Seiten der Person, und eine glatte Kurve legt sich durch.
python baum.py IMG_7455 51 290 600"""
from malen import *
from scipy.optimize import least_squares
clip, e, y0, y1 = sys.argv[1], *map(int, sys.argv[2:5]); F = lade(clip); d = json.load(open(daten(f'{clip}.hinter.json'))); ref = d['ref']; HG = {int(k): np.float64(v) for k, v in d['H'].items()}; T = np.float64([[1, 0, 0], [0, 1, -y0], [0, 0, 1]])
def zu(q, M, art): return cv2.warpPerspective(q, M, (B, H), flags=art | cv2.WARP_INVERSE_MAP)
def bild(i):
    """Bild i in der festen Kamera, und wo dort Hintergrund ist: nicht am Rand und nicht um die Person"""
    f = zu(F[i], HG[i], cv2.INTER_CUBIC); frei = zu(cv2.copyMakeBorder(np.ones((H - 24, B - 24), np.uint8), 12, 12, 12, 12, cv2.BORDER_CONSTANT), HG[i], cv2.INTER_NEAREST)
    n, _, st, _ = cv2.connectedComponentsWithStats((laeufer_maske(f) > .7).astype(np.uint8)); gr = [st[c] for c in range(1, n) if st[c, 4] > 500]
    if gr: frei[:, max(0, min(g[0] for g in gr) - 120):max(g[0] + g[2] for g in gr) + 120] = 0
    return cv2.GaussianBlur(cv2.cvtColor(f, cv2.COLOR_BGR2GRAY).astype(np.float32), (0, 0), 1.6)[y0:y1], frei[y0:y1]
def sichern(L): json.dump({k: [np.round(q, 7).tolist() for q in v] for k, v in sorted(L.items())}, open(daten(f'{clip}.baum.json'), 'w'))
# 1. Durchgang
R, K = bild(ref); W = {ref: np.eye(3)}; frei = {ref: K.copy()}
for reihe in (range(ref - 1, -1, -1), range(ref + 1, e + 1)):
    w = np.eye(3)
    for i in reihe:                                                    # der Reihe nach: Jedes Bild beginnt beim letzten und füllt im Bezugsbild, was dort noch fehlt (wo die Person stand)
        g, m = bild(i); frei[i] = m; s = np.float32((T @ w @ np.linalg.inv(T))[:2]); ma = cv2.warpAffine(K, s, (B, y1 - y0), flags=cv2.INTER_NEAREST) & m
        cc, s = cv2.findTransformECC(R, g, s, cv2.MOTION_AFFINE, (3, 200, 1e-6), ma, 5); w = np.linalg.inv(T) @ np.vstack([s, [0, 0, 1]]) @ T; W[i] = w; assert cc > .98, (i, cc)
        a, b = [cv2.warpAffine(q, s, (B, y1 - y0), flags=art | cv2.WARP_INVERSE_MAP) for q, art in ((g, cv2.INTER_CUBIC), (m, cv2.INTER_NEAREST))]; neu = (b > 0) & (K == 0); R[neu] = a[neu]; K |= b
lage = {i: (HG[i] @ w, [0], [0]) for i, w in W.items()}; sichern(lage)
# 2. Durchgang: Die Bilder der Platte bleiben, wie sie sind, die übrigen legen sich an sie
from festkamera import Fest, PLATTEN
p = next(p for p in PLATTEN.values() if p[0] == clip); platte = Fest(*p).platte; fest = {q[0] if isinstance(q, tuple) else q for q in p[2]}
def fein(q): q = cv2.GaussianBlur(cv2.cvtColor(q.clip(0, 255).astype(np.uint8), cv2.COLOR_BGR2GRAY).astype(np.float32), (0, 0), 1.2); return q - cv2.GaussianBlur(q, (0, 0), 8)
def P(M, q): q = q @ M.T; return q[:, :2] / q[:, 2:]
def drehung(v, f=1500): k = np.float64([[f, 0, B / 2], [0, f, H / 2], [0, 0, 1]]); return k @ cv2.Rodrigues(np.float64(v))[0] @ np.linalg.inv(k)
def kurve(x, z, g, grad):
    """glatte Kurve durch die Messwerte z an den Stellen x; was weit daneben liegt, verliert sein Gewicht"""
    t = (x - B / 2) / (B / 2); V = np.vander(t, grad + 1, increasing=True); L = np.diag([.02, .05, .3, .6][:grad + 1]); w = g
    for _ in range(12): c = np.linalg.solve(V.T @ (w[:, None] * V) + L, V.T @ (w * z)); w = g * np.minimum(1, 2 / np.maximum(np.abs(V @ c - z), 1e-3))
    return c, np.abs(V @ c - z)
platte = fein(platte); o, u = y0 + 40, y1 - 30; gitter = np.stack([*(q.ravel() for q in np.meshgrid(np.arange(20, B, 40), np.arange(o, u + 10, 30))), np.ones(27 * len(range(o, u + 10, 30)))], 1); rest = []
for i in sorted(set(lage) - fest):
    q = gitter[frei[i][gitter[:, 1].astype(int) - y0, gitter[:, 0].astype(int)] > 0]; ziel = P(lage[i][0], q)
    M = drehung(least_squares(lambda v: (P(drehung(v), q) - ziel).ravel(), np.zeros(3), x_scale=.01).x); g, m = fein(zu(F[i], M, cv2.INTER_CUBIC)), zu(np.ones((H, B), np.uint8), M, cv2.INTER_NEAREST); r = []
    for x in range(0, B - 79, 30):
        a, b = max(0, x - 44), min(B, x + 124)
        if m[o:u, a:b].mean() < .6: continue
        _, gut, _, (dx, dy) = cv2.minMaxLoc(cv2.matchTemplate(g[o - 14:u + 14, a:b], platte[o:u, x:x + 80], cv2.TM_CCOEFF_NORMED)); r.append((x + 40, a + dx - x, dy - 14, gut))
    r = np.array(r); g = np.clip((r[:, 3] - .6) / .3, 0, 1); (cx, ex), (cy, _) = kurve(r[:, 0], r[:, 1], g, 3), kurve(r[:, 0], r[:, 2], g, 2); lage[i] = (M, cx, cy); gut = (r[:, 3] > .75) & (ex < 4); rest.append((i, int(gut.sum()), round(float(ex[gut].mean()), 1)))
sichern(lage); print(clip, len(lage), 'Bilder. Bild, gute Spalten, mittlerer Rest in Pixeln:', *rest)
