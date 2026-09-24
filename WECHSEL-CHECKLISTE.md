# Checkliste: sniixx.com von der App auf die Website

**Stand:** 2026-09-16 · Gehört zu [AUFTRAG-MARKETING-SEITE.md](AUFTRAG-MARKETING-SEITE.md), Abschnitt 6.

Heute liegt die **App** auf `sniixx.com` und die Website auf `neu.sniixx.com`.
Nach dem Wechsel liegt dort die **Website**, und die App zieht auf
`app.sniixx.com`.

**Der Kern in einem Satz:** Die App baut jede Rückadresse aus `APP_URL`
(`lib/appUrl.ts`) — eine einzige Variable stellt also den Code um. Der Aufwand
liegt woanders: bei jedem Anbieter, der eine Adresse von uns gespeichert hat
und sie nicht selbst nachzieht.

**Die Regel, die den Abend kurz macht:** Alles, was **zwei Adressen
gleichzeitig** erlaubt, wird Tage vorher doppelt eingetragen. Dann läuft der
alte Weg weiter, während der neue schon steht, und der Abend selbst besteht
nur noch aus dem, was genau eine Adresse zulässt.

---

## 1. Vorher — ohne Unterbrechung, beliebig früh

Nichts davon ändert das Verhalten. Jeder dieser Punkte kann Tage vor dem
Wechsel passieren.

| # | Was | Wo | Hinweis |
|---|---|---|---|
| 1.1 | `app.sniixx.com` dem **App-Projekt** als Domain zuweisen | Vercel → Projekt der App → Domains | Zertifikat entsteht sofort; niemand benutzt die Adresse. Danach ist die App über **beide** Adressen erreichbar. |
| 1.2 | `https://app.sniixx.com/**` in die Redirect-Allowlist | Supabase → Authentication → URL Configuration | Die **Site URL** bleibt vorerst `https://sniixx.com`. Nur die Liste ergänzen. |
| 1.3 | Zweiten Webhook-Endpunkt anlegen: `https://app.sniixx.com/api/webhooks/stripe`, dieselben acht Ereignisse | Stripe → Developers → Webhooks | Beide Endpunkte laufen dann parallel. Doppelte Ereignisse sind unkritisch: `verarbeitete_updates` verwirft jede `event.id` beim zweiten Mal. **Das Signing Secret des neuen Endpunkts notieren** — es ist ein anderes. |
| 1.4 | Rückadresse `https://app.sniixx.com/api/connections/whoop/callback` ergänzen | WHOOP Developer Dashboard | WHOOP erlaubt mehrere. |
| 1.5 | Dasselbe für Google Kalender und Microsoft Kalender | Google Cloud Console → Credentials · Azure → App registrations | Beide erlauben mehrere Rückadressen. |
| 1.6 | Dasselbe für Wahoo und Polar, falls die Konsole mehrere zulässt | developers.wahooligan.com · admin.polaraccesslink.com | Lässt sie nur eine zu, gehört der Punkt in Abschnitt 2. |
| 1.7 | Bei COROS die neue Callback-Domain und die drei Push-Adressen anmelden | COROS-Partnerkontakt (kein Selbstservice) | Läuft über den Support und braucht Vorlauf. `https://app.sniixx.com`, `…/api/webhooks/coros`, `…/status`, `…/daily`. |
| 1.8 | Den Wechsel-Zweig der App auf den aktuellen `main` rebasen und bauen lassen | lokal | Er ändert drei Dinge, siehe Abschnitt 5. |

---

## 2. Der Abend — die Reihenfolge zählt

Ab hier ist die Seite kurz in Bewegung. Rechne mit 20–40 Minuten, davon das
meiste Wartezeit auf Deploys.

**2.1 — Domains tauschen**

1. Im **App-Projekt**: `sniixx.com` entfernen. Die App bleibt über
   `app.sniixx.com` erreichbar (seit 1.1).
2. Im **Website-Projekt**: `sniixx.com` hinzufügen.
   `neu.sniixx.com` vorerst **stehen lassen** — sie ist der Rückweg.

Ab jetzt greifen die Weiterleitungen in `site/vercel.json`: sie tragen alle
ein `has` auf den Host `sniixx.com` und waren bis zu diesem Moment wirkungslos.

**2.2 — Variablen umstellen** (Vercel, beide Projekte, Production **und** Preview)

