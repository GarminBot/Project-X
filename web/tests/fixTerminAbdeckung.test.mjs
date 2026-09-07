// Zwei Fassungen derselben Frage gaben verschiedene Antworten — und die
// Differenz landete auf der einzigen harten Fehlerstufe des Projekts.
//
// `passtZumFixen` (lib/planNormalize.ts) akzeptierte einen Sportart-Treffer im
// Titel; `passtZumHinweis` (lib/planSanity.ts) kannte nur den Hinweis-Kern und
// lieferte ohne `hinweis` immer false.
//
// Ein Skeletteintrag MIT Sportart, aber OHNE Hinweis fiel damit auseinander:
//   Normalisierung -> Tag ist abgedeckt, es wird nichts ergaenzt
//   Pruefung       -> Termin fehlt -> stufe "fehler" -> planUnvollstaendig
//
// "fehler" ist die einzige Stufe, die eine Generierung als nicht abgeschlossen
// gelten laesst. Der Plan war in Ordnung; kein Modellaufruf haette das
// aufloesen koennen.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { decktFixenTerminAb } from "../lib/skeleton.ts";
import { normalisierePlan } from "../lib/planNormalize.ts";
import { pruefePlan, planUnvollstaendig } from "../lib/planSanity.ts";

const lies = (p) => readFileSync(new URL(p, import.meta.url), "utf8");
const LEER = {
  tage: 0,
  einheiten: 0,
  minutenProWoche: 0,
  laengsteEinheitMin: 0,
  gruppen: [],
  hardware: { radPowermeter: false, laufLeistung: false },
};

/** Der Fall, der auseinanderfiel: Sportart gesetzt, Hinweis leer. */
const SKELETT_OHNE_HINWEIS = {
  eintraege: [{ tag: "Di", rolle: "fix", sport: "Fussball" }],
};

