// R-61 (16.5.2): Ankereinheiten, Streichreihenfolge, Readiness-Kurzregel und
// die dichteabhaengige Verfeinerung zu R-06.
import { test } from "node:test";
import assert from "node:assert/strict";
import { mergeSkelett, normalisiereSkelett, renderSkelett, readinessKurzregel, MAX_ANKER } from "../lib/skeleton.ts";
import { pruefePlan } from "../lib/planSanity.ts";
import { planRefreshNeed, HOHE_DICHTE_EINHEITEN } from "../lib/plan.ts";

const roh = (eintraege, extra = {}) => ({ eintraege, gesetztAm: "2026-09-01T00:00:00Z", quelle: "chat", ...extra });

test("Anker: nur Trainings-Rollen, hoechstens zwei, in Wochentag-Reihenfolge", () => {
  const s = normalisiereSkelett(
    roh([
      { tag: "Mo", rolle: "fix", hinweis: "Verein", anker: true },
      { tag: "Di", rolle: "schluessel", anker: true },
      { tag: "Mi", rolle: "ruhe", anker: true },
      { tag: "Do", rolle: "grundlage", anker: true },
      { tag: "Sa", rolle: "athletik", anker: true },
    ]),
  );
  const anker = s.eintraege.filter((e) => e.anker).map((e) => e.tag);
  assert.deepEqual(anker, ["Di", "Do"]);
  assert.equal(MAX_ANKER, 2);
  // "anker: false" wird nicht gespeichert.
  const ohne = normalisiereSkelett(roh([{ tag: "Di", rolle: "schluessel", anker: false }]));
  assert.equal(ohne.eintraege[0].anker, undefined);
});

test("Streichreihenfolge: nur Skelett-Tage, nie Anker, Fix oder Ruhe, ohne Doppel", () => {
  const s = normalisiereSkelett(
    roh(
      [
        { tag: "Mo", rolle: "schluessel", anker: true },
        { tag: "Di", rolle: "grundlage" },
        { tag: "Mi", rolle: "fix", hinweis: "Verein" },
        { tag: "Fr", slot: "am", rolle: "grundlage" },
        { tag: "Fr", slot: "pm", rolle: "athletik" },
        { tag: "So", rolle: "ruhe" },
      ],
      {
        streichreihenfolge: [
          { tag: "Fr", slot: "pm" },
          { tag: "Mo" }, // Anker -> faellt weg
          { tag: "Mi" }, // fix -> faellt weg
          { tag: "So" }, // ruhe -> faellt weg
          { tag: "Sa" }, // nicht im Skelett -> faellt weg
          { tag: "Di" },
          { tag: "Fr", slot: "pm" }, // doppelt
        ],
      },
    ),
  );
  assert.deepEqual(s.streichreihenfolge, [{ tag: "Fr", slot: "pm" }, { tag: "Di" }]);
});

test("merge: Anker ueberlebt eine Neubenennung, Reihenfolge wird ERSETZT, Aufheben wirkt", () => {
  const alt = normalisiereSkelett(
    roh([{ tag: "Di", rolle: "schluessel", anker: true }, { tag: "Do", rolle: "grundlage" }, { tag: "Sa", rolle: "grundlage" }], {
      streichreihenfolge: [{ tag: "Do" }],
    }),
  );
  // Der Dienstag wird nur neu benannt (Hinweis) — der Anker bleibt.
  const a = mergeSkelett(alt, [{ tag: "Di", rolle: "schluessel", hinweis: "Intervalle" }]);
  assert.equal(a.eintraege.find((e) => e.tag === "Di").anker, true);
  assert.deepEqual(a.streichreihenfolge, [{ tag: "Do" }]);
  // Neue Reihenfolge ersetzt die alte vollstaendig.
  const b = mergeSkelett(alt, [], [], { streichreihenfolge: [{ tag: "Sa" }] });
  assert.deepEqual(b.streichreihenfolge, [{ tag: "Sa" }]);
  // Aufheben.
  const c = mergeSkelett(alt, [], [], { streichreihenfolgeAufheben: true });
  assert.equal(c.streichreihenfolge, undefined);
  const d = mergeSkelett(alt, [], [], { ankerAufheben: [{ tag: "Di" }] });
  assert.equal(d.eintraege.find((e) => e.tag === "Di").anker, undefined);
  // Ein Tag, der Anker wird, faellt aus der Reihenfolge.
  const e = mergeSkelett(alt, [{ tag: "Do", rolle: "grundlage", anker: true }]);
  assert.equal(e.streichreihenfolge, undefined);
});

