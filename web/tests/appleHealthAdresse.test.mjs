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
    // Seit dem 08.09.2026 gibt es auf /verbindungen nur noch die Sync-App —
    // die Kurzbefehl-Adresse hat in actions.ts keinen Leser mehr.
    assert.ok(!actions.includes("appleHealthKurzbefehlAdresse"), "die Kurzbefehl-Adresse ist wieder in actions.ts");
    assert.ok(actions.includes("appleHealthIngestUrl(base)"), "ingestUrl muss aus der Funktion kommen");
    assert.ok(!actions.includes("sleepHours=SCHLAF"), "die Platzhalter duerfen nicht mehr woertlich in actions.ts stehen");
  });

  await t.test("/admin rechnet die Ansicht vom Server aus, ohne Token — /verbindungen braucht sie nicht mehr", () => {
    const admin = lies("../app/admin/technik/page.tsx");
    assert.ok(admin.includes("appleHealthAdresseOhneToken(publicAppUrl())"), "/admin: Adresse ohne Token aus publicAppUrl()");
    assert.ok(admin.includes("appleHealthAdresse.ingestUrl"), "/admin zeigt den Endpunkt");
    // Auf /verbindungen gibt es seit dem 08.09.2026 nur noch die Sync-App, und
    // die kennt die Adresse aus ihrem Kopplungslink.
    assert.ok(!lies("../app/verbindungen/page.tsx").includes("appleHealthAdresseOhneToken"), "/verbindungen zeigt die Adresse wieder");
  });
});

test("die Apple-Karte kennt nur noch die Sync-App", () => {
  // Kurzbefehl, Export-App und die Adress-Ansicht sind am 08.09.2026 aus der
  // Karte verschwunden ("nimm alle Wege raus, und lass nur diesen drin mit
  // unserer eigenen App"). Kommt einer zurueck, wird das hier rot.
  const s = lies("../components/AppleHealthConnect.tsx");
  for (const alt of ["Kurzbefehl hinzufügen", "Health Auto Export", "Export-App", "Adresse anzeigen", "shortcutEinrichtenLink", "haeDeepLink"]) {
    assert.ok(!s.includes(alt), `Apple-Karte enthaelt wieder: ${alt}`);
  }
  assert.ok(s.includes("connectAppleHealthAction") && s.includes("result.pairLink") && s.includes("result.qrSvg"), "die Sync-App-Kopplung fehlt");
});
