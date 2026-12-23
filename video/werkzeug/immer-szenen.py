"""Bereitet die Filmszenen der Anzeige «Irgendwas ist immer» (IMMER.md) für Remotion auf.

    python werkzeug/immer-szenen.py <Ordner mit den Originalen> [Zielordner] [--nur=kick,flur]

Braucht ffmpeg und opencv-python-headless. Die Originale haben 720x1280 und 24 Bilder, der Film 30.
Zeitraffer (1.25-mal) sieht bei Menschen gehetzt aus, verdoppelte Bilder ruckeln. Darum entstehen
Zwischenbilder in Echtzeit: jedes wird aus dem NÄCHSTEN echten Bild entlang der Bewegung verschoben
(höchstens 0.4 Bilder weit), nie aus zweien überblendet, sonst gibt es Geisterbeine.
"""
import subprocess
import sys
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

import cv2
import numpy as np

B, H = 720, 1280
SZENEN = ["kick", "flur", "sofa", "kueche", "niesen", "tippen", "strasse", "pfuetze", "selfie"]
# Auf der grünen Hose in «kick» malt das Modell ein Markenzeichen: Lage je Quellbild (Bild, x, y), dort wird es übermalt
ZEICHEN = {"kick": [(11, 718, 302), (12, 707, 302), (13, 696, 301), (14, 681, 301), (15, 663, 301), (16, 644, 300), (17, 626, 299), (18, 605, 296), (19, 587, 293), (20, 573, 284), (21, 562, 271), (22, 551, 259), (23, 540, 248), (24, 526, 237), (25, 510, 227), (26, 491, 220), (27, 469, 220), (28, 447, 226), (29, 421, 237), (30, 401, 252), (31, 378, 268), (32, 354, 288)]}


def lies(datei):
    roh = subprocess.run(["ffmpeg", "-v", "error", "-i", str(datei), "-f", "rawvideo", "-pix_fmt", "bgr24", "-"], capture_output=True, check=True).stdout
    return np.frombuffer(roh, np.uint8).reshape(-1, H, B, 3)


def ohne_zeichen(bilder, lagen):
    aus = bilder.copy()
    for i, x, y in lagen:
        x0, x1, y0, y1 = max(0, x - 50), min(B, x + 50), max(0, y - 50), min(H, y + 50)
        feld = aus[i, y0:y1, x0:x1].copy()
        hsv = cv2.cvtColor(feld, cv2.COLOR_BGR2HSV)
        hell = (hsv[..., 2] > 118).astype(np.uint8) * 255
        nah = np.zeros_like(hell)
        cv2.ellipse(nah, (x - x0, y - y0), (19, 13), 0, 0, 360, 255, -1)
        maske = cv2.dilate(hell & nah, np.ones((5, 5), np.uint8))
        aus[i, y0:y1, x0:x1] = cv2.inpaint(feld, maske, 4, cv2.INPAINT_TELEA)
    return aus


def auf_30(bilder):
    dis = cv2.DISOpticalFlow_create(cv2.DISOPTICAL_FLOW_PRESET_MEDIUM)
    gy, gx = np.mgrid[0:H, 0:B].astype(np.float32)
    grau = [cv2.cvtColor(b, cv2.COLOR_BGR2GRAY) for b in bilder]
    k = 0
    while True:
        x = k * 0.8
        i = int(x + 1e-6)
        f = x - i
        if i + (f > 1e-3) >= len(bilder):
            return
        if f < 1e-3:
            yield bilder[i]
        else:
            q, z, a = (i, i + 1, f) if f <= 0.5 else (i + 1, i, 1 - f)
            fluss = dis.calc(grau[q], grau[z], None)
            # Stark geglättet: der Fluss trägt den Schwenk und den Körper, reisst aber keine schnellen Schuhe auseinander
            fluss = cv2.GaussianBlur(np.clip(fluss, -60, 60), (0, 0), 28)
            # Fluss am Zielpunkt: einmal nachführen reicht bei höchstens 0.4 Bildern Weg
            vor = cv2.remap(fluss, gx - a * fluss[..., 0], gy - a * fluss[..., 1], cv2.INTER_LINEAR, borderMode=cv2.BORDER_REPLICATE)
            yield cv2.remap(bilder[q], gx - a * vor[..., 0], gy - a * vor[..., 1], cv2.INTER_CUBIC, borderMode=cv2.BORDER_REPLICATE)
        k += 1


def szene(name, quelle, ziel):
    bilder = lies(quelle / f"{name}.mp4")
    if name in ZEICHEN:
        bilder = ohne_zeichen(bilder, ZEICHEN[name])
    # Rand weg (die Startbilder haben runde schwarze Ecken), leicht entsättigt, feines Korn: alle Handys sehen gleich aus
    filt = "crop=692:1230,scale=1080:1920:flags=lanczos,cas=0.2,eq=saturation=0.9:contrast=1.02,noise=alls=5:allf=t,format=yuv420p"
    # Jedes Bild ist ein Schlüsselbild (-g 1), damit Remotion auf jedes Bild springen kann
    p = subprocess.Popen(["ffmpeg", "-y", "-v", "error", "-f", "rawvideo", "-pix_fmt", "bgr24", "-s", f"{B}x{H}", "-r", "30", "-i", "-", "-vf", filt,
                          "-c:v", "libx264", "-preset", "fast", "-crf", "16", "-g", "1", "-bf", "0", "-movflags", "+faststart", str(ziel / f"{name}.mp4")], stdin=subprocess.PIPE)
    n = 0
    for b in auf_30(bilder):
        p.stdin.write(b.tobytes())
        n += 1
    p.stdin.close()
    if p.wait():
        raise SystemExit(f"ffmpeg scheitert an {name}")
    subprocess.run(["ffmpeg", "-y", "-v", "error", "-i", str(quelle / f"{name}.mp4"), "-vn", "-c", "copy", str(ziel / f"{name}.m4a")], check=True)
    return f"{name}: {n} Bilder"


if __name__ == "__main__":
    ordner = [a for a in sys.argv[1:] if not a.startswith("--")]
    if not ordner:
        raise SystemExit(__doc__)
    nur = next((a[6:].split(",") for a in sys.argv if a.startswith("--nur=")), SZENEN)
    ziel = Path(ordner[1]) if len(ordner) > 1 else Path(__file__).resolve().parent.parent / "public" / "immer"
    ziel.mkdir(parents=True, exist_ok=True)
    cv2.setNumThreads(1)
    with ThreadPoolExecutor(4) as ex:
        for zeile in ex.map(lambda n: szene(n, Path(ordner[0]), ziel), nur):
            print(zeile, flush=True)
