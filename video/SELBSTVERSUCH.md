# Reel «Selbstversuch: Ich liess einen Chatbot meinen Plan bauen»

Stand 10.11.2026. Fynn hat drei Tage lang (So 8. bis Di 10.11.) einen Chatbot und
Sniixx nebeneinander benutzt und jeden Tag gefilmt. Das Reel zeigt, was dabei
passiert ist, Tag für Tag. Geschnitten in Remotion, 45.0 s, 1080×1920, 30 fps.

Auftrag von Fynn (10.11.): «mach es krass und verwende coole effekte. aber mach es
nicht so krass pochend wie die anderen.» Deshalb viel Bewegung im Bild und ein
ruhiger Ton ohne Bassdrum.

## Was passiert ist (und im Reel steht)

| Tag | Aufnahme | Was zu sehen ist |
|---|---|---|
| 1, So 17:42 | `a1` | Der Auftrag (Plan für zwei Wochen, 7.53 km unter 30 Minuten bis 31.12.). Zurück kommt ein ganzer Plan mit Tempobereichen und dem Matchli am Mittwoch. Der Chatbot sagt selbst: «Die Tempos richten sich nach deiner Zielzeit, nicht nach deinen aktuellen Garmin-Daten.» Und er bietet an, die Läufe aus Garmin zu holen und Workouts auf die Uhr zu legen. |
| 2, Mo 06:17 | `a2` | «Was steht heute an?» → «Heute ist Montag, der 9. November, und damit Ruhetag.» Dann «Ich habe heute Schule bis 15:30.» → er fragt nach: «Wann hast du morgen Schule aus?» |
| 2, Mo 06:10 | `b2tg` | Die Morgennachricht von Sniixx in Telegram, vor der Frage an den Chatbot und ungefragt: 6.7 h Schlaf, Ruhepuls 50, HRV 78 ms, «ich sehe keinen Grund, heute etwas zu kürzen», die Einheit, 7 Grad und bedeckt, «nach der Schule». |
| 2, Mo 06:19/06:21 | `b2plan`, `uhr` | Die Einheit im Plan («Auf der Uhr») und dieselbe Einheit auf der Garmin-Uhr (Warm up 10:00 · 140-155bpm, Laufen 30:00, 5× wiederholen). |
| 3, Di 18:46 | `a3a` | «Was steht heute an?» → die Schwelleneinheit, «Du kannst sie auch jetzt am Abend noch machen.» |
| 3, Di 18:47 | `a3b` | «Kannst du mir das Training von heute auf meine Garmin-Uhr schicken?» → er versucht es über Garmin, der Versuch scheitert: «Das hat nicht geklappt: Die Verbindung zu Garmin Connect muss neu angemeldet werden.» Er schreibt auf, wie man das Workout von Hand anlegt. |

**Nicht im Schnitt:** die Aufnahme vom Di 18:48:58. Davor hatte Fynn dem Chatbot
geschrieben «Verwende den garmin konnektor nie mehr.» Sein «Nein, das geht nicht»
danach ist die Folge dieser Anweisung. Als Beleg wäre das gestellt und im Vergleich
unlauter (UWG Art. 3 Abs. 1 lit. e). Auch der zweite Versuch (`a3c`, «leider immer
noch nicht») ist nicht drin: er sagt nichts Neues.

## Spielregeln (wie «Gleiche Frage», GLEICHE-FRAGE.md)

- Nur, was in den Aufnahmen steht. Jeder Spruch im Bild hat seine Stelle in einer
  Antwort, und die Stelle ist markiert.
- Was der Chatbot gut macht, steht im Bild (grüne Chips: Tempobereiche, kennt Datum
  und Plan, fragt nach, weiss, dass es Abend ist) und im Fazit (zwei Haken).
- Was er selbst dazu sagt, ist mit markiert: sein Angebot am Tag 1, sein Grund und
  sein Ausweg am Tag 3 («Danach schicke ich dir die Einheit auf die Uhr», «selbst
  anlegen»).
- Fazit ohne Kreuze: Haken (grün) für das, was da war, ein neutraler Punkt für eine
  Einschränkung. Darunter die Einordnung: Garmin war bei beiden verbunden, beim
  Chatbot war die Anmeldung abgelaufen.
