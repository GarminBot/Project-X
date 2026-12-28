"""Verfolgt die Strassenfläche in einem Clip: je Bild eine Homographie vom Bezugsbild ins Bild.
python spur.py IMG_7455 60 0.46 | IMG_7454 80 0.42 | IMG_7456 60 0.45"""
import sys, json, cv2, numpy as np
from ort import arbeit, daten
clip, bezug, oben = sys.argv[1], int(sys.argv[2]), float(sys.argv[3])  # oben: ab welcher Höhe (Anteil) Strasse liegt
cap = cv2.VideoCapture(arbeit('sdr', f'{clip}.mp4')); G = []; M = []
clahe = cv2.createCLAHE(3.0, (8, 8))
while True:
    ok, f = cap.read()
    if not ok: break
    k = cv2.resize(f, (540, 960), interpolation=cv2.INTER_AREA)
    hsv = cv2.cvtColor(k, cv2.COLOR_BGR2HSV); h, s, v = cv2.split(hsv)
    laeufer = (((h < 16) | (h > 168)) & (s > 140) & (v > 90)).astype(np.uint8)
    laeufer = cv2.dilate(laeufer, np.ones((41, 41), np.uint8))
    m = np.zeros((960, 540), np.uint8); m[int(960 * oben):, :] = 255; m[laeufer > 0] = 0
    G.append(clahe.apply(cv2.cvtColor(k, cv2.COLOR_BGR2GRAY))); M.append(m)
n = len(G); print(clip, n, 'Bilder')
lk = dict(winSize=(25, 25), maxLevel=5, criteria=(cv2.TERM_CRITERIA_EPS | cv2.TERM_CRITERIA_COUNT, 40, 0.005))
def schritt(a, b, start=None):
    p = cv2.goodFeaturesToTrack(G[a], 1500, 0.004, 7, mask=M[a], blockSize=7)
    q0 = cv2.perspectiveTransform(p, start).astype(np.float32) if start is not None else None
    fl = dict(lk)
    if q0 is not None: fl['flags'] = cv2.OPTFLOW_USE_INITIAL_FLOW
    q, st, _ = cv2.calcOpticalFlowPyrLK(G[a], G[b], p, q0, **fl)
    fl2 = dict(fl); r0 = p.copy() if q0 is not None else None
    r, st2, _ = cv2.calcOpticalFlowPyrLK(G[b], G[a], q, r0, **fl2)
    gut = (st[:, 0] == 1) & (st2[:, 0] == 1) & (np.linalg.norm((p - r)[:, 0], axis=1) < 0.6)
    if gut.sum() < 12: return None, 0, 9
    H, inl = cv2.findHomography(p[gut], q[gut], cv2.USAC_MAGSAC, 1.2, maxIters=5000, confidence=0.9999)
    if H is None: return None, 0, 9
    i = inl[:, 0] == 1
    f = np.linalg.norm(cv2.perspectiveTransform(p[gut][i], H)[:, 0] - q[gut][i][:, 0], axis=1)
    return H, int(i.sum()), float(np.median(f))
H = {bezug: np.eye(3)}; werte = {}
for richt in (1, -1):
    t = bezug
    while 0 <= t + richt < n:
        u = t + richt
        h, k, f = schritt(t, u)
        if h is None: print('verloren bei', u); break
        kette = h @ H[t]; kette /= kette[2, 2]
        # direkt gegen das Bezugsbild nachziehen, solange genug davon sichtbar ist: nimmt der Kette den Fehler
        d, kd, fd = schritt(bezug, u, kette)
        ecken = np.float32([[[100, 700]], [[440, 700]], [[60, 900]], [[480, 900]]])
        if d is not None and kd > 150 and fd < 0.6:
            a = cv2.perspectiveTransform(ecken, kette); b = cv2.perspectiveTransform(ecken, d)
            if np.linalg.norm((a - b)[:, 0], axis=1).max() < 14: kette = d / d[2, 2]; art = 'direkt'
            else: art = 'Kette (direkt weicht ab)'
        else: art = 'Kette'
        H[u] = kette; werte[u] = (k, round(f, 2), kd, round(fd, 2), art); t = u
# von 540x960 auf 1080x1920 umrechnen
Z = np.diag([2.0, 2.0, 1.0]); aus = {t: (Z @ h @ np.linalg.inv(Z)).tolist() for t, h in sorted(H.items())}
json.dump({'bezug': bezug, 'H': aus}, open(daten(f'{clip}.spur.json'), 'w'))
for u in sorted(werte)[::max(1, n // 24)]: print(u, werte[u])
