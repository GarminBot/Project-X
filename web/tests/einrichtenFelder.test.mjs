// Kein Feld der Einrichtung verliert beim Weitergehen still etwas
// (Chlauslauf-Audit, 01.12.2026).
//
// Am Handy (iOS Safari) verliert ein Feld beim Tipp auf einen Knopf den Fokus
// nicht zuverlaessig: was nur bei onBlur speicherte, ging beim Tipp auf
// "Weiter" verloren, und eine Sperre am gespeicherten Wert zeigte nach dem
// Tippen einen grauen Knopf. Geprueft werden die Regel (lib/feldSpeicher.ts)
// mit einer Spiel-Uhr und die Verdrahtung: die Navigation sichert alle Felder,
// BEVOR sie den Schritt merkt.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const { feldSpeicher, sichereAlle, VERBINDUNG_FEHLT: VERBINDUNG } = await import("../lib/feldSpeicher.ts");
const { zielBlockiert, wahlBlockiert } = await import("../lib/einrichtenWeiter.ts");

const lies = (p) => readFileSync(new URL(`../${p}`, import.meta.url), "utf8");

function spielUhr() {
  const timer = new Map();
  let n = 0;
  return {
    setTimeout: (fn) => {
      n += 1;
      timer.set(n, fn);
      return n;
    },
    clearTimeout: (id) => timer.delete(id),
    laufen: () => {
      const alle = [...timer.values()];
      timer.clear();
      for (const fn of alle) fn();
    },
    offen: () => timer.size,
  };
}

function langsam() {
  const aufrufe = [];
  const warten = [];
  return {
    aufrufe,
    speichere: (w) =>
      new Promise((resolve) => {
        aufrufe.push(w);
        warten.push(resolve);
      }),
    erledige: (r = { ok: true }) => warten.shift()?.(r),
  };
}

const tick = () => new Promise((r) => setImmediate(r));

test("getippt und sofort weiter: sichere speichert, was dasteht — ohne onBlur", async () => {
  const uhr = spielUhr();
  const gespeichert = [];
  const f = feldSpeicher({
    gespeichert: "",
    speichere: async (w) => {
      gespeichert.push(w);
      return { ok: true };
    },
    uhr,
  });
  f.setze("H");
  f.setze("Halbmarathon unter 2 h");
  assert.equal(f.offen(), true, "getippt, aber noch nicht gespeichert");
  const r = await f.sichere();
  assert.deepEqual(r, { ok: true });
  assert.deepEqual(gespeichert, ["Halbmarathon unter 2 h"], "nur der letzte Wert, kein Zwischenstand");
  assert.equal(f.offen(), false);
  assert.equal(uhr.offen(), 0, "die Pause ist mit dem Sichern erledigt");
});

test("die Pause beim Tippen speichert von selbst", async () => {
  const uhr = spielUhr();
  const gespeichert = [];
  const f = feldSpeicher({ gespeichert: "", speichere: async (w) => (gespeichert.push(w), { ok: true }), uhr });
  f.setze("72");
  f.setze("72.5");
  assert.deepEqual(gespeichert, [], "beim Tippen nicht jeder Buchstabe");
  uhr.laufen();
  await tick();
  await tick();
  assert.deepEqual(gespeichert, ["72.5"]);
});

test("der zuletzt gewaehlte Wert gewinnt, auch wenn ein Lauf noch unterwegs ist", async () => {
  const s = langsam();
  const f = feldSpeicher({ gespeichert: null, speichere: s.speichere, verzoegerungMs: 0 });
  f.setze("laufsport");
  await tick();
  assert.deepEqual(s.aufrufe, ["laufsport"], "der erste Lauf ist schon unterwegs");
  f.setze("radsport");
  f.setze("triathlon");
  const fertig = f.sichere();
  s.erledige();
  await tick();
  await tick();
  // Der zweite Lauf nimmt den Wert bei SEINEM Start: triathlon, nicht radsport.
  assert.deepEqual(s.aufrufe, ["laufsport", "triathlon"]);
  s.erledige();
  assert.deepEqual(await fertig, { ok: true });
  assert.equal(f.offen(), false);
  assert.equal(f.wert(), "triathlon");
});

test("eine Eingabe waehrend des Sicherns wird mitgesichert", async () => {
  const s = langsam();
  const f = feldSpeicher({ gespeichert: "", speichere: s.speichere, uhr: spielUhr() });
  f.setze("alt");
  const weiter = f.sichere();
  await tick();
  f.setze("neu");
  s.erledige();
  await tick();
  await tick();
  s.erledige();
  assert.deepEqual(await weiter, { ok: true });
  assert.deepEqual(s.aufrufe, ["alt", "neu"]);
  assert.equal(f.offen(), false);
});

