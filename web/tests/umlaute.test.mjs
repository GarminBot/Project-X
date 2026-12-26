// Titel und Beschreibung einer geplanten Einheit mit echten Umlauten (25.12.2026).
//
// 91 von 685 Einheiten seit dem 01.10.2026 trugen die Umschreibung der Prompts («Huefte»,
// «gleichmaessig»). Der Code schreibt sie beim Speichern um: eine feste Liste ganzer Woerter
// (lib/umlaute.ts), an der einen Stelle, durch die alle Schreibwege gehen (lib/repo.ts planTexteIntern).
//
// Drei Dinge halten die Tests fest: was umgeschrieben wird und was nie, dass es auf jedem Weg in den
// Plan geschieht, und dass kein Leser des Plans ein Wort mit Umlaut anders versteht als ohne.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { randomUUID } from "node:crypto";

const ENV = readFileSync(new URL("../.env.local", import.meta.url), "utf8");
for (const zeile of ENV.split(String.fromCharCode(10))) {
  if (zeile.startsWith("DATABASE_URL=")) {
    process.env.DATABASE_URL = zeile.slice("DATABASE_URL=".length).trim().replace(/^"|"$/g, "");
  }
}
const LOKAL = /@(localhost|127\.0\.0\.1)/.test(process.env.DATABASE_URL ?? "");

const { UMLAUT_WOERTER, mitUmlauten } = await import("../lib/umlaute.ts");
const { falte } = await import("../lib/falte.ts");
const { sportFamilie } = await import("../lib/sportFamilie.ts");
const { dauerAusText } = await import("../lib/nutritionRules.ts");
const { startzeitAusText } = await import("../lib/planStartzeit.ts");
const { zielAngaben } = await import("../lib/fuehrendeVorgabe.ts");
const { kadenzSpannen } = await import("../lib/kadenz.ts");
const { familienDerZeile, istTestZeile } = await import("../lib/beschwerden.ts");
const { ohneBegriffe, regelVerstoesse } = await import("../lib/festeRegelnPruefung.ts");
const { geaenderteFelder, gleicherAufbau, ordneOperationen } = await import("../lib/planTausch.ts");
const { planUnterschied } = await import("../lib/planProtokoll.ts");
const { aenderungInWorten, planMeldungText } = await import("../lib/planMeldung.ts");
const { decktTerminAb, traegtTerminSicher, verwaisteGemeinsameEinheiten } = await import("../lib/partnerTermine.ts");
const { decktFixenTerminAb, fixAusdruecklichAbgesagt } = await import("../lib/skeleton.ts");
const { todayIsoZurich, shiftIsoDate } = await import("../lib/time.ts");

const HEUTE = todayIsoZurich();
const TAG = (n) => shiftIsoDate(HEUTE, n);

let db, users, athleteProfiles, plannedWorkouts, eq, and, executePlanEditTool, replacePlannedWorkouts, saeeStandardZeilen;
if (LOKAL) {
  ({ db } = await import("../db/index.ts"));
  ({ users, athleteProfiles, plannedWorkouts } = await import("../db/schema.ts"));
  ({ eq, and } = await import("drizzle-orm"));
  ({ executePlanEditTool } = await import("../lib/planEditTool.ts"));
  ({ replacePlannedWorkouts, saeeStandardZeilen } = await import("../lib/repo.ts"));
}

// ── DIE BEIDEN LISTEN ───────────────────────────────────────────────────────

