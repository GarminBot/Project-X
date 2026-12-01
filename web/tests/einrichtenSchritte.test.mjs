// Die Einrichtung in Schritten — Phase 2: die Schritte 1 bis 7.
//
// Geprueft werden die REINEN Teile (Optionen, Level-Satz, Raster ins
// Skelett, Wettkampf-Eingabe, Vorbelegung aus der Historie), die Zusage der
// Charakter-Beispiele (dieselbe Entscheidung in drei Tonlagen, keine
// Trainingsregel darin) und gegen die lokale Datenbank der Koerperdaten-Weg,
// den Schritt 2 und der aeltere JSON-Endpunkt teilen.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { randomUUID } from "node:crypto";

// Die Verbindung VOR dem ersten Import, der lib/repo.ts zieht: db/index.ts
// legt den Pool beim Laden an, und ohne DATABASE_URL waere das ein Pool mit
// SSL gegen localhost — die dokumentierte Falle aus der Uhr-RPE-Runde.
const ENV = readFileSync(new URL("../.env.local", import.meta.url), "utf8");
for (const zeile of ENV.split(String.fromCharCode(10))) {
  if (zeile.startsWith("DATABASE_URL=")) {
    process.env.DATABASE_URL = zeile.slice("DATABASE_URL=".length).trim().replace(/^"|"$/g, "");
  }
}
if (!(process.env.DATABASE_URL ?? "").match(/@(localhost|127\.0\.0\.1)/)) {
  throw new Error("Dieser Test legt ein Konto an — nur gegen eine lokale Datenbank.");
}

const {
  TAGE,
  distanzOptionenFuer,
  levelSatz,
  pruefeWettkampfEingabe,
  rasterAusSkelett,
  schrittErledigt,
  skelettPatchAusRaster,
  sportVorschlag,
  stundenOptionFuer,
  STUNDEN_OPTIONEN,
  ERFAHRUNG_JAHRE,
} = await import("../lib/einrichten.ts");
const { BEISPIEL_LAGEN, COACH_STIL_ANZEIGE } = await import("../lib/coachStil.ts");
const { schlageLevelVor } = await import("../lib/levelRule.ts");
const { mergeSkelett } = await import("../lib/skeleton.ts");
const { pruefeKoerperEingabe } = await import("../lib/koerperdaten.ts");

test("Optionen und Vorbelegung", async (t) => {
  await t.test("die Wochentage des Rasters sind die des Schemas", async () => {
    const { WOCHENTAGE } = await import("../db/schema.ts");
    assert.deepEqual([...TAGE], [...WOCHENTAGE]);
  });

  await t.test("Distanzfrage nur, wo es eine Distanz gibt", () => {
    assert.ok(distanzOptionenFuer("laufsport").some((o) => o.km === 21), "Halbmarathon fehlt beim Laufen");
    assert.ok(distanzOptionenFuer("radsport").some((o) => o.km === 100), "100 km fehlen beim Rad");
    assert.deepEqual(distanzOptionenFuer("mx"), [], "Motocross hat keine Distanzfrage");
    assert.deepEqual(distanzOptionenFuer(null), []);
  });

  await t.test("Wochenstunden: gespeicherter Wert findet seine Option, 0 heisst Coach bestimmt", () => {
    assert.equal(stundenOptionFuer(null), null, "nie gefragt");
    assert.equal(stundenOptionFuer(0), "0");
    assert.equal(stundenOptionFuer(6), "6.5");
    assert.equal(stundenOptionFuer(13), "14");
    assert.equal(stundenOptionFuer(4), "4");
    for (const o of STUNDEN_OPTIONEN) assert.ok(Number.isFinite(Number(o.id)), `${o.id} ist keine Zahl`);
  });

  await t.test("die Sport-Vorbelegung braucht mindestens drei Einheiten und nennt den Anteil", () => {
    assert.equal(sportVorschlag([]), null);
    assert.equal(sportVorschlag(["run", "run", "other"]), null, "zwei Laeufe reichen nicht");
    const v = sportVorschlag(["run", "run", "run", "ride", "other"]);
    assert.deepEqual(v, { sport: "laufsport", anteil: 60, anzahl: 3 });
    assert.equal(sportVorschlag(["ride", "ride", "ride", "ride"])?.sport, "radsport");
  });

  await t.test("erledigt heisst: der gespeicherte Stand ist mindestens dieser Schritt", () => {
    assert.equal(schrittErledigt(null, "sport"), false);
    assert.equal(schrittErledigt("koerper", "sport"), false);
    assert.equal(schrittErledigt("sport", "sport"), true);
    assert.equal(schrittErledigt("coach", "sport"), true);
  });
});

