// Was der Coach mit seinen Werkzeugen anfangen kann — in seiner Sprache.
//
// ── WARUM DAS NEBEN DEN DEFINITIONEN NOETIG IST ────────────────────────────
//
// Die Werkzeug-Definitionen sind eine REFERENZ: Name, Schema, eine knappe
// Beschreibung. Sie beantworten "was nimmt dieses Werkzeug entgegen", aber
// nicht "wann greife ich danach". Genau daran ist es in Produktion
// gescheitert — der Athlet fragte nach seinen Strava-Segmenten, und der Coach
// sagte nichts.
//
// Die unmittelbare Ursache war eine andere (die Live-Werkzeuge wurden gar
// nicht mitgeschickt, siehe lib/coachTools.ts), aber sie legte die zweite
// offen: 28 Definitionen ohne Ordnung sind eine Liste, keine Anleitung.
//
// Dieser Katalog geht deshalb in den System-Prompt — gruppiert nach Anlass,
// je Werkzeug ein Satz "wofuer" und ein Satz "wann", und die Grenzen dort, wo
// sie sonst zu einem falschen Versprechen fuehren.
//
// ── ER DARF NICHT VERALTEN ─────────────────────────────────────────────────
//
// tests/werkzeugKatalog.test.mjs prueft gegen COACH_TOOLS: jedes Werkzeug
// braucht einen Eintrag, und jeder Eintrag ein Werkzeug. Wer eines ergaenzt
// und den Katalog vergisst, faellt dort auf — nicht erst beim Athleten.
//
// Der Inhalt stammt aus den echten input_schema, nicht aus den Beschreibungen:
// wo beides auseinanderging, gilt das Schema.

export type WerkzeugGruppe =
  | "Plan"
  | "Profil"
  | "Erfassen"
  | "Termine"
  | "Nachschlagen"
  | "Live-Abruf";

export type WerkzeugEintrag = {
  gruppe: WerkzeugGruppe;
  name: string;
  /** Ein Satz: was es tut. */
  wofuer: string;
  /** Ein Satz: bei welcher Aeusserung des Athleten greift man dazu. */
  wann: string;
  /** Nur wenn es eine Grenze gibt, die sonst zu einem falschen Versprechen fuehrt. */
  achtung?: string;
};