test("Funkloch: die Wahl bleibt offen, bis ein neuer Versuch gelingt", async () => {
  let netz = false;
  const zustaende = [];
  const f = feldSpeicher({
    gespeichert: null,
    speichere: async () => {
      if (!netz) throw new Error("fetch failed");
      return { ok: true };
    },
    verzoegerungMs: 0,
    melde: (s) => zustaende.push(s),
  });
  f.setze("radsport");
  await tick();
  await tick();
  assert.equal(f.offen(), true, "nicht gespeichert heisst offen — daran haengt die Sperre von Weiter");
  assert.equal(zustaende.at(-1).zustand, "fehler");
  assert.equal((await f.sichere()).ok, false);
  netz = true;
  assert.deepEqual(await f.sichere(), { ok: true });
  assert.equal(f.offen(), false);
  assert.equal(zustaende.at(-1).zustand, "fertig");
});

test("sichereAlle: scheitert ein Feld, geht es nicht weiter — mit Grund", async () => {
  const ok = await sichereAlle([async () => ({ ok: true }), async () => ({ ok: true })]);
  assert.deepEqual(ok, { ok: true });
  const nein = await sichereAlle([
    async () => ({ ok: true }),
    async () => ({ ok: false, text: "Das Gewicht sieht nicht plausibel aus (25 bis 250 kg)." }),
    async () => {
      throw new Error("weg");
    },
  ]);
  assert.equal(nein.ok, false);
  assert.match(nein.text, /Gewicht sieht nicht plausibel/);
});

test("Ziel: Weiter haengt am getippten Text, nicht am gespeicherten", () => {
  assert.equal(zielBlockiert({ text: "Halbmarathon im Frühling", rennen: 0, formOffen: false, name: "", datum: "" }), null);
  assert.match(zielBlockiert({ text: "  ", rennen: 0, formOffen: false, name: "", datum: "" }), /worauf du hinarbeitest/);
  assert.equal(zielBlockiert({ text: "", rennen: 1, formOffen: false, name: "", datum: "" }), null);
});

test("Verdrahtung: die Navigation sichert alle Felder, bevor sie den Schritt merkt", () => {
  const nav = lies("components/einrichten/Navigation.tsx");
  const sichern = nav.indexOf("rahmen.sichereAlle()");
  assert.ok(sichern > 0, "Navigation ruft sichereAlle nicht");
  assert.ok(sichern < nav.indexOf("await vorWeiter()"), "erst sichern, dann vorWeiter");
  assert.ok(sichern < nav.indexOf("await merkeSchritt("), "erst sichern, dann den Schritt merken");
  const seite = lies("app/einrichten/page.tsx");
  assert.match(seite, /<SicherungsRahmen[^>]*>\s*<Inhalt /, "der Schritt-Inhalt steht nicht im Rahmen");
});

