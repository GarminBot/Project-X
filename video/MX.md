# Der erste Motocross-Post

Stand 07.11.2026. Ein Reel und ein Karussell für den Instagram-Kanal von
Sniixx, gebaut aus Fynns Material: ein 30-s-Video von Noe (#312), gefilmt von
**nc film**, und vier Fotos. Auftrag: *„ein video wo du super immer wieder par
facts einbauen kannst ohne das video gross zu bearbeiten. Mach ein geilen post
damit.“*

## Die Idee

**„Arme zu nach dem Lauf?“** Den Haken kennt jeder MX-Fahrer. Danach kommen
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
| −16 % Griffkraft nach 15 Min. Fahrt (im Schnitt) | Konttinen et al. 2007, J Sports Sci, PMID 17497401 | 9 finnische A-Fahrer, 15-min ride, „reduction of 16% … in maximal isometric handgrip force“ |
| Puls im Schnitt 95 %, Sauerstoffaufnahme 71 % vom Maximum | dieselbe Studie | „Mean heart rate was maintained at 95% … of its maximum“, „mean VO2 … 71% … of maximum“ |
| Auch Amateure verlieren Griffkraft (20 Min) | Simões et al. 2016, Asian J Sports Med, PMID 27625748 | 9 Amateurfahrer, 20 min, Griffkraft beider Hände signifikant gesunken |
| Nicht nur Ausdauer, auch Kraft | Konttinen et al. 2008, J Strength Cond Res, PMID 18296976 | „train not only aerobic and anaerobic capacity but also … strength and power training“ |

- **Arm Pump hat keine Studie gemessen.** Gemessen wurde der Verlust an
  maximaler Griffkraft. Im Bild steht die Frage deshalb nur *neben* dem
  Messwert, nie „Studien zeigen Arm Pump“.
- **Nicht verwendet:** Ascensão 2008 und Gobbi 2005. Gobbi sagt selbst, Maschine
  und Technik seien für den Rennerfolg wichtiger als der Stoffwechsel. Daraus
  „die Schnellsten haben mehr Ausdauer“ abzuleiten wäre falsch.
- **Warum der Puls bei MX nicht die Belastung ist,** steht nur als Zahl da
  (Puls 95 %, Sauerstoffaufnahme 71 %), nie mit Ursachen wie Adrenalin oder
  Hitze: die stehen in keinem der zitierten Abstracts.
- **App-Aussagen nur, was der Code tut** (geprüft gegen web/lib):
  - Um die Fahrtage plant der Coach lockere Grundlage, Athletik und einen
    echten Ruhetag (framework.ts, planSanity.ts, planNormalize.ts).
  - **Bis zu** zweimal pro Woche ein kurzer Block für Griff, Unterarme und
    Schultern (armPump.ts; mit nur einer Krafteinheit einmal, planSanity.ts
    `Math.min(ARM_PUMP_PRO_WOCHE, kraft.length)`). Nie „gegen Arm Pump“: das
    Protokoll ist nicht auf Arm Pump geprüft.
  - Nach einer aufgezeichneten Einheit fragt der Coach nach dem Empfinden 1–10
    (sync.ts). Bei MX rechnet die Belastung damit statt mit dem Puls
    (trainingLoad.ts).

  Den Plan schreibt das Modell nach diesen Vorgaben. Deshalb heisst es
  überall „plant der Coach“ und nie „verhindert Arm Pump“.
- Der Fahrer wird im Text nicht genannt, und nirgends steht, dass er mit Sniixx
  trainiert. Im Bild ist sein Name auf der Nummerntafel lesbar, ganz frei von
  1.84 bis 6.07 s, angeschnitten ab 0.5 s, dazu auf den Fotos von Folie 1 und 4:
  vor dem Posten seine Einwilligung (siehe unten).

## Reel

Das Video bleibt, wie der Filmer es geschnitten hat: kein Schnitt, keine
Farbe. Darüber kommen sieben Karten (`src/mx/daten.ts`). Jede steht von
Schnitt zu Schnitt oder auf einem Schlag der Musik (151 BPM, Drop 6.07 s).
Zonen und Zeiten sind auf echten Videobildern geprüft: keine Karte liegt
über Helm, Brille, Startnummer oder dem Logo von nc film. Alles liegt in der
sicheren Box x 76–850 und y 230–1440.

| Zeit | Karte |
|---|---|
| 0.00–2.89 | **Arme zu** nach dem Lauf? (ab Bild 0; ab dem Schnitt 1.84 über dem Trikot statt auf der Nummerntafel) |
| 2.89–6.07 | Ø **−16 %** Griffkraft · nach 15 Min. Fahrt · A-Fahrer · Konttinen et al. 2007 (die Zahl zählt kurz hoch) |
| 6.07–9.24 | — der Drop, ohne Text |
| 9.24–12.15 | **Auch Amateure** verlieren Griffkraft · 20 Min. Training · Simões et al. 2016 |
| 13.16–15.50 | Ø-Puls: **95 %** vom Maximum · A-Fahrer · Konttinen et al. 2007 |
| 18.04–21.16 | Nicht nur Ausdauer. **Auch Kraft.** · Rat der Forscher · Konttinen et al. 2008 |
| 23.52–26.33 | Sniixx plant **beides.** · Griff inklusive (die kleine Zeile ab 24.12, davor steigt der Helm auf dem Sprung in ihre Höhe) |
| 26.33–29.76 | **Arme zu?** Link in Bio (rechts oben, so niedrig wie möglich: darunter Helm und Logo des Filmers; sniixx.com steht in der Bio) |

Die Karten oben enden, bevor der Helm in ihre Höhe steigt (12.15 und
15.50 s), und Karte 5 beginnt erst auf dem Schnitt 18.04. Das letzte,
schwarze Bild der Quelle ist weggelassen (29.76 s statt 29.8 s): in der
Schleife flackerte es sonst vor dem Weissblitz von Bild 0. Die Lesezeit
(0.35 s je Wort + 1 s) reicht bei jeder Karte für die grosse und die kleine
Zeile, bei Karte 4 knapp (2.34 s für 2.4 s, der Helm lässt keine längere zu).
Die Quellenzeile trägt Autor, Jahr und die Messbedingung (A-Fahrer,
20 Minuten); sie muss nicht in der Standzeit gelesen werden, die Beschriftung
sagt dasselbe ausführlich. Das «im Schnitt» steht als «Ø» in der grossen
Zeile.

Eine Karte ist ein ruhiger Kasten aus Russ (86 %) mit Schibsted 800. Auf diesem
Video wechselt der Grund zwischen weissem Himmel, Wald und Sand, ein Verlauf
allein hielte die Schrift nicht lesbar. Die roten Teile pumpen auf den
Schlägen mit, damit der Takt auch stumm im Bild steht.

### Drei Tonfassungen, derselbe Schnitt

| Datei | Ton | wann |
|---|---|---|
| `sniixx-mx-reel-originalton.mp4` | die Musik aus dem Video, 2 dB leiser, eingeblendet (8 ms, wo sie bei 0.04 s einsetzt) und am Ende ausgeblendet (sie bricht bei 29.81 s hart ab), Limiter ohne Versatz | nur, wenn nc film bestätigt, dass die Musik auch für ein Firmenkonto frei ist |
| `sniixx-mx-reel-eigener-ton.mp4` | eigener Phonk in e-Moll, im Raster des Originals (151 BPM, Drop und Phrasen auf denselben Sekunden, gemessen ±12 ms). Der Haken ist nicht stumm: −19.9 LUFS, der Aufbau −17.6, nach dem Drop −13.6. Bei jeder Karte Luftzug, Klick auf der nächsten Sechzehntel nach dem Schnitt und ein Pop in e-Moll; wo der Lead hält, spielt die Glocke keinen Halbton daneben | **Standard**: keine Rechtefrage |
| `sniixx-mx-reel-ohne-musik.mp4` | nur Klick und Luftzug der Karten | in Instagram leise einen Titel der Sound Collection darunterlegen |

Warum nicht einfach die Musik des Filmers: Ein Firmenkonto bekommt auf
Instagram nur die Sound Collection. Fremde Musik im Video erkennt Rights
Manager, der Ton wird stumm geschaltet (GLEICHE-FRAGE.md, „Musik“).

### Titelbild

`sniixx-mx-reel-titel.jpg`: das Sprungfoto vor dem Abendhimmel, scharf (0.75×
der Datei) statt eines hochgerechneten Videobilds. Darauf Zeichen, Wortmarke,
„Arme zu nach dem Lauf?“ und „Gemessen: Ø −16 % Griffkraft“ mit Quelle (das
„Gemessen“ trennt die Frage vom Messwert: Arm Pump hat die Studie nicht
gemessen). Alles liegt im mittleren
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
`marketing-arbeiter/werkzeug/render.mjs`, ohne eine einzige Warnung. Die
Fotos stehen höchstens 1.07× ihrer Datei. **Jedes Foto steht nur einmal**
(Fynn, 09.11.2026, Regel in CLAUDE.md): `baue.mjs` rendert mit
`--beitrag=mx-karussell --folie=<n>`, `werkzeug/mx.mjs --titel` trägt das Foto
des Titelbilds als `mx-reel` ein. Beides steht im Register
`web/lib/marketing/fotoVerwendung.json`.

1. **Arme zu** nach dem Lauf? · Was Studien zur Griffkraft zeigen → (Sprung #312)
2. **−16 %** Griffkraft nach 15 Minuten. · Im Schnitt, gemessen an 9 A-Fahrern nach einer Fahrt auf der Strecke. · Konttinen et al. 2007 (ohne Foto: zwei Balken, «Vor der Fahrt» voll, «Nach 15 Minuten» mit 16 % Verlust schraffiert)
3. **Auch Amateure** verlieren Griffkraft. · Bei 9 Amateurfahrern sank sie nach 20 Minuten Training an beiden Händen. · Simões et al. 2016
4. Nicht nur Ausdauer. **Auch Kraft.** · Das raten Forscher nach Messungen mit A- und Hobbyfahrern auf der Strecke. · Konttinen et al. 2008 (ohne Foto, Schrift in der Mitte)
5. Sniixx plant **beides.** · Deine Fahrtage sind die harten Tage · Dazwischen locker Velo und Athletik · Bis zu 2× pro Woche Griff und Unterarme · Nach dem Fahren fragt der Coach: Wie hart? (ohne Foto, Schrift in der Mitte)
6. Dein Training **neben dem Töff.** · 14 Tage kostenlos, ohne Karte. · Knopf sniixx.com (Kurve, nah)

Vier Fotos für sieben Plätze (Titelbild des Reels und sechs Folien): das
Sprungfoto vor dem Abendhimmel trägt das Titelbild, Sprung #312, Kurve weit
und Kurve nah die Folien 1, 3 und 6. Bis zum 09.11. kamen zwei Fotos als
Totale und als Nahaufnahme doppelt vor (Folie 1 und 4, Folie 2 und 5), und das
Abendfoto stand auch auf Folie 6. Mit weiteren Fotos von Fynn bekämen die
Folien 2, 4 und 5 wieder ein Bild. Folie 1 und das Titelbild des Reels tragen
bewusst denselben Haken: eine Serie.

## Beschriftungen

### Reel

```
Schick das dem Kollegen, der meint, Motocross sei kein Sport.

Motocross-Trainingsplan für die Tage neben dem Töff, Griff inklusive.

Arme zu nach dem Lauf? Nach 15 Minuten auf der Strecke fehlten 9 finnischen A-Fahrern im Schnitt 16 % ihrer maximalen Griffkraft (Konttinen et al. 2007). Auch bei 9 Amateurfahrern sank die Griffkraft nach 20 Minuten Training an beiden Händen (Simões et al. 2016).

Der Puls der A-Fahrer lag im Schnitt bei 95 % des Maximums, die Sauerstoffaufnahme nur bei 71 % (Konttinen et al. 2007). Puls und Sauerstoff gehen beim Motocross also auseinander. Nach einer aufgezeichneten Fahrt fragt dich der Coach von Sniixx: Wie hart war’s, 1 bis 10? Beim Motocross rechnet er die Belastung dann damit statt mit dem Puls.

Dieselben finnischen Forscher raten in einer zweiten Studie, nicht nur Ausdauer, sondern auch Kraft zu trainieren (Konttinen et al. 2008). Sniixx ist ein Trainingsplan mit Coach im Chat, auch fürs Motocross-Training: Um deine Fahrtage plant der Coach lockere Grundlage, Athletik und einen echten Ruhetag, dazu bis zu zweimal pro Woche einen kurzen Block für Griff, Unterarme und Schultern. 14 Tage kostenlos, ohne Karte.

Die Studien stehen auf sniixx.com unter Wissenschaft. Video: nc film

#motocross #mxtraining #motocrossschweiz #armpump #trainingsplan
```

### Karussell

```
Im Schnitt 16 % weniger Griffkraft nach 15 Minuten Motocross.

So viel fehlte 9 finnischen A-Fahrern nach einer Fahrt auf der Strecke (Konttinen et al. 2007). Auch bei 9 Amateurfahrern sank die Griffkraft nach 20 Minuten Training an beiden Händen (Simões et al. 2016).

Der Puls der A-Fahrer lag dabei im Schnitt bei 95 % des Maximums, die Sauerstoffaufnahme nur bei 71 %. Dieselben Forscher raten in einer zweiten Studie, nicht nur Ausdauer, sondern auch Kraft zu trainieren (Konttinen et al. 2008).

Im Trainingsplan von Sniixx plant der Coach um deine Fahrtage lockere Grundlage, Athletik und einen echten Ruhetag, dazu bis zu zweimal pro Woche einen kurzen Block für Griff, Unterarme und Schultern. Nach einer aufgezeichneten Fahrt fragt er, wie hart es war. 14 Tage kostenlos, ohne Karte.

Die Studien stehen auf sniixx.com unter Wissenschaft.

Schick das dem Kollegen, der meint, Motocross sei kein Sport.

#motocross #mxtraining #motocrossschweiz #armpump #trainingsplan
```

### Alt-Texte

- Reel-Titelbild: Motocross-Fahrer im Sprung vor goldenem Abendhimmel. Text: Arme zu nach dem Lauf? Gemessen: Ø −16 % Griffkraft nach 15 Min. A-Fahrer, Konttinen et al. 2007.
- Folie 1: Motocross-Fahrer mit Startnummer 312 springt mit einer blauen Maschine seitlich durch die Luft, dahinter dunkler Wald. Text: Arme zu nach dem Lauf? Was Studien zur Griffkraft zeigen.
- Folie 2: Zwei Balken auf dunklem Grund: «Vor der Fahrt» voll, «Nach 15 Minuten» um 16 Prozent kürzer, der Verlust rot schraffiert. Text: −16 % Griffkraft nach 15 Minuten. Im Schnitt, gemessen an 9 A-Fahrern nach einer Fahrt auf der Strecke. Konttinen et al. 2007.
- Folie 3: Motocross-Fahrer klein auf einer geschwungenen Erdstrecke zwischen Wiese und Büschen. Text: Auch Amateure verlieren Griffkraft. Bei 9 Amateurfahrern sank sie nach 20 Minuten Training an beiden Händen. Simões et al. 2016.
- Folie 4: Schrift auf dunklem Grund. Text: Nicht nur Ausdauer. Auch Kraft. Das raten Forscher nach Messungen mit A- und Hobbyfahrern auf der Strecke. Konttinen et al. 2008.
- Folie 5: Schrift auf dunklem Grund. Text: Sniixx plant beides. Deine Fahrtage sind die harten Tage. Dazwischen locker Velo und Athletik. Bis zu 2× pro Woche Griff und Unterarme. Nach dem Fahren fragt der Coach: Wie hart?
- Folie 6: Motocross-Fahrer mit weissem Helm fährt frontal durch eine Erdkurve, beide Hände am Lenker. Text: Dein Training neben dem Töff. 14 Tage kostenlos, ohne Karte. sniixx.com

Alle Bildtexte, Beschriftungen und Alt-Texte sind durch die echte
Marketing-Prüfung gelaufen (`pruefeText`, Art instagram) und gaben „freigeben“
ohne Befund. Danach liefen die Beschriftungen durch den Caption-Linter
(`ig-caption/caption.py`). Er meldet nur „ONE ASK“ als WARN. Das ist ein
bekannter Fehlalarm, weil er nur das englische „link in bio“ kennt.

## Vor dem Posten (nur Fynn)

- **nc film um die Freigabe fragen, nicht nur nennen:** Das Reel ist sein
  Schnitt mit unseren Einblendungen auf einem Firmenkonto, das ist eine
  Bearbeitung seines Werks. In derselben Nachricht das Original in voller
  Grösse verlangen (als Datei, nicht als Video, sonst verkleinert der
  Messenger es wieder). Das Logo bleibt frei, in der Beschriftung steht
  „Video: nc film“. Den @-Namen von Hand ergänzen und ihn im Reel als
  Mitwirkenden einladen: so erscheint es auch bei seinen Followern.
- **Noe fragen, schriftlich.** Sein Name ist auf der Nummerntafel lesbar, und
  er trägt den Nachnamen des Gründers. Bei unter 16 Jahren braucht es auch die
  Eltern. Steht später einmal „trainiert mit Sniixx“ dabei, gehört die
  Verwandtschaft offen dazu. Mit seinem Ja kann er auch Mitwirkender werden.
- **Wer die vier Fotos gemacht hat,** steht nirgends (die Dateien kamen ohne
  Angaben). Den Fotografen fragen, ob die Fotos auf ein Firmenkonto dürfen, und
  in der Karussell-Beschriftung „Fotos: <Name>“ ergänzen.
- **Keine Marken markieren** (Yamaha, iXS, Shoei …): sie sind beiläufig im
  Bild, eine Markierung sähe nach Partnerschaft aus.
- **Ton wählen:** Standard ist „eigener Ton“. Den Originalton nur nehmen, wenn
  nc film die Musik für ein Firmenkonto freigibt.
- Der Bio-Link sollte `?utm_source=instagram` tragen, sonst zählt die
  Anmeldung nicht als Kanal „instagram“.
- **Reihenfolge:** zuerst das Reel (es erreicht Leute, die uns noch nicht
  folgen), drei bis vier Tage später das Karussell (zum Speichern und
  Teilen). Ohne das Original des Videos lieber umgekehrt: zuerst das
  Karussell aus den scharfen Fotos. Gute Zeiten: am Wochenende morgens oder
  abends 18–20 Uhr.
- **Vorher anhören:** jede Tonfassung einmal auf dem Handy-Lautsprecher und
  einmal mit Kopfhörern. Bei „ohne Musik“ den Titel der Sound Collection in
  der Instagram-Vorschau mit dem Regler für den Originalton abstimmen.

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
