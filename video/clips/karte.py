"""Schlusskarte: Fynns Karte Stück für Stück über dem laufenden Bild. Logo, Slogan und «Link in der Bio» sind unverändert aus daten/schlusskarte.png geschnitten, neu ist nur die Zeile «Trainingsplan-App»."""
from luft import *
MASS = 1.3
TEILE = {'kachel': (231, 743, 387, 898), 'name': (441, 743, 849, 898), 'link': (395, 1125, 687, 1172)}
SATZ1 = [(320, 419), (433, 542), (552, 587), (599, 760)]                 # RUN LIKE A REBEL.
SATZ2 = [(235, 390), (405, 514), (524, 559), (568, 843)]                 # TRAIN LIKE A SCIENTIST.
_t = {}
def stueck(x0, y0, x1, y1):
    """Ausschnitt der Karte: Farbe (mit Deckung verrechnet), Deckung, Mitte. Der Grund der Karte ist reines Schwarz."""
    k = (x0, y0, x1, y1)
    if k not in _t:
        q = cv2.copyMakeBorder(cv2.imread(daten('schlusskarte.png'))[y0 - 3:y1 + 3, x0 - 3:x1 + 3], 5, 5, 5, 5, cv2.BORDER_CONSTANT).astype(np.float32) / 255; a = np.clip(q.max(2) / (217 / 255), 0, 1); _t[k] = (q, a, ((x0 + x1) / 2, (y0 + y1) / 2))
    return _t[k]
def leg(b, st, x, y, z, deck=1.0, schatten=.45, links=None):
    """legt ein Stück mit der Mitte (x, y) in der Grösse z ins Bild. links: nur was rechts davon liegt, ist zu sehen (Schrift kommt hinter der Kachel hervor)"""
    q, a, _ = st; h, w = a.shape; M = np.float32([[z, 0, x - z * w / 2], [0, z, y - z * h / 2]]); q, a = [cv2.warpAffine(t, M, (B, H), flags=cv2.INTER_CUBIC).clip(0, 1) for t in (q, a)]
    if links is not None: f = np.clip((np.arange(B) - links) / 3, 0, 1).astype(np.float32)[None]; q, a = q * f[..., None], a * f
    q, a = q * deck, a * deck; s = cv2.GaussianBlur(cv2.resize(a, (B // 4, H // 4), interpolation=cv2.INTER_AREA), (0, 0), 6); b = b * (1 - schatten * cv2.resize(s, (B, H), interpolation=cv2.INTER_LINEAR))[..., None]; return b * (1 - a)[..., None] + q
def aus(t): t = float(np.clip(t, 0, 1)); return 1 - (1 - t) ** 3
def einschlag(b, st, x, y, z, n, n0, hoch=1.5):
    """fällt mit Bewegungsunschärfe herein und sitzt ab n0"""
    f = fall(n, n0, dauer=2.5, hoch=hoch)
    if f == []: return b
    if f is None: return leg(b, st, x, y, z * (1 + .03 * np.exp(-(n - n0) / 1.6) * np.cos((n - n0) * 1.5)))
    f = f[::2]; return np.mean([leg(b, st, x, y, z * q, .75) for q in f], 0)
def steigt(b, st, x, y, z, n, n0, weg=40):
    """schiebt sich in drei Bildern von unten an seinen Platz. Nicht grösser werden lassen: Sonst kleben die Wörter beim Erscheinen aneinander"""
    if n < n0 - 2: return b
    if n >= n0 + 1: return leg(b, st, x, y, z)
    q = [min(1.0, (n + u - (n0 - 2.5)) / 2.5) for u in (0, .17, .33, .5)]; return np.mean([leg(b, st, x, y + weg * (1 - t) ** 2, z, min(1.0, .3 + t)) for t in q], 0)
ZEILEN = (.5, 1, 1.5, 2)                            # auf welchem Schlag nach dem Logo: Trainingsplan-App, RUN …, TRAIN …, Link in der Bio. Danach steht alles noch mindestens eine Sekunde
def karte(b, n, K, schlag, oben=790):
    """b: das laufende Bild (0..1), schon abgedunkelt. K: Bild, in dem die Karte einschlägt."""
    t = n - K; lang = 1 + .0011 * max(0, t); m = 505; X = lambda x: m + (x - 540) * MASS * lang; mitte = oben + 290; Y = lambda y: mitte + (y - mitte) * lang; yl = oben + 101; ab = [K + round(q * schlag) for q in ZEILEN]
    st = stueck(*TEILE['name']); u = aus((t - 1) / 6)                                                     # der Name schiebt sich hinter der Kachel hervor
    if t >= 1: b = leg(b, st, X(st[2][0]) - (1 - u) * 330, Y(yl), MASS * lang, links=X(TEILE['kachel'][2]) - 8)
    st = stueck(*TEILE['kachel']); b = einschlag(b, st, X(st[2][0]), Y(yl), MASS * lang, n, K, 1.7)
    a = wortbild(n, ab[0], 'k-app', 803 * VERSAL / wort('k-app').shape[1], m, Y(oben + 325), atmen=.0011, hoch=1.12)
    if a is not None: b = setze(b, a, schatten=.4)
    for worte, y, n0, y0, y1 in ((SATZ1, oben + 412, ab[1], 981, 1014), (SATZ2, oben + 480, ab[2], 1034, 1068)):
        for i, (x0, x1) in enumerate(worte): st = stueck(x0, y0, x1, y1); b = steigt(b, st, m + (st[2][0] - 540) * 1.32 * lang, Y(y), 1.32 * lang, n, n0 + i)
    n0 = ab[3]; st = stueck(*TEILE['link']); return steigt(b, st, m, Y(oben + 574), 1.4 * lang * (1 + .05 * np.exp(-max(0, n - n0 - round(schlag)) / 2) * (n >= n0 + round(schlag))), n, n0)