test("DER FALL, DER AUSEINANDERFIEL: Sportart ohne Hinweis", async (t) => {
  const eintrag = { tag: "Di", rolle: "fix", sport: "Fussball" };
  const tag = { title: "Fussballtraining", detail: "Vereinstraining am Abend.", sessionTyp: "z1z2" };

  await t.test("die gemeinsame Regel deckt ihn ab", () => {
    assert.equal(decktFixenTerminAb(tag, eintrag), true);
  });

  await t.test("die alte Pruefungs-Fassung tat es nicht", () => {
    // Nachgestellt: `if (!hinweis) return false`.
    const alt = (t2, hinweis) => {
      if (!hinweis) return false;
      const wort = hinweis.toLowerCase().split(/[\s,(]/)[0];
      return wort.length >= 4 && t2.title.toLowerCase().includes(wort);
    };
    assert.equal(alt(tag, eintrag.hinweis), false, "genau hier entstand der unechte Fehler");
  });

  await t.test("beide Seiten sind jetzt einig — kein 'fehler' mehr", () => {
    const plan = [
      { date: "2026-08-25", day: "Di", title: "Fussballtraining", detail: "Vereinstraining am Abend.", sessionTyp: "z1z2", durationMin: 90 },
    ];
    const befunde = pruefePlan(plan, LEER, { skelett: SKELETT_OHNE_HINWEIS });
    assert.equal(befunde.filter((b) => b.art === "struktur").length, 0, JSON.stringify(befunde));
    assert.equal(planUnvollstaendig(befunde), false);
  });

  await t.test("und die Normalisierung ergaenzt weiterhin nichts", () => {
    // Waeren sie uneinig, haette eine Seite den Termin ergaenzt und die andere
    // ihn als fehlend gemeldet — je nachdem, welche Seite man fragt.
    const { bericht } = normalisierePlan(
      [{ date: "2026-08-25", day: "Di", title: "Fussballtraining", detail: "Vereinstraining.", watchEligible: false, sessionTyp: "z1z2" }],
      { von: "2026-08-25", tage: 1, skelett: SKELETT_OHNE_HINWEIS },
    );
    assert.deepEqual(bericht.fixErgaenzt, []);
  });
});

test("fehlt der Termin wirklich, meldet die Pruefung ihn weiterhin", () => {
  // Der urspruengliche Zweck: der real gemeldete Fall, dass ein vereinbarter
  // Termin nach einer Woche kommentarlos wegfiel.
  const plan = [
    { date: "2026-08-25", day: "Di", title: "Lockerer Dauerlauf", detail: "60 Min locker.", sessionTyp: "z1z2", durationMin: 60 },
  ];
  const befunde = pruefePlan(plan, LEER, { skelett: SKELETT_OHNE_HINWEIS });
  const s = befunde.filter((b) => b.art === "struktur");
  assert.equal(s.length, 1);
  assert.equal(s[0].stufe, "fehler");
  assert.equal(planUnvollstaendig(befunde), true);
});

test("die uebrigen Wege der Abdeckung gelten unveraendert", async (t) => {
  const mitHinweis = { tag: "Di", rolle: "fix", hinweis: "Fussballtraining 19:30" };

  await t.test("sessionTyp fix", () => {
    assert.equal(decktFixenTerminAb({ title: "Irgendwas", sessionTyp: "fix" }, mitHinweis), true);
  });

  await t.test("ein Wettkampf ERSETZT den Vereinstermin", () => {
    // An einem Spieltag findet kein Training statt.
    assert.equal(decktFixenTerminAb({ title: "Rennen", sessionTyp: "wettkampf" }, mitHinweis), true);
  });

  await t.test("der Hinweis-Kern im Titel", () => {
    assert.equal(decktFixenTerminAb({ title: "Fussballtraining", sessionTyp: "z1z2" }, mitHinweis), true);
  });

  await t.test("aber NICHT im Fliesstext", () => {
    // "Lockere Einheit — 30 Min, morgen ist Fussballtraining" haette den
    // fixen Termin sonst faelschlich als abgedeckt gemeldet.
    assert.equal(
      decktFixenTerminAb({ title: "Lockere Einheit", detail: "30 Min, morgen ist Fussballtraining", sessionTyp: "z1z2" }, mitHinweis),
      false,
    );
  });

  await t.test("ein zu kurzer Kern zaehlt nicht", () => {
    // Sonst traefe "Rad" in "Radikal locker".
    assert.equal(decktFixenTerminAb({ title: "Radikal locker", sessionTyp: "z1z2" }, { tag: "Di", rolle: "fix", hinweis: "Rad" }), false);
  });

  await t.test("und ein leerer Eintrag deckt gar nichts ab", () => {
    assert.equal(decktFixenTerminAb({ title: "Lockerer Lauf", sessionTyp: "z1z2" }, { tag: "Di", rolle: "fix" }), false);
  });
});

test("es gibt nur noch EINE Fassung dieser Regel", async (t) => {
  await t.test("keine eigene Kopie mehr in planSanity oder planNormalize", () => {
    for (const p of ["../lib/planSanity.ts", "../lib/planNormalize.ts"]) {
      const s = lies(p);
      assert.doesNotMatch(s, /^function passtZum/m, `${p}: eigene Fassung wieder da`);
      assert.match(s, /decktFixenTerminAb/, `${p}: benutzt die gemeinsame Regel nicht`);
    }
  });

  await t.test("beide holen sie aus lib/skeleton.ts", () => {
    for (const p of ["../lib/planSanity.ts", "../lib/planNormalize.ts"]) {
      // Nicht die exakte Importzeile: planNormalize holt seit Regel 3 auch
      // rolleZuSessionTyp und skelettFuerTag aus derselben Datei. Gemeint ist
      // "die Regel kommt aus lib/skeleton.ts", nicht "und sonst nichts".
      assert.match(lies(p), /import \{[^}]*\bdecktFixenTerminAb\b[^}]*\} from "\.\/skeleton"/, p);
    }
  });
});

test("gepinnte Zeilen bringen Dauer und Sportart mit", async (t) => {
  const s = lies("../lib/plan.ts");

  await t.test("beide Felder werden gesetzt", () => {
    // Sie fehlten, obwohl getPinnedWorkouts sie liefert. Folgenlos nur, weil
    // gepinnte Zeilen nachher ausschliesslich die Struktur-Korrektur bekommen
    // — jede Rechnung an dieser Stelle saehe sonst einen anderen Plan als den,
    // der gleich in der Datenbank steht.
    const i = s.indexOf("...gepinnt.map((g) => ({");
    assert.ok(i > 0, "der Pin-Block ist weg");
    const block = s.slice(i, i + 1600);
    assert.match(block, /durationMin: g\.durationMin/);
    assert.match(block, /watchSport: g\.watchPlan\?\.sport/);
  });

  await t.test("und die Wochensumme rechnet damit anders", () => {
    // Der gemessene Unterschied: 365 statt 485 Minuten, 25 % zu wenig.
    const ohne = { date: "2026-08-27", day: "Do", title: "Social Ride", detail: "Gruppe.", watchEligible: false, sessionTyp: "z1z2" };
    const mit = { ...ohne, durationMin: 180 };
    const summe = (tage) =>
      normalisierePlan(tage, { von: "2026-08-24", tage: 7 }).workouts.reduce((n, w) => n + (w.durationMin ?? 0), 0);
    assert.ok(summe([mit]) - summe([ohne]) === 180, "die Dauer kommt jetzt an");
  });
});