test("Verdrahtung Ziel: der Text speichert beim Tippen, die Sperre liest den getippten Text", () => {
  const ziel = lies("components/einrichten/SchrittZiel.tsx");
  assert.match(ziel, /useFeld\(goal,/, "Zieltext nicht als selbst speicherndes Feld");
  assert.match(ziel, /onChange=\{\(e\) => ziel\.setze\(e\.target\.value\)\}/);
  assert.match(ziel, /zielBlockiert\(\{ text,/);
  assert.doesNotMatch(ziel, /gespeichert\.trim\(\)/, "die Sperre darf nicht am gespeicherten Wert haengen");
});

// ── Schritt "Über dich": Geburtsdatum, Gewicht, Grösse ──────────────────────

test("Zahlenfelder: speichern nicht beim Tippen, aber sicher auf Abruf (Weiter, Überspringen)", async () => {
  const uhr = spielUhr();
  const gespeichert = [];
  const f = feldSpeicher({ gespeichert: "", speichere: async (w) => (gespeichert.push(w), { ok: true }), verzoegerungMs: null, uhr });
  f.setze("7");
  f.setze("72.5");
  assert.equal(uhr.offen(), 0, "eine halb getippte Zahl startet keinen Speicherlauf");
  assert.deepEqual(gespeichert, []);
  assert.equal(f.offen(), true);
  assert.deepEqual(await f.sichere(), { ok: true });
  assert.deepEqual(gespeichert, ["72.5"]);
});

test("Verdrahtung Über dich: kein Feld speichert nur bei onBlur", () => {
  const k = lies("components/einrichten/SchrittKoerper.tsx");
  for (const feld of ["datumF", "gewichtF", "groesseF"]) {
    assert.ok(k.includes(`const ${feld} = useFeld`), `${feld} ist kein selbst speicherndes Feld`);
    assert.ok(k.includes(`onChange={(e) => ${feld}.setze(e.target.value)}`), `${feld} haelt die Eingabe nur im Browser`);
  }
});

// ── Schritt "Plan": der abgetippte Plan ─────────────────────────────────────

test("Verdrahtung Plan: Weiter übernimmt einen getippten Plan, auch ohne «Übernehmen»", () => {
  const p = lies("components/einrichten/SchrittPlan.tsx");
  assert.match(p, /vorWeiter=\{uebernimm\}/, "Weiter verwirft den getippten Plan");
  const fn = p.slice(p.indexOf("async function uebernimm("), p.indexOf("async function hochladen("));
  // Seit dem 26.12.2026 bringt auch «Ja, von meinem Trainer» einen Plan mit.
  assert.match(p, /const bringtMit = antwort === "ja" \|\| antwort === "trainer";/);
  assert.match(fn, /if \(!bringtMit \|\| !text\.trim\(\)\) return \{ ok: true \};/);
  assert.match(fn, /await speicherePlanText\(text\)/);
  assert.match(fn, /if \(!r\.ok\) return r;/, "ein Fehlschlag muss hier halten");
});

// ── Schritt "Ziel": ein offenes Wettkampfformular ───────────────────────────

test("Ziel: ein offenes Wettkampfformular mit Inhalt sperrt Weiter — nichts wird still eingetragen", () => {
  const leer = { text: "Halbmarathon", rennen: 0, formOffen: true, name: "", datum: "" };
  assert.equal(zielBlockiert(leer), null, "ein leeres offenes Formular haelt nicht auf");
  assert.match(zielBlockiert({ ...leer, name: "Chlauslauf" }), /Trag den Wettkampf ein oder brich ab/);
  assert.match(zielBlockiert({ ...leer, datum: "2027-04-11" }), /Trag den Wettkampf ein oder brich ab/);
  assert.equal(zielBlockiert({ ...leer, name: "Chlauslauf", formOffen: false }), null, "nach Abbrechen geht es weiter");
  assert.match(lies("components/einrichten/SchrittZiel.tsx"), /zielBlockiert\(\{ text, rennen: liste\.length, formOffen, name, datum \}\)/);
});

// ── Sportart, Stunden, Coach: eine Wahl im Funkloch ─────────────────────────

test("eine Wahl, die nicht gespeichert ist, sperrt Weiter — mit «Nochmal versuchen»", () => {
  assert.equal(wahlBlockiert({ offen: false, zustand: "fertig" }), null);
  assert.match(wahlBlockiert({ offen: true, zustand: "fehler" }), /noch nicht gespeichert.*Nochmal versuchen/);
  assert.match(wahlBlockiert({ offen: true, zustand: "laeuft" }), /wird gespeichert/);
  for (const [d, feld, sperre] of [
    ["components/einrichten/SchrittSport.tsx", "haupt", /blockiert=\{\s*gewaehlt\s*\? wahlBlockiert\(haupt\) \?\?/],
    ["components/einrichten/SchrittZeit.tsx", "stundenF", /blockiert=\{stunden \? wahlBlockiert\(stundenF\) :/],
    ["components/einrichten/SchrittCoach.tsx", "q", /blockiert=\{gewaehlt \? wahlBlockiert\(q\) :/],
  ]) {
    const s = lies(d);
    assert.ok(s.includes(`const ${feld} = useFeld<string | null>(`), `${d}: die Wahl ist kein gespeichertes Feld`);
    assert.match(s, sperre, `${d}: Weiter haengt nicht an der gespeicherten Wahl`);
    assert.ok(s.includes(`<WahlQuittung feld={${feld}} />`), `${d}: kein «Nochmal versuchen»`);
  }
  assert.match(lies("components/einrichten/Bausteine.tsx"), /Nochmal versuchen/);
});
// ── Jedes Feld der zehn Schritte ─────────────────────────────────────────────

test("in keinem Schritt speichert ein onBlur etwas anderes als das eigene Feld", () => {
  const dateien = [
    "components/einrichten/SchrittZiel.tsx",
    "components/einrichten/SchrittKoerper.tsx",
    "components/einrichten/SchrittZeit.tsx",
    "components/einrichten/SchrittSport.tsx",
    "components/einrichten/SchrittCoach.tsx",
    "components/einrichten/SchrittPlan.tsx",
    "components/einrichten/SchrittGesundheit.tsx",
    "components/einrichten/SchrittErfahrung.tsx",
    "components/ernaehrung/EssplanAngaben.tsx",
  ];
  for (const d of dateien) {
    const s = lies(d);
    for (const m of s.matchAll(/onBlur=\{([^}]*)\}/g)) {
      assert.match(m[1], /^\(\) => void \w+\.sichere\(\)$/, `${d}: onBlur speichert an useFeld vorbei: ${m[1]}`);
    }
    // Ein Textfeld, dessen onChange nur einen lokalen Zustand setzt, braucht
    // einen eigenen Weg vor dem Weitergehen (vorWeiter) oder eine Sperre.
    for (const m of s.matchAll(/onChange=\{\(e\) => (set\w+)\(e\.target\.value\)\}/g)) {
      const erlaubt = {
        "components/einrichten/SchrittZiel.tsx": ["setName", "setDatum", "setSport"],
        "components/einrichten/SchrittPlan.tsx": ["setText"],
        "components/einrichten/SchrittGesundheit.tsx": ["setText"],
      }[d] ?? [];
      assert.ok(erlaubt.includes(m[1]), `${d}: ${m[1]} haelt eine Eingabe nur im Browser`);
    }
  }
});

test("Verdrahtung Raster und Ernährung: was getippt wird, sichert der Rahmen", () => {
  const z = lies("components/einrichten/SchrittZeit.tsx");
  assert.match(z, /const rasterF = useFeld<\{ tage: RasterTag\[\]; zeiten: ZeitWahl \}>\(\{ tage: raster, zeiten \},/, "das Raster verfaellt beim Weitergehen mit seinem Timer");
  assert.doesNotMatch(z, /useEffect/, "kein eigener Timer daneben");
  const e = lies("components/ernaehrung/EssplanAngaben.tsx");
  for (const feld of ["allergienTextQ", "abneigungenQ", "formQ", "allergienQ", "budgetQ", "kochzeitQ", "personenQ", "tagQ"]) {
    assert.ok(e.includes(`const ${feld} = useFeld`), `${feld} meldet sich nicht beim Rahmen an`);
  }
});

// ── Rueckversicherung am Feld (Browser-Pruefung 01.12.2026, WebKit) ─────────
test("vor dem Sichern liest jedes Textfeld seinen Wert aus dem Feld — ein fehlendes change-Ereignis verliert nichts", () => {
  const b = lies("components/einrichten/Bausteine.tsx");
  const anmelden = b.slice(b.indexOf("const ab = rahmen?.registriere("));
  assert.match(anmelden, /^const ab = rahmen\?\.registriere\(\(\) => \{\n\s*ausDemFeld\(false\);\n\s*return speicher\.sichere\(\);/, "Weiter sichert nur den Zustand");
  assert.match(b, /sichere: \(\) => \{\n\s*ausDemFeld\(true\);/, "onBlur sichert nur den Zustand");
  assert.match(b, /document\.getElementById\(opts\.feldId\)/);
  // Jedes Textfeld nennt die id, die sein Eingabefeld traegt.
  for (const [datei, paare] of [
    ["components/einrichten/SchrittKoerper.tsx", ["e-geburt", "e-gewicht", "e-groesse"]],
    ["components/einrichten/SchrittZiel.tsx", ["e-ziel"]],
    ["components/ernaehrung/EssplanAngaben.tsx", ["ep-allergien", "ep-abneigungen"]],
  ]) {
    const s = lies(datei);
    for (const id of paare) {
      assert.ok(s.includes(`feldId: "${id}"`), `${datei}: ${id} ohne Rueckversicherung`);
      assert.ok(s.includes(`id="${id}"`), `${datei}: kein Feld mit id ${id}`);
    }
  }
});

test("das Geburtsdatum speichert schon bei der Aenderung — ein Datumsfeld meldet nur ganze Daten", () => {
  const k = lies("components/einrichten/SchrittKoerper.tsx");
  const datum = k.slice(k.indexOf("const datumF = useFeld"), k.indexOf("const gewichtF"));
  assert.match(datum, /verzoegerungMs: 0,/);
});

test("Meldung vor Weiter: Angabe und Netz getrennt, ohne verschachtelte Klammern", async () => {
  const angabe = await sichereAlle([async () => ({ ok: false, text: "Das Gewicht sieht nicht plausibel aus (25 bis 250 kg)." })]);
  assert.equal(angabe.text, "Das Gewicht sieht nicht plausibel aus (25 bis 250 kg). Korrigier den Wert oder leere das Feld.");
  assert.doesNotMatch(angabe.text, /Verbindung/);
  const netz = await sichereAlle([
    async () => {
      throw new Error("fetch failed");
    },
  ]);
  assert.match(netz.text, /Verbindung/);
  assert.doesNotMatch(netz.text, /\(.*\(/, "verschachtelte Klammern");
  assert.equal(netz.netz, true);
  // Ein Feld im Funkloch (feldSpeicher meldet netz) zaehlt als Netz, nicht als Angabe.
  const f = feldSpeicher({ gespeichert: "", speichere: async () => { throw new Error("weg"); }, verzoegerungMs: null });
  f.setze("72");
  const r = await sichereAlle([() => f.sichere()]);
  assert.match(r.text, /Verbindung/);
  // Beides: die Angabe geht vor, sie laesst sich beheben.
  const beides = await sichereAlle([async () => ({ ok: false, text: VERBINDUNG }), async () => ({ ok: false, text: "Die Grösse sieht nicht plausibel aus (100 bis 250 cm)." })]);
  assert.match(beides.text, /^Die Grösse/);
});

test("Überspringen ueberspringt: weder eine unplausible Angabe noch ein Netzfehler haelt auf", () => {
  const nav = lies("components/einrichten/Navigation.tsx");
  assert.match(nav, /if \(!s\.ok && !ueberspringen\) \{/);
  assert.match(nav, /onClick=\{\(\) => weiter\(true\)\} disabled=\{laeuft\} className=\{KNOPF_LEISE\}/, "der leise Knopf ueberspringt nicht");
  assert.match(nav, /onClick=\{\(\) => weiter\(false\)\}/, "«Weiter» haelt bei einem Fehler nicht mehr an");
});

// ── Schritt 4 nach «Zurück» (Browser-Pruefung 01.12.2026) ──────────────────
test("Erfahrung nach Zurück: ein gespeichertes Level gibt Weiter frei und wird gezeigt, geraten wird nichts", async () => {
  const { erfahrungsStand } = await import("../lib/einrichtenWeiter.ts");
  assert.deepEqual(erfahrungsStand({ erledigt: true, level: "amateur", trainingAgeYears: 7, fundament: null }), { level: "amateur", jahre: 7, pauseWochen: null });
  assert.equal(erfahrungsStand({ erledigt: false, level: "amateur", trainingAgeYears: null }).level, null, "die Spaltenvorgabe ist keine Antwort");
  assert.equal(erfahrungsStand({ erledigt: true, level: "amateur", trainingAgeYears: 3, fundament: { quelle: "einrichtung", art: "wiedereinstieg", pauseWochen: 16 } }).pauseWochen, 16);
  assert.equal(erfahrungsStand({ erledigt: true, level: "amateur", trainingAgeYears: 3, fundament: { quelle: "werkzeug", art: "wiedereinstieg", pauseWochen: 16 } }).pauseWochen, null);

  const k = lies("components/einrichten/SchrittErfahrung.tsx");
  assert.match(k, /leseErfahrungsStand\(\)/, "keine Nachfrage, wenn die Seite ohne Level kommt");
  assert.match(k, /setBestaetigt\(\(b\) => b \?\? s\.level\)/, "Weiter bleibt nach Zurück gesperrt");
  assert.match(k, /Gespeichert: \{LEVEL_NAME\[gespeichertesLevel\]\}/, "das gespeicherte Level steht nicht da");
  assert.doesNotMatch(k, /setDistanzId\(\(|setEinheitenId\(\(/, "Distanz und Einheiten werden nicht gespeichert — also nicht vorbelegt");
  assert.match(lies("app/einrichten/page.tsx"), /level=\{erfahrungsStand\(\{ erledigt: schrittErledigt\(gespeichert, "erfahrung"\)/);
});

test("ohne Netz sagen «Weiter» und «Überspringen» dasselbe: prüf deine Verbindung", async () => {
  const { NETZ_SATZ } = await import("../lib/feldSpeicher.ts");
  assert.match(NETZ_SATZ, /prüf deine Verbindung/);
  const nav = lies("components/einrichten/Navigation.tsx");
  assert.doesNotMatch(nav, /Das hat nicht geklappt\. Bitte nochmal\./);
  const fang = nav.slice(nav.indexOf("      } catch {", nav.indexOf("await merkeSchritt(")));
  assert.match(fang, /^      \} catch \{[\s\S]*?setFehler\(NETZ_SATZ\);/, "der Fehlerfall nennt die Verbindung nicht");
  // Ein einziger Weg fuer beide Knoepfe: weiter(true|false) teilt sich den Fang.
  assert.equal((nav.match(/await merkeSchritt\(/g) ?? []).length, 1);
});
