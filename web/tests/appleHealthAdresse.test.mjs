/**
 * Die Apple-Health-Ingest-Adresse laesst sich ansehen, ohne das Token zu
 * rotieren.
 *
 * ── DER FALL ───────────────────────────────────────────────────────────────
 * Der einzige Knopf, der die Adresse zeigte, war "Neu einrichten" — und der
 * erzeugt ein neues Token und macht das alte ungueltig. Wer nur nachsehen
 * wollte, wohin eine haengende Automation schicken muss, zerschoss dabei den
 * Kurzbefehl des Athleten. Jetzt gibt es eine schreibgeschuetzte Ansicht, und
 * beide Wege bauen die Adresse aus derselben Funktion.
 *
 * Das Token selbst kann die Ansicht NICHT zeigen: gespeichert ist nur sein
 * SHA-256 (connections.externalId). An seiner Stelle steht ein Platzhalter.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const {
  appleHealthIngestUrl,
  appleHealthKurzbefehlAdresse,
  appleHealthAdresseOhneToken,
  TOKEN_PLATZHALTER,
  PLATZHALTER,
} = await import("../lib/appleHealthAdresse.ts");

const BASE = "https://sniixx.com";
const TOKEN = "abc123_-XYZ";
const lies = (p) => readFileSync(new URL(p, import.meta.url), "utf8");

test("die erzeugte Adresse ist byte-gleich mit der bisherigen", () => {
  // Die Zeichenkette stand bis hierher woertlich in lib/actions.ts. Jeder
  // bestehende Kurzbefehl haengt an genau diesem Format.
  assert.equal(
    appleHealthKurzbefehlAdresse(BASE, TOKEN),
    `${BASE}/api/connections/apple-health/ingest?token=${TOKEN}&sleepHours=SCHLAF&restingHr=RUHEPULS&hrv=HRV&weightKg=GEWICHT&steps=SCHRITTE&vo2max=VO2MAX&calories=KALORIEN&carbs=KOHLENHYDRATE&protein=PROTEIN&fat=FETT`,
  );
  assert.equal(appleHealthIngestUrl(BASE), `${BASE}/api/connections/apple-health/ingest`);
});

test("die schreibgeschuetzte Ansicht traegt kein Token — nur den Platzhalter", () => {
  const a = appleHealthAdresseOhneToken(BASE);
  assert.equal(a.ingestUrl, appleHealthIngestUrl(BASE));
  assert.equal(a.vorlage, appleHealthKurzbefehlAdresse(BASE, TOKEN_PLATZHALTER));
  assert.ok(a.vorlage.includes(`token=${TOKEN_PLATZHALTER}&`));
  assert.ok(!a.ingestUrl.includes("token"));
  // Der Platzhalter darf nicht wie ein echtes Token aussehen (base64url,
  // 32 Zeichen) — sonst kopiert ihn jemand als Token in die Automation.
  assert.doesNotMatch(TOKEN_PLATZHALTER, /^[A-Za-z0-9_-]{32}$/);
  assert.ok(a.vorlage.endsWith(PLATZHALTER));
});

test("beide Wege bauen aus derselben Funktion", async (t) => {
  await t.test("connectAppleHealthAction hat keine eigene Zeichenkette mehr", () => {
    const actions = lies("../lib/actions.ts");
    assert.ok(actions.includes("appleHealthKurzbefehlAdresse(base, token)"), "readyUrl muss aus der Funktion kommen");
    assert.ok(actions.includes("appleHealthIngestUrl(base)"), "ingestUrl muss aus der Funktion kommen");
    assert.ok(!actions.includes("sleepHours=SCHLAF"), "die Platzhalter duerfen nicht mehr woertlich in actions.ts stehen");
  });

  await t.test("/verbindungen und /admin rechnen die Ansicht vom Server aus, ohne Token", () => {
    for (const p of ["../app/verbindungen/page.tsx", "../app/admin/page.tsx"]) {
      const s = lies(p);
      assert.ok(s.includes("appleHealthAdresseOhneToken(publicAppUrl())"), `${p}: Adresse ohne Token aus publicAppUrl()`);
    }
    assert.ok(lies("../app/verbindungen/page.tsx").includes("adresse={appleHealthAdresse}"), "die Karte bekommt die Adresse");
    assert.ok(lies("../app/admin/page.tsx").includes("appleHealthAdresse.ingestUrl"), "/admin zeigt den Endpunkt");
  });
});

test("die Ansicht rotiert nichts", () => {
  // Der schreibgeschuetzte Block liegt VOR dem Formular und ruft keine Aktion.
  // Geprueft am Quelltext: zwischen "Adresse anzeigen" und dem naechsten
  // <form darf weder formAction noch connectAppleHealthAction vorkommen.
  const s = lies("../components/AppleHealthConnect.tsx");
  const start = s.indexOf("Adresse anzeigen (ohne Token)");
  assert.ok(start > 0, "die schreibgeschuetzte Ansicht fehlt");
  const ende = s.indexOf("<form", start);
  assert.ok(ende > start, "nach der Ansicht muss das Formular kommen");
  const block = s.slice(start, ende);
  assert.ok(!block.includes("formAction"), "die Ansicht darf das rotierende Formular nicht ausloesen");
  assert.ok(!block.includes("connectAppleHealthAction"), "die Ansicht darf die Aktion nicht rufen");
  assert.ok(block.includes("adresse.ingestUrl") && block.includes("adresse.vorlage"), "sie zeigt Endpunkt und Vorlage");
  // Nur bei bestehender Verbindung — wer nichts eingerichtet hat, hat keine
  // Automation, die man pruefen koennte.
  assert.ok(s.includes("{connected && adresse && ("), "nur bei bestehender Verbindung");
});