/** Alle Woerter, die seit dem 01.10.2026 so im Plan standen, und wie sie heissen. */
const UMZUSCHREIBEN = `
  bloecke blöcke, bloecken blöcken, gleichmaessig gleichmässig, gleichmaessiger gleichmässiger, ueber über, fuer für,
  huefte hüfte, hueftbeuger hüftbeuger, steigerungslaeufe steigerungsläufe, saetze sätze, saetzen sätzen,
  aufwaermen aufwärmen, anwaermen anwärmen, schulterguertel schultergürtel, mobilitaet mobilität,
  stabilitaet stabilität, stabilitaetseinheit stabilitätseinheit, gefuehl gefühl, ruecken rücken,
  vollstaendige vollständige, laengere längere, hoechstens höchstens, praeventiv präventiv, stueck stück,
  gekuerzt gekürzt, zuegig zügig, zuegiges zügiges, erhoeht erhöht, liegestuetze liegestütze, huegel hügel,
  huegelsprints hügelsprints, moeglich möglich, laeuft läuft, noetig nötig,
  stabilisationsuebungen stabilisationsübungen, grunduebungen grundübungen, uebungen übungen,
  ganzkoerper ganzkörper, niederspruenge niedersprünge, qualitaetsreiz qualitätsreiz,
  intensitaetsreiz intensitätsreiz, oberschenkelrueckseite oberschenkelrückseite, erschoepfung erschöpfung,
  zusaetzliche zusätzliche, zusaetzlichen zusätzlichen, ueberlastungsprobleme überlastungsprobleme,
  kuerzere kürzere, kuerzerer kürzerer, gelaende gelände, kaelte kälte, faehrst fährst, haelfte hälfte,
  bankdruecken bankdrücken, anfuehlt anfühlt, gegenueber gegenüber, fluessigen flüssigen, fuenf fünf, koennen können
`.trim().split(/,\s+/).map((paar) => paar.split(" "));

/** «ue», «ae» und «oe», die hingehoeren. */
const NIE_ANFASSEN = `
  fueling trittfrequenz schrittfrequenz herzfrequenz dauerlauf tempodauerlauf dauer ausdauer renndauer zuerst neue neuen
  neues steuerung steuert laststeuerung aerob aerobe aeroben bequeme einstreuen zuschauer konsequentes hochfrequent
  Frauenfeld Quelle aktuell Koeffizient
  Moeriken Uetliberg Uetikon Uerikon Oerlikon Aesch Aeugst
  Fuel Fueling-Strategie Kraftausdauer dauerhaft Belastungsdauer Pausendauer Satzdauer Laufdauer Trittfrequenzen Kadenzsequenz
  bequem bequemes bequemen Bequemlichkeit quer Querfeldein überqueren konsequent Konsequenz Frequenz Sequenz erneuern erneut
  neuer neuem neun treue teuer Feuer Abenteuer Mauer Bauern sauer Sauerstoff genaue genauen genauer schauen freuen aufbauen
  abbauen Vertrauen Zuerich individuell individuelle manuell eventuell visuell graduell punktuell Muesli Bluetooth Baguette
  Statue Duell Duelle Queue Blue True Value Influenza Poesie Koexistenz Israel Michael Raphael Samuel Manuel Joel Noel
  Aerobic Aerodynamik Aeroposition Aerohelm Aerobar anaerob anaerobe anaeroben Toes Shoes does goes
`.trim().split(/\s+/);

test("jedes Wort aus dem Plan bekommt seine Umlaute, klein, gross am Anfang und ganz gross", () => {
  assert.equal(UMZUSCHREIBEN.length, 58);
  const gross = (w) => w[0].toUpperCase() + w.slice(1);
  for (const [alt, neu] of UMZUSCHREIBEN) {
    assert.equal(mitUmlauten(alt), neu);
    assert.equal(mitUmlauten(gross(alt)), gross(neu));
    assert.equal(mitUmlauten(alt.toUpperCase()), neu.toUpperCase());
  }
});

test("kein Wort, in dem «ue», «ae» oder «oe» hingehoert, wird angefasst — auch kein Ort und kein Name", () => {
  for (const w of NIE_ANFASSEN) for (const form of [w, w.toLowerCase(), w.toUpperCase()]) assert.equal(mitUmlauten(form), form);
});