test("render: Anker, Reihenfolge und Kurzregel im Athleten-Wortlaut", () => {
  const s = normalisiereSkelett(
    roh([{ tag: "Di", rolle: "schluessel", anker: true }, { tag: "Fr", slot: "am", rolle: "grundlage" }, { tag: "Fr", slot: "pm", rolle: "athletik" }], {
      streichreihenfolge: [{ tag: "Fr", slot: "pm" }, { tag: "Fr", slot: "am" }],
    }),
  );
  const text = renderSkelett(s);
  assert.match(text, /Di\|-\|schluessel\|\|\|ANKER/);
  assert.match(text, /Ankereinheiten \(R-61.*Di\./);
  assert.match(text, /Streichreihenfolge.*zuerst Fr pm, dann Fr am\./);
  assert.match(text, /Readiness-Kurzregel.*Fr pm, Fr am fallen, die Ankereinheiten \(Di\) bleiben/);
  assert.match(text, /Knie, Achillessehne oder unterem Ruecken/);
  // Ohne Skelett: die allgemeine Fassung, kein Absturz.
  assert.match(readinessKurzregel(null), /vorab definierten Streich-Einheiten fallen, die Ankereinheiten bleiben/);
});

const OHNE_HISTORIE = { tage: 0, einheiten: 0, minutenProWoche: 0, laengsteEinheitMin: 0, gruppen: [], hardware: { radPowermeter: false, laufLeistung: false } };
// Mo 17.08.2026 bis So 23.08.2026.
const woche = (di) => [
  { date: "2026-08-17", title: "Grundlage", detail: "", durationMin: 60, sessionTyp: "z1z2" },
  { date: "2026-08-18", ...di },
  { date: "2026-08-19", title: "Grundlage", detail: "", durationMin: 60, sessionTyp: "z1z2" },
  { date: "2026-08-20", title: "Kraft", detail: "", durationMin: 45, sessionTyp: "kraft" },
  { date: "2026-08-21", title: "Grundlage", detail: "", durationMin: 60, sessionTyp: "z1z2" },
  { date: "2026-08-22", title: "Longrun", detail: "", durationMin: 90, sessionTyp: "z1z2" },
  { date: "2026-08-23", title: "Ruhetag", detail: "", durationMin: 0, sessionTyp: "ruhe" },
];
const struktur = (plan, skelett) => pruefePlan(plan, OHNE_HISTORIE, { skelett }).filter((b) => b.art === "struktur");

test("Sanity: ein gestrichener Anker ist ein FEHLER — ausser der Athlet hat den Tag selbst geleert", () => {
  const s = normalisiereSkelett(roh([{ tag: "Di", rolle: "schluessel", anker: true }]));
  const ok = struktur(woche({ title: "Intervalle", detail: "", durationMin: 75, sessionTyp: "hit" }), s);
  assert.equal(ok.length, 0);

  const weg = struktur(woche({ title: "Ruhetag", detail: "", durationMin: 0, sessionTyp: "ruhe" }), s);
  assert.equal(weg.length, 1);
  assert.equal(weg[0].stufe, "fehler");
  assert.match(weg[0].text, /Ankereinheit \(Di, 2026-08-18\)/);

  const fehlt = struktur(woche({ title: "Intervalle", detail: "", durationMin: 75, sessionTyp: "hit" }).filter((t) => t.date !== "2026-08-18"), s);
  assert.equal(fehlt.length, 1);
  assert.equal(fehlt[0].stufe, "fehler");

  // Vom Athleten geleert (pinned): seine Entscheidung, kein Befund.
  const gepinnt = struktur(woche({ title: "Ruhetag", detail: "", durationMin: 0, sessionTyp: "ruhe", pinned: true }), s);
  assert.equal(gepinnt.length, 0);
});

test("Sanity: Skelett ohne Anker ist ein Hinweis — es sei denn, der Plan markiert selbst eine Ankereinheit", () => {
  const s = normalisiereSkelett(roh([{ tag: "Do", rolle: "athletik" }]));
  const ohne = struktur(woche({ title: "Intervalle", detail: "", durationMin: 75, sessionTyp: "hit" }), s);
  assert.equal(ohne.length, 1);
  assert.equal(ohne[0].stufe, "hinweis");
  assert.match(ohne[0].text, /R-61/);
  const mit = struktur(woche({ title: "Intervalle", detail: "Ankereinheit der Woche: 6x800m", durationMin: 75, sessionTyp: "hit" }), s);
  assert.equal(mit.length, 0);
  // Ohne Skelett laeuft die Struktur-Pruefung gar nicht (Regression).
  assert.equal(struktur(woche({ title: "Intervalle", detail: "", durationMin: 75, sessionTyp: "hit" }), null).length, 0);
});

test("R-06 dichteabhaengig: ab 8 Einheiten pro Woche wird ein Ausfall uebersprungen, nicht umverteilt", () => {
  const today = "2026-09-14";
  const vorgestern = new Date("2026-09-12T06:00:00Z");
  const profile = { coachIntroCompleted: true, planLastRegeneratedAt: vorgestern, planLastAttemptAt: vorgestern, trainingSkeleton: null, settingsChangedAt: null };
  const adherence = [{ date: "2026-09-13", day: "So", planned: "Longrun", outcome: "ausgefallen", actual: null }];
  const normal = planRefreshNeed(profile, "2026-09-26", today, "ok", adherence, [], false, [{ date: "2026-09-12" }], 5);
  assert.equal(normal.needed, true);
  assert.match(normal.reason, /ausgefallen/);
  const dicht = planRefreshNeed(profile, "2026-09-26", today, "ok", adherence, [], false, [{ date: "2026-09-12" }], HOHE_DICHTE_EINHEITEN);
  assert.doesNotMatch(dicht.reason ?? "", /ausgefallen/);
  // Ohne Angabe: bisheriges Verhalten.
  assert.match(planRefreshNeed(profile, "2026-09-26", today, "ok", adherence, [], false, [{ date: "2026-09-12" }]).reason, /ausgefallen/);
});