| Variable | Projekt | neuer Wert |
|---|---|---|
| `APP_URL` | App | `https://app.sniixx.com` |
| `NEXT_PUBLIC_APP_URL` | Website | `https://app.sniixx.com` |
| `NEXT_PUBLIC_SITE_URL` | Website | `https://sniixx.com` |
| `NEXT_PUBLIC_SITE_INDEXIEREN` | Website | `1` — hebt das `noindex` auf |
| `MAIL_ABSENDER` | App | unverändert (`coach@sniixx.com` bleibt gültig) |
| `STRIPE_WEBHOOK_SECRET` | App | das Secret aus 1.3 |

Danach **beide Projekte neu deployen** — Variablen wirken erst mit dem
nächsten Bau.

**2.3 — Was genau eine Adresse zulässt**

| Was | Wo | Neu |
|---|---|---|
| Site URL | Supabase → URL Configuration | `https://app.sniixx.com` |
| Authorization Callback Domain | strava.com/settings/api | `app.sniixx.com` — Strava kennt **eine** Domain, und Subdomains sind nicht eingeschlossen |
| Strava-Webhook | `/verbindungen` als Admin → „Sofort-Benachrichtigung" | Alte Subscription löschen, neue anlegen. Die Adresse baut der Server selbst aus `APP_URL`. |
| WhatsApp-Callback | Meta App Dashboard → Webhooks | `https://app.sniixx.com/api/whatsapp/webhook` |
| Cron-Adressen | cron-job.org | Jeden Job auf `https://app.sniixx.com/api/cron/…` umstellen — das Geheimnis bleibt |
| Rückadressen, die nur einzeln gehen | siehe 1.6 | jetzt umstellen |

**2.4 — Alten Stripe-Endpunkt abschalten**

Erst **nachdem** eine Zahlung über den neuen durchgelaufen ist (oder nach
einem Tag ohne Fehler): den Endpunkt auf `sniixx.com` in Stripe deaktivieren.

---

## 3. Danach prüfen — in dieser Reihenfolge

```bash
# Die Website liegt auf der Hauptdomain und darf indexiert werden
curl -sI https://sniixx.com | grep -i "x-robots\|location"
curl -s https://sniixx.com/robots.txt

# Ein alter App-Link landet bei der App (307, Query bleibt erhalten)
curl -sI "https://sniixx.com/plan" | grep -i location
curl -sI "https://sniixx.com/api/connections/strava/callback?code=x" | grep -i location

# Die Rechtstexte kommen von der Website, nicht von der App
curl -s https://sniixx.com/datenschutz | grep -o "<title>[^<]*"

# Die App antwortet unter der neuen Adresse
curl -sI https://app.sniixx.com/login | head -1

# ... und will dort nicht mehr in den Index — auch nicht mit /start und den
# Rechtstexten, die jetzt die Website traegt (lib/indexierung.ts liest das
# an APP_URL ab; steht hier kein noindex, ist APP_URL nicht umgestellt)
curl -sI https://app.sniixx.com/start | grep -i x-robots-tag
curl -s https://app.sniixx.com/robots.txt
curl -s https://sniixx.com/.well-known/security.txt | head -4
```

Dann von Hand, mit einem echten Konto:

- [ ] Anmelden auf `app.sniixx.com` — inklusive Google-Anmeldung (prüft 2.3, Site URL)
- [ ] `/verbindungen`: eine OAuth-Verbindung **trennen und neu verbinden** (prüft die Rückadressen)
- [ ] Eine Telegram-Nachricht schicken und eine Antwort bekommen
- [ ] `/admin/technik` → „Läuft es?" — der Hintergrund-Takt darf nicht altern
- [ ] Eine Testzahlung im Stripe-Testmodus, damit ein Webhook-Ereignis ankommt
- [ ] Auf dem iPhone: die Sync-App **neu koppeln** (Abschnitt 4 sagt, warum)
- [ ] `app.sniixx.com/manifest.webmanifest`, `/sw.js`, `/offline.html` antworten ohne Anmeldung mit 200 — und die installierte App (PWA) einmal **von der neuen Adresse neu installieren**; die alte hängt an `sniixx.com` und öffnet nur noch die Weiterleitung (DEPLOYMENT.md 13f)
- [ ] **Search Console:** die Sitemap `https://sniixx.com/sitemap.xml` einreichen (die Domain-Property ist per DNS bestätigt) und nach ein paar Tagen den Bericht „Seiten" ansehen — dort steht, ob Google die Website statt der alten App-Seiten führt

