# Wechsel auf die Hauptdomain — vorbereitet, nicht aktiv

`vercel.json` in diesem Ordner ersetzt `site/vercel.json` **erst am Wechseltag**, wenn dieses Projekt `sniixx.com` trägt und die App unter `app.sniixx.com` läuft. Vorher würde jede Regel ins Leere zeigen.

Die Regeln fangen alte Links ab, die die App-Adresse noch unter `sniixx.com` tragen: Mails mit Bestätigungs- und Reset-Links, Telegram-Nachrichten mit App-Links, die Webhooks von Strava, WHOOP, Stripe und Wahoo, der COROS-Antrag. Der Status 308 behält Methode und Rumpf, ein POST bleibt ein POST.

**Was die Regeln nicht retten:** den Authorization-Header. Ein Client lässt ihn bei einer Weiterleitung auf einen anderen Host fallen. Die Sync-App der iPhones schickt ihr Token genau so — jedes gekoppelte iPhone koppelt am Wechseltag einmal neu, das ist ein QR-Scan.

Der vollständige Ablauf steht in [AUFTRAG-MARKETING-SEITE.md](../../AUFTRAG-MARKETING-SEITE.md), Abschnitt 6.
