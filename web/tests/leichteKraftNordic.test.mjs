// Die leichte Krafteinheit an Stelle einer schweren (lib/wochenvertragNetz.ts leichteKraftStatt)
// behaelt die Nordic Hamstring Curls — den Verletzungsschutz der Sprint- und Pivot-Sportarten, keine
// schwere Beinkraft — ausser am Tag vor einer harten Einheit (Entscheid 16.11.2026).
import { test } from "node:test";
import assert from "node:assert/strict";

const { leichteKraftStatt, LEICHTE_KRAFT_TITEL } = await import("../lib/wochenvertragNetz.ts");
const { istSchwereBeinkraft } = await import("../lib/kraftAbstand.ts");

const schwer = {
  date: "2026-11-18",
  title: "Kraft (Maximalkraft)",
  detail: "Kniebeuge 4x5 @ 82 %, Nordic Hamstring Curls 3x5, Rumpf.",
  sessionTyp: "kraft",
  durationMin: 50,
};

test("die Nordics bleiben in der leichten Fassung — am Folgetag und bei zu vielen schweren Tagen", () => {
  for (const art of ["folgetag", "zuOft"]) {
    const l = leichteKraftStatt(schwer, { art });
    assert.equal(l.title, LEICHTE_KRAFT_TITEL);
    assert.match(l.detail, /Dazu die Nordic Hamstring Curls wie geplant\.$/, art);
    assert.equal(istSchwereBeinkraft(l), false, `${art}: die leichte Fassung ist keine schwere Beinkraft`);
  }
});

test("am Tag vor einer harten Einheit fallen sie weg — und ohne Nordics im Original kommen keine dazu", () => {
  assert.doesNotMatch(leichteKraftStatt(schwer, { art: "vorReiz" }).detail, /Nordic/);
  assert.doesNotMatch(leichteKraftStatt({ ...schwer, detail: "Kniebeuge 4x5 @ 82 %, Rumpf." }, { art: "folgetag" }).detail, /Nordic/);
});
