// Was der Wechsel auf die Hauptdomain zusagt (AUFTRAG-MARKETING-SEITE.md,
// Abschnitt 6).
//
// Heute liegt die App auf sniixx.com und die Website auf neu.sniixx.com.
// Nach dem Wechsel ist es umgekehrt, und die App zieht auf app.sniixx.com.
// Jeder Link, der bis dahin entstanden ist — im Browser-Verlauf eines
// Athleten, in einer alten Telegram-Nachricht, in einer Mail von uns —
// zeigt dann auf eine Adresse, die es auf der Website nicht gibt.
//
// Die Weiterleitungen in vercel.json fangen das ab. Sie tragen alle ein
// `has` auf den Host sniixx.com: solange die Website unter der
// Uebergangsadresse liegt, sind sie damit wirkungslos, und niemand wird von
// neu.sniixx.com auf eine App-Adresse geschickt, die es noch nicht gibt.
//
// DIESER TEST HAELT DIE VOLLSTAENDIGKEIT FEST. Er liest die Seiten der App
// aus deren Dateisystem, nicht aus einer Liste — wer in der App eine neue
// Seite anlegt und hier nichts ergaenzt, faellt auf. Ohne ihn wuerde das
// erst am Abend des Wechsels auffallen, und dann an einem 404.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync, statSync, existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const SITE = path.resolve(fileURLToPath(new URL("..", import.meta.url)));
const WEB = path.join(SITE, "..", "web");

/** Alle Routen mit einer page.tsx, als Pfad wie im Browser. */
function seiten(wurzel) {
  const treffer = [];
  const lauf = (dir, rel) => {
    for (const n of readdirSync(dir)) {
      const p = path.join(dir, n);
      if (statSync(p).isDirectory()) {
        // Gruppen "(x)", interne "_x" und die API haben keine eigene Adresse.
        if (n.startsWith("(") || n.startsWith("_") || n === "api") continue;
        lauf(p, rel + "/" + n);
      } else if (n === "page.tsx") {
        treffer.push(rel || "/");
      }
    }
  };
  lauf(path.join(wurzel, "app"), "");
  return treffer.sort();
}

const vercel = JSON.parse(readFileSync(path.join(SITE, "vercel.json"), "utf8"));
const regeln = vercel.redirects ?? [];
const durchreichen = vercel.rewrites ?? [];
const ohneApp = existsSync(path.join(WEB, "app")) ? false : "web/app fehlt — kein Monorepo-Checkout";

/** Welche Pfade eine Regel abdeckt, als rohe Gruppe aus der source. */
const abgedeckt = new Set(
  // Die /api-Regel traegt einen regulaeren Ausdruck, keine Seitengruppe.
  regeln.filter((r) => !(r.source ?? "").startsWith("/api/")).flatMap((r) => {
    const m = /\(([^)]+)\)/.exec(r.source ?? "");
    if (m) return m[1].split("|");
    const fest = /^\/([a-z-]+)$/.exec(r.source ?? "");
    return fest ? [fest[1]] : [];
  }),
);

// Eine Regel mit `/:rest*` deckt alles unter einem Segment ab — so, wie
// Vercel sie liest. `freunde/einladung/[code]` ist damit durch `freunde`
// gedeckt, sobald es die rest-Regel gibt. Bis zum 21.09.2026 hatte die App
// keine verschachtelten Seiten, und der Test verglich den ganzen Pfad; mit
// /freunde/[id] und /runclubs/[id] fiel er zu Recht, aber am falschen Ort.
const mitRest = regeln.some((r) => /\/:rest\*$/.test(r.source ?? ""));
const gedeckt = (pfad) => abgedeckt.has(pfad) || (mitRest && abgedeckt.has(pfad.split("/")[0]));

test("jede Seite, die es nur in der App gibt, wird weitergeleitet", { skip: ohneApp }, () => {
  const app = seiten(WEB);
  const website = seiten(SITE);
  const fehlt = app
    .filter((s) => s !== "/" && !website.includes(s))
    .map((s) => s.slice(1))
    .filter((s) => !gedeckt(s));

  assert.deepEqual(
    fehlt,
    [],
    `diese App-Seiten haetten nach dem Wechsel einen 404: ${fehlt.join(", ")} — in die Gruppe in vercel.json aufnehmen`,
  );
});

test("keine Seite der Website wird weggeleitet", { skip: ohneApp }, () => {
  // Die Gegenrichtung, und sie ist die gefaehrlichere: eine zu breite Regel
  // schickt Besucher von der Startseite oder den Rechtstexten zur App —
  // und zwar genau dann, wenn die Website endlich die Hauptdomain traegt.
  const website = seiten(SITE).map((s) => s.slice(1));
  const zuviel = website.filter((s) => s && abgedeckt.has(s));
  assert.deepEqual(zuviel, [], `diese Website-Seiten wuerden zur App weitergeleitet: ${zuviel.join(", ")}`);
});

test("die Rechtstexte bleiben bei der Website", { skip: ohneApp }, () => {
  // Sie gibt es in BEIDEN Projekten. Nach dem Wechsel gilt die Fassung der
  // Hauptdomain — darauf verweist auch die App (Fusszeile), und Stripe
  // prueft fuer TWINT, dass sie ohne Konto lesbar sind.
  for (const s of ["agb", "datenschutz", "impressum"]) {
    assert.ok(existsSync(path.join(SITE, "app", s, "page.tsx")), `/${s} fehlt auf der Website`);
    assert.ok(!abgedeckt.has(s), `/${s} wird zur App weitergeleitet, obwohl die Website sie selbst hat`);
  }
});