**Wenn alles läuft (Tage danach, siehe RELEASE-CHECKLISTE.md 2):** `www.sniixx.com` in Vercel auf eine **dauerhafte** Weiterleitung (308) stellen — sie lief bis zum 24.09. mit 307 — und `neu.sniixx.com` nicht mehr parallel ausliefern, sondern mit 308 auf `sniixx.com` weiterleiten. Beides erst, wenn kein Rückweg mehr gebraucht wird.

---

## 4. Was NICHT von selbst mitzieht — die Fallen

**Die `/api`-Weiterleitung ist ein Netz, kein Ersatz.** Ein **Browser** folgt
ihr samt Query — deshalb funktionieren OAuth-Rückwege weiter, auch wenn beim
Anbieter noch die alte Adresse steht. Ein **Webhook-Client folgt ihr meist
nicht**: Stripe und Telegram sagen das ausdrücklich. Jede Webhook-Adresse
gehört umgestellt, die Weiterleitung fängt nur das ab, was vergessen wurde.

**Die Sync-App auf dem iPhone speichert die Adresse.** Sie steht im
Kopplungs-Code (`ios-sync/src/kopplung.ts`: `{ token, url }`) und wird beim
Hochladen zu `<url>/api/connections/apple-health/sync`. Nach dem Wechsel zeigt
sie auf `sniixx.com` und läuft in die Weiterleitung — ob `fetch` dabei den
`Authorization`-Header über die Domaingrenze mitnimmt, ist nicht garantiert.
**Deshalb: neu koppeln.** Ein QR-Code auf `/verbindungen`, ein Tipp auf dem
iPhone.

**Telegram zieht sich selbst nach.** `lib/telegramWebhook.ts` vergleicht die
registrierte Adresse mit `publicAppUrl()` und registriert bei Abweichung neu.
Der erste Aufruf danach wird noch abgewiesen, der zweite kommt durch — in der
Praxis unsichtbar. Nichts zu tun, aber gut zu wissen, wenn eine Nachricht
einmal nicht ankommt.

**Alte Links bleiben gültig.** Die Weiterleitungen sind absichtlich
**temporär** (307). Ein 308 würde im Browser des Athleten dauerhaft haften
bleiben und eine Rücknahme überleben.

**Die Übergangsadresse bleibt.** `neu.sniixx.com` weiter auf dem
Website-Projekt lassen, bis alles läuft. Sie kostet nichts und ist der
schnellste Rückweg.

---

## 5. Der Wechsel-Zweig der App

Drei Änderungen, bewusst klein gehalten, damit er nicht veraltet:

1. **`proxy.ts`** — die Wurzel führt auf `/login` statt auf `/start`. Auf
   `app.sniixx.com` gibt es keine Marketing-Startseite mehr; wer dort ohne
   Sitzung landet, will sich anmelden.
2. **`tests/twintAnforderungen.test.mjs`** — der Wächter prüft heute, dass
   `sniixx.com` Ausgeloggten eine Website zeigt, indem die Wurzel auf `/start`
   führt. Nach dem Wechsel erfüllt die Website das selbst; der Wächter zieht
   mit und prüft die Zusage dort, statt sie in der App zu suchen.
3. **`app/layout.tsx`** — die Fusszeilen-Links auf Impressum, AGB und
   Datenschutz zeigen auf `https://sniixx.com/…`. Nach dem Wechsel gilt die
   Fassung der Hauptdomain; zwei Fassungen desselben Rechtstexts unter zwei
   Adressen sind ein vermeidbares Risiko.

---

## 6. Zurückrollen

Der Wechsel ist umkehrbar, und zwar in beide Richtungen einzeln:

1. **Nur die Domain zurück:** `sniixx.com` im Website-Projekt entfernen, im
   App-Projekt wieder hinzufügen. Die Weiterleitungen werden damit von selbst
   wirkungslos (sie hängen am Host). Dauer: ein Deploy.
2. **Variablen zurück:** `APP_URL` auf `https://sniixx.com`,
   `NEXT_PUBLIC_SITE_INDEXIEREN` leeren.
3. **Anbieter:** Supabase Site URL und Strava-Domain zurück. Alles, was in
   Abschnitt 1 doppelt eingetragen wurde, kann stehen bleiben.

Was eine Rücknahme **nicht** heilt: bereits gekoppelte iPhones zeigen dann auf
`app.sniixx.com`. Deshalb die Kopplung erst erneuern, wenn der Wechsel steht.