test("im Satz: Satzzeichen, Zahlen, Zeilen und Bindestriche bleiben, ein zweiter Durchgang aendert nichts", () => {
  const faelle = [
    ["Kraft Huefte und Rumpf", "Kraft Hüfte und Rumpf"],
    ["GA1-Bloecke 3x10 Min", "GA1-Blöcke 3x10 Min"],
    ["Hueft-Mobilitaet (Schulterguertel/Ruecken)", "Hüft-Mobilität (Schultergürtel/Rücken)"],
    ["UEBUNGEN: 3 Saetze à 12, Pause 60 s.\n• Liegestuetze\n• Bankdruecken", "ÜBUNGEN: 3 Sätze à 12, Pause 60 s.\n• Liegestütze\n• Bankdrücken"],
    ["Uebungen fuer die Hüfte, danach locker ueber Gelaende", "Übungen für die Hüfte, danach locker über Gelände"],
    ["Zuerst 10 Min Dauerlauf, Trittfrequenz frei, Fueling: neue Gels testen", "Zuerst 10 Min Dauerlauf, Trittfrequenz frei, Fueling: neue Gels testen"],
    ["Long Run Moeriken, gleichmaessig", "Long Run Moeriken, gleichmässig"],
    ["3 Einschuebe à 20 s, Trizepsdruecken, Klimmzuege im Tuerrahmen", "3 Einschübe à 20 s, Trizepsdrücken, Klimmzüge im Türrahmen"],
    ["Goenn dir danach eine Tasse Bruehe, Saft nur verduennt: Kraempfe sind nicht gefaehrlich", "Gönn dir danach eine Tasse Brühe, Saft nur verdünnt: Krämpfe sind nicht gefährlich"],
    ["", ""],
  ];
  for (const [alt, neu] of faelle) {
    assert.equal(mitUmlauten(alt), neu);
    assert.equal(mitUmlauten(neu), neu);
  }
});

test("was nicht in der Liste steht, bleibt: keine Regel «ae wird ä»", () => {
  assert.equal(mitUmlauten("Schwaebisch Haell, Ueblingen, Koerperwelten"), "Schwaebisch Haell, Ueblingen, Koerperwelten");
  assert.equal(mitUmlauten("huefteX hueftex 3huefte"), "huefteX hueftex 3hüfte", "nur ganze Woerter");
});

test("die Liste selbst: klein, mit Umlaut, ohne ß, und jede Umschreibung gehoert zu ihrem Wort", () => {
  const nie = new Set(NIE_ANFASSEN.map((w) => w.toLowerCase()));
  assert.ok(UMLAUT_WOERTER.size > 1000);
  for (const [alt, neu] of UMLAUT_WOERTER) {
    assert.match(neu, /^(?=.*[äöü])[a-zäöü]+$/, neu);
    assert.equal(alt, neu.replace(/ä/g, "ae").replace(/ö/g, "oe").replace(/ü/g, "ue"));
    assert.ok(!nie.has(alt), `${alt} darf nie angefasst werden`);
  }
});

// ── KEIN LESER VERSTEHT DAS WORT ANDERS ─────────────────────────────────────
//
// Titel und Beschreibung liest der Code selbst wieder: Sportart, Dauer, Uhrzeit, Zielwerte, verbotene
// Woerter. In einem Muster zaehlt ein Umlaut leicht nicht als Buchstabe: `\w*` hoert vor ihm auf, `h\b`
// sieht vor «ü» ein Wortende. So waren «8 Hügelsprints» acht Stunden, und «Hügellauf» war kein Lauf.

test("jedes Wort der Liste liest der Code mit Umlaut gleich wie in der Umschreibung", () => {
  const heute = "2026-12-28";
  const zeile = (title, detail = "") => ({ date: heute, title, detail, sessionTyp: null, durationMin: null });
  // «90 minütig» ist eine Dauer. In der Umschreibung hat der Code sie nie erkannt, das bleibt der eine Unterschied.
  const istDauer = (w) => /^min(?:ue|ü)tig/.test(w);
  const beschwerde = (z) => { const f = familienDerZeile(z, "laufsport"); return [[...f.familien].sort(), f.sicher, istTestZeile(z)]; };
  const LESER = {
    Sportart: (w, W) => [sportFamilie(W), sportFamilie(`Kraft ${W}`), sportFamilie(`${w} locker`)],
    Dauer: (w, W) => (istDauer(w) ? null : [dauerAusText(`8 ${W}`), dauerAusText(`6x 1:45 ${W}, 2 ${w}`)]),
    Uhrzeit: (w, W) => [startzeitAusText(`Start 19:30 ${W}`), startzeitAusText(`Um 18:15 ${w}`)],
    Zielwerte: (w, W) => [`Puls 140 ${w}`, `250 W ${W}, 5:20 ${w}`].map((t) => zielAngaben(t).map((a) => [a.groesse, falte(a.roh)])),
    Kadenz: (w) => (istDauer(w) ? null : [kadenzSpannen(`Kadenz 90 ${w}`), kadenzSpannen(`90 rpm ${w}`)]),
    Beschwerde: (w, W) => [beschwerde(zeile(W)), beschwerde(zeile(`Einheit ${w}`))],
  };
  const anders = [];
  for (const [alt, neu] of UMLAUT_WOERTER) {
    for (const [name, lies] of Object.entries(LESER)) {
      const [a, b] = [alt, neu].map((w) => JSON.stringify(lies(w, w[0].toUpperCase() + w.slice(1))));
      if (a !== b) anders.push(`${name}: «${alt}» ${a}, «${neu}» ${b}`);
    }
  }
  assert.deepEqual(anders.slice(0, 5), [], `${anders.length} Unterschiede`);
});