- Neutral «Ein Chatbot»: kein Name, kein Logo. Die Statusleiste, die Knöpfe der App
  und die Fusszeile mit dem Namen liegen ausserhalb der Ausschnitte. Mitten in der
  Antwort vom Dienstag steht der Name einmal: dort liegt ein sichtbarer grauer
  Balken (`flecken`), kein nachgemalter Text.
- «Fynns eigenes Konto» steht, sobald Sniixx im Bild ist.
- Nichts Privates: Das Bild über der Morgennachricht (Ortsname) ist weggeschnitten,
  jede Aufnahme endet vor dem Kontrollzentrum.
- Schneller als echt läuft nur, was als «Zeitraffer» angeschrieben ist (das
  Durchscrollen des Plans am Tag 1). Der Versuch am Tag 3 läuft in echter
  Geschwindigkeit. Das Warten ist bei beiden herausgeschnitten.
- Kein Foto aus der Bibliothek (CLAUDE.md «Jedes Foto nur einmal»): Das Titelbild
  entsteht aus dem Video (`SelbstversuchTitel`).
- Ton ohne Wertung: dieselbe Musik unter beiden, gleich laut (gemessen, unten).

## Aufbau

| | |
|---|---|
| Daten | `src/selbstversuch/daten.ts`: Zeiten, Texte, Ausschnitte, markierte Zeilen, Chips, Fazit. Bild und Ton lesen nur diese Datei. |
| Bild | `src/selbstversuch/Selbstversuch.tsx` (Szenen), `teile.tsx` (Bausteine) |
| Ton | `ton/selbstversuch.js` (`node ton/baue-ton.mjs --selbstversuch`) |
| Werkzeug | `werkzeug/selbstversuch.mjs` (umwandeln, Standbilder, Titelbild, Video) |
| Aufnahmen | `public/selbstversuch/` (nicht versioniert: echte Chats und ein Video von Fynn) |
| Tempo | 90 BPM, ein Schlag 20 Bilder. Jeder Schnitt liegt auf einem ganzen oder halben Schlag. |

Ablauf (Bilder): Haken 0–80 · Tag 1 80–340 · Tag 2 340–760 (Chatbot bis 510, dann
Sniixx: Nachricht, Plan, Uhr) · Tag 3 760–1030 · Fazit 1030–1230 (Pointe ab 1150) ·
Ende 1230–1350.

### Die Effekte

- **Fenster statt Handy:** ein Ausschnitt des echten Bildschirms mit runden Ecken,
  der im Raum liegt (Perspektive, Drift aus Rauschen) und aus der Tiefe hochkippt;
  beim Kommen zieht ein Glanz über das Glas.
- **Markierung:** der Rest dunkelt ab, die Zeilen bleiben hell, darunter zieht sich
  ein roter Strich. Die Zeilen sind gemessen (helle Spalten je Zeile), nicht
  geschätzt.
- **Zeitraffer mit Bewegungsunschärfe:** der Plan läuft mit einer Rampe durch, die
  Unschärfe ist nur senkrecht (SVG `feGaussianBlur stdDeviation="0 n"`) und folgt
  dem Tempo.
- **Kapitel:** ein schräger Vorhang in der Neigung des Zeichens zieht durch, darauf
  die Zahl des Tages.
- **Werte fliegen aus der Nachricht:** Schlaf, Ruhepuls, HRV, Wetter und Schule
  lösen sich aus der markierten Stelle und landen als Chips unter dem Spruch; ein
  Lichtstrich tastet die Nachricht ab.
- **Vom Plan auf die Uhr:** das Video der Uhr öffnet sich als Kreis aus «Auf der
  Uhr» im Plan, ein Ring zieht sich um die Uhr.
- **Fazit:** zwei Karten kippen herein, die Haken zeichnen sich, dann wird alles
  unscharf und die Pointe steht allein.
- **Uhrzeit im Grund:** die echte Uhrzeit jeder Aufnahme steht gross und nur als
  Umriss unten im Bild (17:42, 06:17, 06:10, 06:19, 18:46, 18:47; aus der
  Statusleiste bzw. der Sendezeit der Nachricht).
- Grund: Russ, zwei wandernde Lichter (kühl beim Chatbot, Signalrot bei Sniixx),
  schräge Lichtbahnen, Korn, Vignette. Im Haken leuchten die drei Abschnitte oben
  einmal nacheinander auf.

