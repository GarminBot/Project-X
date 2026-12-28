"""Titelbilder als JPEG (Instagram nimmt nur JPEG): das Wichtige liegt im mittleren Quadrat des Profilrasters"""
from malen import *
import sys
if sys.argv[1] == 'januar':
    import januar; o = januar.fertig(9)
else:
    import velo; o = velo.doppel(velo.JA + 15)[0] * .93
    for n, h, y in (('o-laufen', 215, 640), ('o-oder', 150, 872), ('o-velo', 215, 1100)): o = velo.einblenden(o, n, h, 540, y, 1, .62)
    o = (o * 255 + .5).clip(0, 255).astype(np.uint8)
cv2.imwrite(arbeit('fertig', f'{sys.argv[1]}-titelbild.jpg'), o, [1, 94])
