// Der Schraegstrich zwischen Basis-URL und Pfad.
//
// ANLASS: In lib/live/suunto.ts fehlte dem Pfad der fuehrende Schraegstrich
// ("v3/workouts" statt "/v3/workouts"). Die rohe Verkettung machte daraus
// `https://cloudapi.suunto.comv3/workouts` — einen Host, den es nicht gibt.
//
// DAS TUECKISCHE: `new URL()` wirft dabei NICHT. Der Hostname wird still ein
// anderer, der Abruf scheitert mit ENOTFOUND, und der Athlet las nur "suunto
// hat den Abruf abgelehnt". Das einzige Suunto-Werkzeug konnte damit per
// Konstruktion nie funktionieren — auch mit gueltigem Partner-Zugang, den
// niemand hat, weshalb es niemandem auffallen konnte.
//
// Geprueft wird deshalb ZWEIERLEI: dass apiUrl die Fehlerklasse unmoeglich
// macht, UND dass die alte rohe Verkettung sie tatsaechlich erzeugt haette —
// ein Waechter, der nie ausloest, ist von einem kaputten nicht zu
// unterscheiden.
import { test } from "node:test";
import assert from "node:assert/strict";
import { apiUrl } from "../lib/anbieterFetch.ts";

const HOSTS = {
  "https://cloudapi.suunto.com": "cloudapi.suunto.com",
  "https://www.polaraccesslink.com": "www.polaraccesslink.com",
  "https://api.ouraring.com": "api.ouraring.com",
  "https://api.prod.whoop.com": "api.prod.whoop.com",
};

test("apiUrl trifft den Host — mit und ohne fuehrenden Schraegstrich", () => {
  for (const [basis, host] of Object.entries(HOSTS)) {
    for (const pfad of ["v3/workouts?limit=10", "/v3/workouts?limit=10", "//v3/workouts"]) {
      assert.equal(new URL(apiUrl(basis, pfad)).host, host, `${basis} + ${pfad}`);
    }
  }
});

test("Gegenprobe: die alte rohe Verkettung erzeugt den falschen Host", () => {
  // Genau der Zustand vor dem Fix. Faellt das hier weg, prueft der Test oben
  // nichts mehr, was je kaputt war.
  const roh = `https://cloudapi.suunto.com${"v3/workouts?limit=10"}`;
  assert.equal(new URL(roh).host, "cloudapi.suunto.comv3");
  assert.notEqual(new URL(roh).host, "cloudapi.suunto.com");
});

test("Pfad und Abfrage bleiben unveraendert", () => {
  const u = new URL(apiUrl("https://api.ouraring.com", "/v2/usercollection/daily_readiness?start_date=2026-08-01"));
  assert.equal(u.pathname, "/v2/usercollection/daily_readiness");
  assert.equal(u.searchParams.get("start_date"), "2026-08-01");
});

test("ein Schraegstrich am Ende der Basis verdoppelt nichts", () => {
  assert.equal(apiUrl("https://api.ouraring.com/", "/v2/x"), "https://api.ouraring.com/v2/x");
  assert.equal(apiUrl("https://api.ouraring.com", "v2/x"), "https://api.ouraring.com/v2/x");
});

test("jeder Live-Werkzeug-Pfad ergibt den Host seines Anbieters", async () => {
  // Der eigentliche Regressionsschutz: die echten Pfade aus den Live-Modulen.
  const { readFileSync, readdirSync } = await import("node:fs");
  const dir = new URL("../lib/live/", import.meta.url);
  let geprueft = 0;
  for (const datei of readdirSync(dir).filter((d) => d.endsWith(".ts"))) {
    const quelle = readFileSync(new URL(datei, dir), "utf8");
    // Erstes Argument jedes *RawGet-Aufrufs, soweit es ein String-Literal ist.
    for (const m of quelle.matchAll(/RawGet<[^>]*>\(\s*(["`])([^"`$]+)\1/g)) {
      const pfad = m[2];
      assert.ok(
        pfad.startsWith("/"),
        `${datei}: Pfad "${pfad}" beginnt nicht mit "/" — das ergibt einen falschen Host.`,
      );
      geprueft++;
    }
  }
  // Vier seit dem 23.12.2026: die Pfade von Strava sind weggefallen (lib/stravaGrenze.ts).
  assert.ok(geprueft >= 4, `zu wenige Pfade gefunden (${geprueft}) — greift der Regex noch?`);
});
