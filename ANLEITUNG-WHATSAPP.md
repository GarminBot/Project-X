# Anleitung: WhatsApp einrichten

**Stand:** 26.09.2026, nach dem Umzug der App auf `app.sniixx.com`. Ersetzt die sieben Zeilen in DEPLOYMENT.md, Abschnitt 7.

**Danach:** Athleten verknüpfen WhatsApp im Coach-Chat wie heute Telegram. Der Coach antwortet dort und schreibt von sich aus (Morgennachricht, Rückmeldung nach dem Training, Meldungen). Fotos, Sprachnachrichten, PDFs und GPX-Dateien gehen wie bei Telegram, Antworten lassen sich antippen.

**So benutzt du die Anleitung:**
- Die Schritte der Reihe nach abarbeiten. Schritt 1 kann Tage dauern (SIM per Post), alles andere ist ein Abend.
- Nach einem Schritt „prüf mal WhatsApp-Schritt N“ an Claude schreiben. Ab Schritt 7 sieht man den Stand auch selbst auf `/admin/whatsapp`.
- Meta zeigt seine Oberfläche in der Sprache deines Facebook-Kontos. Hier steht die deutsche Beschriftung, in Klammern die englische.

**Was du brauchst:** deinen Ausweis (für die SIM), ein Facebook-Konto, eine Kreditkarte (keine Prepaid- oder virtuelle Karte) und Zugang zu Vercel.

| Teil | Schritte | Dauer |
|---|---|---|
| 1. Eine eigene Nummer | 1 | 15 Minuten im Laden oder 1–3 Tage online |
| 2. Bei Meta | 2–6 | etwa 45 Minuten |
| 3. Vercel und Webhook | 7–9 | etwa 20 Minuten |
| 4. Auf `/admin/whatsapp` | 10–13 | 15 Minuten, dazu Metas Prüfzeit |

---

## Was es kostet

- **Meta:** keine Grundgebühr. Antworten des Coachs sind gratis, ebenso alles, was er innerhalb von 24 Stunden nach der letzten Nachricht des Athleten schickt.
- Schweigt der Athlet länger, geht eine kurze **Vorlage** raus („Neue Nachricht von deinem Coach …“ mit dem Knopf **Ganze Nachricht**). Die kostet 0.0142 € (Utility). Stuft Meta sie als Marketing ein, sind es 0.049 €. Tippt der Athlet auf den Knopf, kommt der ganze Text gratis.
- **Gemessen an den letzten 30 Tagen:** 1.70 bis 3.76 € im Monat für alle Athleten zusammen. Als Marketing wären es höchstens 13 €.
- **Die SIM:** einmalig etwa 10–30 CHF, dazu gelegentlich aufladen (Schritt 1).

---

## Teil 1 — Eine eigene Nummer

### Schritt 1: Eine Prepaid-SIM besorgen (15 Minuten bis 3 Tage)

**Warum:** WhatsApp für Firmen braucht eine Nummer, die noch nie auf WhatsApp lief. Deine private Nummer geht nicht; sie müsste dafür aus WhatsApp gelöscht werden. Die SIM muss nur ein einziges Mal eine SMS empfangen (Schritt 3). Danach laufen die Nachrichten über Metas Server, das Telefon ist nicht mehr beteiligt.

**Wo kaufen:** In der Schweiz braucht jede Prepaid-SIM eine Identifikation mit Pass, ID oder Ausländerausweis. Ein Führerschein genügt nicht.

- **Im Laden, am schnellsten:** Coop, Migros, Aldi, Lidl, die Post, oder ein Laden von Swisscom, Salt oder Sunrise. Ausweis mitnehmen; meist ist die SIM am selben Tag aktiv. Preis ab etwa 10 CHF, oft mit Startguthaben.
- **Online:**
  - Lidl Connect verschickt die „Smart Prepaid“ per Post (`lidl-connect.ch`), 1–3 Tage. Die Post gibt sie nur gegen denselben Ausweis heraus, den du bei der Bestellung angegeben hast.
  - Einige Anbieter geben eine **eSIM** mit Online-Identifikation heraus: Ausweis fotografieren, kurzes Video-Selfie, danach sofort aktiv.
- **eSIM-Tipp:** Kann dein iPhone eine eSIM, geht sie als zweite Linie aufs selbe Telefon: Einstellungen → Mobilfunk → eSIM hinzufügen. Nach Schritt 3 kannst du die Linie ausschalten.

