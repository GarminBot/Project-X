"""Klänge für beide Reels, in numpy gebaut: Schritte, Wind, Grillen, Klicks, Einschläge, Splittern, Bandstopp, Begrenzer. Dazu die Stimme"""
import numpy as np, soundfile as sf, subprocess, json, re
from ort import arbeit, daten
from scipy.signal import butter, sosfilt, sosfiltfilt, fftconvolve, resample_poly
SR = 48000; R = np.random.default_rng(26)
db = lambda x: 10 ** (x / 20)
def filt(x, a=None, b=None, n=2):
    if a and b: s = butter(n, [a, b], 'bp', fs=SR, output='sos')
    elif a: s = butter(n, a, 'hp', fs=SR, output='sos')
    else: s = butter(n, b, 'lp', fs=SR, output='sos')
    return sosfilt(s, x)
def huelle(n, an, ab): t = np.arange(n) / SR; return np.minimum(1, t / an) * np.exp(-np.maximum(0, t - an) / ab)
_x = sf.read(arbeit('ton', 'IMG_1478.wav'))[0]; _x = sosfiltfilt(butter(2, 160, 'hp', fs=SR, output='sos'), _x)
ECHT = []
for t in (.464, 1.201, 2.351, 2.925, 3.268, 3.664):                    # echte Tritte von der Brücke, nur der Aufsetzer (davor und danach rauscht es)
    k = int(t * SR); q = _x[k - 260:k + 1500] * np.concatenate([np.linspace(0, 1, 260) ** 2, np.exp(-np.arange(1500) / 420)]); ECHT.append(q / np.abs(q).max())
def schritt(i=0, tempo=1.0, nass=1.0):
    """Ein Schritt auf nassem Asphalt: Aufsetzer (echt), Körper, kurzes Schleifen. tempo < 1: Zeitlupe, tiefer und länger"""
    n = int(.42 * SR / tempo); t = np.arange(n) / SR; v = 1 + .06 * R.normal()
    f = (62 + 70 * np.exp(-t * 60 * tempo)) * tempo ** .5 * v; k = np.sin(2 * np.pi * np.cumsum(f) / SR) * huelle(n, .002, .045 / tempo) * .85
    a = filt(R.normal(size=n), 650, 3200) * huelle(n, .001, .012 / tempo) * 1.1
    s = filt(R.normal(size=n), 2200, 7500) * huelle(n, .02 / tempo, .05 / tempo) * .34 * nass * (0.8 + .4 * R.random())
    e = ECHT[i % len(ECHT)]; e = np.interp(np.arange(0, len(e), tempo), np.arange(len(e)), e); o = k + a + s; o[:len(e)] += e * .55; return o / np.abs(o).max()
def raum(x, laenge=.55, hell=3500, anteil=.18):
    n = int(laenge * SR); ir = np.stack([filt(R.normal(size=n), 250, hell) * np.exp(-np.arange(n) / SR / (laenge / 5)) for _ in range(2)], 1); ir /= np.sqrt((ir ** 2).sum(0))
    return x + anteil * np.stack([fftconvolve(x[:, c], ir[:, c])[:len(x)] for c in range(2)], 1)
class Spur:
    def __init__(s, sek): s.x = np.zeros((int(sek * SR), 2))
    def dazu(s, y, t, g=1.0, pan=0.0):
        a = int(t * SR); y = np.asarray(y); y = y[:, None] * [np.cos((pan + 1) * np.pi / 4) * 1.414, np.sin((pan + 1) * np.pi / 4) * 1.414] if y.ndim == 1 else y
        if a < 0: y = y[-a:]; a = 0
        n = min(len(y), len(s.x) - a)
        if n > 0: s.x[a:a + n] += y[:n] * g
        return s
def wind(sek, tief=180, hoch=900):
    n = int(sek * SR); o = []
    for c in range(2):
        r = filt(R.normal(size=n), tief, hoch, 1); l = np.interp(np.arange(n), np.linspace(0, n, 14), np.convolve(R.normal(size=16), [.3, .5, .3], 'same')[1:15]); o.append(r * (1 + .45 * l))
    o = np.stack(o, 1); return o / np.sqrt((o ** 2).mean())
