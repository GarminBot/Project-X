# Anleitung: Marketing-Zentrale einrichten

**Stand: 09.10.2026.** Was nur du tun kannst, damit das Team aus `/admin/marketing` arbeiten kann. Jeder Schritt hat: **Warum**, **Klickpfad mit Link**, **Wert zum Kopieren**, **Was du NICHT anfassen sollst** und **Wie du prüfst**. Sag nach jedem Schritt „prüf mal“, dann messe ich nach.

Die Reihenfolge ist absichtlich. Die Schritte 1–3 machen das Team **organisch** arbeitsfähig (SEO, Instagram, Empfehlungen), ohne einen Franken Werbung. Die Schritte 4–7 brauchst du erst für **bezahlte Werbung** (Phase 4). Lass dir dafür Zeit.

| Schritt | Was | Wofür | Dauer |
|---|---|---|---|
| 1 | GitHub-Schlüssel | Wissensartikel auf sniixx.com/wissen | 5 Min. |
| 2 | Google Search Console | Suchdaten für den SEO-Experten | 10 Min. |
| 3 | Google-Cloud-Zugang | Search Console (und später Ads) verbinden | 20 Min. |
| 4 | Probezeit scharf schalten | ohne Sperre zahlt niemand → ROAS wäre immer 0 | 5 Min. |
| 5 | Meta (Facebook/Instagram) | Instagram-Beiträge, später Meta-Werbung | 45 Min. |
| 6 | Google Ads | Suchanzeigen | 30 Min. |
| 7 | Werbung freigeben | das Startbudget von 100 CHF/Monat | 1 Min. |

Was davor schon erledigt ist (von mir): Migration `0112`, Deploy, der stündliche Takt `/api/cron/marketing`, die Messung der Herkunft bei jeder Registrierung.

---

## 1. GitHub-Schlüssel für die Wissensartikel

**Warum:** Die Website ist ein statischer Export aus dem Repo. Ein freigegebener Artikel wird deshalb als Datei nach `site/content/wissen/` geschrieben, und Vercel baut die Seite neu. Der Schlüssel darf **nur Dateiinhalte in diesem einen Repo** schreiben, nichts anderes.

1. Öffne https://github.com/settings/personal-access-tokens/new
2. **Token name:** `Sniixx Marketing Artikel`
3. **Expiration:** `Custom` → ein Jahr ab heute (ein Ablaufdatum ist Pflicht; ich erinnere dich vorher).
4. **Repository access:** `Only select repositories` → `GarminBot/Project-X`
5. **Permissions → Repository permissions → Contents:** `Read and write`. Alles andere bleibt auf `No access`.
6. **Generate token** → den Schlüssel kopieren (beginnt mit `github_pat_`).
7. In der App: https://app.sniixx.com/admin/marketing/einstellungen
   - unter **Konten**: „GitHub: Repo“ = `GarminBot/Project-X`, „Zweig“ = `main` → **Einstellungen speichern**
   - unter **Verbindungen → GitHub**: Schlüssel einfügen → **Speichern und prüfen**

**Nicht anfassen:** keine „Classic“-Tokens (die gelten für alle Repos), keine weiteren Rechte.
**Prüfen:** Die Seite zeigt „GitHub verbunden und geprüft“ und „verbunden seit …“. Die App hat den Schlüssel dabei schon gegen das Repo getestet.

---

## 2. Google Search Console für sniixx.com

**Warum:** Der SEO-Experte sieht dort, wofür sniixx.com gefunden wird und wo eine Seite knapp hinter Seite 1 steht. Ohne diese Daten schreibt er Artikel nur aus dem Referenzdokument heraus.

1. Öffne https://search.google.com/search-console/welcome (mit deinem Google-Konto).
2. Links **Domain** wählen → `sniixx.com` → **Weiter**.
3. Google zeigt einen TXT-Eintrag (`google-site-verification=…`). Den trägst du bei deinem Domain-Anbieter in die DNS-Einträge von `sniixx.com` ein (Typ `TXT`, Name `@`). Ist sniixx.com dort schon bestätigt, entfällt das.
4. Zurück in der Search Console → **Bestätigen**.
5. Links **Sitemaps** → `sitemap.xml` eintragen → **Senden**.

