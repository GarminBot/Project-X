# Anleitung: Marketing-Verbindungen der App

**Stand: 28.12.2026.** Das Marketing-Team (die zehn KI-Rollen) läuft nicht mehr in der App, du führst es getrennt weiter. Diese Anleitung sagt, was in der App geblieben ist, was du abschalten musst und wie du das Team an einen neuen Ort holst. Die alte Fassung mit allen Schritten steht in Commit `0bc188a` (`git show 0bc188a:ANLEITUNG-MARKETING.md`).

## Was in der App geblieben ist

| Was | Wo |
|---|---|
| Alle Einnahmen und Kosten | https://app.sniixx.com/admin/finanzen |
| Kurse, Konten, Verbindungen, Marketing-Bot | https://app.sniixx.com/admin/einstellungen |
| Freigabe von Bewertungen und markierten Instagram-Beiträgen | Telegram, wie bisher |
| Herkunft der Konten, Werbekosten, Rückmeldungen an Google und Meta | läuft stündlich im Hintergrund (`/api/cron/stimmen`) |

Alte Adressen unter `/admin/marketing/…` leiten um.

## 1. Die geplanten Läufe abschalten

**Warum:** Die Routinen hast du in deinem Claude-Konto angelegt, nur du kannst sie abschalten. Solange sie an sind, starten sie weiter, finden die App-Schnittstelle nicht mehr und verbrauchen dein Abo.

Jeden Link öffnen und die Routine ausschalten:

- CMO: https://claude.ai/code/routines/trig_019gzhcBUetWGRnXV18C6rap
- Analyst: https://claude.ai/code/routines/trig_013ZsKzvwVtuUf2wgdc2SYoU
- SEO-Experte: https://claude.ai/code/routines/trig_01RHEhENYs6nsyURUYYRSS3c
- Community & Partner: https://claude.ai/code/routines/trig_0141rk6yEMdB79GNMJgStbNN
- Lebenszyklus: https://claude.ai/code/routines/trig_01Vt2QTuxx8fhSirgYspQF8g
- Marke & Recht: https://claude.ai/code/routines/trig_01NyhxoNeciUvYSKofw5Btbb

Designer, Social Media, Google Ads und Meta Ads waren am 28.12.2026 schon aus.

**Nicht löschen**, wenn du die Texte der Routinen für das neue Projekt noch brauchst.

## 2. Das Team an einen neuen Ort holen

Alles, was das Team ausmacht, steht in Commit `0bc188a`:

```
git archive 0bc188a marketing-arbeiter web/lib/marketing web/app/admin/marketing web/app/api/marketing web/components/marketing | tar -x -C <zielordner>
```

- `marketing-arbeiter/`: Anweisung, Rollen, Skills und Folien-Werkzeug der Routinen.
- `web/lib/marketing/`: Rollen, Werkzeuge, Leitplanken, Freigaben, Google und Meta.
- **Die Daten** (Wissen, Berichte, Vorschläge, Folien) liegen unverändert in der Datenbank der App, in den Tabellen `marketing_laeufe`, `marketing_aktionen`, `marketing_inhalte`, `marketing_wissen`, `marketing_nachrichten` und `marketing_bilder`. Sag Bescheid, wenn du sie als Export willst.

Worauf du achten musst:

- **Eigener Telegram-Bot.** Telegram schickt die Antworten eines Bots nur an eine Adresse. Nimmt das neue Team den Marketing-Bot der App, sind die Knöpfe für Bewertungen und Instagram stumm.
- **Eigene Zugänge** für Google, Meta und GitHub, nicht die der App.
- **Ausgabenlimit direkt bei Google und Meta setzen.** Die Notbremse der App gibt es nicht mehr.
- **Fotos:** Das Register `web/lib/marketing/fotoVerwendung.json` sagt, welches Foto schon gepostet ist. Es gilt für alles, was unter dem Namen Sniixx hinausgeht.

## 3. Verbindungen der App

Nur nötig, wenn du etwas neu verbinden musst. Alles unter https://app.sniixx.com/admin/einstellungen.

### GitHub (Bewertungen und Instagram auf sniixx.com)

1. https://github.com/settings/personal-access-tokens/new → **Only select repositories** → `GarminBot/Project-X` → **Contents: Read and write**, sonst nichts.
2. In den Einstellungen: Repo `GarminBot/Project-X`, Zweig `main` → speichern. Dann den Schlüssel unter **GitHub** einfügen → **Speichern und prüfen**.

### Google Ads (Werbekosten und Rückmeldungen)

1. In Vercel müssen `MARKETING_GOOGLE_CLIENT_ID` und `MARKETING_GOOGLE_CLIENT_SECRET` gesetzt sein.
2. Rückadresse im Google-Cloud-Projekt: `https://app.sniixx.com/api/admin/marketing/google`
3. Kundennummer und die drei Conversion-IDs (Registrierung, Einrichtung, Abo) unter **Konten** eintragen → speichern → **Mit Google verbinden**.

Das Werbekonto muss in `CHF` laufen, die App rechnet Werbekosten nicht um.

### Meta (Werbekosten, Rückmeldungen, Instagram-Markierungen)

1. Schlüssel eines Systemnutzers im Business-Portfolio, Ablauf **Nie**, zugewiesen: Werbekonto, Datensatz, Seite und Instagram-Konto. `instagram_manage_comments` braucht die Suche nach Beiträgen, in denen dich jemand markiert.
2. Werbekonto `act_…`, Datensatz-ID und Instagram-Konto-ID unter **Konten** eintragen → speichern. Dann den Schlüssel unter **Meta** einfügen → **Speichern und prüfen**.

### Marketing-Bot (Telegram)

1. **@BotFather** → Schlüssel des Marketing-Bots. War er je in einem Chat oder auf einem Bild, zuerst `/revoke`. **Nie den Bot des Coachs anfassen.**
2. Vercel → App-Projekt → **Environment Variables** → `MARKETING_TELEGRAM_BOT_TOKEN`, nur **Production** → **Redeploy**.
3. Im Marketing-Bot einmal **Start** drücken, mit dem Telegram-Konto, das mit deinem Coach verknüpft ist.
4. In den Einstellungen **Marketing-Bot verbinden**, dann **Testnachricht senden**.

Dasselbe nach einem neuen Schlüssel oder einem neuen `SESSION_SECRET`: Die Karte zeigt Rot, bis du wieder **Marketing-Bot verbinden** drückst.

## 4. Aufräumen, wenn du magst

- `MARKETING_BILD_SCHLUESSEL` in Vercel braucht die App nicht mehr.
- Kosten von Hand (Creator, Druck, das neue Team) trägst du unter **Finanzen** als eigene Buchung ein.