test("Level: gerechnet, mit einem Satz in der Sprache der App", async (t) => {
  await t.test("zehn Jahre Fussball und 20 km sicher ist Amateur — der Fall, der im Chat schiefging", () => {
    const e = { jahre: 12, longestKm: 21, einheitenProWoche: 3.5 };
    const v = schlageLevelVor(e);
    assert.equal(v.level, "amateur");
    const satz = levelSatz(v.level, e);
    assert.ok(satz.startsWith("Wir führen dich als Amateur"), satz);
    assert.ok(satz.includes("über 10 Jahre") && satz.includes("21 km"), satz);
    assert.ok(!satz.includes("fuehre") && !satz.includes("regelmaessig"), "transliterierte Umlaute im Anzeige-Satz");
  });

  await t.test("Einsteiger braucht einen Beleg, und der steht im Satz", () => {
    const e = { jahre: 0, longestKm: 3, einheitenProWoche: 1 };
    const v = schlageLevelVor(e);
    assert.equal(v.level, "einsteiger");
    const satz = levelSatz(v.level, e);
    assert.ok(satz.includes("weniger als einem Jahr"), satz);
    // Seit dem 16.11.2026 in Worten der App: «gleichmässige Steigerung» statt «lineare
    // Steigerung statt Blockzyklen» (eine Blockwoche haben Laeufer nicht mehr).
    assert.ok(satz.includes("gleichmässige Steigerung"), satz);
    assert.ok(!/Blockzykl|Blockwoche/.test(satz), satz);
  });

  await t.test("Elite nur mit Laktatsteuerung und hohem Volumen", () => {
    const ohne = schlageLevelVor({ jahre: 12, longestKm: 30, einheitenProWoche: 6, wochenStunden: 12 });
    assert.equal(ohne.level, "amateur");
    const mit = schlageLevelVor({ jahre: 12, longestKm: 30, einheitenProWoche: 6, wochenStunden: 12, laktatGesteuert: true });
    assert.equal(mit.level, "elite");
    assert.ok(levelSatz("elite", {}).includes("Elite"));
  });

  await t.test("jede Jahres-Option traegt eine Zahl, die die Regel versteht", () => {
    for (const o of ERFAHRUNG_JAHRE) assert.ok(Number.isFinite(o.jahre) && o.jahre >= 0);
  });
});

test("Wettkampf-Eingabe", async (t) => {
  const heute = "2026-09-05";
  await t.test("vollstaendig und in der Zukunft geht durch", () => {
    const r = pruefeWettkampfEingabe({ name: "  Zürich Marathon ", date: "2026-10-18", priority: "A", note: " Ziel 3:30 " }, heute);
    assert.ok(r.ok);
    assert.deepEqual(r.wert, { name: "Zürich Marathon", date: "2026-10-18", priority: "A", note: "Ziel 3:30" });
  });
  await t.test("ohne Name, in der Vergangenheit oder mit falscher Prioritaet nicht", () => {
    assert.equal(pruefeWettkampfEingabe({ name: "X", date: "2026-10-18", priority: "A" }, heute).ok, false);
    assert.equal(pruefeWettkampfEingabe({ name: "Lauf", date: "2026-09-04", priority: "A" }, heute).ok, false);
    assert.equal(pruefeWettkampfEingabe({ name: "Lauf", date: "2026-09-05", priority: "A" }, heute).ok, true, "heute ist erlaubt");
    assert.equal(pruefeWettkampfEingabe({ name: "Lauf", date: "18.10.2026", priority: "A" }, heute).ok, false);
    assert.equal(pruefeWettkampfEingabe({ name: "Lauf", date: "2026-10-18", priority: "D" }, heute).ok, false);
  });
});

