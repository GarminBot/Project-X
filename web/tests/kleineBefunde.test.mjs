// Vier kleinere Befunde aus dem Rueckstands-Abgleich, je eine Ursache.
//
// F-04  Das Plan-Antwortschema fuehrte watchSport und slot als OPTIONAL.
//       Unter `strict: true` (lib/llm/strukturiert.ts) gibt es kein optionales
//       Feld: OpenAIs Regel verlangt bei additionalProperties:false JEDE
//       Eigenschaft in required. lib/planRoll.ts hat das laengst geloest, das
//       Plan-Schema nicht — je nach Anbieter ein 400 oder ein still
//       verworfenes Feld, und allow_fallbacks leitet im Zweifel genau dorthin.
//
// B-24  Beim Trennen von Garmin blieben die AUS GARMIN uebernommenen
//       Schwellenwerte stehen. Aktivitaeten und Gesundheitsdaten waren weg,
//       aber die Trainingszonen liefen auf einer Schwelle weiter, die niemand
//       mehr aktualisiert und die der Athlet nie eingetragen hat.
//
// B-41  Der Streckenblock hing am Taper-Anker statt am Wettkampf, der ein
//       Profil HAT. Liegt ein C-Rennen ohne GPX naeher, verschwand der ganze
//       Block — samt Pacing und Verpflegung fuer den A-Wettkampf dahinter.
//
// B-44  Ein aufgebrauchter Makro-Ausblick lieferte genau eine Kachel: die
//       aktuelle Phase, ohne Ausblick. Das sieht aus wie "danach kommt
//       nichts", ist aber nur "der Ausblick ist alt".
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

