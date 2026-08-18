// Phase 4: "hier ist bewusst frei" und "bis hierhin reicht der Plan nicht"
// sind zwei verschiedene Aussagen — und die zweite wurde als die erste
// ausgegeben.
//
// An Produktionsdaten belegt: drei Zeilen trugen woertlich "Kein Training —
// bewusst frei. Erholung ist Teil des Plans, kein Loch darin.", alle am ENDE
// des jeweiligen Plans. Eine davon lag ueber einem C-Wettkampf.
import { test } from "node:test";
import assert from "node:assert/strict";
import { RUHETAG_FUELLTEXT, istFuellRuhetag, normalisierePlan, zusammenhaengendGeplantBis } from "../lib/planNormalize.ts";

const MO = "2026-08-24"; // Montag
const tag = (d, extra = {}) => ({
  date: d,
  day: "",
  title: "Grundlage",
  detail: "Locker.",
  durationMin: 60,
  sessionTyp: "z1z2",
  slot: "ganztags",
  ...extra,
});

test("Ein Wettkampftag wird NIE als Ruhetag gefuellt", async (t) => {
  await t.test("der gemeldete Fall: Ruhetag ueber einem C-Wettkampf", () => {
    const { workouts, bericht } = normalisierePlan([tag(MO)], {
      von: MO,
      tage: 3,
      fuelleBisTag: 3,
      wettkampfTage: new Map([["2026-08-25", "FC Auenstein - FC Taegerig 1a"]]),
    });
    const spieltag = workouts.filter((w) => w.date === "2026-08-25");
    assert.equal(spieltag.length, 1);
    assert.equal(spieltag[0].sessionTyp, "fix");
    assert.match(spieltag[0].title, /FC Auenstein/);
    // Nicht null Minuten: der Tag zaehlt in der Wochensumme.
    assert.ok(spieltag[0].durationMin > 0);
    assert.deepEqual(bericht.wettkampfErgaenzt, ["2026-08-25"]);
    // Und garantiert KEIN Ruhetag.
    assert.equal(bericht.ruhetageErgaenzt.includes("2026-08-25"), false);
  });

  await t.test("ein mehrtaegiger Wettkampf belegt jeden Tag", () => {
    const { workouts } = normalisierePlan([tag(MO)], {
      von: MO,
      tage: 4,
      fuelleBisTag: 4,
      wettkampfTage: new Map([
        ["2026-08-25", "Etappenrennen"],
        ["2026-08-26", "Etappenrennen"],
      ]),
    });
    for (const d of ["2026-08-25", "2026-08-26"]) {
      assert.equal(workouts.find((w) => w.date === d)?.sessionTyp, "fix", d);
    }
  });

  await t.test("hat der Tag schon eine echte Einheit, wird nichts ueberschrieben", () => {
    const { workouts, bericht } = normalisierePlan([tag(MO), tag("2026-08-25", { title: "Intervalle" })], {
      von: MO,
      tage: 2,
      fuelleBisTag: 2,
      wettkampfTage: new Map([["2026-08-25", "Irgendein Rennen"]]),
    });
    assert.equal(workouts.filter((w) => w.date === "2026-08-25").length, 1);
    assert.equal(workouts.find((w) => w.date === "2026-08-25")?.title, "Intervalle");
    assert.deepEqual(bericht.wettkampfErgaenzt, []);
  });

  await t.test("ohne Wettkaempfe verhaelt sich alles wie vorher (Regression)", () => {
    const { bericht } = normalisierePlan([tag(MO)], { von: MO, tage: 3, fuelleBisTag: 3 });
    assert.deepEqual(bericht.ruhetageErgaenzt, ["2026-08-25", "2026-08-26"]);
    assert.deepEqual(bericht.wettkampfErgaenzt, []);
  });
});

test("Der Fuelltext behauptet nicht mehr, es sei Absicht", async (t) => {
  await t.test("kein 'kein Loch darin' mehr", () => {
    assert.doesNotMatch(RUHETAG_FUELLTEXT, /kein Loch darin|bewusst frei/);
  });

  await t.test("er sagt, was er ist, und was der Athlet tun kann", () => {
    assert.match(RUHETAG_FUELLTEXT, /nichts im Plan/);
    assert.match(RUHETAG_FUELLTEXT, /sag mir Bescheid/);
  });

  await t.test("der Marker erkennt alt UND neu", () => {
    assert.equal(istFuellRuhetag(RUHETAG_FUELLTEXT), true);
    // Bestandszeilen aus Produktion.
    assert.equal(istFuellRuhetag("Kein Training — bewusst frei. Erholung ist Teil des Plans, kein Loch darin."), true);
  });

  await t.test("ein gewollter Ruhetag wird NICHT als Fuellung erkannt", () => {
    // Echte Produktionstexte.
    for (const d of [
      "Ruhetag vor dem Auswärtsspiel morgen gegen FC Auenstein — Regeneration im Fokus.",
      "Wöchentlicher Ruhetag nach dem Feldtest vom 23.08. — vollständige Erholung.",
      "Fest vereinbarter Ruhetag (Donnerstag) - komplett frei, keine Ersatzeinheit.",
      null,
      undefined,
    ]) {
      assert.equal(istFuellRuhetag(d), false, String(d));
    }
  });
});

test("Geplant bis: luckenlos, nicht bis zur letzten Zeile", async (t) => {
  const HEUTE = "2026-08-18";

  await t.test("der gemeldete Fall: Einzeltermine zaehlen nicht als Plan", () => {
    // Zeilen bis 31.08., danach nur noch 02./09./16.09. — die letzte Zeile
    // haette "geplant bis 16.09." behauptet, waehrend elf Tage leer sind.
    const rows = [];
    for (let d = HEUTE; d <= "2026-08-31"; d = new Date(Date.parse(d + "T12:00:00Z") + 86400000).toISOString().slice(0, 10)) {
      rows.push({ date: d });
    }
    rows.push({ date: "2026-09-02" }, { date: "2026-09-09" }, { date: "2026-09-16" });
    assert.equal(zusammenhaengendGeplantBis(rows, HEUTE), "2026-08-31");
  });

  await t.test("eine Luecke gleich morgen beendet die Deckung heute", () => {
    assert.equal(zusammenhaengendGeplantBis([{ date: HEUTE }, { date: "2026-08-20" }], HEUTE), HEUTE);
  });

  await t.test("fehlt heute selbst, gibt es keine Deckung", () => {
    assert.equal(zusammenhaengendGeplantBis([{ date: "2026-08-20" }], HEUTE), null);
  });

  await t.test("mehrere Zeilen am selben Tag (AM/PM) stoeren nicht", () => {
    assert.equal(
      zusammenhaengendGeplantBis([{ date: HEUTE }, { date: HEUTE }, { date: "2026-08-19" }], HEUTE),
      "2026-08-19",
    );
  });

  await t.test("leerer Plan ergibt null", () => {
    assert.equal(zusammenhaengendGeplantBis([], HEUTE), null);
  });
});