test("Wochenraster und Skelett", async (t) => {
  await t.test("Ruhetag und fester Termin werden Eintraege, frei bleibt frei", () => {
    const raster = TAGE.map((tag) => ({ tag, art: "frei" }));
    raster[0] = { tag: "Mo", art: "ruhe" };
    raster[1] = { tag: "Di", art: "fix", hinweis: "Vereinstraining 19:30" };
    const { patch, entfernen, wortlaut } = skelettPatchAusRaster(raster, null);
    assert.deepEqual(patch, [
      { tag: "Mo", rolle: "ruhe" },
      { tag: "Di", rolle: "fix", hinweis: "Vereinstraining 19:30" },
    ]);
    assert.deepEqual(entfernen, []);
    assert.ok(wortlaut.includes("Montag Ruhetag") && wortlaut.includes("Dienstag fest (Vereinstraining 19:30)"), wortlaut);
  });

  await t.test("ein frueherer Ruhetag, der jetzt frei ist, wird entfernt — eine Coach-Rolle nicht", () => {
    const alt = {
      eintraege: [
        { tag: "Mo", rolle: "ruhe" },
        { tag: "Mi", rolle: "schluessel" },
      ],
      gesetztAm: "2026-09-01T00:00:00.000Z",
      quelle: "chat",
    };
    const raster = TAGE.map((tag) => ({ tag, art: "frei" }));
    const { patch, entfernen } = skelettPatchAusRaster(raster, alt);
    assert.deepEqual(patch, []);
    assert.deepEqual(entfernen, [{ tag: "Mo" }], "nur der Ruhetag faellt, die Schluesseleinheit bleibt dem Coach");
  });

  await t.test("das Raster liest ein bestehendes Skelett und der Rundlauf ueber mergeSkelett stimmt", () => {
    const raster = TAGE.map((tag) => ({ tag, art: "frei" }));
    raster[3] = { tag: "Do", art: "fix", hinweis: "Lauftreff" };
    raster[6] = { tag: "So", art: "ruhe" };
    const { patch, entfernen, wortlaut } = skelettPatchAusRaster(raster, null);
    const neu = mergeSkelett(null, patch, entfernen, { quelle: "profil", wortlaut });
    assert.ok(neu, "mergeSkelett lieferte nichts");
    const zurueck = rasterAusSkelett(neu);
    assert.deepEqual(zurueck.find((r) => r.tag === "Do"), { tag: "Do", art: "fix", hinweis: "Lauftreff" });
    assert.deepEqual(zurueck.find((r) => r.tag === "So"), { tag: "So", art: "ruhe" });
    assert.equal(zurueck.filter((r) => r.art === "frei").length, 5);
  });
});

test("Charakter-Beispiele: dieselbe Entscheidung in drei Tonlagen", async (t) => {
  await t.test("jeder Charakter hat genau die zwei Lagen, in derselben Reihenfolge", () => {
    for (const s of COACH_STIL_ANZEIGE) {
      assert.deepEqual(
        s.beispiele.map((b) => b.lage),
        [...BEISPIEL_LAGEN],
        `${s.name} hat nicht beide Lagen`,
      );
    }
  });

  await t.test("Situation A: alle drei tauschen auf locker und legen die Intervalle auf Donnerstag", () => {
    for (const s of COACH_STIL_ANZEIGE) {
      const a = s.beispiele[0].text;
      assert.ok(/locker/i.test(a) && /Donnerstag/.test(a) && /Intervalle/.test(a), `${s.name}: ${a}`);
    }
  });

  await t.test("Situation B: alle drei legen die lange Einheit auf Sonntag", () => {
    // Seit 25.10.2026 "lange Einheit" statt "Longrun": die Beispiele sieht jede Sportart.
    for (const s of COACH_STIL_ANZEIGE) {
      const b = s.beispiele[1].text;
      assert.ok(/Sonntag/.test(b) && /lange Einheit/.test(b), `${s.name}: ${b}`);
    }
  });

  await t.test("keine Trainingsregel in den Beispielen — Zonen, Puls, Watt, Schwellen gehoeren nicht in den Ton", () => {
    for (const s of COACH_STIL_ANZEIGE) {
      for (const b of s.beispiele) {
        assert.ok(!/\bZone\b|bpm|Watt|Schwelle|\d\s?%/i.test(b.text), `${s.name}: ${b.text}`);
        assert.ok(b.text.length <= 260, `${s.name}: zu lang fuer eine Karte`);
      }
    }
  });
});