test("Zahlen vor einem Wort mit Umlaut sind keine Stunden, Meter, Watt oder Puls-Einheiten", () => {
  assert.equal(dauerAusText("8 Hügelsprints"), null);
  assert.equal(dauerAusText("8 Hügelsprints, 45 Min"), 45);
  assert.equal(dauerAusText("90 minütige Ausfahrt"), 90, "das bleibt eine Dauer");
  assert.equal(dauerAusText("2 h Übergangslauf"), 120);
  assert.equal(startzeitAusText("Start 19:30 Hügellauf"), 19.5);
  assert.deepEqual(zielAngaben("Puls 140 mässig").map((a) => [a.groesse, a.von ?? a.bis]), [["puls", 140]]);
  assert.deepEqual(kadenzSpannen("Kadenz 90 mässig"), [[90, 90]]);
  assert.deepEqual(kadenzSpannen("Kadenz 90 m"), [], "90 Meter bleiben 90 Meter");
});

test("Sportart: ein Wort mit Umlaut zaehlt wie jedes andere", () => {
  for (const t of ["Hügellauf", "Geländelauf", "Nüchternlauf", "Laufblöcke", "Lauf"]) assert.equal(sportFamilie(t), "lauf", t);
  for (const t of ["Kraftübungen", "Stabilität und Mobilität", "Stabiübungen"]) assert.equal(sportFamilie(t), "kraft", t);
  assert.equal(sportFamilie("Rudergerät"), sportFamilie("Rudergeraet"));
  assert.deepEqual([...familienDerZeile({ title: "Rudergerät", detail: "", sessionTyp: "z1z2" }, "laufsport").familien], [...familienDerZeile({ title: "Rudergeraet", detail: "", sessionTyp: "z1z2" }, "laufsport").familien]);
});

test("eine feste Regel greift, wie auch immer Regel und Plan geschrieben sind", () => {
  const z = (detail) => ({ date: "2026-12-29", title: "Kraft Oberkörper", detail, sessionTyp: "kraft" });
  for (const begriff of ["liegestuetze", "liegestütze"]) {
    const regeln = [{ id: "ohne-1", art: "ohne", begriffe: [begriff] }];
    for (const wort of ["Liegestuetze", "Liegestütze"]) {
      assert.equal(regelVerstoesse([z(`3x12 ${wort}, 3x10 Rudern`)], regeln, { heute: "2026-12-28" }).length, 1, `${begriff} / ${wort}`);
      assert.equal(regelVerstoesse([z(`3x10 Rudern, ohne ${wort}`)], regeln, { heute: "2026-12-28" }).length, 0, "verneint zaehlt nicht");
      assert.equal(ohneBegriffe(z(`3x12 ${wort}, 3x10 Rudern am Kabelzug`), [begriff]), "3x10 Rudern am Kabelzug");
    }
  }
  const unterarm = [{ id: "ohne-2", art: "ohne", begriffe: ["unterarm"] }];
  assert.equal(regelVerstoesse([z("3x30 s Unterarmstütz")], unterarm, { heute: "2026-12-28" }).length, 0, "der Unterarmstütz ist eine Rumpfübung");
});

// ── VERGLEICHE ZWISCHEN DEM TEXT DES MODELLS UND DEM GESPEICHERTEN ──────────

test("falte: beide Schreibweisen ergeben dasselbe, sonst aendert sich nur gross und klein", () => {
  assert.equal(falte("Hüfte & Schultergürtel"), falte("Huefte & Schulterguertel"));
  assert.equal(falte("ÜBUNG Größe"), "uebung groesse");
  assert.equal(falte("Frauenfeld 5x3 Min"), "frauenfeld 5x3 min");
});

