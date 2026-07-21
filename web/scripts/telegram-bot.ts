// Lokales Long-Polling für Telegram — praktisch für Tests ohne öffentliche
// URL (Webhooks brauchen eine erreichbare Domain). Nutzt dieselbe Logik wie
// die Produktions-Webhook-Route (lib/telegram.ts), inkl. Mehrbenutzer-
// Verknüpfung über /verbindungen. Starten mit: npm run bot
//
// Für produktives Hosting (Vercel o.ä.) ist das NICHT nötig — dort läuft
// Telegram über den Webhook (app/api/telegram/webhook/route.ts), da
// serverlose Hosts keine Dauerprozesse erlauben.

import { existsSync, readFileSync } from "node:fs";

const envPath = new URL("../.env.local", import.meta.url);
if (existsSync(envPath)) {
  for (const line of readFileSync(envPath, "utf8").split("\n")) {
    const m = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*?)\s*$/);
    if (m && !(m[1] in process.env)) process.env[m[1]] = m[2].replace(/^["']|["']$/g, "");
  }
}

async function main() {
  if (!process.env.TELEGRAM_BOT_TOKEN) {
    console.error(
      "Kein TELEGRAM_BOT_TOKEN gesetzt.\n\n" +
        "So richtest du den Bot ein:\n" +
        "  1. In Telegram @BotFather öffnen und /newbot senden\n" +
        "  2. Den Token in web/.env.local eintragen: TELEGRAM_BOT_TOKEN=...\n" +
        "  3. npm run bot erneut starten\n",
    );
    process.exit(1);
  }

  // Dynamischer Import NACH dem Laden von .env.local, weil lib/telegram.ts
  // (transitiv über db/index.ts) DATABASE_URL beim Modul-Laden liest.
  const { getMe, handleTelegramUpdate } = await import("../lib/telegram");

  const me = await getMe();
  console.log(`Coach-Bot läuft als @${me.username} (lokales Polling).`);
  console.log(process.env.ANTHROPIC_API_KEY ? "Claude verbunden (claude-opus-4-8)." : "Demo-Modus — kein ANTHROPIC_API_KEY.");

  const token = process.env.TELEGRAM_BOT_TOKEN;
  let offset = 0;
  for (;;) {
    try {
      const res = await fetch(`https://api.telegram.org/bot${token}/getUpdates?offset=${offset}&timeout=50`, {
        method: "POST",
      });
      const data = (await res.json()) as { ok: boolean; result: { update_id: number }[] };
      for (const update of data.result ?? []) {
        offset = update.update_id + 1;
        try {
          await handleTelegramUpdate(update as Parameters<typeof handleTelegramUpdate>[0]);
        } catch (err) {
          console.error("Fehler beim Verarbeiten einer Nachricht:", err);
        }
      }
    } catch (err) {
      console.error("Polling-Fehler (versuche es in 5 s erneut):", err);
      await new Promise((r) => setTimeout(r, 5000));
    }
  }
}

main();
