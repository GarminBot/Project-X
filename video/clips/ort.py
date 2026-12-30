"""Wo was liegt. Rohclips, Umrechnungen und Ergebnisse gehören nicht ins Git: CLIPS_ARBEIT, sonst video/clips/arbeit"""
import os
HIER = os.path.dirname(os.path.abspath(__file__))
ARBEIT = os.environ.get('CLIPS_ARBEIT') or os.path.join(HIER, 'arbeit')
DATEN = os.path.join(HIER, 'daten')
def arbeit(*teile):
    p = os.path.join(ARBEIT, *teile); os.makedirs(os.path.dirname(p), exist_ok=True); return p
def daten(*teile): return os.path.join(DATEN, *teile)