def grille(f=4350, pulse=3, seed=0):
    n = int(.12 * SR); o = np.zeros(n)
    for k in range(pulse):
        a = int(k * .030 * SR); m = int(.021 * SR); t = np.arange(m) / SR; o[a:a + m] += np.sin(2 * np.pi * (f + 90 * np.sin(2 * np.pi * 47 * t)) * t) * np.hanning(m) * (.7 + .15 * k)
    return o
def tick(f=2600, tief=False):
    n = int(.09 * SR); t = np.arange(n) / SR; o = filt(R.normal(size=n), f * .7, f * 1.6) * huelle(n, .0006, .006) * 1.6 + np.sin(2 * np.pi * f * .42 * t) * huelle(n, .0006, .011) * .35
    if tief: o += np.sin(2 * np.pi * (70 + 60 * np.exp(-t * 70)) * t) * huelle(n, .002, .03) * 1.1
    return o / np.abs(o).max()
def bandstopp(x, t0, t1, hoch=1.25):
    """Die Musik läuft aus wie ein Plattenspieler, dem man den Strom nimmt"""
    n = int(t1 * SR); t = np.arange(n) / SR; v = np.where(t < t0, 1.0, np.clip(1 - ((t - t0) / (t1 - t0)), 0, 1) ** hoch); p = np.cumsum(v)
    o = np.stack([np.interp(p, np.arange(len(x)), x[:, c]) for c in range(2)], 1); f = np.minimum(1, (t1 - t) / .09) * np.where(t < t0, 1, .35 + .65 * v); return o * f[:, None]
def stimme(datei, saetze, D):
    """Lesung aus daten/, Satz für Satz an ihre Zeit gesetzt: (von, bis, Zeit im Film). Kette wie in ../ton/immer-mischen.mjs"""
    roh = arbeit('ton', datei + '.wav'); subprocess.run(['ffmpeg', '-v', 'error', '-y', '-i', daten(datei + '.mp3'), '-ac', '1', '-ar', str(SR), roh], check=True); x = sf.read(roh)[0]; o = np.zeros(int(D * SR))
    for von, bis, zeit in saetze:
        q = x[int(von * SR):int(bis * SR)].copy(); e, a = int(.008 * SR), int(.05 * SR); q[:e] *= np.linspace(0, 1, e); q[-a:] *= np.linspace(1, 0, a); i = int(zeit * SR); q = q[:len(o) - i]; o[i:i + len(q)] += q
    a, b = arbeit('ton', datei + '-a.wav'), arbeit('ton', datei + '-b.wav'); sf.write(a, o, SR, subtype='FLOAT'); subprocess.run(['ffmpeg', '-v', 'error', '-y', '-i', a, '-af', 'highpass=f=90,equalizer=f=3200:t=q:w=1.1:g=2.5,acompressor=threshold=-20dB:ratio=3:attack=5:release=90:makeup=7dB', '-c:a', 'pcm_f32le', b], check=True)
    y = sf.read(b)[0][:len(o)]; g = np.abs(y) > db(-45); y = y / np.sqrt((y[g] ** 2).mean()) * db(-17.5); return np.repeat(y[:, None], 2, 1)
def weiche(saetze, D, tief, vor=.08, nach=.2):
    """Pegel des Betts: unter jedem Satz um «tief» dB leiser"""
    t = np.arange(int(D * SR)) / SR; h = np.zeros(len(t))
    for von, bis, zeit in saetze: h = np.maximum(h, np.clip(np.minimum((t - zeit + vor) / vor, (zeit + bis - von + nach - t) / nach), 0, 1))
    return (db(tief) ** h)[:, None]
def wucht(f=88, sek=.55, hart=1.0):
    """Ein Wort schlägt ein: tiefer Körper, kurzer Aufsetzer, etwas Staub"""
    n = int(sek * SR); t = np.arange(n) / SR; k = np.sin(2 * np.pi * np.cumsum(f * (.42 + .58 * np.exp(-t * 16))) / SR) * huelle(n, .002, sek / 4.2); a = filt(R.normal(size=n), 300, 2600) * huelle(n, .0008, .018) * .75 * hart; s = filt(R.normal(size=n), 1200, 6000) * huelle(n, .006, .09) * .12
    o = np.tanh((k * 1.25 + a + s) * 1.5); return o / np.abs(o).max()