test("F-04: das Plan-Schema ist strict-tauglich", async (t) => {
  const { PLAN_SCHEMA } = await import("../lib/phasePlan.ts");
  const tag = PLAN_SCHEMA.properties.workouts.items;

  await t.test("jede Eigenschaft steht in required", () => {
    // Genau das verlangt strict: true. Faellt eine kuenftig heraus, faellt es
    // hier auf statt an einem 400 bei einem Anbieter, den niemand testet.
    for (const feld of Object.keys(tag.properties)) {
      assert.ok(tag.required.includes(feld), `${feld} fehlt in required`);
    }
  });

  await t.test("watchSport ist nullable, damit 'keine Uhr-Sportart' ausdrueckbar bleibt", () => {
    assert.deepEqual([...tag.properties.watchSport.type], ["string", "null"]);
    assert.ok(tag.properties.watchSport.enum.includes(null));
  });

  await t.test("slot ebenso — null heisst 'kein Doppeltag'", () => {
    assert.deepEqual([...tag.properties.slot.type], ["string", "null"]);
    assert.ok(tag.properties.slot.enum.includes(null));
    assert.ok(tag.properties.slot.enum.includes("am"));
    assert.ok(tag.properties.slot.enum.includes("pm"));
  });

  await t.test("und der Rolltag hatte es schon richtig", () => {
    // Regression: die Vorlage darf nicht mitwandern.
    const roll = readFileSync(new URL("../lib/planRoll.ts", import.meta.url), "utf8");
    assert.match(roll, /watchSport: \{ type: \["string", "null"\]/);
  });

  await t.test("das Werkzeug-Schema bleibt unangetastet", () => {
    // WATCH_SPORT_SCHEMA speist auch lib/planEditTool.ts — ein WERKZEUG, und
    // dort gilt strict nicht. Die nullable Fassung ist bewusst eine zweite
    // Konstante statt einer Aenderung an der ersten.
    const edit = readFileSync(new URL("../lib/planEditTool.ts", import.meta.url), "utf8");
    assert.match(edit, /watchSport: WATCH_SPORT_SCHEMA,/);
    assert.equal(/WATCH_SPORT_SCHEMA_NULLABLE/.test(edit), false);
  });

  await t.test("alle Leser vertragen slot === null", () => {
    // Vorher kam dort undefined. Die Leser pruefen auf Wahrheitswert bzw.
    // nutzen ?? — beides deckt null ab, aber es soll belegt sein.
    const norm = readFileSync(new URL("../lib/planNormalize.ts", import.meta.url), "utf8");
    assert.match(norm, /!w\.slot \|\| w\.slot === "ganztags"/);
    const plan = readFileSync(new URL("../lib/plan.ts", import.meta.url), "utf8");
    assert.match(plan, /w\.slot \?\? "ganztags"/);
  });
});

test("B-24: das Trennen raeumt die uebernommenen Schwellen ab", async (t) => {
  const s = readFileSync(new URL("../lib/verbindungTrennen.ts", import.meta.url), "utf8");

  await t.test("nur im Garmin-Zweig", () => {
    const i = s.indexOf('if (provider === "garmin")');
    assert.ok(i > 0);
    assert.match(s.slice(i, i + 2000), /entferneGarminSchwellen\(userId\)/);
  });

  await t.test("entfernt wird nur, was in __garmin steht UND unveraendert ist", () => {
    // Hat der Athlet einen uebernommenen Wert inzwischen ueberschrieben, ist
    // es seiner — ein pauschales Loeschen waere Datenverlust.
    const i = s.indexOf("async function entferneGarminSchwellen");
    const rumpf = s.slice(i, i + 1400);
    assert.match(rumpf, /settings\?\.__garmin/);
    assert.match(rumpf, /if \(neu\[feld\] === wert\) delete neu\[feld\];/);
    assert.match(rumpf, /delete neu\.__garmin;/);
  });

  await t.test("und ein Fehler dabei verhindert das Trennen nicht", () => {
    // Der Athlet hat "Trennen" gedrueckt — das muss in jedem Fall wirken.
    const i = s.indexOf("async function entferneGarminSchwellen");
    assert.match(s.slice(i, i + 1400), /catch \(err\)/);
  });

  await t.test("die Notiz, auf die sich das stuetzt, wird noch geschrieben", () => {
    const gm = readFileSync(new URL("../lib/garminMetrics.ts", import.meta.url), "utf8");
    assert.match(gm, /aktuell\.__garmin as Record<string, number>/);
  });
});

test("B-41: der Streckenblock hat einen eigenen Anker", async (t) => {
  const s = readFileSync(new URL("../lib/coach.ts", import.meta.url), "utf8");

  await t.test("er sucht den naechsten Termin MIT Strecke", () => {
    assert.match(s, /const streckenRennen = naechsterWettkampf\?\.course/);
    assert.match(s, /races\.filter\(\(r\) => r\.course && r\.date >= today\)/);
  });

  await t.test("mit eigener Tageszahl", () => {
    // tageBisWettkampf hat einen ZWEITEN Verbraucher (die Ernaehrungsregeln,
    // zusammen mit naechsterWettkampf). Sie umzuhaengen wuerde dort eine Zahl
    // unter das falsche Etikett schreiben.
    assert.match(s, /const tageBisStrecke = streckenRennen/);
    const i = s.indexOf("naechsterWettkampf:\n      naechsterWettkampf && tageBisWettkampf != null");
    assert.ok(i > 0, "der zweite Verbraucher wurde mitveraendert");
  });

  await t.test("und der Block liest nur noch den eigenen Anker", () => {
    const i = s.indexOf("const streckenBlock = (() => {");
    const j = s.indexOf("})();", i);
    const block = s.slice(i, j);
    assert.equal(/naechsterWettkampf/.test(block), false, `alter Anker im Block: ${block.slice(0, 200)}`);
    assert.match(block, /streckenRennen/);
  });
});

test("B-44: ein aufgebrauchter Ausblick faellt auf den Rhythmus zurueck", async (t) => {
  const { getExtendedPlan } = await import("../lib/plan.ts");
  assert.ok(typeof getExtendedPlan === "function");

  const s = readFileSync(new URL("../lib/plan.ts", import.meta.url), "utf8");
  const i = s.indexOf("function buildMacroOutlook");
  // Bis zum Ende der Funktion, nicht ein fester Zeichenausschnitt: ein
  // ergaenzter Kommentar hat den geprueften Code sonst aus dem Fenster
  // geschoben, und der Test schlug fehl, ohne dass sich Verhalten geaendert
  // haette.
  const ende = s.indexOf("\n}", s.indexOf("[0, 1, 2, 3].map", i));
  const rumpf = s.slice(i, ende);

  await t.test("die Einzelkachel wird nicht mehr zurueckgegeben", () => {
    assert.match(rumpf, /if \(upcoming\.length > 0\) \{/);
  });

  await t.test("stattdessen greift der deterministische Zweig darunter", () => {
    // Er ist auf /plan ehrlich als Standard-Rhythmus gekennzeichnet und
    // zeigt wieder vier Wochen.
    const nachDemIf = rumpf.slice(rumpf.indexOf("if (upcoming.length > 0)"));
    assert.match(nachDemIf, /derivedMesocycleWeek\(profile\.memberSince, today\)/);
    assert.match(nachDemIf, /\[0, 1, 2, 3\]\.map/);
  });

  await t.test("ein noch gueltiger Ausblick wird weiterhin bevorzugt", () => {
    // Regression: der Rueckfall darf nur greifen, wenn wirklich nichts mehr
    // uebrig ist.
    assert.match(rumpf, /weekOffset: 0, label: currentPhase\.label/);
  });
});