test("ein abgetippter Titel ist dieselbe Einheit: Tausch, Aufbau und geaenderte Felder", () => {
  const T = (n) => `2026-12-${String(n).padStart(2, "0")}`;
  const zeilen = [
    { date: T(29), slot: "ganztags", title: "Mobilität", detail: "3 Sätze, 20 Min", sessionTyp: "z1z2", durationMin: 20 },
    { date: T(31), slot: "ganztags", title: "Schwellenblöcke", detail: "3x10 Min gleichmässig", sessionTyp: "schwelle", durationMin: 60 },
  ];
  const getippt = [
    { action: "set", date: T(31), title: "Mobilitaet", detail: "3 Saetze, 20 Min", durationMin: 20 },
    { action: "set", date: T(29), title: "Schwellenbloecke", detail: "3x10 Min gleichmaessig", durationMin: 60 },
  ];
  assert.deepEqual(ordneOperationen(getippt, zeilen).map((o) => o.action), ["swap"]);

  assert.ok(gleicherAufbau("3x10, dann 20 maessig", "3x10, dann 20 mässig"));
  assert.ok(gleicherAufbau("dann 20 mässig", "dann 20 locker"), "20 mässig sind keine 20 Meter");

  const [neu, alt] = [{ title: "Kraft Hüfte", detail: "3 Sätze" }, { title: "Kraft Huefte", detail: "3 Saetze" }];
  assert.deepEqual(geaenderteFelder(alt, neu), [], "gespeichert waere es derselbe Text");
  assert.deepEqual(geaenderteFelder(alt, alt), []);
  assert.deepEqual(geaenderteFelder(neu, alt), ["Titel", "Beschreibung"], "eine alte Zeile laesst sich berichtigen");
  assert.deepEqual(geaenderteFelder({ title: "Kraft Rücken" }, neu), ["Titel"]);
});

test("Protokoll und Meldung: nur eine andere Schreibweise ist keine Planaenderung", () => {
  const z = (o) => ({ id: "a", date: "2026-12-30", slot: "ganztags", title: "Kraft Huefte", detail: "3 Saetze je Seite", sessionTyp: "kraft", durationMin: 45, arbeitMin: null, startTime: null, herkunft: "coach", ...o });
  const neu = { title: "Kraft Hüfte", detail: "3 Sätze je Seite" };
  assert.deepEqual(planUnterschied([z({})], [z(neu)]), []);
  assert.deepEqual(planUnterschied([z({})], [z({ ...neu, detail: "4 Sätze je Seite" })]).map((u) => u.art), ["geaendert"]);
  assert.deepEqual(planUnterschied([z({})], [z({ ...neu, id: "b", date: "2026-12-31" })]).map((u) => u.art), ["verschoben"], "dieselbe Einheit an einem anderen Tag");

  assert.equal(aenderungInWorten(z({}), z(neu)), null);
  assert.equal(aenderungInWorten(z({}), z({ ...neu, durationMin: 30 })), "Mi 30.12.: «Kraft Hüfte» dauert neu 30 statt 45 Minuten");
  assert.match(aenderungInWorten(z({}), z({ title: "Kraft Rücken" })), /«Kraft Rücken» \(45 Min\) statt «Kraft Huefte»/);
  // Der Eintrag stammt von gestern, die Zeile traegt ihren Umlaut seit heute.
  const eintrag = { id: "1", grund: "Weniger Kraft.", art: "geaendert", datum: "2026-12-30", slot: "ganztags", vorher: z({}), nachher: z({ durationMin: 30 }) };
  assert.match(planMeldungText([eintrag], [{ date: "2026-12-30", title: "Kraft Hüfte", durationMin: 30 }], "2026-12-29") ?? "", /dauert neu 30 statt 45/);
  // Zweimal verschoben ist eine Verschiebung, auch wenn das eine Protokoll den Umlaut hat und das andere nicht.
  const wieder = [["2026-12-30", "2026-12-31", "Zu nah am Lauf."], ["2026-12-31", "2027-01-01", "Die Beine sind müde."]].map(([von, date, grund]) => ({
    ...eintrag, grund, art: "verschoben", vorher: z({ date: von }), nachher: z({ ...neu, date }),
  }));
  const text = planMeldungText(wieder, [{ date: "2027-01-01", title: "Kraft Hüfte", durationMin: 45 }], "2026-12-29") ?? "";
  assert.match(text, /\n- Fr 01\.01\.: «Kraft Hüfte» vom Mi 30\.12\. hierhin verschoben\. Zu nah am Lauf\. Die Beine sind müde\.\n\nPasst/);
});