def wisch(sek, von, bis, breit=.45):
    """Rauschen, das im Ton wandert: Pinselstrich, Schwung"""
    n = int(sek * SR); u = np.arange(n) / n; o = np.zeros(n); r = R.normal(size=n); m = 10
    for i in range(m): c = (i + .5) / m; f = von * (bis / von) ** c; o += filt(r, f * (1 - breit), f * (1 + breit)) * np.exp(-((u - c) * m / 1.3) ** 2)
    o *= np.sin(np.pi * u ** .8) ** .8; return o / np.abs(o).max()
def knacks():
    """Risse: ein paar trockene Knackser kurz nacheinander"""
    n = int(.14 * SR); o = np.zeros(n)
    for z, a in ((0, 1), (.017, .5), (.034, .8), (.052, .4), (.071, .65), (.095, .35)):
        i = int(z * SR); m = min(n - i, int(.03 * SR)); o[i:i + m] += filt(R.normal(size=m), 900, 7000) * huelle(m, .0004, .0042) * a
    return o / np.abs(o).max()
def splittern(sek=1.0, stuecke=95, streuung=.13):
    """Etwas Hartes zerspringt: Knall, viele kleine klingende Stücke, dann rieselt es"""
    n = int(sek * SR); t = np.arange(n) / SR; o = filt(R.normal(size=n), 400, 9000) * huelle(n, .0008, .035) * 1.3 + filt(R.normal(size=n), 3000, 12000) * huelle(n, .004, .12) * .5
    for _ in range(stuecke):
        z = R.exponential(streuung); i = int(z * SR)
        if i > n - 2000: continue
        m = min(n - i, int(.16 * SR)); q = np.arange(m) / SR; f = R.uniform(1900, 7800); o[i:i + m] += (np.sin(2 * np.pi * f * q) + .5 * np.sin(2 * np.pi * f * 1.47 * q)) * np.exp(-q / R.uniform(.006, .035)) * R.uniform(.08, .42) * np.exp(-z / (2.3 * streuung))
    return np.tanh(o * 1.2) / np.abs(np.tanh(o * 1.2)).max()
def begrenze(x, decke=-1.4, vorlauf=.003, loslassen=.09):
    """Begrenzer mit Vorschau, auf vierfach abgetasteten Spitzen (wahre Spitze)"""
    u = np.abs(resample_poly(x, 4, 1, axis=0)).max(1); u = u[:len(x) * 4].reshape(-1, 4).max(1); d = db(decke); soll = np.minimum(1, d / np.maximum(u, 1e-9)); v = int(vorlauf * SR)
    from scipy.ndimage import minimum_filter1d, uniform_filter1d
    m = minimum_filter1d(soll, 2 * v + 1); g = np.empty_like(m); k = np.exp(-1 / (loslassen * SR)); z = 1.0
    for i, q in enumerate(m): z = q if q < z else 1 - (1 - z) * k if (1 - (1 - z) * k) < q else q; g[i] = z
    return x * uniform_filter1d(g, v)[:, None]
def messe(datei, von=None, bis=None):
    a = ['ffmpeg', '-hide_banner', '-nostats'] + ([] if von is None else ['-ss', str(von), '-t', str(bis - von)]) + ['-i', datei, '-af', 'loudnorm=print_format=json', '-f', 'null', '-']
    j = json.loads(re.search(r'\{[^{}]*\}', subprocess.run(a, capture_output=True, text=True).stderr).group(0)); return float(j['input_i']), float(j['input_tp'])
def fertig(x, ziel, lufs=-14.0, decke=-1.4):
    g = 1.0
    for _ in range(4):
        y = begrenze(x * g, decke); sf.write(ziel, y, SR, subtype='PCM_24'); i, tp = messe(ziel)
        if abs(i - lufs) < .15: break
        g *= db(lufs - i)
    return i, tp
