// Abbestellen aus einer Mail — der Link hinter "List-Unsubscribe" (RFC 8058)
// und hinter "Abbestellen" im Fuss der Mail. Heute nur der Wochen-
// Ernaehrungsplan; Token, Zweck und Begruendung stehen in lib/abmelden.ts.
//
// GET FRAGT NUR, POST STELLT AB. Mailprogramme und Virenscanner rufen Links
// aus Mails vorab auf, um sie zu pruefen; ein GET, der abbestellt, haette
// Leute abgemeldet, die die Mail nur geoeffnet haben. Der Knopf "Abbestellen"
// neben dem Absender (Gmail, Apple Mail) schickt nach RFC 8058 einen POST mit
// dem Rumpf "List-Unsubscribe=One-Click" — derselbe Weg wie das Formular.
//
// Oeffentlich (lib/oeffentlichePfade.ts): wer auf den Link tippt, ist oft
// nicht angemeldet. Die Berechtigung ist das Token in der Adresse.
// Kein next/server-Import, damit die Route im Test-Runner laeuft
// (tests/essplanFluss.test.mjs).
import { istAbmeldeZweck, pruefeAbmeldeToken } from "@/lib/abmelden";
import { ANBIETER } from "@/lib/anbieter";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const WAS: Record<string, { titel: string; frage: string; erledigt: string }> = {
  essplan: {
    titel: "Wochen-Ernährungsplan",
    frage:
      "Du bekommst dann keinen Ernährungsplan mehr für die Woche. Wieder einschalten kannst du ihn jederzeit in der App unter Ernährung → Wochenplan, oder du sagst es deinem Coach.",
    erledigt:
      "Du bekommst keinen Ernährungsplan für die Woche mehr. Wieder einschalten: in der App unter Ernährung → Wochenplan, oder sag es deinem Coach.",
  },
};

function seite(titel: string, text: string, mitKnopf: boolean, status = 200): Response {
  const html = `<!doctype html>
<html lang="de"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="robots" content="noindex"><title>${titel} — Sniixx</title></head>
<body style="margin:0;background:#faf7f6;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#3b3132;">
<main style="max-width:32rem;margin:3rem auto;padding:1.5rem;background:#fff;border:1px solid #e8dedc;border-radius:16px;">
<p style="margin:0 0 1rem;display:flex;align-items:center;gap:8px;font-size:20px;font-weight:800;letter-spacing:-0.035em;color:#1c1414;"><svg viewBox="0 0 100 100" width="28" height="28" aria-hidden="true"><rect width="100" height="100" rx="22" fill="#d92b20"/><path d="M32.39 47L45.39 47L39.36 78L26.36 78ZM57.14 38L70.14 38L62.36 78L49.36 78Z" fill="#ffffff"/><path d="M35.89 29L48.89 29L46.36 42L33.36 42ZM60.64 20L73.64 20L71.11 33L58.11 33Z" fill="#ffffff"/></svg><span>sn<span style="color:#d92b20;font-style:italic;">ii</span>xx</span></p>
<h1 style="margin:0 0 .75rem;font-size:1.4rem;line-height:1.2;letter-spacing:-0.03em;font-weight:800;color:#1c1414;">${titel}</h1>
<p style="margin:0 0 1.25rem;line-height:1.55;">${text}</p>
${mitKnopf ? '<form method="post"><button type="submit" style="height:48px;padding:0 20px;border:0;border-radius:10px;background:#d92b20;color:#fff;font-size:15px;font-weight:600;cursor:pointer;">Abbestellen</button></form>' : ""}
</main></body></html>`;
  return new Response(html, { status, headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" } });
}

function lese(request: Request) {
  const q = new URL(request.url).searchParams;
  return { userId: q.get("u") ?? "", zweck: q.get("z") ?? "", token: q.get("t") ?? "" };
}

const UNGUELTIG = () =>
  seite("Link nicht gültig", `Dieser Abmeldelink stimmt nicht. Abschalten kannst du alles auch in der App, oder du schreibst an ${ANBIETER.mail}.`, false, 400);

export async function GET(request: Request): Promise<Response> {
  const p = lese(request);
  if (!istAbmeldeZweck(p.zweck) || !pruefeAbmeldeToken(p.userId, p.zweck, p.token)) return UNGUELTIG();
  const w = WAS[p.zweck];
  return seite(`${w.titel} abbestellen?`, w.frage, true);
}

export async function POST(request: Request): Promise<Response> {
  const p = lese(request);
  if (!istAbmeldeZweck(p.zweck) || !pruefeAbmeldeToken(p.userId, p.zweck, p.token)) return UNGUELTIG();
  // "aus" heisst: nie wieder anbieten, auch nicht das einmalige Angebot
  // (das geht nur an Konten ohne Angabe, lib/essplanRunde.ts).
  const { speichereEssplanEinstellung } = await import("@/lib/essplanRepo");
  await speichereEssplanEinstellung(p.userId, { versandtag: "aus" });
  return seite("Abbestellt", WAS[p.zweck].erledigt, false);
}
