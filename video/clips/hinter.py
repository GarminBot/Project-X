"""Homographien für Feld, Bäume und Himmel: von Bild zu Bild verkettet, wo genug Punkte da sind am Bezugsbild nachgezogen.
python hinter.py IMG_7455 17 0 60 800 | IMG_7454 43 24 72 640"""
from malen import *
clip, ref, a, e, grenze = sys.argv[1], *map(int, sys.argv[2:6]); F = lade(clip); G = [cv2.cvtColor(f, cv2.COLOR_BGR2GRAY) for f in F]
def maske(i):
    n, _, st, _ = cv2.connectedComponentsWithStats((laeufer_maske(cv2.resize(F[i], (540, 960))) > .8).astype(np.uint8)); gr = [st[c] for c in range(1, n) if st[c, 4] > 350]
    m = np.zeros(G[i].shape, np.uint8); m[:grenze] = 255
    if gr: m[:, max(0, min(g[0] for g in gr) * 2 - 110):min(B, max(g[0] + g[2] for g in gr) * 2 + 110)] = 0
    return m
M_ = {i: maske(i) for i in range(a, e + 1)}
def folge(i, j, start):
    p = cv2.goodFeaturesToTrack(G[i], 2500, .002, 7, mask=M_[i])
    if p is None or len(p) < 20: return None, 0, 9
    q0 = cv2.perspectiveTransform(p, start).astype(np.float32); q, st, _ = cv2.calcOpticalFlowPyrLK(G[i], G[j], p, q0.copy(), winSize=(27, 27), maxLevel=4, flags=cv2.OPTFLOW_USE_INITIAL_FLOW, criteria=(3, 40, .005))
    x, y = q[:, 0, 0], q[:, 0, 1]; ok = (st[:, 0] == 1) & (x > 3) & (x < 1076) & (y > 3) & (y < 1900); ok[ok] &= M_[j][y[ok].astype(int), x[ok].astype(int)] > 0
    if ok.sum() < 20: return None, int(ok.sum()), 9
    N, inl = cv2.findHomography(p[ok], q[ok], cv2.USAC_MAGSAC, 1.5, maxIters=8000); N /= N[2, 2]; k = inl[:, 0] == 1
    return N, int(k.sum()), float(np.median(np.linalg.norm(cv2.perspectiveTransform(p[ok], N)[:, 0] - q[ok][:, 0], axis=1)[k]))
aus = {ref: np.eye(3)}; stand = []; vor = {1: np.eye(3), -1: np.eye(3)}
for s, r in ((1, range(ref + 1, e + 1)), (-1, range(ref - 1, a - 1, -1))):
    h_ = np.eye(3)
    for i in r:
        h, k, f = folge(i - s, i, h_)
        if h is None: h = h_; k = -1
        h_ = h; kette = h @ aus[i - s]; kette /= kette[2, 2]; d, kd, fd = folge(ref, i, kette); art = 'Kette'
        if d is not None and kd > 90 and fd < 1.2:
            ec = np.float32([[[100, 150]], [[980, 150]], [[100, grenze]], [[980, grenze]]]); w = np.linalg.norm((cv2.perspectiveTransform(ec, kette) - cv2.perspectiveTransform(ec, d))[:, 0], axis=1).max()
            if w < (25 if kd < 200 or fd > 1 else 90): kette = d; art = f"direkt {w:.1f}"
        aus[i] = kette; stand.append((i, k, round(f, 2), kd, art))
json.dump({'ref': ref, 'H': {k: v.tolist() for k, v in sorted(aus.items())}}, open(daten(f'{clip}.hinter.json'), 'w')); print(clip, *sorted(stand)[::4], sep='\n')