test("Koerperdaten: Pruefung", async (t) => {
  await t.test("plausible Werte gehen durch, unplausible nicht", () => {
    assert.equal(pruefeKoerperEingabe({ birthDate: "1996-04-12", weightKg: 72.5, heightCm: 178, sex: "m" }).ok, true);
    assert.equal(pruefeKoerperEingabe({}).ok, true, "alles optional");
    assert.equal(pruefeKoerperEingabe({ heightCm: 444 }).ok, false);
    assert.equal(pruefeKoerperEingabe({ weightKg: 12 }).ok, false);
    assert.equal(pruefeKoerperEingabe({ birthDate: "12.04.1996" }).ok, false);
    assert.equal(pruefeKoerperEingabe({ birthDate: "1850-01-01" }).ok, false);
  });
});

// ── Gegen die lokale Datenbank ───────────────────────────────────────────────

const lies = (p) => readFileSync(new URL(`../${p}`, import.meta.url), "utf8");
const { db } = await import("../db/index.ts");
const { users, athleteProfiles } = await import("../db/schema.ts");
const { eq } = await import("drizzle-orm");
const { getAthleteProfile, getLatestWeight, updateAthleteProfile } = await import("../lib/repo.ts");
const { speichereKoerperdaten } = await import("../lib/koerperdaten.ts");

test("Datenbank: Koerperdaten und Skelett", async (t) => {
  const id = randomUUID();
  await db.insert(users).values({ id, email: `schritte-${id}@test.invalid`, name: "Schritte-Test" });
  await db.insert(athleteProfiles).values({ userId: id, sport: "laufsport", level: "amateur" });
  try {
    await t.test("Geburtsdatum, Groesse, Geschlecht landen im Profil, das Gewicht als Tageswert", async () => {
      const r = await speichereKoerperdaten(id, { birthDate: "1996-04-12", weightKg: 72.5, heightCm: 178, sex: "m" });
      assert.ok(r.ok);
      assert.deepEqual(r.gespeichert, ["Geburtsdatum", "Grösse", "Geschlecht", "Gewicht"]);
      const p = await getAthleteProfile(id);
      assert.equal(p.birthYear, 1996);
      assert.equal(p.heightCm, 178);
      assert.equal(p.sex, "m");
      const w = await getLatestWeight(id);
      assert.equal(w?.weightKg, 72.5);
    });

    await t.test("ein einzelnes Feld laesst die anderen stehen", async () => {
      const r = await speichereKoerperdaten(id, { heightCm: 180 });
      assert.ok(r.ok);
      const p = await getAthleteProfile(id);
      assert.equal(p.heightCm, 180);
      assert.equal(p.birthYear, 1996, "das Geburtsjahr wurde ueberschrieben");
      assert.equal(p.sex, "m");
    });

    await t.test("«Keine Angabe» loescht ein gespeichertes Geschlecht — ein leeres sex (JSON-Endpunkt) nicht", async () => {
      assert.ok((await speichereKoerperdaten(id, { sex: "" })).ok);
      assert.equal((await getAthleteProfile(id)).sex, "m", "ein leeres Feld des alten Endpunkts darf nichts loeschen");
      assert.ok((await speichereKoerperdaten(id, { keinGeschlecht: true })).ok);
      assert.equal((await getAthleteProfile(id)).sex, null, "Keine Angabe liess das Geschlecht stehen");
      const k = lies("components/einrichten/SchrittKoerper.tsx");
      assert.match(k, /speichereKoerper\(v \? \{ sex: v \} : \{ keinGeschlecht: true \}\)/, "die Kachel «Keine Angabe» schickt nichts");
      assert.match(lies("lib/einrichtenActions.ts"), /keinGeschlecht: e\.keinGeschlecht === true/);
      await speichereKoerperdaten(id, { sex: "m" });
    });

    await t.test("das Skelett aus dem Raster ueberlebt in der Datenbank und der Rundlauf stimmt", async () => {
      const raster = TAGE.map((tag) => ({ tag, art: "frei" }));
      raster[1] = { tag: "Di", art: "fix", hinweis: "Vereinstraining 19:30" };
      raster[0] = { tag: "Mo", art: "ruhe" };
      const { patch, entfernen, wortlaut } = skelettPatchAusRaster(raster, null);
      await updateAthleteProfile(id, { trainingSkeleton: mergeSkelett(null, patch, entfernen, { quelle: "profil", wortlaut }) });
      const p = await getAthleteProfile(id);
      const zurueck = rasterAusSkelett(p.trainingSkeleton);
      assert.deepEqual(zurueck.find((r) => r.tag === "Di"), { tag: "Di", art: "fix", hinweis: "Vereinstraining 19:30" });
      assert.deepEqual(zurueck.find((r) => r.tag === "Mo"), { tag: "Mo", art: "ruhe" });
    });
  } finally {
    await db.delete(users).where(eq(users.id, id));
  }
});