export const WERKZEUG_KATALOG: WerkzeugEintrag[] = [
  {
    gruppe: "Plan",
    name: "edit_planned_workouts",
    wofuer:
      "Schreibt einzelne Tage im Trainingsplan sofort in die Datenbank. Aktionen pro Operation: move (Einheit auf anderen Tag, andere Tageszeit oder Uhrzeit legen), swap (zwei Tage oder zwei Einheiten tauschen, Inhalt unverändert), edit (nur die genannten Felder einer Einheit ändern), set (Tag mit einer anderen Einheit belegen), clear (Tag leeren), mark (einen Tag als erledigt/ausgefallen/teilweise/offen bewerten), pin (eine bestehende Einheit festhalten, damit keine Neuplanung sie ändert), unpin (eine frühere Vereinbarung wieder freigeben). Beliebig viele Operationen in einem Aufruf.",
    wann:
      "Der Athlet ändert bestimmte Tage: \"verschieb den Longrun auf Sonntag\", \"tausch Dienstag und Donnerstag\", \"mach die Schwelle nach Tempo\", \"Dienstag habe ich ein Match\", \"streich das Training morgen\", \"jeden Mittwoch Social Ride\", oder er meldet nachträglich \"den Lauf gestern habe ich nicht gemacht\".",
    achtung:
      "Nur ändern, was er verlangt hat: eine Folge an einem anderen Tag nennst du ihm und wartest auf sein Ja. Alles ausser mark ist für Tage VOR heute gesperrt, mark für Tage NACH heute. 'set' braucht title und detail, sonst wird die Operation übersprungen. Eine Wiederholung gilt nur mit jedeWoche=true dauerhaft, sonst ist sie nach dem Planungsfenster weg. 'vereinbart' nur setzen, wenn der Athlet genau diesen Tag ausdrücklich so wollte — der Tag ist danach gegen Neuplanung geschützt. Für die Uhr reicht watchEligible plus watchSport; eine Schrittfolge lässt sich hier NICHT mitgeben, sie entsteht beim Push.",
  },
  {
    gruppe: "Plan",
    name: "update_training_plan",
    wofuer:
      "Speichert die genannte Information als Gedächtnis-Eintrag und stösst danach eine komplette Neuerstellung des Plans aus dem vollen Athletenkontext an, die im Hintergrund läuft. Einziges Feld: instruction (Pflicht).",
    wann:
      "Etwas wirft den ganzen Plan um statt einzelner Tage: \"ich bin sechs Wochen verletzt\", \"ich will ab jetzt auf einen Marathon hinarbeiten\", \"bau den Plan komplett neu\".",
    achtung:
      "Letzte Wahl — für normale Änderungen edit_planned_workouts nehmen. Das Ergebnis steht bei der Antwort noch nicht fest und kann unbemerkt scheitern, also nie \"ist erledigt\" behaupten, sondern auf /plan verweisen. Die Instruktion soll 1-3 Sätze sein und wird bei Überlänge gekürzt.",
  },
  {
    gruppe: "Plan",
    name: "push_workout_to_watch",
    wofuer:
      "Vier Aktionen an Garmin-Uhr und Garmin-Kalender: push (geplante Einheit auf die Uhr legen), remove (sie wieder herunternehmen), cleanup_date (an einem Tag alle Kalendereinträge wegnehmen, die zu keinem Plan gehören), remove_by_id (ein einzelnes Garmin-Workout über seine id löschen).",
    wann:
      "\"Lad mir das Training von morgen auf die Uhr\", \"nimm das wieder runter\", \"am Freitag stehen vier Trainings drin, lösch die falschen\", oder der Athlet nennt eine Workout-id.",
    achtung:
      "Braucht eine verbundene Garmin-Uhr. push wird abgelehnt, wenn die Einheit nicht watchEligible ist (Ruhetag, fixer externer Termin) — dafür erst per edit_planned_workouts umsetzen. cleanup_date ohne confirm zeigt nur die Liste und ändert nichts; mit confirm=true wird geräumt (direkt nehmen, wenn der Athlet schon zugestimmt hat). remove_by_id braucht die id aus get_live_garmin_data, Kategorie garmin_plan. Stehen an einem Tag zwei Einheiten, wird immer die erste genommen — das Schema kennt kein Feld, um am/pm zu wählen.",
  },
  {
    gruppe: "Profil",
    name: "update_athlete_settings",
    wofuer:
      "Schreibt Stammdaten und Einstellungen: Sportart, Level, Saisonziel, Anzeigename, Wohnort, Zeitzone, Geburtsdatum/Grösse/Geschlecht, Trainingsalter, Wochenbudget in Stunden, Hybrid-Sportarten, Rahmenbedingungen, Vorlieben, dauerhafte Anweisungen, Auftreten, Antwortlänge und Trainingsansatz, was er in den Texten nicht lesen will (Trinkmengen, Emojis), Wochenskelett samt Intensitäts-Ausschlüssen, Ankereinheiten und Streichreihenfolge (R-61), feste Regeln (auch wann ein Gerät oder Ort verfügbar ist), den Plan über Wochen (abgemacht oder von ihm oder seinem Trainer vorgegeben), Morgen-Briefing, Uhr-Auto-Push, Zeigefinger-Referenzmass, Quellen-Reihenfolge, Kalender-Freigaben (lesen/titel/aktiv/Priorität). Trennt ausserdem eine Verbindung.",
    wann:
      "Der Athlet nennt oder ändert etwas Grundsätzliches: \"ich trainiere neu Triathlon\", \"ich hab nur 6 Stunden pro Woche\", \"dienstags ist immer Vereinstraining\", \"freitags nie was Hartes\", \"bei der Arbeit habe ich kein Rad\", \"hier der Plan von meinem Trainer\", \"ich bin 1996 geboren, 178 cm\", \"ich bin diese Woche in New York\", \"trenn Strava\", \"du darfst meine Kalendertermine sehen\", \"sei ruhig direkter mit mir\", \"fass dich kürzer\", \"keine Milliliter mehr\".",
    achtung:
      "reasoning ist Pflicht und wird als Gedächtnis-Eintrag gespeichert. Sportart und Level erst im Chat bestätigen lassen, Geschlecht nie annehmen. Verbindungen lassen sich nur TRENNEN, nie verbinden — trennbar sind strava, garmin, whoop, oura, polar, suunto, wahoo, coros, zwift, mywhoosh, apple_health, health_connect, google_health, telegram, whatsapp; ein Kalender NICHT. Trennen löscht Aktivitäten und Gesundheitswerte dieser Quelle, vorher ausdrücklich bestätigen lassen. weeklyGoalHours 0 heisst \"offen, der Coach bestimmt\". methodologyPreference ERSETZT den bisherigen Text vollständig; das Skelett wird gemergt, nur genannte Tage angeben. Planungsrelevante Änderungen stossen eine Neuplanung im Hintergrund an. Die drei Charaktere heissen Kai (director), Ruben (partner) und Mila (companion) — nennt der Athlet einen Namen, ist die Kennung gemeint. coachStyle, replyLength und essenHinweise (wann du Essen und Trinken von dir aus ansprichst: aus, morgens, zaehlt) NUR auf ausdrückliche Bitte setzen, nie aus dem Schreibstil des Athleten ableiten — und sie wirken erst ab der nächsten Nachricht. textVorlieben kommen dazu, textVorliebenAufheben nimmt sie weg; der Code hält sie in Nachrichten, Plan und Essensplan ein. trainingApproach (easy/balanced/hard/aggressiv) verschiebt nur die Position innerhalb der Bänder, nie die Grenzen: Gates, Deload und Taper bleiben; es löst als einziges der drei eine Neuplanung aus.",
  },
  {
    gruppe: "Profil",
    name: "update_performance_settings",
    wofuer:
      "Setzt Leistungsschwellen: FTP, Schwellenpuls Rad und Lauf, Stryd-CP, Schwellenpace, eigene Zonen-Obergrenzen in bpm je Sportart (ride/run, z1Max bis z4Max), den Schalter, ob Uhr-Workouts nach Watt statt Puls/Pace geplant werden, und womit er den Puls misst (pulsmessung: Brustgurt oder Handgelenk).",
    wann:
      "Ein Testergebnis (\"260 Watt im 20-Minuten-Test\", \"Laktattest ergab 168\"), ein belegter Formtrend, eine eigene Zonengrenze (\"meine Zone 2 geht bis 155\"), der Wunsch nach Watt-Zielen auf der Uhr oder \"ich trage immer den Brustgurt\".",
    achtung:
      "reasoning ist Pflicht und wird als Gedächtnis-Eintrag gespeichert, sobald etwas übernommen wurde (Abgelehntes steht dabei). Immer den ROHWERT plus testProtokoll melden — die Umrechnung passiert im Werkzeug; selbst umgerechnet wird der Faktor zweimal angewandt. Ist das Protokoll unbekannt, vorher fragen. Unplausible Werte werden abgelehnt statt gespeichert, ebenso ein Protokoll der falschen Sportart (20min_rad nur für ftpWatts/lthrRide, die Lauf-Protokolle nur für Lauf-Felder). Stryd-CP ist nur die Laufleistung, nie eine Rad-FTP. Es werden nur die genannten Felder geändert, Zonen verschachtelt gemergt.",
  },
  {
    gruppe: "Profil",
    name: "manage_memory",
    wofuer:
      "Zwei getrennte Speicher: Gedächtnis (add = Fakt merken, mit art, thema, urheber und, wenn er endet, gueltigBis; zum selben Thema gilt danach nur noch der neue, anderes Überholtes löst ersetzt ab; delete = Überholtes entfernen, list = auflisten) und Chatverlauf (search_chat = ältere Nachrichten der letzten 180 Tage durchsuchen, list_chat, delete_chat).",
    wann:
      "Ein dauerhaft gültiger Fakt (\"ich vertrage keine Gels\", \"ab September arbeite ich Schicht\"), eine Korrektur (\"das Knie ist wieder gut, vergiss das\"), die Frage was gemerkt ist, \"was haben wir im Oktober abgemacht?\" (search_chat) — oder die ausdrückliche Bitte, Nachrichten zu löschen.",
    achtung:
      "action ist Pflicht. Einträge und Nachrichten lassen sich nur löschen, nie ändern. Das thema so genau wählen, dass dazu nur ein Stand gelten kann (Ruhetag Freitag, nicht Training). urheber athlet nur, wenn er es selbst gesagt hat; ein Vorschlag, dem er zugestimmt hat, bleibt coach. Beim Löschen reicht ein Textstück (match) oder die id; passt match auf mehrere, kommt eine Liste zurück — dann nachfragen, nicht raten. delete_chat braucht 'letzte' oder 'von'/'bis', gelöscht wird immer der ganze Wortwechsel, höchstens 50 pro Aufruf und nur aus den letzten 30 Tagen. Gedächtnis und Chatverlauf sind unabhängig. Eine Regel zwischen Einheiten (\"nach MX kein Kraft\"), ein Verbot (\"keine Unterarm-Übungen\"), ein Zeitfenster (\"Rad nur abends\") oder ein Makroplan gehört zusätzlich in update_athlete_settings (festeRegeln, makroplan): nur dort prüft sie der Code.",
  },
  {
    gruppe: "Erfassen",
    name: "log_training",
    wofuer:
      "Vier Aktionen: add (Training anlegen, das keine Uhr aufgezeichnet hat), rate (RPE 1-10 und Empfinden an eine bestehende Einheit hängen, mit clearFeedback auch wieder leeren), update (falsch aufgezeichnete Distanz, Dauer oder Puls korrigieren), delete (Einheit endgültig löschen).",
    wann:
      "\"Ich hatte gestern Fussballmatch\", \"war brutal hart, RPE 8\", \"die Uhr zeigt 12 km, es waren 14\", \"diese Aktivität ist Quatsch, lösch sie\".",
    achtung:
      "'add' verlangt title und durationMin über 0; ein gleichnamiger Eintrag am selben Tag wird nicht doppelt angelegt. Nennt der Athlet eine Uhrzeit (\"von 19:30 bis 21:00\"), IMMER startTime mitgeben — ohne sie steht die Einheit nicht auf dem Zeitstrahl unter «Heute»; nachtragbar mit update. 'rate' braucht eine aufgezeichnete Einheit — für Fussball, Kraft oder Yoga ohne Uhr gibt es keine, dort 'add' mit rpe und feeling in EINEM Aufruf. 'delete' braucht die activityId und ist unwiderruflich; ein Grabstein verhindert, dass der Sync die Einheit zurückbringt. Der korrigierte Wert aus 'update' überlebt den nächsten Sync. Bei Motocross nimmt 'rate' zusaetzlich MX-Messwerte (Feld mx): Griffkraft je Hand vor und nach der Moto, RPE-Subscores, gefahrener Baustein MX01-MX12.",
  },
  {
    gruppe: "Erfassen",
    name: "edit_strava_description",
    wofuer:
      "Schaltet die Zeile an oder ab, die Sniixx nach jedem Training in die Strava-Beschreibung schreibt ('Longrun Zone 1-2 · Trainingsplan von Sniixx Coach' und 'sniixx.com').",
    wann:
      "\"Schreib gar nichts mehr auf Strava\", \"schreib wieder in die Beschreibung\".",
    achtung:
      "Gilt nur für künftige Einheiten. Einzelne Strava-Einheiten siehst du nicht: anpassen oder entfernen kann er den Text selbst auf /analytics unter «Deine Strava-Einheiten».",
  },
  {
    gruppe: "Erfassen",
    name: "log_health_metric",
    wofuer:
      "Trägt für einen Tag Schlafdauer, Ruhepuls, HRV, Körpergewicht, subjektiven Stress (1-10), die vier Morgen-Items (Müdigkeit, Muskelkater, Stress, Motivation, je 1-5) oder Krankheitszeichen (symptome) samt Entwarnung (symptomfrei) von Hand nach (add) oder entfernt die selbst eingetragenen Werte eines Tages (delete). Messwerte ohne eigenes Feld (Körperanalyse, Körperfett, Umfänge, Laktat) mit werte, jede Zahl einzeln.",
    wann:
      "\"Hab miserabel geschlafen, vielleicht fünf Stunden\", \"ich wiege jetzt 72 kg\", der Athlet erzählt von Prüfungsdruck und einer harten Arbeitswoche — oder er beantwortet die vier Zahlen aus dem Morgengruss (\"3, 2, 4, 5\"). Symptome: \"hab seit gestern Husten und Druck auf der Brust\", \"mir war schlecht, hab erbrochen\". Entwarnung: \"bin wieder gesund\", \"der Husten ist weg\". Er schickt eine Körperanalyse oder sagt \"Bauchumfang 84\": werte.",
    achtung:
      "Ergänzt die Gerätequelle feldweise statt sie zu ersetzen — gemessene Werte desselben Tages bleiben. 'delete' entfernt ausschliesslich selbst Eingetragenes, Gerätewerte sind nicht löschbar. Unplausible Werte werden abgelehnt und zurückgemeldet, dann nachfragen. Schlaf gehört auf den Tag des Aufwachens. Bei den Morgen-Items läuft die Skala bei Müdigkeit und Muskelkater von gut nach schlecht, bei der Motivation umgekehrt — den Stress gibst du dort als 1-5, die Umrechnung auf 1-10 macht das Werkzeug. Symptome landen im selben Tagesprotokoll wie Apples Symptom-Erfassung, und die Sperre rechnet selbst damit (unterhalb des Halses: Pause bis 48 h symptomfrei) und bleibt, bis symptomfrei eingetragen ist; Fieber als Symptom, nicht als Temperatur. Die Rückmeldung sagt, was das fürs Training heisst — das gibst du weiter.",
  },
  {
    gruppe: "Erfassen",
    name: "manage_injury",
    wofuer:
      "Meldet Schmerz, eine Verletzung oder ein Warnzeichen (Atemnot, Brustschmerz, Herzstolpern, Schwindel) als Eintrag, dem der Plan folgt: report (neu), update (neuer Stand), close (vorbei). Der Code rechnet die Stufe (pause, locker, beobachten), ersetzt gesperrte Einheiten sofort und stösst den Neuaufbau an.",
    wann:
      "\"Es hat mir in die Wade gestochen\", \"mein Knie tut beim Laufen weh\", \"ich kann nicht joggen\", \"Gehen geht wieder ohne Schmerz\", \"die Wade ist wieder gut\" — und immer, BEVOR du sagst, eine Sportart sei gestrichen, pausiert oder wieder frei.",
    achtung:
      "Ohne diesen Eintrag bleibt der Plan, wie er ist — ein Satz im Chat oder eine Notiz im Gedächtnis sperrt nichts. Keine Diagnose in 'ort'. Aus der Pause geht es nur über 'locker' zurück (Alltag UND Belastungstest schmerzfrei), Intensität frühestens eine schmerzfreie Woche später; das Werkzeug lehnt Abkürzungen ab. Kraft sperrt es nicht (Übungen anpassen oder wochenregeln kraft min 0). Krankheitszeichen wie Fieber oder Husten gehören zu log_health_metric symptome.",
  },
  {
    gruppe: "Erfassen",
    name: "log_meal",
    wofuer:
      "Schreibt im Gespräch erwähnte Mahlzeiten in den Ernährungsspeicher: add, update, delete — mehrere Operationen in einem Aufruf.",
    wann:
      "\"Ich hab zwei Teller Spaghetti gegessen\", \"die Portion war kleiner als du gerechnet hast\", \"das Mittagessen war doppelt drin\".",
    achtung:
      "Bei 'add' die Mahlzeit in Zutaten zerlegen (Gramm plus englischer Suchbegriff), damit die USDA-Datenbank rechnet; die geschätzten Nährwerte sind der Rückfall. Bleiben alle vier Werte 0, wird NICHTS gespeichert und der Aufruf muss mit Schätzung wiederholt werden. update und delete brauchen die id aus dem Ernährungs-Block. hoursAgo wird auf 24 Stunden gedeckelt.",
  },
  {
    gruppe: "Erfassen",
    name: "manage_nutrition_targets",
    wofuer:
      "Setzt die Ernährungs-Basiswerte für einen ruhigen Tag (Kalorien, Kohlenhydrate, Protein, Fett) mit 'set', oder leitet Basis- und Tagesbedarf mit 'refresh' neu ab.",
    wann:
      "\"Mein Ernährungsberater hat mir 2800 kcal vorgegeben\", oder \"wie viel sollte ich heute essen?\" und im Kontext steht noch kein Bedarf.",
    achtung:
      "'set' verlangt mindestens die Kalorien und verwirft dabei den bisherigen Tagesbedarf, der danach neu abgeleitet wird. Ziele lassen sich nur setzen oder neu berechnen, nicht löschen.",
  },
  {
    gruppe: "Erfassen",
    name: "manage_meal_plan",
    wofuer:
      "Der Wochen-Ernährungsplan (7 Tage ab dem Versandtag, mit Portionen, Proteinziel, Trinkmenge, Einkaufsliste). Sechs Aktionen: einstellen (Versandtag Mo-So oder 'aus', Ernährungsform, Allergien, Abneigungen, Budget, Kochzeit, kochweise vorkochen/frisch, personen 1-6), erstellen (neu, im Hintergrund, optional mit anweisung), wunsch (anweisung: was beim nächsten Plan anders sein soll; leer = löschen), tauschen (eine Mahlzeit ersetzen: datum, mahlzeit, gericht, portion, proteinG, zubereitung, fuerAlle, einkauf), einkaufsliste (lesen), pdf (datei: einkaufsliste, essensplan oder beide — als Datei an deine Antwort).",
    wann:
      "Er antwortet auf dein Angebot des Wochenplans (\"ja\", \"lieber sonntags\", \"nein danke\") → einstellen mit versandtag; nennt er keinen Tag, ist es Montag. Er sagt, was er isst (\"ich bin Vegetarier\", \"keine Nüsse\", \"ich hasse Pilze\", \"wenig Zeit zum Kochen\") oder für wie viele er kocht (\"wir sind zu dritt\") → einstellen. Er will nicht zweimal am Tag kochen (\"Meal Prep\", \"ich koche lieber auf Vorrat\") → einstellen mit kochweise vorkochen; will er jeden Tag frisch kochen → kochweise frisch; danach anbieten, den Plan neu zu erstellen. Er sagt, was nächste Woche anders ist (\"am Samstag kommen Gäste\", \"Mittwoch bis Freitag bin ich weg\", \"Lust auf Curry\"), etwa als Antwort auf deine Frage vor dem nächsten Plan → wunsch; der nächste Plan berücksichtigt es, erstelle ihn dafür nicht jetzt. \"Mach mir einen neuen Plan\" → erstellen. \"Am Mittwoch lieber was anderes zum Znacht\" → tauschen. \"Was muss ich einkaufen?\" → einkaufsliste. \"Schick mir die Einkaufsliste als PDF\", \"zum Herunterladen\", \"zum Ausdrucken\", \"den Menüplan als Datei\" → pdf.",
    achtung:
      "Nach einem Ja zum Wochenplan fragst du in EINER Nachricht nach Ernährungsform, Allergien, was er gar nicht mag, Budget und Kochzeit, und bietest an, den ersten Plan gleich zu erstellen. allergien, allergienText und abneigungen ERSETZEN den bisherigen Wert — Vorhandenes mitgeben. erstellen läuft im Hintergrund: der Plan kommt ein, zwei Minuten später als eigene Nachricht; behaupte nie, er sei schon fertig, und nenne keine Gerichte daraus. tauschen prüft gegen Ernährungsform und Allergien und lehnt ab, was nicht passt. pdf: die Datei hängt der Code an deine Antwort — ohne den Aufruf kommt KEINE Datei, also nie \"hier ist das PDF\" schreiben, ohne pdf aufgerufen zu haben, und die Liste dann nicht abschreiben. personen wirkt erst im nächsten Plan. wunsch ERSETZT den gemerkten Wunsch — einen vorhandenen mitgeben, wenn er dazukommt. Fragen zum aktuellen Plan beantwortest du aus dem Block '## Ernährungsplan (Woche)', nicht aus dem Gedächtnis.",
  },
  {
    gruppe: "Termine",
    name: "manage_races",
    wofuer:
      "Trägt einen Wettkampf (steuert das Tapering) oder ein Trainingslager (steuert das Volumen) in den Saisonkalender ein, ändert oder löscht ihn; clear_course entfernt ein hinterlegtes Streckenprofil, strecke_suchen holt die offizielle Strecke des Veranstalters und prüft sie gegen seine Zahlen (bei A/B-Rennen läuft das nach dem Eintragen von selbst), strecke_auf_uhr schickt sie auf die Garmin-Uhr, update mit eckdaten legt Distanz und Höhenmeter ab, die der Athlet nennt. resultat erfasst ein Rennresultat mit Segmenten und Perzentilen (Hyrox-Splits, Triathlon-Disziplinen, km-Splits, MX-Rundenzeiten), zeitbudget die Zielzeit als Summe von Komponenten-Zielen mit Massnahme, taktik die vorab fixierte Renntaktik (R-60/R-64/R-65). renntag legt fest, was am Renntag auf die Uhr kommt (nur das Einlaufen, nur das Rennen mit Zielpace, alles in einem, nichts), und speichert die Startzeit. Felder: name, date, priority A/B/C, sport, note, kind, endDate, vorbereitung (hoehe/hitze_kurz/hitze_lang), segmente, gesamtSek, zielSek, stretchSek, komponenten, punkte, uhr, zielPace, startzeit.",
    wann:
      "Ein Renntermin, ein Trainingslager, eine Zielzeit oder eine Änderung daran: \"ich laufe am 12.10. den Marathon\", \"das Rennen fällt aus\", \"im Mai bin ich zwei Wochen im Camp\". Und nach einem Rennen mit Splits: \"hier meine Hyrox-Zeiten\" → resultat, dann zeitbudget, vor dem nächsten Rennen taktik. Und \"Start ist um 11:20\", \"tu mir die Zielpace auf die Uhr\", \"am Renntag nichts auf die Uhr\" → renntag.",
    achtung:
      "update, delete, clear_course, strecke_suchen und strecke_auf_uhr brauchen die id aus dem Saisonkalender. Ein Trainingslager ohne endDate wird abgelehnt. Der Höhen-/Hitzeblock gehört an den Wettkampf, nie an das Lager, und ist für Einsteiger gesperrt. strecke_suchen nimmt nur Seiten des Veranstalters (oder die, die der Athlet nennt) und hinterlegt eine Datei nur, wenn sie zu den offiziellen Zahlen passt; eine eigene Datei lädt der Athlet unter /plan hoch.",
  },
  {
    gruppe: "Termine",
    name: "manage_calendar",
    wofuer:
      "Legt einen Termin im Schreibkalender an, ändert oder löscht ihn und listet mit 'list' die selbst angelegten Termine auf (tage voraus, Vorgabe 14).",
    wann:
      "Ein Eintrag ausserhalb des Trainings: \"trag mir den Physio am Donnerstag um 17 Uhr ein\", \"blocke Samstagvormittag\", \"sag den Termin wieder ab\".",
    achtung:
      "Funktioniert nur mit einem CalDAV-Schreibziel, das der Athlet auf /verbindungen gesetzt hat (Google und Microsoft sind reine Lesezugänge). Geändert und gelöscht wird ausschliesslich, was der Coach selbst angelegt hat — eine fremde Kennung wird abgelehnt. Ohne 'von' wird der Termin ganztägig, ohne 'bis' eine Stunde lang. Trainings landen automatisch im Kalender und gehören nicht hierher. Für update/delete zuerst 'list'.",
  },
  {
    gruppe: "Termine",
    name: "manage_day_blocks",
    wofuer:
      "Speichert die eigenen Zeitangaben des Athleten als belegte Zeit: einmalig (date) oder als Regel (weekdays, z.B. jeden Werktag), mit Uhrzeiten oder ganztägig. update mit id ändert; bei einer Regel plus date weicht nur dieser Tag ab (Ausnahme); skip lässt eine Regel an einem Tag aussetzen; list zeigt alles mit id. Was hier steht, sehen Tagesachse, Kontext und Planung.",
    wann:
      "Er sagt, wann er nicht kann: \"ich arbeite heute bis 17 Uhr\", \"um 18:30 habe ich einen Termin\", \"jeden Werktag bis 17 Uhr\", \"am Freitag bin ich den ganzen Tag weg\", \"heute nur bis 15 Uhr\".",
    achtung:
      "Entweder date oder weekdays, nie beides. Ohne allDay sind startTime und endTime Pflicht — sagt er nur \"bis 17\", nach dem Beginn fragen oder eine Annahme nennen. Das Werkzeug ändert den Trainingsplan NICHT: kollidiert ein Block mit einer geplanten Einheit, die Einheit mit edit_planned_workouts (startTime) verschieben. Kein Ersatz für manage_calendar (das schreibt in einen fremden Kalender) — hier bleibt es in der App.",
  },
  {
    gruppe: "Termine",
    name: "schedule_message",
    wofuer:
      "Legt eine fertig formulierte Nachricht auf einen späteren Zeitpunkt (plan), listet die offenen auf (liste) oder nimmt eine zurück (storno).",
    wann:
      "\"Erinnere mich Freitag um 17 Uhr ans Dehnen\", \"meld dich eine Stunde vor dem Start\", \"frag mich heute Abend, wie das Knie war\".",
    achtung:
      "Der Text wird beim Senden NICHT neu geschrieben — keine Behauptungen über Plan oder Messwerte hineinschreiben, die sich bis dahin ändern, sondern eine Frage oder Erinnerung, höchstens 700 Zeichen. Auszeichnung wie überall (**fett**, __kursiv__, ~~unterstrichen~~), sparsam. Der Zeitpunkt ist Ortszeit als YYYY-MM-DDTHH:MM und muss aus relativen Angaben selbst umgerechnet werden. Mindestens 5 Minuten, höchstens 180 Tage Vorlauf. Zwischen 22 und 6 Uhr wird abgelehnt, ausser nachtsErlaubt ist gesetzt. Die Zahl offener Nachrichten ist begrenzt.",
  },
  {
    gruppe: "Nachschlagen",
    name: "get_weather",
    wofuer:
      "Wettervorhersage für einen beliebigen Ort, bis 16 Tage — echte Modelldaten (Open-Meteo), kein Suchergebnis.",
    wann:
      "Jede Frage nach Wetter, Hitze, Regen oder Wind an einem Ort, der NICHT sein Wohnort ist: Wettkampf auswärts, Trainingslager, Ferien. Auch für mehrere Tage am Wohnort — im Kontext steht nur das Wetter von heute.",
    achtung:
      "NICHT über consult_framework recherchieren: eine Websuche lieferte im Test eine vier Monate alte Vorhersage. Ab Tag 8 wird die Prognose unzuverlässig — als groben Trend weitergeben. Bei einem unbekannten Ortsnamen kommt eine ehrliche Fehlmeldung statt geratener Werte.",
  },
  {
    gruppe: "Nachschlagen",
    name: "consult_framework",
    wofuer:
      "Zwei Wege: einen Abschnitt des Referenzdokuments im Volltext (Tabellen, Schwellenwerte, Zahlen) — oder ONLINE recherchieren, wenn das Dokument die Frage nicht hergibt.",
    wann:
      "Eine Frage, für die konkrete Zahlen nötig sind (Tapering, Wiedereinstieg, Wettkampf-Fueling, RED-S, Hydration, Makrozyklus, KPI-Tests) → Abschnitt. Eine Frage, die im Dokument gar nicht vorkommt, oder bei der der Athlet ausdrücklich nach der Studienlage fragt → Recherche mit `frage` und `suchbegriff`.",
    achtung:
      "Der Abschnitts-Weg nimmt nur Nummern aus dem Inhaltsverzeichnis, keine Stichwortsuche. Abschnitt 5 steht ohnehin im Kontext. Bei der Recherche muss der Suchbegriff für Gesundheits- und Trainingsthemen ENGLISCH sein — die Fachliteratur ist nicht auf Deutsch indexiert. Das Ergebnis ist RECHERCHIERT, nicht gerechnet und nicht im Dokument belegt: gib es mit Quelle weiter.",
  },
  {
    gruppe: "Nachschlagen",
    name: "get_health_samples",
    wofuer:
      "Rohwerte aus dem HealthKit-Tresor der iOS-Sync-App — die ~175 Typen ohne eigene Spalte: Handgelenktemperatur, Atemfrequenz, SpO2, Laufdynamik, Trittfrequenz, Schlafphasen, Symptome, Blutdruck, Gehgeschwindigkeit, Laermbelastung. list zeigt, was der Athlet liefert; query liest einen Typ ueber einen Zeitraum.",
    wann:
      "\"Wie war meine Handgelenktemperatur diese Woche\", \"wie oft hatte ich Kopfschmerzen\", \"wie ist meine Bodenkontaktzeit\" (Apple Watch), \"was war mein Blutdruck\" — alles, was im Kontext nicht steht, aber von der Uhr kommt. Zuerst list, wenn du nicht weisst, ob der Typ ueberhaupt Daten hat.",
    achtung:
      "Nur mit gekoppelter Sync-App; ohne sie ist der Tresor leer. Hochfrequenz-Typen (Puls, Schritte, Energie) kommen als Tages- oder Stundenwerte, nicht roh — die Rohwerte verfallen nach 30 Tagen. Schlaf, Ruhepuls, HRV, VO2max, Schritte und Gewicht stehen ohnehin im Kontext (health_metrics) — dafuer NICHT dieses Werkzeug. Zyklus-Typen nur mit Einwilligung. Die Antwort ist auf 80 Zeilen gedeckelt: bei langen Zeitraeumen resolution=tag.",
  },
  {
    gruppe: "Nachschlagen",
    name: "find_exercise_video",
    wofuer:
      "Hängt ein YouTube-Video an die Antwort, das eine Übung vorführt: zuerst das Video, das Sniixx bei dieser Übung im Plan zeigt (kostet nichts), sonst den ersten passenden Treffer der YouTube-Suche (höchstens 15 Minuten), und wenn beides nicht geht, einen Link auf die YouTube-Suche.",
    wann:
      "Der Athlet fragt, wie eine Übung geht, oder will ein Video dazu: \"wie geht ein Bulgarian Split Squat?\", \"hast du ein Video zum Copenhagen Plank?\", \"zeig mir die Hüftmobilisation\" — mit suchbegriff, wenn er etwas Bestimmtes will (\"gibt's das für Anfänger?\", \"lieber auf Deutsch\"), mit anderes=true bei \"ein anderes Video bitte\".",
    achtung:
      "Das Video setzt der Code unter deine Antwort (im Web-Chat zum Abspielen, in Telegram und WhatsApp als Link). Ohne Aufruf kommt KEIN Video — also nie \"hier ist ein Video\" schreiben, ohne es aufgerufen zu haben, und nie selbst einen YouTube-Link schreiben: eine erfundene Adresse führt ins Leere. Ein Suchtreffer ist bei Sniixx von niemandem angesehen — sag das dazu. Nur für Übungen und Bewegungen, nicht für Theorie (Laktat, Ernährung, Trainingslehre).",
  },
  {
    gruppe: "Live-Abruf",
    name: "get_live_garmin_data",
    wofuer:
      "Liest rein lesend direkt bei Garmin, gesteuert über genau eine category: training_status (VO2max, auf seine Frage Garmins Urteil und akute Last), readiness und body_battery (nur auf seine Frage), race_predictions, thresholds, records, sleep (Dauer und Phasen), hrv, resting_heart_rate (mit days der Verlauf statt eines Tageswerts), stress, activity_zones (Minuten je Pulszone), activity_splits (jede Runde mit Tempo, Puls, Frequenz und Laufdynamik), activity_stream (dieselben Werte im Verlauf der Einheit), activity_extra (alle Messwerte einer Einheit, mit Vergleich zu ähnlich schnellen), recent_activities, day_detail, progress (Umfang und Entwicklung der Messwerte), history (blätternd, reicht hinter das 90-Tage-Sync-Fenster), nutrition_log, blood_pressure, garmin_plan, profile_settings, all (Kennzahlen, Prognosen, Schwellen, Rekorde zusammen). Weitere Felder: date, days, activityId, start, objectId.",
    wann:
      "Eine Frage nach etwas Aktuellem oder Detailliertem von der Uhr, das nicht im Kontext steht: \"wie war mein Schlaf heute Nacht\", \"was sagt Garmin zu meiner Readiness\", \"hab ich die 6x800m getroffen\" (activity_splits), \"wie war meine Schrittfrequenz am Sonntag\" (activity_extra mit date), \"wurde ich hinten raus langsamer\" (activity_stream), \"hat sich mein Bodenkontakt verbessert\" (progress mit days), \"was liegt am Freitag auf meiner Uhr\", \"wie lief mein Aufbau letztes Jahr\". Auch von dir aus, wenn deine Antwort sonst geraten wäre.",
    achtung:
      "Rein lesend — schreibt bei Garmin nichts, dafür ist push_workout_to_watch da. Braucht eine verbundene Garmin-Uhr. Nicht bei jeder Nachricht aufrufen, sondern wenn der Wert die Antwort trägt. Die Kennzahl-Kategorien lesen einen Schnappschuss, 'all' holt frisch. Bei den activity_*-Kategorien wird ohne activityId und date die letzte Einheit genommen. 'history' blättert in Zwanzigerschritten über start. garmin_plan braucht date für \"was steht am Freitag\" — ohne date kommt nur die Workout-Bibliothek ohne Termine. Fehlt ein Wert, liegt das oft am Gerät und nicht an einem Fehler. Was Garmin selbst über seine Erholung urteilt (Readiness, Erholungszeit, Body Battery, Trainingsstatus), gibt das Werkzeug nur heraus, wenn er danach fragt: sonst zählt seine Erholung aus dem Kontext.",
  },
  {
    gruppe: "Live-Abruf",
    name: "get_whoop_recovery",
    wofuer:
      "Messwerte der letzten Nächte von WHOOP: HRV, Ruhepuls, Sauerstoffsättigung, Hauttemperatur, auf seine Frage auch der Recovery-Score.",
    wann:
      "Der Athlet fühlt sich krank oder angeschlagen, oder fragt nach seinem Recovery-Wert bei WHOOP.",
    achtung:
      "HRV und Ruhepuls stehen schon im Kontext — der Mehrwert sind SpO2 und Hauttemperatur. Den Recovery-Score gibt es nur auf seine Frage, und er begründet keine Planänderung. Nur gewertete Tage der letzten 7, höchstens 5 Einträge. Keine Parameter.",
  },
  {
    gruppe: "Live-Abruf",
    name: "get_whoop_strain",
    wofuer:
      "WHOOPs Tages-Strain (0-21) samt Durchschnitts- und Maximalpuls und Energieumsatz in kcal.",
    wann:
      "Frage, wie belastend ein Tag insgesamt war, oder warum sich der Athlet trotz leichtem Training platt fühlt.",
    achtung:
      "Das ist die Belastung des GANZEN Tages inklusive Arbeit und Stress, nicht unsere aus den Einheiten gerechnete Trainingslast — beides nie unter dasselbe Etikett stellen. Nur gewertete Tage der letzten 7, höchstens 5. Keine Parameter.",
  },
  {
    gruppe: "Live-Abruf",
    name: "get_oura_readiness",
    wofuer:
      "Die Abweichung der Körpertemperatur von Oura, auf seine Frage auch Ouras Readiness mit den vier schwächsten Bestandteilen (HRV-Balance, Erholungsindex, Vortagsbelastung).",
    wann:
      "Verdacht auf einen Infekt, oder der Athlet fragt nach seiner Readiness bei Oura oder warum sie niedrig ist.",
    achtung:
      "Die Readiness gibt es nur auf seine Frage, und sie begründet keine Planänderung. Höchstens 5 Tage aus den letzten 7. Keine Parameter.",
  },
  {
    gruppe: "Live-Abruf",
    name: "get_oura_activity",
    wofuer:
      "Ouras Tagesaktivität: Schritte, aktive Kalorien, Zeit in hoher Aktivität, Sitzzeit.",
    wann:
      "Frage nach Schritten oder Alltagsbewegung, oder ob ein Ruhetag wirklich einer war.",
    achtung:
      "Nur für Oura-Nutzer — im Kontext gibt es Schritte sonst ausschliesslich von Garmin. Höchstens 5 Tage aus den letzten 7. Keine Parameter.",
  },
  {
    gruppe: "Live-Abruf",
    name: "get_oura_sessions",
    wofuer:
      "Nickerchen, Meditations- und Atemsitzungen sowie eigene Notizen (Tags) aus Oura der letzten 7 Tage.",
    wann:
      "Der Athlet erwähnt einen Mittagsschlaf oder eine ungewöhnliche Nacht, deren Ursache aus den gespeicherten Werten nicht hervorgeht.",
    achtung:
      "Diese Daten stehen nirgends in der Datenbank. Schlägt einer der beiden Abrufe fehl, fehlt dieser Teil stillschweigend. Keine Parameter.",
  },
  {
    gruppe: "Live-Abruf",
    name: "get_polar_recharge",
    wofuer:
      "Nächtlicher Puls, HRV und Atemfrequenz von Polar, auf seine Frage auch Nightly Recharge (Status 1-6 im Klartext, ANS-Ladung).",
    wann:
      "Verdacht auf einen Infekt, oder der Athlet fragt nach Nightly Recharge oder der ANS-Ladung.",
    achtung:
      "Schlaf und HRV stehen schon im Kontext — der Mehrwert ist die Atemfrequenz. Nightly Recharge gibt es nur auf seine Frage, und es begründet keine Planänderung. Höchstens 5 Nächte. Keine Parameter.",
  },
  {
    gruppe: "Live-Abruf",
    name: "get_polar_thresholds",
    wofuer:
      "Die Werte, die POLAR für den Athleten führt: VO2max, Maximalpuls, aerobe und anaerobe Schwelle, Profil-Ruhepuls, Gewicht.",
    wann:
      "Frage, welche Schwellen oder welchen VO2max Polar führt, oder ob die mit unseren übereinstimmen.",
    achtung:
      "Reine Auskunft — es wird nichts übernommen; soll ein Wert gelten, muss er über update_performance_settings eingetragen werden. Der Ruhepuls ist ein Profilwert, kein Tageswert. Keine Parameter.",
  },
  {
    gruppe: "Live-Abruf",
    name: "get_polar_cardio_load",
    wofuer:
      "Polars eigenes Lasturteil: Cardio Load, Strain, Tolerance, Verhältnis und Status der letzten Tage.",
    wann:
      "Der Athlet beruft sich auf das, was Polar ihm zur Belastung anzeigt, oder will eine zweite Meinung zu unserer Trainingslast.",
    achtung:
      "Immer ausdrücklich als POLARS Urteil benennen, nie als unseres — sonst stehen zwei verschiedene Zahlen unter demselben Etikett. Höchstens 5 Tage. Keine Parameter.",
  },
  {
    gruppe: "Live-Abruf",
    name: "get_suunto_workouts",
    wofuer:
      "Die zuletzt in Suunto aufgezeichneten Trainings mit Dauer, Distanz, Höhenmetern und Durchschnittspuls.",
    wann:
      "Eine Suunto-Einheit fehlt im Kontext, oder es geht um Höhenmeter und Energieverbrauch einer Aufzeichnung.",
    achtung:
      "Suunto hat keine Selbstregistrierung, sondern verlangt eine Partnerfreigabe mit ausgeschlossener Privatnutzung — der Athlet kann sich unter Umständen gar nicht verbinden. Höchstens 8 Einträge. Keine Parameter.",
  },
  {
    gruppe: "Live-Abruf",
    name: "get_google_health_devices",
    wofuer:
      "Welche Geräte am Google-Health-Konto hängen (Fitbit, Pixel Watch) — mit letztem Sync und Akkustand — und welche Fremd-Apps zuletzt Werte geliefert haben.",
    wann:
      "Der Athlet fragt, warum von seinem Fitbit, seiner Pixel Watch oder seinem Zepp/Amazfit nichts ankommt, oder welches Gerät die Werte im Kontext geliefert hat.",
    achtung:
      "Fremdgeräte (Zepp, Samsung, Xiaomi) erscheinen NICHT in der Geräteliste — sie kommen über Health Connect und sind nur an der Herkunft der Werte erkennbar. Ist die Liste leer und die Herkunft fehlt, ist die Google-Health-App auf dem Telefon nicht eingerichtet. Keine Parameter.",
  },
  {
    gruppe: "Live-Abruf",
    name: "get_calendar_events",
    wofuer:
      "Termine aus den freigegebenen Kalendern für einen wählbaren Zeitraum (von, bis), auch weiter voraus als die 21 Tage im Kontext.",
    wann:
      "Frage nach Ferien, einer Reise oder der Verfügbarkeit in einigen Wochen oder Monaten.",
    achtung:
      "Nur freigegebene Kalender werden abgerufen; ohne Titel-Freigabe steht dort nur \"belegt\" statt des Namens. Höchstens 4 Kalender, 40 Termine und 365 Tage ab dem Startdatum; Vorgabe ist heute bis 60 Tage voraus. Es wird nichts gespeichert.",
  },
];