test("alles unter /api geht zur App", { skip: ohneApp }, () => {
  // Webhooks, OAuth-Rueckwege, Cron, der Ingest der Sync-App. Ein BROWSER
  // folgt der Weiterleitung samt Query — damit funktionieren OAuth-Rueckwege
  // weiter. Ein Webhook-Client folgt ihr meist nicht; dort ist sie ein Netz
  // und kein Ersatz fuer das Umstellen beim Dienst.
  const api = regeln.find((r) => (r.source ?? "").startsWith("/api/"));
  assert.ok(api, "keine Regel fuer /api/ — Webhooks und OAuth-Rueckwege liefen ins Leere");
  assert.match(api.destination, /^https:\/\/app\.sniixx\.com\/api\//);

  // ── ZWEI WEGE WERDEN DURCHGEREICHT, NICHT WEITERGELEITET (25.09.2026) ──
  // Die Sync-App (React Native auf iOS) ersetzt beim Folgen einer
  // Weiterleitung ALLE Kopfzeilen durch die Cookies — der Bearer-Token geht
  // verloren, jeder Upload endet mit 401, und die App sperrt sich. Und den
  // Ein-Klick-Abbestell-POST alter Mails darf der Absender laut RFC 8058 nicht
  // weiterleiten. Beides reicht die Website deshalb unveraendert an die App
  // durch (Vercel-Rewrite auf eine fremde Adresse, Redirects kommen zuerst).
  // Nachgebildet wie Vercel die Regel liest: ":rest(ausdruck)" ist die Gruppe.
  const muster = new RegExp("^" + api.source.replace(/:rest\(/, "(") + "$");
  for (const p of ["/api/webhooks/stripe", "/api/cron/activity-check", "/api/connections/strava/callback", "/api/health", "/api/connections/apple-health"]) {
    assert.ok(muster.test(p), `${p} wuerde nicht mehr zur App geleitet`);
  }
  // Das Widget der Sync-App liest mit demselben Token (16.12.2026).
  for (const p of ["/api/abmelden", "/api/connections/apple-health/sync", "/api/connections/apple-health/ingest", "/api/connections/apple-health/widget"]) {
    assert.equal(muster.test(p), false, `${p} wird weitergeleitet statt durchgereicht — die Weiterleitung kaeme vor dem Rewrite`);
  }
  const ziele = Object.fromEntries(durchreichen.map((r) => [r.source, r.destination]));
  assert.equal(ziele["/api/abmelden"], "https://app.sniixx.com/api/abmelden");
  assert.equal(ziele["/api/connections/apple-health/:rest*"], "https://app.sniixx.com/api/connections/apple-health/:rest*");
});

test("/start fuehrt auf die Startseite der Website, nicht in die App", { skip: ohneApp }, () => {
  // Google fuehrt sniixx.com/start (die Startseite der App bis zum Wechsel).
  // Bis zum 25.09.2026 stand "start" auch in den App-Gruppen davor, und die
  // eigene Regel darunter griff nie: Vercel nimmt die erste passende.
  const erste = regeln.find((r) => new RegExp("^" + (r.source ?? "").replace(/:pfad\(([^)]+)\)/, "($1)").replace(/\/:rest\*$/, "/.*") + "$").test("/start"));
  assert.ok(erste, "keine Regel fuer /start");
  assert.equal(erste.destination, "/", `/start landet bei ${erste.destination}`);
});

test("die Weiterleitungen greifen erst auf der Hauptdomain", { skip: ohneApp }, () => {
  // Ohne diese Bedingung wuerde schon die Uebergangsadresse auf
  // app.sniixx.com zeigen — eine Adresse, die es bis zum Wechsel nicht gibt.
  for (const r of [...regeln, ...durchreichen]) {
    const hat = (r.has ?? []).some((h) => h.type === "host" && h.value === "sniixx.com");
    assert.ok(hat, `Regel ohne has-host: ${r.source} — waere schon auf neu.sniixx.com wirksam`);
  }
});

test("keine Weiterleitung ist dauerhaft — der Wechsel bleibt umkehrbar", { skip: ohneApp }, () => {
  // Ein 308 wird vom Browser dauerhaft gemerkt. Muesste der Wechsel
  // zurueckgenommen werden, blieben genau die Athleten haengen, die die
  // Seite waehrenddessen benutzt haben.
  for (const r of regeln) {
    assert.equal(r.permanent, false, `${r.source} ist dauerhaft — das ueberlebt eine Ruecknahme im Browser-Cache`);
  }
});

test("es gibt genau eine vercel.json — die Regeln fuer den Wechsel stehen darin, keine Ersatzdatei daneben", () => {
  // Bis zum 24.09.2026 lag site/wechsel/vercel.json aus Phase 0 im Repo, und
  // ihr README sagte, sie ersetze am Wechseltag site/vercel.json. Ihr fehlten
  // cleanUrls, trailingSlash, framework und outputDirectory: jede Unterseite
  // waere auf 404 gelaufen, genau am Abend des Wechsels. Die Regeln stehen
  // laengst hier, mit `has` auf den Host (siehe oben).
  const funde = [];
  const lauf = (dir) => {
    for (const n of readdirSync(dir)) {
      if (["node_modules", "out", ".next"].includes(n)) continue;
      const p = path.join(dir, n);
      if (statSync(p).isDirectory()) lauf(p);
      else if (n === "vercel.json") funde.push(path.relative(SITE, p));
    }
  };
  lauf(SITE);
  assert.deepEqual(funde, ["vercel.json"]);
});
