# Der erste Motocross-Post

Stand 07.11.2026. Ein Reel und ein Karussell für den Instagram-Kanal von
Sniixx, gebaut aus Fynns Material: ein 30-s-Video von Noe (#312), gefilmt von
**nc film**, und vier Fotos. Auftrag: *„ein video wo du super immer wieder par
facts einbauen kannst ohne das video gross zu bearbeiten. Mach ein geilen post
damit.“*

## Die Idee

**„Arme zu nach der Moto?“** Den Haken kennt jeder MX-Fahrer. Danach kommen
Zahlen aus den Motocross-Studien, die öffentlich auf sniixx.com/wissenschaft
stehen. Die Auflösung ist, was Sniixx daraus macht. Am Schluss steht „Arme zu?
Link in Bio“, das greift den Haken auf, und das Reel läuft als Schleife.

Gewählt aus drei Entwürfen (Puls, Arm Pump, Tage neben dem Töff). Ein
Creative Director hat bewertet und die besten Teile zusammengeführt:
Haken und Fakten aus dem Arm-Pump-Entwurf, Zonen und Taktwechsel aus dem
dritten, der Teilen-Aufruf aus dem ersten.

## Was belegt ist (und was nicht)

Jede Zahl steht wörtlich im PubMed-Abstract. Alle Abstracts sind am
07.11.2026 gelesen.

| Aussage | Quelle | im Abstract |
|---|---|---|
| −16 % Griffkraft nach 15 Min Fahrt | Konttinen et al. 2007, J Sports Sci, PMID 17497401 | 9 finnische A-Fahrer, 15-min ride, „reduction of 16% … in maximal isometric handgrip force“ |
| Puls im Schnitt 95 % vom Maximum | dieselbe Studie | „Mean heart rate was maintained at 95% … of its maximum“ |
| Auch Amateure verlieren Griffkraft (20 Min) | Simões et al. 2016, Asian J Sports Med, PMID 27625748 | 9 Amateurfahrer, 20 min, Griffkraft beider Hände signifikant gesunken |
| Nicht nur Ausdauer, auch Kraft | Konttinen et al. 2008, J Strength Cond Res, PMID 18296976 | „train not only aerobic and anaerobic capacity but also … strength and power training“ |

- **Arm Pump hat keine Studie gemessen.** Gemessen wurde der Verlust an
  maximaler Griffkraft. Im Bild steht die Frage deshalb nur *neben* dem
  Messwert, nie „Studien zeigen Arm Pump“.
- **Nicht verwendet:** Ascensão 2008 und Gobbi 2005. Gobbi sagt selbst, Maschine
  und Technik seien für den Rennerfolg wichtiger als der Stoffwechsel. Daraus
  „die Schnellsten haben mehr Ausdauer“ abzuleiten wäre falsch.
- **App-Aussagen nur, was der Code tut** (geprüft gegen web/lib):
  - Um die Fahrtage plant der Coach lockere Grundlage, Athletik und einen
    echten Ruhetag (framework.ts, planSanity.ts, planNormalize.ts).
  - Zweimal pro Woche ein kurzer Block für Griff, Unterarme und Schultern
    (armPump.ts).
  - Nach einer aufgezeichneten Einheit fragt der Coach nach dem Empfinden 1–10
    (sync.ts). Bei MX rechnet die Belastung damit statt mit dem Puls
    (trainingLoad.ts).

  Den Plan schreibt das Modell nach diesen Vorgaben. Deshalb heisst es
  überall „plant der Coach“ und nie „verhindert Arm Pump“.
- Der Fahrer wird nicht genannt. Es steht auch nirgends, dass er mit Sniixx
  trainiert.

## Reel

Das Video bleibt, wie der Filmer es geschnitten hat: kein Schnitt, keine
Farbe. Darüber kommen sieben Karten (`src/mx/daten.ts`). Jede steht von
Schnitt zu Schnitt oder auf einem Schlag der Musik (151 BPM, Drop 6.07 s).
Zonen und Zeiten sind auf echten Videobildern geprüft: keine Karte liegt
über Helm, Brille, Startnummer oder dem Logo von nc film. Alles liegt in der
sicheren Box x 76–850 und y 230–1440.

| Zeit | Karte |
|---|---|
| 0.00–2.89 | **Arme zu** nach der Moto? (ab Bild 0, unten über dem Trikot) |
| 2.89–6.07 | **−16 %** Griffkraft · nach 15 Min Fahrt · A-Fahrer · Konttinen et al. 2007 (die Zahl zählt hoch) |
| 6.07–9.24 | — der Drop, ohne Text |
| 9.24–13.16 | **Auch Amateure** verlieren Griffkraft · nach 20 Min Training · Simões et al. 2016 |
| 13.16–16.40 | Puls: **95 %** vom Maximum · im Schnitt, 15 Min Fahrt · Konttinen et al. 2007 |
| 17.20–21.16 | Nicht nur Ausdauer. **Auch Kraft.** · Rat der Forscher · Konttinen et al. 2008 |
| 23.52–26.33 | Sniixx plant **beides.** · Griff inklusive |
| 26.33–29.80 | **Arme zu?** Link in Bio · Knopf sniixx.com (rechts oben, das Logo des Filmers bleibt frei) |

Eine Karte ist ein ruhiger Kasten aus Russ (86 %) mit Schibsted 800. Auf diesem
Video wechselt der Grund zwischen weissem Himmel, Wald und Sand, ein Verlauf
allein hielte die Schrift nicht lesbar. Die roten Teile pumpen auf den
Schlägen mit, damit der Takt auch stumm im Bild steht.

### Drei Tonfassungen, derselbe Schnitt

| Datei | Ton | wann |
|---|---|---|
| `sniixx-mx-reel-originalton.mp4` | die Musik aus dem Video, 2 dB leiser, am Ende ausgeblendet (sie bricht bei 29.81 s hart ab) | nur, wenn nc film bestätigt, dass die Musik auch für ein Firmenkonto frei ist |
| `sniixx-mx-reel-eigener-ton.mp4` | eigener Phonk in e-Moll, im Raster des Originals (151 BPM, Drop und Phrasen auf denselben Sekunden, gemessen ±12 ms), Klick und Luftzug bei jeder Karte | **Standard**: keine Rechtefrage |
| `sniixx-mx-reel-ohne-musik.mp4` | nur Klick und Luftzug der Karten | in Instagram leise einen Titel der Sound Collection darunterlegen |

Warum nicht einfach die Musik des Filmers: Ein Firmenkonto bekommt auf
Instagram nur die Sound Collection. Fremde Musik im Video erkennt Rights
Manager, der Ton wird stumm geschaltet (GLEICHE-FRAGE.md, „Musik“).

### Titelbild

`sniixx-mx-reel-titel.jpg`: das Sprungfoto vor dem Abendhimmel, scharf (0.75×
der Datei) statt eines hochgerechneten Videobilds. Darauf Zeichen, Wortmarke,
„Arme zu nach der Moto?“ und −16 % mit Quelle. Alles liegt im mittleren
3:4-Ausschnitt, den das Profilraster zeigt.

### Bildqualität

Die Quelle hat nur 480×848 Pixel. Ein Messenger hat sie verkleinert, das
Original des Filmers ist sicher grösser. `werkzeug/mx.mjs --vorbereiten`
rechnet sie mit leichtem Entrauschen, Lanczos und sanftem Nachschärfen auf
1080×1920 hoch. Auf dem Handy reicht das. Neben der scharfen Schrift wirkt
das Video aber weicher, vor allem in den Action-Einstellungen. **Besser:** das
Original von nc film holen (in WhatsApp als „Dokument“ schicken oder per
Kabel), unter `public/mx/` ablegen und neu bauen. Der Schnitt bleibt
derselbe, solange es dasselbe Video in voller Grösse ist.

## Karussell

Sechs Folien im Vollbild-Stil (`mx-karussell/folien.json`), geprüft mit
`marketing-arbeiter/werkzeug/render.mjs`, ohne eine einzige Warnung. Jedes
Foto steht in seiner Datei oder kleiner, nur der Hintergrund von Folie 5 ist
1.42× und unscharf gestellt.

1. **Arme zu** nach der Moto? · Was Studien zur Griffkraft zeigen. (Sprung #312)
2. **−16 %** Griffkraft nach **15 Minuten.** · So viel maximale Griffkraft fehlte 9 A-Fahrern nach einer Fahrt. · Konttinen et al. 2007
3. **Auch Amateure** verlieren Griffkraft. · Bei 9 Amateurfahrern sank sie nach 20 Minuten Training an beiden Händen. · Simões et al. 2016
4. Nicht nur Ausdauer. **Auch Kraft.** · Das raten Forscher nach Messungen mit A- und Hobbyfahrern auf der Strecke. · Konttinen et al. 2008 (ohne Foto)
5. Sniixx plant **beides.** · Deine Fahrtage sind die harten Tage · Dazwischen Grundlage und Athletik · 2× pro Woche Griff und Unterarme · Nach der Moto: Wie hart war’s?
6. Dein Training **neben dem Töff.** · 14 Tage kostenlos, ohne Karte, ab Abschluss der Einrichtung. · Knopf sniixx.com (Sprung vor dem Abendhimmel)

## Beschriftungen

### Reel

```
Motocross-Trainingsplan für die Tage neben dem Töff, Griff inklusive: Link in der Bio.

Arme zu nach der Moto? Nach 15 Minuten auf der Strecke fehlten 9 finnischen A-Fahrern 16 % ihrer maximalen Griffkraft, ihr Puls lag im Schnitt bei 95 % des Maximums (Konttinen et al. 2007). Auch bei 9 Amateurfahrern sank die Griffkraft nach 20 Minuten Training an beiden Händen (Simões et al. 2016).

Dieselben finnischen Forscher raten in einer zweiten Studie, nicht nur Ausdauer, sondern auch Kraft und Schnellkraft zu trainieren (Konttinen et al. 2008). Der Puls zeigt beim Motocross dabei nicht nur Ausdauer: Haltearbeit am Lenker, Adrenalin und Hitze unter der Ausrüstung treiben ihn mit.

Sniixx ist ein Trainingsplan mit Coach im Chat, auch fürs Motocross Training. Um deine Fahrtage plant der Coach lockere Grundlage, Athletik und einen echten Ruhetag. Gegen Arm Pump plant er zweimal pro Woche einen kurzen Block für Griff, Unterarme und Schultern in die Athletik ein. 14 Tage kostenlos, ohne Karte.

Die Studien stehen auf sniixx.com unter Wissenschaft. Video: nc film

#motocross #mxtraining #motocrossschweiz #armpump #trainingsplan
```

### Karussell

```
16 % weniger Griffkraft nach 15 Minuten Motocross.

So viel fehlte 9 finnischen A-Fahrern nach einer Fahrt auf der Strecke, ihr Puls lag dabei im Schnitt bei 95 % des Maximums (Konttinen et al. 2007). Auch bei 9 Amateurfahrern sank die Griffkraft nach 20 Minuten Training an beiden Händen (Simões et al. 2016).

Die finnischen Forscher raten in einer zweiten Studie, nicht nur Ausdauer, sondern auch Kraft und Schnellkraft zu trainieren (Konttinen et al. 2008). Der Puls zeigt beim Motocross dabei nicht nur Ausdauer: Haltearbeit am Lenker, Adrenalin und Hitze treiben ihn mit.

Im Trainingsplan von Sniixx plant der Coach um deine Fahrtage lockere Grundlage, Athletik und einen echten Ruhetag, gegen Arm Pump zweimal pro Woche einen kurzen Block für Griff, Unterarme und Schultern. 14 Tage kostenlos, ohne Karte.

Die Studien stehen auf sniixx.com unter Wissenschaft.

Schick das dem Kollegen, der meint, Motocross sei kein Sport.

#motocross #mxtraining #motocrossschweiz #armpump #trainingsplan
```

### Alt-Texte

- Reel-Titelbild: Motocross-Fahrer im Sprung vor goldenem Abendhimmel. Text: Arme zu nach der Moto?
- Folie 1: Motocross-Fahrer mit Startnummer 312 springt mit einer blauen Yamaha seitlich durch die Luft, dahinter dunkler Wald. Text: Arme zu nach der Moto?
- Folie 2: Motocross-Fahrer mit weissem Helm fährt frontal durch eine Erdkurve. Text: −16 % Griffkraft nach 15 Minuten.
- Folie 3: Motocross-Fahrer klein auf einer geschwungenen Erdstrecke zwischen Wiese und Büschen. Text: Auch Amateure verlieren Griffkraft.
- Folie 4: Schrift auf dunklem Grund: Nicht nur Ausdauer. Auch Kraft.
- Folie 5: Schrift auf unscharfem Waldhintergrund: Sniixx plant beides. Deine Fahrtage sind die harten Tage, dazwischen Grundlage und Athletik, 2× pro Woche Griff und Unterarme, nach der Moto: Wie hart war’s?
- Folie 6: Motocross-Fahrer im Sprung vor goldenem Abendhimmel. Text: Dein Training neben dem Töff. 14 Tage kostenlos, ohne Karte. sniixx.com

Alle Bildtexte, Beschriftungen und Alt-Texte sind durch die echte
Marketing-Prüfung gelaufen (`pruefeText`, Art instagram) und gaben „freigeben“
ohne Befund. Danach liefen die Beschriftungen durch den Caption-Linter
(`ig-caption/caption.py`). Er meldet nur „ONE ASK“ als WARN. Das ist ein
bekannter Fehlalarm, weil er nur das englische „link in bio“ kennt.

## Vor dem Posten (nur Fynn)

- **nc film fragen und nennen.** Das Logo bleibt frei, in der Beschriftung
  steht „Video: nc film“. Den @-Namen von Hand ergänzen und im Reel als
  Mitwirkenden einladen.
- **Noe fragen.** Sein Name ist auf der Nummerntafel lesbar. Bei unter 16
  Jahren braucht es auch die Eltern.
- **Ton wählen:** Standard ist „eigener Ton“. Den Originalton nur nehmen, wenn
  nc film die Musik für ein Firmenkonto freigibt.
- Der Bio-Link sollte `?utm_source=instagram` tragen, sonst zählt die
  Anmeldung nicht als Kanal „instagram“.
- **Reihenfolge:** zuerst das Reel (es erreicht Leute, die uns noch nicht
  folgen), drei bis vier Tage später das Karussell (zum Speichern und
  Teilen). Gute Zeiten: am Wochenende morgens oder abends 18–20 Uhr.

## Bauen

```bash
cd video
node werkzeug/mx.mjs --vorbereiten=<video.mp4>     # hochrechnen nach public/mx/video-1080.mp4 + originalton.wav
# Fotos nach public/mx/: foto-kurve-nah.jpg, foto-sprung-abend.jpg, foto-kurve-weit.jpg, foto-sprung-312.jpg
node ton/baue-ton.mjs --mx                         # public/ton/mx-phonk.wav
node ton/baue-ton.mjs --mx --ohne-musik            # public/ton/mx-klaenge.wav
node werkzeug/mx.mjs --standbilder=0,4.2,10.2      # out/mx-standbilder/
node werkzeug/mx.mjs --titel --video               # out/sniixx-mx-reel-titel.jpg und die drei Fassungen
node werkzeug/mx.mjs --video --nur-ton             # nur den Ton neu darunterlegen
node mx-karussell/baue.mjs                          # out/mx-karussell/sniixx-mx-1..6.jpg (render.mjs prüft jede Folie)
```

`public/mx/` ist nicht versioniert: Video und Fotos sind Fynns Material und
das des Filmers.