**Nicht anfassen:** die bestehenden DNS-Einträge (MX, DMARC, Vercel). Nur den TXT-Eintrag ergänzen.
**Prüfen:** Sag „prüf mal“. Ich frage `nslookup -type=TXT sniixx.com` ab und schaue, ob die Sitemap angenommen ist (dort steht „Erfolgreich“).

---

## 3. Google-Cloud-Zugang (Search Console jetzt, Google Ads später)

**Warum:** Die App braucht einen eigenen OAuth-Zugang, um Search Console und später Google Ads in deinem Namen zu lesen. Seit dem 09.09.2026 hängt die Ads-Zugriffsstufe am **Cloud-Projekt**. Deshalb gibt es ein eigenes Projekt „Sniixx Marketing“, getrennt vom Kalender-Projekt. Die Stufe „Explorer“ (2'880 Abfragen am Tag) gilt ohne Antrag und reicht weit.

1. Öffne https://console.cloud.google.com/projectcreate → **Projektname** `Sniixx Marketing` → **Erstellen**. Oben links prüfen, dass dieses Projekt gewählt ist.
2. https://console.cloud.google.com/apis/library → nacheinander suchen und **Aktivieren**:
   - `Google Search Console API`
   - `Google Ads API`
3. https://console.cloud.google.com/auth/branding (Google Auth Platform → Branding)
   - App-Name `Sniixx Marketing`, Support-E-Mail deine Adresse, Entwickler-Kontakt deine Adresse → speichern.
   - **Zielgruppe (Audience):** `Extern`. Unter **Testnutzer** deine Google-Adresse eintragen.
   - **Wichtig:** danach **„App veröffentlichen“ / „Publish app“** (Status „In Produktion“). Sonst läuft der Zugang nach 7 Tagen ab. Google zeigt dir beim Verbinden einmal „App nicht überprüft“. Das ist für deine eigene Nutzung in Ordnung: **Erweitert → Weiter zu Sniixx Marketing**.
4. https://console.cloud.google.com/auth/clients → **Client erstellen**
   - Anwendungstyp **Webanwendung**, Name `Sniixx App`
   - **Autorisierte Weiterleitungs-URIs** → genau diesen Wert:
     ```
     https://app.sniixx.com/api/admin/marketing/google
     ```
   - **Erstellen** → **Client-ID** und **Clientschlüssel** kopieren.
5. Vercel (App-Projekt) → **Settings → Environment Variables** → zwei Variablen, Umgebung **Production**:
   - `MARKETING_GOOGLE_CLIENT_ID` = die Client-ID (endet auf `.apps.googleusercontent.com`)
   - `MARKETING_GOOGLE_CLIENT_SECRET` = der Clientschlüssel
   - danach **Deployments → … → Redeploy**.
6. In der App: https://app.sniixx.com/admin/marketing/einstellungen → **Mit Google verbinden** → mit deinem Google-Konto anmelden → **alle Häkchen** setzen (Google Ads und Search Console).

**Nicht anfassen:** das Cloud-Projekt des Kalenders und von Google Health. Dort nichts umstellen.
**Prüfen:** Die Seite meldet „Google verbunden (Ads und Search Console)“. Fehlt ein Häkchen, steht dort, welches.

---

## 4. Probezeit scharf schalten

**Warum:** Solange die Probezeit nichts sperrt, wechselt niemand zum Abo, und jeder Werbefranken wäre verloren (ROAS per Definition 0). Ohne diesen Schritt lässt die App bezahlte Werbung zwar technisch zu, sie hätte aber nichts zu verdienen.

**Vorher entscheiden:** Die Probezeit von Konto `cd5e720e` (der Apple-Watch-Tester) endet am 10.10., eine Freischaltung hat es nicht. Mit dem Schalter pausiert sein Coach ab dem 11.10. Soll er weiter gratis laufen, gib ihm vorher auf https://app.sniixx.com/admin eine Freischaltung (z. B. 60 Tage). Die Konten `53710169` und `485e337f` folgen am 21.10.

1. Vercel (App-Projekt) → **Settings → Environment Variables** → `COACH_PROBEZEIT_AKTIV` = `1` (Production) → **Save**
2. **Deployments → … → Redeploy**

**Nicht anfassen:** die Stripe-Variablen. Sie sind gesetzt.
**Prüfen:** https://app.sniixx.com/admin/technik → **Umgebung** zeigt `COACH_PROBEZEIT_AKTIV` als gesetzt. Oder sag „prüf mal“: ich prüfe am Tag danach, ob bei einem abgelaufenen Konto der Sperrtext kommt.

---

## 5. Meta: Business-Portfolio, Werbekonto, Datensatz, Instagram, System-Benutzer

**Warum:** Ein Zugang für drei Dinge:
- Instagram-Beiträge veröffentlichen (Social-Media-Manager);
- Meta-Werbung (Meta-Experte, erst nach Schritt 7);
- die Rückmeldung „diese Anmeldung kam über deine Anzeige“ (Conversions API, nur mit dem Häkchen des Athleten).

Für dein **eigenes** Konto braucht es **kein App-Review**.

1. **Business-Portfolio:** https://business.facebook.com/ → **Erstellen**, Name `Sniixx`.
2. **Facebook-Seite:** Einstellungen → **Konten → Seiten → Hinzufügen → Neue Seite erstellen**, Name `Sniixx`. Meta-Anzeigen brauchen eine Seite.
3. **Instagram:** Das Instagram-Konto von Sniixx muss ein **Business-** oder **Creator-Konto** sein (in der Instagram-App: Einstellungen → Kontotyp und Tools → Zu professionellem Konto wechseln). Danach im Business-Portfolio: **Konten → Instagram-Konten → Hinzufügen**.
4. **Werbekonto:** **Konten → Werbekonten → Hinzufügen → Neues Werbekonto**
   - Zeitzone `Europe/Zurich`, **Währung `CHF`**. Die Währung lässt sich später nicht ändern, die App rechnet nur in CHF.
   - **Zahlungsmethode** gibst du selbst ein.
   - **Ausgabenlimit für das Konto:** Abrechnung → Zahlungseinstellungen → **Ausgabenlimit festlegen** → `100` CHF. Das ist die zweite Bremse neben der App: Fällt die App aus oder irrt sie, hält Meta selbst an.
5. **Datensatz (Pixel) ohne Pixel:** https://business.facebook.com/events_manager2 → **Datenquelle verbinden → Web** → Name `Sniixx` → **Conversions API** wählen, „manuell einrichten“. **Keinen Pixel-Code einbauen**: Die Website bleibt ohne Tracker, die App meldet serverseitig. Die **Datensatz-ID** kopieren.
6. **App für den Zugang:** https://developers.facebook.com/apps/creation/ → Anwendungsfall **„Andere“** → Typ **Business** → Name `Sniixx Marketing` → mit dem Portfolio `Sniixx` verknüpfen. Produkte hinzufügen: **Marketing API** und **Instagram** (API-Einrichtung mit Facebook-Login).
7. **System-Benutzer:** Business-Portfolio → Einstellungen → **Nutzer → Systemnutzer → Hinzufügen**, Name `sniixx-app`, Rolle **Admin**
   - **Assets zuweisen:** das Werbekonto (volle Kontrolle), die Seite (volle Kontrolle), das Instagram-Konto, den Datensatz.
   - **Token generieren** → App `Sniixx Marketing` → Ablauf **Nie** → Berechtigungen: `ads_management`, `ads_read`, `business_management`, `instagram_basic`, `instagram_content_publish`, `pages_show_list`, `pages_read_engagement` → Token kopieren.
8. In der App: https://app.sniixx.com/admin/marketing/einstellungen
   - **Konten:**
     - Meta-Werbekonto `act_…`: Werbekontoeinstellungen, die Nummer oben.
     - Datensatz-ID: aus Schritt 5.
     - Facebook-Seiten-ID: Seite → Info → Seitentransparenz.
     - Instagram-Konto-ID: Business-Portfolio → Instagram-Konten → ID.
     - Dann **Einstellungen speichern**.
   - **Verbindungen → Meta:** Token einfügen → **Speichern und prüfen**.

**Nicht anfassen:** den privaten Facebook-Account (kein Token von dir als Person, nur vom System-Benutzer); keine Pixel-Codes auf der Website.
**Prüfen:** Die Seite meldet „Meta verbunden und geprüft“ samt Name des System-Benutzers. Danach kann der Social-Media-Manager Beiträge direkt veröffentlichen, nach deinem Ja.

---

## 6. Google Ads (erst für bezahlte Werbung)

**Warum:** Suchanzeigen auf sehr spitze Begriffe („Hyrox Trainingsplan“). Die Abos melden sich mit dem Klick zurück, damit Google lernt, welche Klicks zahlende Kunden wurden.

1. https://ads.google.com/ → **Neues Konto**. Beim ersten Kampagnen-Assistenten ganz unten **„Zum Expertenmodus wechseln“** → **„Konto ohne Kampagne erstellen“**.
   - Land Schweiz, Zeitzone `(GMT+01:00) Zürich`, **Währung `CHF`**. Die Währung lässt sich nicht ändern.
   - Zahlungsmethode gibst du selbst ein.
2. **Kundennummer** (oben rechts, `123-456-7890`) kopieren.
3. **Conversions anlegen:** Ziele → Conversions → **+ Neue Conversion-Aktion** → **Importieren** → **„CRMs, Dateien oder andere Datenquellen“** → **„Conversions aus Klicks erfassen“** → dreimal:

   | Name | Kategorie | Wert | Zählung | Primär? |
   |---|---|---|---|---|
   | `Sniixx Registrierung` | Registrierung | keinen Wert | Eine | nein (sekundär) |
   | `Sniixx Einrichtung` | Lead | keinen Wert | Eine | **ja** |
   | `Sniixx Abo` | Kauf | „Unterschiedliche Werte“ | Eine | nein (sekundär) |

   Die **ID** jeder Aktion steht in der Adresse, wenn du sie öffnest (`ctId=…`).
4. In der App, **Konten**:
   - Kundennummer und die drei Conversion-IDs eintragen → **Einstellungen speichern**.
   - Google ist seit Schritt 3 schon verbunden; neu verbinden ist nur nötig, wenn dort das Ads-Häkchen fehlte.

**Ehrlich dazu:** Ein Ausgabenlimit für das ganze Konto gibt es bei Google nur mit monatlicher Rechnung, nicht mit Karte. Die Bremsen sind deshalb die App selbst:
- das Tagesbudget jeder Kampagne;
- der Monatsdeckel;
- die Notbremse bei 150 % des Tagesplans.

Die App legt jede Kampagne pausiert an und schaltet sie erst nach deinem Ja ein.

**Prüfen:** Sag „prüf mal“. Ich lasse den Google-Ads-Experten einmal laufen und schaue, ob er das Konto lesen kann.

---

## 7. Bezahlte Werbung freigeben

**Erst wenn** Schritt 4 (Probezeit) und Schritt 5 oder 6 erledigt sind.

1. https://app.sniixx.com/admin/marketing/einstellungen → **Bezahlte Werbung freigegeben** anhaken.
2. **Startbudget** steht auf `100` CHF/Monat, **Deckel** auf `500`. Beides kannst du hier ändern.
3. **Einstellungen speichern**.

Danach verteilt der CMO das Budget (Vorschlag an dich), und Google- und Meta-Experte schlagen die ersten Kampagnen vor. Alles kommt auf Stufe 1 als Freigabe an dein Telegram.

**Nicht anfassen:** die Autonomie-Stufen auf `/admin/marketing/team`. Lass sie die ersten Wochen auf 1. Das System sagt dir, wann eine Rolle 20 Vorschläge in Folge ohne Änderung durchgebracht hat.

---

## Später

- **Strava-Review** beantragen, bevor das Wachstum kommt: Ohne Review nimmt Strava 10 Athleten, heute sind es 6. Die App bremst Wachstum, sobald weniger als 3 Plätze frei sind. Nach der Review in Vercel `STRAVA_KAPAZITAET=0` setzen.
- **Modell-Gesamtbudget** (`COACH_GESAMT_BUDGET_USD`, heute 100 $) anheben, sobald die ersten Abos laufen. Die Marketing-Rollen ruhen ab 80 %, damit der Coach der Athleten Vorrang hat.
- **TikTok:** Ohne Audit sind über die API nur private Beiträge möglich. Der Social-Media-Manager bereitet Videos als Aufgabe für dich vor.