test("Level-Satz: die Begruendungen als Aufzaehlung — Komma, ein «und» am Schluss, fuer jede Kombination", () => {
  const A = { jahre: 0 };
  const B = { einheitenProWoche: 1 };
  const C = { longestKm: 3 };
  const erwartet = new Map([
    ["A", "weil du seit weniger als einem Jahr regelmässig trainierst."],
    ["B", "weil du auf unter zwei Einheiten pro Woche kommst."],
    ["C", "weil längere Strecken als 5 km noch neu für dich sind."],
    ["AB", "weil du seit weniger als einem Jahr regelmässig trainierst und auf unter zwei Einheiten pro Woche kommst."],
    ["AC", "weil du seit weniger als einem Jahr regelmässig trainierst und längere Strecken als 5 km noch neu für dich sind."],
    ["BC", "weil du auf unter zwei Einheiten pro Woche kommst und längere Strecken als 5 km noch neu für dich sind."],
    ["ABC", "weil du seit weniger als einem Jahr regelmässig trainierst, auf unter zwei Einheiten pro Woche kommst und längere Strecken als 5 km noch neu für dich sind."],
  ]);
  for (const [schluessel, teil] of erwartet) {
    const e = { jahre: 3, ...(schluessel.includes("A") ? A : {}), ...(schluessel.includes("B") ? B : {}), ...(schluessel.includes("C") ? C : {}) };
    const satz = levelSatz("einsteiger", e);
    assert.ok(satz.includes(`Einsteiger, ${teil}`), `${schluessel}: ${satz}`);
    const weilTeil = satz.slice(0, satz.indexOf(". "));
    assert.doesNotMatch(weilTeil, / und du | und .* und /, `${schluessel}: zwei «und» oder ein doppeltes «du»: ${satz}`);
  }
});

test("Wochenstunden: eine Stufe unter drei Stunden fuer den Einsteiger mit zwei Laeufen", () => {
  assert.equal(STUNDEN_OPTIONEN[0].id, "2.5");
  assert.equal(STUNDEN_OPTIONEN[0].label, "Bis 3 Stunden");
  assert.equal(stundenOptionFuer(2), "2.5");
  assert.equal(stundenOptionFuer(2.5), "2.5");
  assert.equal(stundenOptionFuer(4), "4", "die bestehenden Werte finden ihre Stufe wie bisher");
  assert.equal(stundenOptionFuer(6), "6.5");
});

test("Level-Satz: Einzahl und Mehrzahl stimmen an den Randwerten", () => {
  // Amateur mit Belegen.
  assert.match(levelSatz("amateur", { jahre: 1 }), /— 1 Jahr regelmässiges Training\./);
  assert.match(levelSatz("amateur", { jahre: 3 }), /— 3 Jahre regelmässiges Training\./);
  assert.match(levelSatz("amateur", { jahre: 12 }), /über 10 Jahre regelmässiges Training/);
  assert.match(levelSatz("amateur", { jahre: 1, einheitenProWoche: 2, longestKm: 5 }), /1 Jahr regelmässiges Training, 5 km schaffst du sicher, rund 2 Einheiten pro Woche\./);
  assert.match(levelSatz("amateur", { einheitenProWoche: 3.5 }), /rund 3\.5 Einheiten pro Woche/);
  // Fundamentphase nach einer Pause: Verb mit.
  assert.match(levelSatz("amateur", { jahre: 1, pauseWochen: 16 }), /— 1 Jahr Training zählt\./);
  assert.match(levelSatz("amateur", { jahre: 3, pauseWochen: 16 }), /— 3 Jahre Training zählen\./);
  assert.match(levelSatz("amateur", { jahre: 12, pauseWochen: 16 }), /— über 10 Jahre Training zählen\./);
  for (const e of [{ jahre: 1 }, { jahre: 1, pauseWochen: 16 }, { jahre: 1, einheitenProWoche: 2 }]) {
    assert.doesNotMatch(levelSatz("amateur", e), /\b1 Jahre\b|\b1 Einheiten\b/, JSON.stringify(e));
  }
  // Elite und Einsteiger nennen keine eigene Zahl ausser den festen Schwellen.
  assert.doesNotMatch(levelSatz("elite", {}), /\d/);
});