test("Termine: Club, Partner und fester Termin werden im Plan erkannt, egal welche Seite Umlaute hat", () => {
  const basis = { datum: "2026-12-30", startTime: "18:30", typ: "locker", dauerMin: 60, status: "offen", eigeneAbsage: false, eingetragen: true };
  for (const [mit, titel, hinweis] of [["Laeufer Bern", "Huegelrunde", "Rueckentraining 19:30"], ["Läufer Bern", "Hügelrunde", "Rückentraining 19:30"]]) {
    for (const [name, runde, training] of [["Laeufer Bern", "Huegelrunde", "Rueckentraining"], ["Läufer Bern", "Hügelrunde", "Rückentraining"]]) {
      const zeile = { date: "2026-12-30", title: `Locker mit ${name}`, detail: "" };
      const partner = { ...basis, art: "partner", mit, titel: "" };
      const club = { ...basis, art: "runclub", mit, titel };
      for (const t of [partner, club]) {
        assert.equal(traegtTerminSicher(zeile, t), true, `${t.art}: ${mit} / ${name}`);
        assert.equal(decktTerminAb(zeile, t), true, `${t.art}: ${mit} / ${name}`);
      }
      assert.equal(decktTerminAb({ title: runde }, club), true, `${titel} / ${runde}`);
      assert.equal(decktTerminAb({ title: runde }, partner), false);
      assert.deepEqual(verwaisteGemeinsameEinheiten([zeile], [], [mit]).map((v) => v.date), ["2026-12-30"], "abgesagt heisst abgesagt");
      const fix = { sport: null, hinweis };
      assert.equal(decktFixenTerminAb({ title: `${training} im Verein` }, fix), true, `${hinweis} / ${training}`);
      assert.equal(fixAusdruecklichAbgesagt({ title: "Ruhetag", detail: `${training} ist abgesagt` }, fix), true, `${hinweis} / ${training}`);
    }
  }
});

test("«Für» am Anfang eines Termins sagt nichts: die Mindestlaenge zaehlt am ungefalteten Wort", () => {
  const club = { art: "runclub", datum: "2026-12-30", mit: "Süd", titel: "Für alle: Dienstagslauf", startTime: null, typ: "locker", dauerMin: 60, status: "offen", eigeneAbsage: false, eingetragen: true };
  assert.equal(decktTerminAb({ title: "Kraft", detail: "3 Sätze für den Rücken" }, club), false, "Titel des Laufs");
  assert.equal(decktTerminAb({ title: "Kraft", detail: "Südlich vom See" }, club), false, "Name des Clubs");
  const fix = { sport: null, hinweis: "Für das Team: Match" };
  assert.equal(decktFixenTerminAb({ title: "Kraft für den Rücken" }, fix), false);
  assert.equal(fixAusdruecklichAbgesagt({ title: "Ruhetag", detail: "Zeit für dich, der Lauf ist abgesagt" }, fix), false);
});

// ── DER ECHTE SCHREIBWEG ────────────────────────────────────────────────────

async function konto() {
  const id = randomUUID();
  await db.insert(users).values({ id, email: `umlaut-${id}@test.invalid`, name: "Umlaut" });
  await db.insert(athleteProfiles).values({ userId: id, sport: "laufsport", level: "amateur" });
  return id;
}
const weg = (id) => db.delete(users).where(eq(users.id, id));
const zeilen = (id, datum) => db.select().from(plannedWorkouts).where(and(eq(plannedWorkouts.userId, id), eq(plannedWorkouts.date, datum)));
const texte = async (id, datum) => (await zeilen(id, datum)).map((z) => [z.title, z.detail]);
/** Eine Zeile von frueher, am Schreibweg vorbei. */
const alteZeile = (id, datum) =>
  db.insert(plannedWorkouts).values({ userId: id, date: datum, day: "Mo", slot: "ganztags", title: "Kraft Huefte", detail: "3 Saetze je Seite, ruhig und gleichmaessig.", durationMin: 45, sessionTyp: "kraft", herkunft: "coach" });

