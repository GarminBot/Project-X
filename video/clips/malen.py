"""Bausteine: Schrift auf die Strasse malen, Schwarzweiss mit farbiger Jacke, Clips und Kamerabewegung laden"""
import cv2, json, os, subprocess, sys, numpy as np
from ort import arbeit, daten
B, H = 1080, 1920
class Clip:
    """Bilder eines Clips auf Abruf: hält nur die letzten im Speicher (ein ganzer Clip wären über 1 GB)"""
    def __init__(s, name, halten=26):
        s.datei, s.halten, s.da, s.cap, s.i = arbeit('sdr', f'{name}.mp4'), halten, {}, None, 0; c = cv2.VideoCapture(s.datei); s.n = int(c.get(cv2.CAP_PROP_FRAME_COUNT)); c.release()
    def __len__(s): return s.n
    def __getitem__(s, i):
        i = int(i)
        if not 0 <= i < s.n: raise IndexError(i)
        if i not in s.da:
            if s.cap is None or i < s.i: s.cap, s.i = cv2.VideoCapture(s.datei), 0                # der Reihe nach lesen: springen trifft nicht immer das richtige Bild
            while s.i < i: s.cap.grab(); s.i += 1
            ok, f = s.cap.read(); s.i += 1
            if not ok: raise IndexError(i)
            s.da[i] = f
            while len(s.da) > s.halten: del s.da[next(iter(s.da))]
        return s.da[i]
def lade(clip): return Clip(clip)
def spur(clip):
    d = json.load(open(daten(f'{clip}.spur.json'))); return {int(k): np.array(v) for k, v in d['H'].items()}