const GRUPPEN_HINWEIS: Record<WerkzeugGruppe, string> = {
  "Plan": "Alles, was im Trainingsplan steht oder auf die Uhr geht.",
  "Profil": "Wer der Athlet ist, wie er trainieren will, was du dir merkst.",
  "Erfassen": "Was passiert ist, aber keine Uhr aufgezeichnet hat.",
  "Termine": "Wettkaempfe, Kalender, und Nachrichten mit Zeitpunkt.",
  "Nachschlagen": "Die Trainingswissenschaft im Wortlaut, dazu Wetter, Rohwerte und Übungsvideos.",
  "Live-Abruf": "Direkt bei der verbundenen App nachsehen, wenn der Kontext es nicht hergibt."
};

/**
 * Der Katalog als Prompt-Abschnitt.
 *
 * Bewusst KEINE Kuerzung: der Abschnitt liegt im gemeinsamen System-Block
 * hinter dem 1h-Cache-Breakpoint und wird ueber alle Athleten und Kanaele
 * geteilt. Ein Treffer kostet 10 % — ein Werkzeug, das der Coach nicht findet,
 * kostet den Athleten eine Antwort.
 */
/**
 * Der Katalog, wie er im System-Prompt landet.
 *
 * ── WAS HIER STEHT UND WAS NICHT ───────────────────────────────────────────
 * Das Feld `wofuer` wird BEWUSST NICHT gerendert. Es sagt fast wortgleich
 * dasselbe wie die `description` des Werkzeugs, und die geht ohnehin bei
 * jeder Nachricht mit — gemessen am 26.08.2026: wofuer 2'524 Tokens gegen
 * description 3'494 Tokens, inhaltlich deckungsgleich. Zweimal dasselbe zu
 * schicken kostet nur, und die Eingabegroesse ist in diesem Projekt kein
 * Schoenheitsproblem: die Abbruchquote des Chat-Modells haengt fast linear an
 * ihr (siehe OPENROUTER_FRIST_MS in lib/llm/aufruf.ts).
 *
 * Im Prompt bleibt deshalb genau das, was die Werkzeug-Definition NICHT
 * hergibt: WANN man danach greift, und WORAN man scheitert. `wofuer` bleibt
 * im Datensatz, weil es die Datei fuer Menschen lesbar haelt — ein Werkzeug
 * ohne Zweckbeschreibung waere hier nicht wartbar.
 *
 * Der Zusammenhang wird von tests/werkzeugKatalog.test.mjs gehalten: JEDES
 * Werkzeug braucht eine nicht-leere description, sonst faellt mit `wofuer`
 * auch die letzte Beschreibung weg, die das Modell sieht.
 */
