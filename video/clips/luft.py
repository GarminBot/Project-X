"""Schrift, die im Bild steht: fällt hinein, wirft Schatten, spiegelt sich auf nasser Strasse, steht hinter der Person. Dazu Kameraruck und Korn"""
from malen import *
_w = {}
VERSAL, GRUND = 420, 645                              # Schriftbilder aus textur.mjs: Höhe der Versalien und Zeile der Grundlinie. Umlautpunkte und Unterlängen stehen darüber und darunter hinaus
def wort(name):
    if name not in _w: a = cv2.imread(arbeit('schrift', f'{name}.png'), -1)[..., 3]; xs = (a > 10).any(0).nonzero()[0]; _w[name] = a[:, xs.min():xs.max() + 1].astype(np.float32) / 255
    return _w[name]
def breite(name, hoehe): return hoehe / VERSAL * wort(name).shape[1]
def ebene(name, hoehe, x, y, streck=1.0):
    """Deckung des Worts als ganzes Bild: Mitte x, Grundlinie y, Höhe der Versalien in Pixeln. Bruchteile von Pixeln zählen, damit nichts ruckelt."""
    t = wort(name); h, w = t.shape; k = m = hoehe / VERSAL; q = t
    while m < .5: q = cv2.resize(q, None, fx=.5, fy=.5, interpolation=cv2.INTER_AREA); m *= 2
    mx, my = k * w / q.shape[1], k * h / q.shape[0]; M = np.float32([[mx, 0, x - k * w / 2], [0, my * streck, y - k * GRUND * streck]])
    return cv2.warpAffine(q, M, (B, H), flags=cv2.INTER_LINEAR if m < 1.2 else cv2.INTER_CUBIC).clip(0, 1)
def setze(b, a, farbe=(.985, .985, .985), vor=None, schatten=.5, weit=30, spiegel=None):
    """legt die Deckung a (0..1) als Farbe ins Bild. vor: was davor steht (Person, 0..1). spiegel = (Grundlinie, Stärke, Tiefe): Spiegelung auf dem Boden"""
    if spiegel:
        y0, st, tief = spiegel; y0 = int(round(y0)); r = np.zeros_like(a); k = min(y0, H - y0); r[y0:y0 + k] = a[y0 - k:y0][::-1]; w = np.clip(1 - (np.arange(H) - y0) / tief, 0, 1) ** 1.6 * st
        r = cv2.GaussianBlur(r, (0, 0), 5) * w[:, None]; r = r if vor is None else r * (1 - vor); b = b + (1 - b) * r[..., None] * .9
    s = cv2.GaussianBlur(cv2.resize(a, (B // 4, H // 4), interpolation=cv2.INTER_AREA), (0, 0), weit / 4); s = cv2.resize(s, (B, H), interpolation=cv2.INTER_LINEAR) * schatten; v = a
    if vor is not None: s, v = s * (1 - vor), a * (1 - vor)
    return b * (1 - s.clip(0, .85))[..., None] * (1 - v)[..., None] + np.float32(farbe) * v[..., None]
PROBEN = 41                                           # so oft wird ein fallendes Wort während der Belichtung gezeichnet: mit weniger sieht man Streifen
def fall(n, n0, dauer=3.0, hoch=1.9):
    """Ein Wort fällt aus Richtung Kamera ins Bild und sitzt ab n0 fest: gibt Grössenfaktoren über die Belichtung zurück (für Bewegungsunschärfe) und die Deckung"""
    if n >= n0 + 1: return None
    t = [(n + u - (n0 - dauer)) / dauer for u in np.linspace(0, .5, PROBEN)]; t = [min(1.0, q) for q in t if q > 0]
    return [1 + (hoch - 1) * (1 - q ** 1.7) for q in t] or []
def wortbild(n, n0, name, hoehe, x, y, atmen=.0009, **k):
    """Deckung eines Worts, das bei n0 einschlägt und danach ganz langsam weiter wächst"""
    f = fall(n, n0, **k)
    if f == []: return None
    if f is None: z = 1 + atmen * (n - n0) + .035 * np.exp(-(n - n0) / 1.6) * np.cos((n - n0) * 1.5); f = [z]
    c = y - hoehe * .5; return np.mean([ebene(name, hoehe * z, x + (x - 505) * (z - 1), c + hoehe * z / 2 + (c - 620) * (z - 1) * .5) for z in f], 0) * (1 if len(f) == 1 else min(1, .35 + .77 * len(f) / PROBEN))
def ruck(b, n, schlaege, stark=9):
    """Die Kamera zuckt, wenn ein Wort einschlägt"""
    dx = dy = z = 0.0
    for n0, a in schlaege:
        t = n - n0
        if 0 <= t < 9: d = np.exp(-t / 2.1) * a; dy += stark * d * np.cos(t * 2.3); dx += stark * .45 * d * np.sin(t * 2.9 + n0); z += .010 * d
    if z < 1e-4: return b
    s = 1 + z + .008 * min(1, z * 100); return cv2.warpAffine(b, np.float32([[s, 0, B / 2 * (1 - s) + dx], [0, s, H / 2 * (1 - s) + dy]]), (B, H), flags=cv2.INTER_LINEAR, borderMode=cv2.BORDER_REFLECT)
def korn(b, n, st=.013):
    r = np.random.default_rng(1000 + n).normal(size=(H // 2 + 1, B // 2 + 1)).astype(np.float32); r = cv2.resize(r, (B, H), interpolation=cv2.INTER_LINEAR) + .6 * np.random.default_rng(5000 + n).normal(size=(H, B)).astype(np.float32)
    return (b + (r * st * .8)[..., None]).clip(0, 1)
def zoom(b, z, x=505, y=900): return b if abs(z - 1) < 1e-4 else cv2.warpAffine(b, np.float32([[z, 0, x * (1 - z)], [0, z, y * (1 - z)]]), (B, H), flags=cv2.INTER_CUBIC, borderMode=cv2.BORDER_REFLECT)