def sm(x, a, b):
    t = np.clip((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t)
def zuschnitt(name):
    a = cv2.imread(arbeit('schrift', f'{name}.png'), -1)[..., 3]; ys, xs = (a > 10).nonzero(); return a[ys.min():ys.max() + 1, xs.min():xs.max() + 1]
RNG = np.random.default_rng(7)
def rauschen(h, w):
    """Abrieb in mehreren Massstäben, 0..1"""
    r = np.zeros((h, w), np.float32)
    for k, g in ((90, .45), (28, .3), (9, .25)):
        n = RNG.random((h // k + 3, w // k + 3)).astype(np.float32); r += g * cv2.resize(n, (w, h), interpolation=cv2.INTER_CUBIC)
    return np.clip((r - .25) / .5, 0, 1)
def boden(yh, xv, xb, breite, yb, yt, tw, th):
    """Homographie: Textur (tw x th) -> Bild, liegend auf der Ebene mit Horizont yh, Fluchtpunkt xv"""
    def pt(y, s): 
        q = (y - yh) / (yb - yh); return [xv + (xb - xv) * q + s * breite / 2 * q, y]
    ziel = np.float32([pt(yt, -1), pt(yt, 1), pt(yb, 1), pt(yb, -1)])
    return cv2.getPerspectiveTransform(np.float32([[0, 0], [tw, 0], [tw, th], [0, th]]), ziel)
class Schriftzug:
    def __init__(s, name, yh, xv, xb, breite, yb, yt, tex=1400):
        a = zuschnitt(name); h = int(tex * 0.62); s.a = cv2.resize(a, (tex, h), interpolation=cv2.INTER_AREA).astype(np.float32) / 255
        s.a = cv2.GaussianBlur(s.a, (0, 0), 1.1); s.n = rauschen(h, tex); s.P = boden(yh, xv, xb, breite, yb, yt, tex, h)
def grau(f):
    g = f.astype(np.float32) / 255; return g[..., 0] * .06 + g[..., 1] * .50 + g[..., 2] * .44
def lege(bild_grau, zuege, Ht):
    """malt die Schriftzüge auf die Strasse; bild_grau 0..1 (nach dem Kontrast)"""
    l = bild_grau; klein = cv2.GaussianBlur(l, (0, 0), 2.2); breit = cv2.GaussianBlur(l, (0, 0), 38)
    korn = np.clip((l - klein) / (0.06 + 0.35 * breit) , -1, 1)       # Steinchen hell, Fugen dunkel
    aus = l
    for z, deck in zuege:
        if deck <= 0: continue
        M = Ht @ z.P
        a = cv2.warpPerspective(z.a, M, (B, H), flags=cv2.INTER_LINEAR); n = cv2.warpPerspective(z.n, M, (B, H), flags=cv2.INTER_LINEAR)
        haft = sm(korn + 0.50 * n + 0.62, 0.0, 0.50)                    # in den Fugen hält weniger Farbe
        a = np.clip(a * (0.50 + 0.50 * haft) * (0.93 + 0.07 * n), 0, 1) * deck
        weiss = np.clip(0.95 + 0.10 * (breit - 0.45) + 0.08 * korn, 0, 1)
        aus = aus * (1 - a) + weiss * a
    return aus
def laeufer_maske(f, jacke=None, schuhe=None):
    """Orange Jacke und rote Schuhe, weich an den Kanten. Mit Kästen (x0, y0, x1, y1) nur dort: Herbstlaub hat fast denselben Ton."""
    k = cv2.GaussianBlur(f, (0, 0), 0.7).astype(np.float32) / 255; mx = k.max(2); mn = k.min(2); sat = (mx - mn) / (mx + 1e-5); r, g, b = k[..., 2], k[..., 1], k[..., 0]
    rg = r - g
    if jacke is None:
        kern = sm(rg, 0.25, 0.36) * sm(sat, 0.40, 0.54) * sm(r, 0.34, 0.48)
    else:
        def feld(q, weich):
            x0, y0, x1, y1 = q; z = np.zeros(rg.shape, np.float32); z[max(0, y0):max(0, y1), max(0, x0):max(0, x1)] = 1; return cv2.GaussianBlur(z, (0, 0), weich)
        kern = np.maximum(sm(rg, 0.36, 0.50) * sm(sat, 0.62, 0.76) * sm(r, 0.45, 0.60) * feld(jacke, 7), sm(rg, 0.34, 0.48) * sm(b - g, -0.10, -0.02) * sm(sat, 0.45, 0.60) * feld(schuhe, 9))
        kern = kern * cv2.GaussianBlur(cv2.morphologyEx((kern > .5).astype(np.uint8), cv2.MORPH_OPEN, np.ones((5, 5), np.uint8)).astype(np.float32), (0, 0), 3).clip(0, .5) * 2
    rad = 27 if jacke is None else 13
    nah = cv2.dilate((kern > .6).astype(np.uint8), cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (rad, rad)))
    nah = cv2.GaussianBlur(nah.astype(np.float32), (0, 0), 2.5)
    kante = np.clip((rg - 0.05) / 0.26, 0, 1) * nah                      # Mischfarben am Rand und Falten im Schatten
    return np.clip(np.maximum(kern, kante), 0, 1)
def kontrast(g):
    x = np.clip((g - .035) / .955, 0, 1); return x + 0.055 * np.sin(2 * np.pi * (x - .5)) - 0.012 * np.sin(np.pi * x)

def misch(g, f, m): return (g[..., None] * (1 - m[..., None]) + f.astype(np.float32) / 255 * m[..., None])
def film(fertig, name, stand):
    """python <reel>.py bild 0,10,20 <name> (Übersicht) | python <reel>.py teil <von> <bis> <ziel.mp4> (fast verlustfrei)"""
    print(stand); was = sys.argv[1] if len(sys.argv) > 1 else ''
    if was == 'bild':
        kl = []
        for n in [int(x) for x in sys.argv[2].split(',')]: q = cv2.resize(fertig(n), (360, 640), interpolation=cv2.INTER_AREA); cv2.putText(q, str(n), (8, 26), 0, .8, (0, 255, 255), 2); kl.append(q)
        while len(kl) % 7: kl.append(np.zeros_like(kl[0]))
        ziel = arbeit('ansicht', f'{name}-{sys.argv[3]}.jpg'); cv2.imwrite(ziel, np.vstack([np.hstack(kl[a:a + 7]) for a in range(0, len(kl), 7)]), [1, 90]); print(ziel)
    if was == 'teil':
        von, bis, ziel = int(sys.argv[2]), int(sys.argv[3]), sys.argv[4]
        p = subprocess.Popen(['ffmpeg', '-v', 'error', '-y', '-f', 'rawvideo', '-pix_fmt', 'bgr24', '-s', f'{B}x{H}', '-r', '30', '-i', '-', '-c:v', 'libx264', '-preset', 'ultrafast', '-qp', '4', '-pix_fmt', 'yuv444p', '-vf', 'scale=out_color_matrix=bt709:out_range=tv', '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709', ziel], stdin=subprocess.PIPE)
        for n in range(von, bis): p.stdin.write(fertig(n).tobytes())
        p.stdin.close(); sys.exit(p.wait())