### Der Ton

Ruhig und ohne Bassdrum: eine weiche Fläche, ein Sinus-Bass ohne Anschlag, ein
gedämpftes E-Piano, Luft, als Puls nur ein leiser Tupfer aus Rauschen. a-Moll
(a F C G), die Akkorde wechseln auf den Schnitten. Die Signatur der Serie (zwei
Glocken, E6 und H6) kommt, wenn Sniixx kommt, in der Pointe und am Ende.

Gemessen am 10.11. (`node ton/lufs.mjs public/ton/selbstversuch.wav --selbstversuch`):
−14.6 LUFS integriert, wahre Spitze −1.6 dBTP. Chatbot-Abschnitte −14.6 bis −14.8,
Sniixx −14.2 LUFS: weniger als 1 dB auseinander.

## Bauen

```bash
cd video
node werkzeug/selbstversuch.mjs --vorbereiten="C:/Users/fynnz/Downloads/Insta/neu"   # Aufnahmen umwandeln
node ton/baue-ton.mjs --selbstversuch                 # public/ton/selbstversuch.wav
node ton/baue-ton.mjs --selbstversuch --ohne-musik    # nur Effekte: selbstversuch-klaenge.wav
node ton/lufs.mjs public/ton/selbstversuch.wav --selbstversuch
node werkzeug/selbstversuch.mjs --standbilder=0,130,300,650,740,1000,1120,1195,1300
node werkzeug/selbstversuch.mjs --titel               # out/sniixx-selbstversuch-titel.jpg
node werkzeug/selbstversuch.mjs --video               # out/selbstversuch-stumm.mp4, out/sniixx-selbstversuch.mp4 und …-ohne-musik.mp4
node werkzeug/selbstversuch.mjs --netz                # out/netz/: kleinere Fassungen für den Postingplan (je unter 15 MB)
```

Abgelegt am 10.11.: `Downloads/Insta/neu/fertig/` und `Downloads/Insta/2026-10-25-neue-posts/5-reel-selbstversuch/`
(Reel in zwei Tonfassungen, je als Original und als kleinere Fassung, Titelbild, Beschriftung). Im Postingplan
steht es am So 15.11., 09:00. **Den Postingplan nie aus dem lokalen Werkstatt-Stand neu bauen:** zuerst die
veröffentlichte Fassung lesen und nur den eigenen Eintrag darin ersetzen (am 9.11. hatte ihn eine andere Session
geändert).

## Fallen

- **Heredocs brechen an Sonderzeichen ab** (Bash-Tool unter Windows): Quelldateien
  mit dem Schreibwerkzeug anlegen, Änderungen als JSON-Patches.
- **Die Aufnahme vom Tag 1 federt am Ende nach** (7.6–8.6 s) und zeigt ab 8.8 s das
  Kontrollzentrum: der Zeitraffer endet bei 7.7 s, danach steht Bild 258 (Ruhelage).
- **Das Video der Uhr ist HDR** (HLG, BT.2020, 10 Bit, gedreht): mit `zscale` und
  `tonemap` nach SDR BT.709 umrechnen, sonst ist es flau. Bei 5–7.5 s liegt ein Bogen
  Rabattmarken im Bild: der Schnitt beginnt bei 8.5 s.
- **Der gebündelte ffmpeg kennt weder `select` noch `fps`:** ein einzelnes Bild mit
  `trim=start_frame=n:end_frame=n+1`, die Bildrate über die Ausgabeoption `-r`.
- **Über der ersten Zeile des Auftrags liegt ein Knopf der App:** der Ausschnitt
  beginnt deshalb mit der zweiten Zeile.
- **Ein `<Still>` zählt mit 1 fps.** `startFrom={9}` ist dort Sekunde 9 der Aufnahme,
  nicht Bild 9: das erste Titelbild zeigte so das Kontrollzentrum des iPhones (mit
  dem Namen des Mobilfunkanbieters). Das Titelbild ist deshalb eine `<Composition>`
  mit 30 fps und einem Bild. Titelbild nach jedem Rendern ansehen.
- **Ein Durchlauf dauert rund 17 Minuten** (1350 Bilder, Aufnahmen in 1180×2556).
  Vorher mit `--standbilder` prüfen, und das Rendern im Hintergrund starten.