test("Planung und Saat: Titel und Beschreibung stehen mit Umlauten im Plan", { skip: !LOKAL }, async () => {
  const id = await konto();
  try {
    await replacePlannedWorkouts(id, [
      { date: TAG(2), day: "Mo", title: "Kraft Huefte und Rumpf", detail: "10 Min Aufwaermen, dann 3 Saetze Liegestuetze.", sessionTyp: "kraft" },
      { date: TAG(3), day: "Di", title: "Dauerlauf Moeriken", detail: "Zuerst locker, dann gleichmaeßig ueber die Huegel, Trittfrequenz frei, Fueling testen.", sessionTyp: "z1z2" },
    ], HEUTE);
    assert.deepEqual(await texte(id, TAG(2)), [["Kraft Hüfte und Rumpf", "10 Min Aufwärmen, dann 3 Sätze Liegestütze."]]);
    assert.deepEqual(await texte(id, TAG(3)), [["Dauerlauf Moeriken", "Zuerst locker, dann gleichmässig über die Hügel, Trittfrequenz frei, Fueling testen."]]);

    await saeeStandardZeilen(id, [{ date: TAG(5), day: "Do", title: "Mobilitaet", detail: "15 Min fuer Ruecken und Schulterguertel.", sessionTyp: "z1z2" }]);
    assert.deepEqual(await texte(id, TAG(5)), [["Mobilität", "15 Min für Rücken und Schultergürtel."]]);
  } finally {
    await weg(id);
  }
});

test("Chat: ein gesetzter Tag traegt Umlaute, derselbe Text in Umschreibung aendert nichts mehr", { skip: !LOKAL }, async () => {
  const id = await konto();
  try {
    const einheit = { title: "Steigerungslaeufe", detail: "30 Min locker, dann 5 Steigerungslaeufe ueber 80 m, gleichmaessig schneller.", sessionTyp: "z1z2", durationMin: 40 };
    await executePlanEditTool(id, { operations: [{ action: "set", date: TAG(3), ...einheit }] });
    const gesetzt = [["Steigerungsläufe", "30 Min locker, dann 5 Steigerungsläufe über 80 m, gleichmässig schneller."]];
    assert.deepEqual(await texte(id, TAG(3)), gesetzt);

    const nochmals = await executePlanEditTool(id, { operations: [{ action: "edit", date: TAG(3), title: einheit.title, detail: einheit.detail }] });
    assert.match(nochmals, /steht schon genau so da/);
    assert.deepEqual(await texte(id, TAG(3)), gesetzt);
  } finally {
    await weg(id);
  }
});

test("eine alte Zeile bleibt, wie sie ist, bis jemand ihren Text schreibt", { skip: !LOKAL }, async () => {
  const id = await konto();
  try {
    await alteZeile(id, TAG(4));
    await replacePlannedWorkouts(id, [{ date: TAG(6), day: "Fr", title: "Lauf locker", detail: "40 Min locker.", sessionTyp: "z1z2" }], TAG(5));
    assert.deepEqual(await texte(id, TAG(4)), [["Kraft Huefte", "3 Saetze je Seite, ruhig und gleichmaessig."]]);

    // Nur die Dauer: die Beschreibung bleibt Wort fuer Wort (R-148).
    await executePlanEditTool(id, { operations: [{ action: "edit", date: TAG(4), durationMin: 30 }] });
    const [kuerzer] = await zeilen(id, TAG(4));
    assert.deepEqual([kuerzer.durationMin, kuerzer.detail], [30, "3 Saetze je Seite, ruhig und gleichmaessig."]);

    // Wer den Text berichtigt, wird nicht mit «steht schon so da» abgewiesen.
    await executePlanEditTool(id, { operations: [{ action: "edit", date: TAG(4), detail: "3 Sätze je Seite, ruhig und gleichmässig." }] });
    assert.deepEqual(await texte(id, TAG(4)), [["Kraft Hüfte", "3 Sätze je Seite, ruhig und gleichmässig."]]);
  } finally {
    await weg(id);
  }
});
