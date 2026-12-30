"""Zwei freie Modelle als Werkzeug, beide laufen hier auf dem Rechner (nichts wird hochgeladen):
RIFE 4.25 lite (MIT) rechnet Bilder zwischen zwei echten Bildern, für Zeitlupen ohne doppelte Schuhspitzen.
BiRefNet lite (MIT) stellt die Person frei, damit Schrift hinter ihr stehen kann. Woher sie kommen: ../CLIPS.md
Jedes Ergebnis landet einmal in <arbeit>/zw oder <arbeit>/matte und wird danach nur noch gelesen. Vorrechnen (jedes Modell braucht mehrere GB Speicher, darum je ein Prozess):
  python werkzeug.py januar|velo zw|matte|gruen [rueck]"""
import cv2, os, sys, numpy as np
from ort import arbeit
_s = {}
def netz(name):
    if name not in _s:
        import onnxruntime as ort
        o = ort.SessionOptions(); o.intra_op_num_threads = int(os.environ.get('FADEN', 2)); o.inter_op_num_threads = 1; o.enable_cpu_mem_arena = False
        _s[name] = ort.InferenceSession(arbeit('modell', f'{name}.onnx'), o, providers=['CPUExecutionProvider'])
    return _s[name]
def rund(p): return round(float(p), 2)
def schreibe(datei, bild): t = f'{datei}.{os.getpid()}.npy'; np.save(t, bild); os.replace(t, datei)
def zwischenbild(fa, fb, t):
    """Bild an der Stelle t (0..1) zwischen zwei Bildern"""
    h, w = fa.shape[:2]; ein = lambda f: (cv2.copyMakeBorder(f, 0, (-h) % 64, 0, (-w) % 64, cv2.BORDER_REPLICATE)[..., ::-1].astype(np.float32) / 255).transpose(2, 0, 1)[None]
    q = netz('rife').run(None, {'img0': ein(fa), 'img1': ein(fb), 'timestep': np.float32([[[[t]]]])})[0][0]; return (q.transpose(1, 2, 0)[:h, :w, ::-1] * 255 + .5).clip(0, 255).astype(np.uint8)
def stelle(name, F, p, halb=False):
    """Bild an einer beliebigen Stelle eines Clips; F(i) gibt das echte Bild i. halb: in halber Grösse gerechnet, für verwischte Bilder"""
    p = rund(p); a = int(np.floor(p)); t = rund(p - a)
    if t < .04 or (os.environ.get('GROB') and t < .5): return F(a)                  # GROB=1: schnelle Vorschau ohne Zwischenbilder
    if t > .96 or os.environ.get('GROB'): return F(a + 1)
    d = arbeit('zw', f'{name}-{p:.2f}{"h" if halb else ""}.npy'); klein = (lambda f: cv2.resize(f, None, fx=.5, fy=.5, interpolation=cv2.INTER_AREA)) if halb else (lambda f: f)
    if not os.path.exists(d): schreibe(d, zwischenbild(klein(F(a)), klein(F(a + 1)), t))
    q = np.load(d); return cv2.resize(q, None, fx=2, fy=2, interpolation=cv2.INTER_CUBIC) if halb else q
def matte(name, F, p, direkt=None):
    """Person im Bild an der Stelle p, 0..1 in voller Grösse. Freigestellt werden die echten Bilder, dazwischen rechnet RIFE.
    direkt: eine Funktion, die das fertige Bild an der Stelle p gibt; dann wird dieses freigestellt. Dauert länger, ist aber genau, wo ein Fuss schnell durchs Bild zieht"""
    def frei(q):
        q = rund(q); d = arbeit('matte', f'{name}-{int(q) if q % 1 == 0 else format(q, ".2f")}.npy')
        if not os.path.exists(d):
            x = cv2.cvtColor(cv2.resize((direkt or (lambda i: stelle(name, F, i)))(q), (1024, 1024), interpolation=cv2.INTER_AREA), cv2.COLOR_BGR2RGB).astype(np.float32) / 255; x = (x - np.float32([.485, .456, .406])) / np.float32([.229, .224, .225]); s = netz('birefnet_lite')
            y = s.run(None, {s.get_inputs()[0].name: x.transpose(2, 0, 1)[None]})[-1].squeeze(); y = 1 / (1 + np.exp(-y)) if y.min() < -.01 or y.max() > 1.01 else y; schreibe(d, (cv2.resize(y, (540, 960), interpolation=cv2.INTER_AREA).clip(0, 1) * 255).astype(np.uint8))
        return np.load(d)
    m = frei(p) if direkt and not os.environ.get('GROB') else stelle(f'{name}-matte', lambda i: np.repeat(frei(i)[..., None], 3, 2), p)[..., 0]
    return (cv2.resize(m, (1080, 1920), interpolation=cv2.INTER_CUBIC).astype(np.float32) / 255).clip(0, 1)
if __name__ == '__main__':
    import importlib; reel = importlib.import_module(sys.argv[1]); L = reel.bedarf().get(sys.argv[2], [])[::-1 if 'rueck' in sys.argv else 1]              # «rueck» von hinten, für einen zweiten Prozess
    for k, f in enumerate(L): f(); print(k + 1, 'von', len(L), flush=True)