**Nicht:**
- WhatsApp auf dieser Nummer installieren, weder WhatsApp noch „WhatsApp Business“. Sonst lehnt Meta die Nummer ab.
- Die Nummer verfallen lassen. Prepaid-Nummern werden nach 6–12 Monaten ohne Aufladen abgeschaltet und später neu vergeben. Trag dir im Kalender eine jährliche Erinnerung ein und lade dann 10 CHF auf.

**Prüfen:** Eine SMS an die neue Nummer kommt an.

---

## Teil 2 — Bei Meta

### Schritt 2: Die Meta-App anlegen (10 Minuten)

**Warum:** Die WhatsApp-Schnittstelle hängt an einer „App“ in Metas Entwicklerbereich. Die App gehört zu einem **Unternehmensportfolio** (Business portfolio), Metas Firmenkonto.

**Falls du schon eine hast:** Im August warst du bereits in Metas Konsole. Öffne [developers.facebook.com/apps](https://developers.facebook.com/apps). Steht dort eine App mit WhatsApp, nimm sie und mach bei Punkt 5 weiter.

1. [developers.facebook.com/apps](https://developers.facebook.com/apps) → mit deinem Facebook-Konto anmelden. Beim ersten Mal fragt Meta, ob du dich als Entwickler registrieren willst: bestätigen (Telefonnummer oder Kreditkarte zur Bestätigung).
2. **App erstellen** (Create app).
3. App-Name `Sniixx Coach`, Kontakt-E-Mail `info@sniixx.com` → **Weiter**. Der Name darf weder „WhatsApp“ noch „WA“ enthalten.
4. Anwendungsfall: **Mit Kunden über WhatsApp in Kontakt treten** (Connect with customers through WhatsApp) → **Weiter**. Unternehmensportfolio: ein vorhandenes wählen oder ein neues namens `Sniixx` anlegen → **Weiter** → **App erstellen**.
5. In der App links **Anwendungsfälle** (Use cases) → bei WhatsApp **Anpassen** (Customize) → **Schnellstart** (Quickstart) → **API verwenden** (Start using the API). Du landest auf der **API-Einrichtung** (API Setup).
6. Dort stehen eine Testnummer, eine **Telefonnummer-ID** (Phone number ID) und eine **WhatsApp-Business-Konto-ID** (WhatsApp Business Account ID). **Die Konto-ID notieren**, sie kommt in Schritt 7 nach Vercel. Die Telefonnummer-ID dieser Testnummer brauchst du nicht.

**Nicht:**
- Den Knopf „Zugriffstoken generieren“ (Generate access token) für Vercel verwenden. Dieser Token läuft nach 24 Stunden ab; der richtige kommt in Schritt 5.
- Ein zweites WhatsApp-Business-Konto anlegen, falls Meta es anbietet.

**Prüfen:** Die API-Einrichtung zeigt die Konto-ID.

### Schritt 3: Die Nummer eintragen und bestätigen (10 Minuten, dazu Metas Prüfung)

**Warum:** Die Testnummer schreibt nur an fünf freigeschaltete Empfänger. Für die Athleten braucht es die eigene Nummer aus Schritt 1.

1. Auf der API-Einrichtung → **Telefonnummer hinzufügen** (Add phone number).
2. Das WhatsApp-Business-Profil:
   - Anzeigename `Sniixx Coach`, mit genau dieser Gross- und Kleinschreibung (so steht der Name seit dem 24.09. auch bei Telegram, Google und Stripe).
   - Zeitzone `Europe/Zurich`.
   - Kategorie **Gesundheit** (Health) oder, falls es sie nicht gibt, **Sonstiges** (Other).
   - Website `https://sniixx.com`.
3. Land **Schweiz (+41)**, die Nummer der SIM ohne die führende 0. Bestätigung per **SMS** (Text message).
4. Den Code aus der SMS eingeben → **Weiter**.
5. Die Nummer steht jetzt oben im Feld **Von** (From). Direkt darunter steht ihre **Telefonnummer-ID**: notieren, sie kommt in Schritt 7 nach Vercel. Nicht mit der Nummer selbst verwechseln, die ID ist eine lange Ziffernfolge.
6. Die Nummer selbst im Format `41791234567` notieren: ohne `+`, ohne Leerzeichen, ohne die 0 nach der 41.

**Der Anzeigename wird geprüft.** Meta prüft, ob er zu deiner Website passt; das dauert meist ein paar Stunden bis zwei Tage. Den Stand zeigt ab Schritt 10 `/admin/whatsapp`, oder der [WhatsApp Manager](https://business.facebook.com/wa/manage/phone-numbers/) unter **Telefonnummern**. Lehnt Meta `Sniixx Coach` ab, dort beim Namen auf **Bearbeiten** und `Sniixx` eintragen.

**Gut zu wissen:** Ohne Unternehmens-Verifizierung zeigt WhatsApp den Athleten die Nummer statt des Namens. Deshalb bittet der Coach nach dem Verknüpfen darum, die Nummer als Kontakt zu speichern. Die Verifizierung braucht es erst ab 250 Athleten, die an einem Tag eine Vorlage bekommen. Fordert Meta sie an: **Später**.

**Nicht:** Unter Telefonnummern die Einstellung „Zweistufige Verifizierung“ (Two-step verification) anfassen. Diese PIN setzt Schritt 10.

### Schritt 4: Eine Kreditkarte hinterlegen (5 Minuten)

**Warum:** Ohne Zahlungsmittel lehnt Meta jede Vorlage ab. Der Coach könnte dann nur noch antworten, aber nie von sich aus schreiben, sobald ein Athlet einen Tag still war.

1. [business.facebook.com/billing_hub/payment_methods](https://business.facebook.com/billing_hub/payment_methods). Oder Meta Business Suite → **Einstellungen** → **Abrechnung und Zahlungen** (Billing and payments) → **Zahlungsmethoden** (Payment methods).
2. Oben das Unternehmensportfolio `Sniixx` wählen → **Hinzufügen** (Add) → Kredit- oder Debitkarte → Daten eingeben → **Speichern**.
3. Den Reiter **WhatsApp Business-Konten** (WhatsApp Business accounts) wählen, dein Konto anklicken und die eben hinterlegte Karte zuordnen.
4. Fragt Meta nach der Währung: **EUR**. Franken gibt es nicht, und die Preise oben stammen aus der Euro-Preisliste.

**Prüfen:** Beim WhatsApp-Konto steht die Karte als Zahlungsmethode.

### Schritt 5: Den dauerhaften Schlüssel erzeugen (10 Minuten)

**Warum:** Die App braucht einen Zugangsschlüssel, der nicht abläuft. Den stellt ein **Systembenutzer** aus: ein technisches Konto in deinem Unternehmensportfolio, das an keiner Person hängt.

1. [business.facebook.com/settings/system-users](https://business.facebook.com/settings/system-users). Oder Meta Business Suite → **Einstellungen** → **Nutzer** → **Systembenutzer** (System users).
2. **Hinzufügen** (Add) → Name `sniixx-server` → Rolle **Admin** → **Systembenutzer erstellen**.
3. `sniixx-server` anklicken → **Assets zuweisen** (Assign assets):
   - **Apps** → `Sniixx Coach` → unter Vollständige Kontrolle **App verwalten** (Manage app) einschalten.
   - **WhatsApp-Konten** (WhatsApp accounts) → dein Konto → unter Vollständige Kontrolle **WhatsApp-Business-Konten verwalten** einschalten.
   - **Zuweisen** (Assign assets).
4. **Neuen Token generieren** (Generate new token):
   - App `Sniixx Coach` wählen.
   - Ablauf: **Nie** (Never).
   - Berechtigungen: `whatsapp_business_messaging`, `whatsapp_business_management` und `business_management` anhaken.
   - **Token generieren**.
5. **Den Token sofort kopieren** und in deinen Passwortmanager legen. Meta zeigt ihn nur dieses eine Mal. Er beginnt mit `EAA` und ist gut 200 Zeichen lang.

**Nicht:** Den Token irgendwo anders hinschicken, auch nicht an Claude. Er gehört nur in den Passwortmanager und nach Vercel (Schritt 7).

### Schritt 6: App-Geheimcode kopieren und App-Angaben ausfüllen (10 Minuten)

**Warum:**
- Mit dem **App-Geheimcode** (App secret) prüft die App, dass eine eingehende Nachricht wirklich von Meta kommt. Ohne ihn weist sie jede ab, und zwar absichtlich: Sonst könnte jeder, der die Adresse kennt, im Namen eines Athleten schreiben, und der Coach darf den Plan ändern.
- Die übrigen Angaben verlangt Meta, bevor die App in Schritt 9 live gehen darf.

1. [developers.facebook.com/apps](https://developers.facebook.com/apps) → `Sniixx Coach` → links **App-Einstellungen** (App settings) → **Allgemeines** (Basic).
2. **App-Geheimcode** → **Anzeigen** (Show) → Facebook-Passwort eingeben → kopieren und in den Passwortmanager legen.
3. Auf derselben Seite ausfüllen:
   - **URL der Datenschutzrichtlinie** (Privacy policy URL): `https://sniixx.com/datenschutz`
   - **URL der Nutzungsbedingungen** (Terms of Service URL): `https://sniixx.com/agb`
   - **Anweisungen zur Löschung von Nutzerdaten** (User data deletion): Typ **URL mit Anweisungen**, Wert `https://sniixx.com/datenschutz`
   - **App-Symbol** (App icon, 1024 × 1024): die Datei `web/public/marke/sniixx-1024.png` aus dem Repo hochladen.
   - **Kategorie**: **Gesundheit und Fitness** (Health & fitness).
4. Unten **Änderungen speichern** (Save changes).

**Prüfen:** Die Seite speichert ohne rote Hinweise.

---

## Teil 3 — Vercel und Webhook

### Schritt 7: Sechs Werte in Vercel eintragen (10 Minuten)

**Warum:** Die App liest die Zugangsdaten aus Vercel. Erst nach einem Redeploy kennt sie die neuen Werte, und erst dann kann Meta in Schritt 8 die Adresse bestätigen.

1. Einen **Verifizierungstoken** erfinden: im Passwortmanager ein Passwort mit 40 Zeichen erzeugen, **nur Buchstaben und Ziffern**, und speichern. Er ist nur für die Bestätigung in Schritt 8 da.
2. Vercel → App-Projekt → **Settings** → **Environment Variables**. Jeden Wert für **Production und Preview** anlegen:

| Name | Wert | aus |
|---|---|---|
| `WHATSAPP_TOKEN` | der Token (`EAA…`) | Schritt 5 |
| `WHATSAPP_APP_SECRET` | der App-Geheimcode | Schritt 6 |
| `WHATSAPP_PHONE_NUMBER_ID` | die Telefonnummer-ID der eigenen Nummer (nur Ziffern) | Schritt 3, Punkt 5 |
| `WHATSAPP_WABA_ID` | die WhatsApp-Business-Konto-ID | Schritt 2, Punkt 6 |
| `WHATSAPP_VERIFY_TOKEN` | der eben erfundene Verifizierungstoken | Punkt 1 |
| `WHATSAPP_DISPLAY_NUMBER` | die Nummer als `41791234567` | Schritt 3, Punkt 6 |

3. **Redeploy:** Projekt → **Deployments** → den Eintrag mit **Production** und **Current** → ⋯ → **Redeploy**. Warten, bis der neue Eintrag **Ready** zeigt.

**Nicht:** `WHATSAPP_FREIGEGEBEN` jetzt schon setzen. Solange er fehlt, kannst nur du als Admin WhatsApp verknüpfen; die Athleten sehen es erst nach Schritt 13.

**Prüfen:** `https://app.sniixx.com/admin/whatsapp` → Block 1 **Werte in Vercel** zeigt rechts «vollständig». Steht bei einem Wert „sollte nur Ziffern enthalten“, ist statt der ID die Telefonnummer eingetragen. `WHATSAPP_FREIGEGEBEN` darf dort noch „fehlt“ heissen.

### Schritt 8: Den Webhook eintragen (5 Minuten)

**Warum:** Über diese Adresse meldet Meta der App jede eingehende WhatsApp-Nachricht.

1. [developers.facebook.com/apps](https://developers.facebook.com/apps) → `Sniixx Coach` → **Anwendungsfälle** → bei WhatsApp **Anpassen** → **Konfiguration** (Configuration).
2. Beim Webhook **Bearbeiten** (Edit):
   - **Rückruf-URL** (Callback URL): `https://app.sniixx.com/api/whatsapp/webhook`. Nicht `sniixx.com`: dort liegt seit dem Umzug die Website, und die Weiterleitung von dort nimmt Meta nicht. `/admin/whatsapp` zeigt die richtige Adresse zum Kopieren.
   - **Verifizierungstoken** (Verify token): derselbe Wert wie `WHATSAPP_VERIFY_TOKEN` in Vercel.
   - **Bestätigen und speichern** (Verify and save).
3. Darunter bei **Webhook-Felder** (Webhook fields) die Zeile `messages` → **Abonnieren** (Subscribe). Nur diese eine Zeile.

**Schlägt das Bestätigen fehl:** Der Wert in Vercel ist anders oder das Redeploy aus Schritt 7 lief noch nicht. Die App antwortet dann mit „Forbidden“.

**Prüfen:** Meta zeigt die Adresse mit Häkchen, `messages` steht auf **Abonniert**.

### Schritt 9: Die App live schalten (2 Minuten)

**Warum:** Solange die App im Entwicklungsmodus ist, schickt Meta für echte Nachrichten nicht alle Webhooks. Die Athleten schrieben dann ins Leere.

1. `Sniixx Coach` → oben der Schalter **App-Modus: Entwicklung** (App Mode: Development) → auf **Live** stellen. In manchen Ansichten steht dafür links **Veröffentlichen** (Publish) → **Veröffentlichen**.
2. Nennt Meta ein fehlendes Feld, ist es eines aus Schritt 6. Ergänzen und nochmals versuchen.

**Prüfen:** Oben steht **Live**.

---

## Teil 4 — Auf `/admin/whatsapp`

Die Seite prüft mit deinem Schlüssel direkt bei Meta. Jeder Block ist grün, gelb oder rot, und daneben steht, was fehlt.

### Schritt 10: Die Nummer registrieren (3 Minuten)

**Warum:** Eine eingetragene und bestätigte Nummer ist für die Schnittstelle noch nicht angemeldet. Ohne diese Anmeldung scheitert jeder Versand mit „Account not registered“.

1. `https://app.sniixx.com/admin/whatsapp` → Block 2 **Nummer bei Meta**. Dort stehen die Nummer, der Anzeigename und dessen Prüfstand (`APPROVED` heisst freigegeben).
2. Steht rechts «bereit zum Registrieren»: eine **PIN aus sechs Ziffern** ausdenken, im Passwortmanager speichern, ins Feld eintragen → **Nummer registrieren**. Steht dort «Name in Prüfung», warten; vorher zu registrieren wirkt nicht.
3. Die PIN ist ab jetzt der Schutz der Nummer (zweistufige Verifizierung). Wer die Nummer je woanders anmelden will, braucht sie.

**Nicht:** Mehrmals hintereinander drücken. Meta erlaubt 10 Versuche in 72 Stunden.

**Prüfen:** Der Block zeigt rechts «registriert», in der Zeile steht `CLOUD_API`.

### Schritt 11: Die Vorlagen einreichen (2 Minuten, dazu Metas Prüfung)

**Warum:** Schweigt ein Athlet länger als 24 Stunden, erlaubt Meta nur noch vorab geprüfte Vorlagen. Unsere heisst `coach_nachricht`. Ihr Text steht im Code, damit er genau zu dem passt, was die App verschickt:

> Neue Nachricht von deinem Coach: «Gut geschlafen, die HRV liegt im Normalbereich. Heute passt der lockere Dauerlauf …»
>
> Tippe auf «Ganze Nachricht», um sie hier zu lesen.
>
> [ Ganze Nachricht ]

1. `/admin/whatsapp` → Block 4 **Vorlagen** → **Vorlagen einreichen**. Das reicht zwei ein: `coach_nachricht` wie oben und `coach_nachricht_kurz` ohne Vorschau („Dein Coach hat dir geschrieben.“). Die kurze ist der Rückfall, falls Meta die lange ablehnt; die App nimmt sie nur dann.
2. Meta prüft in Minuten bis 24 Stunden. Die Seite neu laden zeigt den Stand.

**Prüfen:** Der Block zeigt bei beiden `APPROVED` und die Kategorie. **UTILITY** heisst 0.0142 € je Vorlage, **MARKETING** heisst 0.049 €; funktionieren tun beide. Lehnt Meta ab, steht der Grund im Block. Dann „prüf mal WhatsApp-Schritt 11“ an Claude schreiben, der Text lässt sich im Code anpassen.

### Schritt 12: Selbst testen (10 Minuten)

1. `/admin/whatsapp` → Block 3 **Webhook** zeigt rechts «abonniert». Steht dort «kein Abo»: **Abo setzen**.
2. Auf `https://app.sniixx.com/coach` den Abschnitt **Telegram und WhatsApp** suchen: auf dem Laptop rechts neben dem Chat, auf dem Handy darunter. Dort **WhatsApp verknüpfen** → **In WhatsApp öffnen →**. WhatsApp öffnet sich mit `LINK …`; abschicken.
3. Der Coach meldet sich mit Namen. Die Nummer als Kontakt speichern, z.B. als „Sniixx Coach“.
4. Eine Frage schreiben, ein Foto (etwa vom Essen) und eine Sprachnachricht schicken. Auf alles kommt eine Antwort.
5. `/admin/whatsapp` → Block 5 → **Vorlage an mich**. In WhatsApp kommt die Vorlage; **Ganze Nachricht** antippen, dann folgt die Testnachricht mit zwei Knöpfen. Ein Tipp auf `/heute` bringt sofort den heutigen Plan.

**Prüfen:** Alle fünf Punkte kamen an, und `/admin/whatsapp` zeigt oben bei „letzte eingehende Nachricht“ die Zeit deines Tests.

### Schritt 13: Für alle freigeben (3 Minuten)

1. Vercel → App-Projekt → **Settings** → **Environment Variables** → `WHATSAPP_FREIGEGEBEN` = `1` für **Production und Preview**.
2. **Redeploy** wie in Schritt 7.

**Prüfen:** Oben auf `/admin/whatsapp` steht „Freigabe: für alle“. Ein Athlet ohne Admin-Rechte sieht im Coach-Chat jetzt **WhatsApp verknüpfen** unter Telegram.

---

## Danach

**Kosten ansehen:** Im [WhatsApp Manager](https://business.facebook.com/wa/manage/insights/) unter **Insights** stehen die bezahlten Nachrichten; die Kreditkarte wird monatlich belastet. Die App zählt jede verschickte Vorlage zusätzlich unter dem Kostenlabel `whatsapp_vorlage`, so erscheint WhatsApp in denselben Kostenzeilen wie die Modellaufrufe.

**Adressen:** Die App liegt seit dem Umzug unter `app.sniixx.com`, die Website unter `sniixx.com`. Meta bekommt die App-Adresse (Schritt 8); Datenschutz, AGB und Website in den Schritten 3 und 6 zeigen auf die Website, die dieselben Texte trägt.

**Wenn etwas nicht geht:**

| Was du siehst | Woran es liegt | Was hilft |
|---|---|---|
| Meta: „Die Rückruf-URL oder der Verifizierungstoken konnte nicht bestätigt werden“ | Vercel-Wert fehlt, weicht ab oder wurde nicht neu deployt | Schritt 7 prüfen, Redeploy, nochmals bestätigen |
| Auf `LINK …` kommt keine Antwort | App nicht live, `messages` nicht abonniert, Webhook-Abo fehlt oder falscher App-Geheimcode | Schritte 8 und 9; auf `/admin/whatsapp` das Webhook-Abo; im Vercel-Log „WhatsApp-Webhook abgelehnt“ heisst falscher App-Geheimcode |
| `/admin/whatsapp`: „Account not registered“ | Schritt 10 fehlt | Nummer registrieren |
| Vorlage kommt nicht an, Fehler 131042 | Kein Zahlungsmittel | Schritt 4 |
| Vorlage kommt nicht an, Fehler 132001 | Vorlage noch nicht freigegeben | Schritt 11 abwarten |
| Der Name fehlt, WhatsApp zeigt die Nummer | So ist es ohne Unternehmens-Verifizierung | Nummer als Kontakt speichern |
| Die Athleten sehen kein WhatsApp | `WHATSAPP_FREIGEGEBEN` fehlt | Schritt 13 |

**Was du nicht tun musst:** keine Unternehmens-Verifizierung, keinen Vorlagen-Editor bei Meta, kein Terminal.

**Was im Code dazugehört** (seit dem 26.09.2026):
- `lib/whatsapp.ts` für den Eingang, `lib/whatsappVersand.ts` für den Versand, `lib/whatsappApi.ts` für die Leitung zu Meta.
- `lib/whatsappFenster.ts` für das 24-Stunden-Fenster und die wartenden Nachrichten.
- `lib/whatsappVorlage.ts` mit dem Text der Vorlagen.
- `app/admin/whatsapp` für die Prüfseite.
- `lib/messengerKanaele.ts` für die Freigabe.