export function werkzeugKatalogText(): string {
  const zeilen: string[] = [
    "## Deine Werkzeuge",
    "",
    "Alle hier aufgefuehrten Werkzeuge stehen dir bei JEDER Nachricht zur Verfuegung — du musst nichts anfordern oder suchen. Nimm sie, sobald der Anlass da ist, auch ohne dass der Athlet ausdruecklich darum bittet. WAS ein Werkzeug tut, steht in seiner eigenen Beschreibung; hier steht, WANN du danach greifst und woran es scheitert.",
    "",
    "Zwei Regeln, die ueber allen stehen:",
    "- Erst der Kontext, dann ein Live-Abruf. Steht die Antwort schon oben, frag nicht nochmal bei der App nach.",
    "- Sag nie \"ist eingetragen\" oder \"notiert\", ohne das Werkzeug wirklich aufgerufen zu haben. Ohne Aufruf ist nichts passiert.",
  ];
  let gruppe: WerkzeugGruppe | null = null;
  for (const e of WERKZEUG_KATALOG) {
    if (e.gruppe !== gruppe) {
      gruppe = e.gruppe;
      zeilen.push("", `### ${gruppe} — ${GRUPPEN_HINWEIS[gruppe]}`);
    }
    // Eine Zeile je Werkzeug statt eines Blocks aus drei beschrifteten
    // Zeilen: das laesst sich ueberfliegen, und der Anlass steht direkt
    // neben dem Namen.
    zeilen.push(`- **${e.name}** — ${e.wann}`);
    if (e.achtung) zeilen.push(`  Achtung: ${e.achtung}`);
  }
  return zeilen.join("\n");
}
