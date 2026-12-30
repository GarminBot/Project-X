// Der Wochenvertrag (lib/wochenvertrag.ts): was eine Kalenderwoche Montag bis
// Sonntag enthalten muss — und ob sie es tut.
//
// Anlass (Audit der Planerstellung, 10.11.2026): Kraft war bei Coach-Plaenen eine
// Bitte im Prompt. Ohne Skelett-Rolle "athletik" fehlte sie in 9 von 28 Wochen,
// bei Fynn in drei von fuenf, und keine Stelle zaehlte sie je Kalenderwoche.
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  KRAFT_MIN_JE_WOCHE,
  bilanzBlock,
  bilanzZeile,
  istKraftZeile,
  kraftBefund,
  kraftNetzInhalt,
  kraftNetzKandidaten,
  kraftNetzTag,
  qualitaetBefund,
  wendeRegelnAn,
  wochenBilanzen,
  wochenvertragAuftrag,
} from "../lib/wochenvertrag.ts";
import { nurAusfuehrung } from "../lib/nurAusfuehrung.ts";

const SOLL = { kraft: { min: 1, ziel: 2, grund: "Test" }, qualitaet: { min: 1, max: 2 }, ausnahmen: [] };
const soll = (s = SOLL) => () => s;
const z = (date, sessionTyp, o = {}) => ({ date, title: o.title ?? sessionTyp, detail: "", sessionTyp, durationMin: o.durationMin ?? (sessionTyp === "ruhe" ? 0 : 60), ...o });

// Mo 16.11.2026 bis So 22.11.2026 — die Woche aus Fynns Audit, ohne Kraft.
const TAGE = ["2026-11-16", "2026-11-17", "2026-11-18", "2026-11-19", "2026-11-20", "2026-11-21", "2026-11-22"];
const OHNE_KRAFT = [
  z(TAGE[0], "z1z2", { durationMin: 45 }),
  z(TAGE[1], "schwelle", { durationMin: 60 }),
  z(TAGE[2], "z1z2", { durationMin: 50 }),
  z(TAGE[3], "z1z2", { durationMin: 55 }),
  z(TAGE[4], "ruhe"),
  z(TAGE[5], "z1z2", { durationMin: 95 }), // der Long Run
  z(TAGE[6], "z1z2", { durationMin: 40 }),
];
const VOR_DER_WOCHE = "2026-11-15"; // Sonntag davor: alle sieben Tage liegen in der Zukunft
const bilanz = (zeilen, o = {}) => wochenBilanzen({ zeilen, heute: VOR_DER_WOCHE, soll: soll(), ...o });

test("Kraft ist ueber den Typ definiert; der Titel zaehlt nur ohne Typ (Befund K-7)", () => {
  assert.equal(KRAFT_MIN_JE_WOCHE, 1);
  assert.equal(istKraftZeile({ sessionTyp: "kraft", title: "Ganzkoerper" }), true);
  // Frueher "Typ ODER Titel": das war eine Rad-Einheit.
  assert.equal(istKraftZeile({ sessionTyp: "hit", title: "Kraftausdauer Rad (HIT)" }), false);
  assert.equal(istKraftZeile({ sessionTyp: "ruhe", title: "Ruhetag — Kraft morgen" }), false);
  // Altbestand ohne Typ: der Titel entscheidet, auch bei Rumpf und Nordic, die die alte Regex nicht kannte.
  assert.equal(istKraftZeile({ sessionTyp: null, title: "Rumpf + Unterarmstuetz" }), true);
  assert.equal(istKraftZeile({ sessionTyp: undefined, title: "Nordic Curls + Plyo" }), true);
  assert.equal(istKraftZeile({ sessionTyp: undefined, title: "Lockerer Lauf" }), false);
  // Gekoppelt: das Schema hat EINEN Typ je Zeile, "Kraft + Ride" steht als z1z2 im Plan (K-5).
  // Ohne das meldete die Bilanz "keine Kraft", und das Netz legte eine zweite daneben.
  assert.equal(istKraftZeile({ sessionTyp: "z1z2", title: "Kraft + lockerer Ride" }), true);
  assert.equal(istKraftZeile({ sessionTyp: "fix", title: "Athletik im Verein" }), true);
  assert.equal(istKraftZeile({ sessionTyp: "schwelle", title: "Schwelle + Krafttraining" }), true);
  // ... aber nur mit einem eindeutigen Kraft-Wort: ein Rumpf-Anhaengsel am Lauf ist keine Krafteinheit.
  assert.equal(istKraftZeile({ sessionTyp: "z1z2", title: "Lockerer Lauf + Rumpfstabi" }), false);
  // "Kraftausdauer" ist Ausdauer — mit und ohne Typ.
  assert.equal(istKraftZeile({ sessionTyp: undefined, title: "Kraftausdauer Rad" }), false);
  assert.equal(istKraftZeile({ sessionTyp: "z1z2", title: "Kraftausdauer am Berg" }), false);
});

test("die Bilanz zaehlt je KALENDERWOCHE Montag bis Sonntag", () => {
  const zwei = [
    ...OHNE_KRAFT,
    z("2026-11-23", "kraft"), // die Folgewoche hat Kraft
    ...["24", "25", "26", "27", "28", "29"].map((d) => z(`2026-11-${d}`, "z1z2")),
  ];
  const [a, b] = bilanz(zwei);
  assert.equal(a.montag, "2026-11-16");
  assert.equal(a.sonntag, "2026-11-22");
  assert.equal(a.kraft.ist, 0);
  assert.equal(b.montag, "2026-11-23");
  assert.equal(b.kraft.ist, 1);
  assert.equal(a.vollstaendig, true);
  assert.equal(a.qualitaet.ist, 1);
  // Ueber "die ersten sieben Tage ab dem 18.11." stuende die Kraft vom 23.11. in der ERSTEN Woche.
  assert.deepEqual(b.kraft.tage, ["2026-11-23"]);
});

test("ausgefallene Kraft zaehlt nicht; erledigte (Aktivitaet) schon — auch ohne Planzeile", () => {
  const mitAusfall = OHNE_KRAFT.map((r) => (r.date === TAGE[3] ? z(TAGE[3], "kraft", { outcome: "ausgefallen" }) : r));
  const [b] = bilanz(mitAusfall);
  assert.equal(b.kraft.ist, 0);
  assert.deepEqual(b.kraft.ausgefallen, [TAGE[3]]);
  const [c] = bilanz(OHNE_KRAFT, { kraftErledigt: new Set([TAGE[2]]) });
  assert.equal(c.kraft.ist, 1, "die aufgezeichnete Kraft vom Mittwoch zaehlt");
});

test("Beurteilbarkeit: eine angebrochene Woche weiss nichts ueber ihren vergangenen Teil", () => {
  const ab = OHNE_KRAFT.filter((r) => r.date >= TAGE[2]); // Mi bis So
  const unbekannt = wochenBilanzen({ zeilen: ab, heute: TAGE[2], soll: soll() })[0];
  assert.equal(unbekannt.angebrochen, true);
  assert.equal(unbekannt.vergangenesBekannt, false);
  assert.equal(kraftBefund(unbekannt), null, "ohne Wissen ueber Mo und Di wird nicht behauptet, die Kraft fehle");
  // Die Aufzeichnung allein beweist nicht, dass am Montag und Dienstag keine Kraft war:
  // wer sie ohne Uhr macht, haette sonst jede Woche "keine Kraft" und eine zweite vom Netz.
  const nurAufzeichnung = wochenBilanzen({ zeilen: ab, heute: TAGE[2], soll: soll(), kraftErledigt: new Set() })[0];
  assert.equal(nurAufzeichnung.vergangenesBekannt, false);
  assert.equal(kraftBefund(nurAufzeichnung), null);
  assert.equal(nurAufzeichnung.qualitaet.minBeurteilbar, false);
  // Mit den vergangenen Planzeilen der Woche ist sie beurteilbar.
  const bekannt = wochenBilanzen({ zeilen: OHNE_KRAFT, heute: TAGE[2], soll: soll(), vergangenesGeliefert: true })[0];
  assert.equal(bekannt.vergangenesBekannt, true);
  assert.ok(kraftBefund(bekannt));
  // Stand am Dienstag eine Kraft im Plan und ist nicht als ausgefallen gemeldet, fehlt nichts — auch ohne Aufzeichnung.
  const amDienstag = OHNE_KRAFT.map((r) => (r.date === TAGE[1] ? z(TAGE[1], "kraft") : r));
  const geplant = wochenBilanzen({ zeilen: amDienstag, heute: TAGE[2], soll: soll(), vergangenesGeliefert: true })[0];
  assert.equal(geplant.kraft.ist, 1);
  assert.equal(kraftBefund(geplant), null);
  // ... gemeldet ausgefallen, fehlt sie.
  const ausgefallen = OHNE_KRAFT.map((r) => (r.date === TAGE[1] ? z(TAGE[1], "kraft", { outcome: "ausgefallen" }) : r));
  const [fehlt] = wochenBilanzen({ zeilen: ausgefallen, heute: TAGE[2], soll: soll(), vergangenesGeliefert: true });
  assert.match(kraftBefund(fehlt).athletenText, /Ausgefallen ist sie am Di 17\.11\.$/);
  // Ein Tag, an dem nichts weichen muss: das Datum endet schon mit einem Punkt.
  const leer = kraftBefund({ ...fehlt, netz: [{ datum: TAGE[6], modus: "frei" }] });
  assert.match(leer.athletenText, /Am ehesten passt sie auf So 22\.11\. Ausgefallen ist sie/);
  assert.match(leer.text, /Am ehesten passt sie auf: So 22\.11\.(?!\.)/);
});

test("kraftBefund: eine ausgeplante Woche ist eine WARNUNG, eine halbe nur ein HINWEIS", () => {
  const [voll] = bilanz(OHNE_KRAFT);
  const f = kraftBefund(voll);
  assert.equal(f.stufe, "warnung");
  assert.equal(f.woche, "2026-11-16");
  assert.match(f.text, /keine Krafteinheit geplant/);
  assert.match(f.text, /Kraft nie auf null/);
  assert.deepEqual(f.behebbar, voll.freieTage);
  // Der Platz heisst, was er ist: am Sonntag muesste die lockere Einheit weichen.
  assert.match(f.text, /Am ehesten passt sie auf: So 22\.11\. \(an Stelle der lockeren Einheit\)/);
  assert.doesNotMatch(f.text, /ohne Konflikt/);
  // Fuer /plan derselbe Befund in den Worten des Athleten: echte Umlaute, keine Regelnummer.
  assert.equal(
    f.athletenText,
    "In der Woche ab Mo 16.11. steht keine Krafteinheit im Plan. Eine Einheit pro Woche hält die Kraft und schützt vor Verletzungen. Am ehesten passt sie auf So 22.11. (an Stelle der lockeren Einheit).",
  );
  assert.doesNotMatch(f.athletenText, /R-\d|Abschnitt|ae|oe|ue|ß/);
  // Passt sie nirgends ohne Umbau, sagt der Befund das, statt zu schweigen.
  const zu = kraftBefund(bilanz(OHNE_KRAFT.map((r) => ({ ...r, pinned: true })))[0]);
  assert.match(zu.text, /Kein Tag nimmt sie ohne Umbau auf/);

  const [halb] = bilanz(OHNE_KRAFT.slice(0, 4));
  assert.equal(halb.vollstaendig, false);
  assert.equal(kraftBefund(halb).stufe, "hinweis");
  assert.match(kraftBefund(halb).text, /noch nicht im Plan/);

  const mitKraft = bilanz(OHNE_KRAFT.map((r) => (r.date === TAGE[3] ? z(TAGE[3], "kraft") : r)));
  assert.equal(kraftBefund(mitKraft[0]), null);

  const erhalt = kraftBefund(voll, { erhalt: true });
  assert.match(erhalt.text, /Erhaltungsdosis/);
});

// Eine Untergrenze ueber eins: Fitness (R-157) oder vereinbart.
const ZWEI = { ...SOLL, kraft: { min: 2, ziel: 2, grund: "Test" } };
const mitKraftAm = (...i) => OHNE_KRAFT.map((r, n) => (i.includes(n) ? z(r.date, "kraft") : r));

test("zwei Krafteinheiten verlangt: der Befund zaehlt sie, und kein Satz sagt, eine genuege", () => {
  const befund = (zeilen, o) => kraftBefund(bilanz(zeilen, { soll: soll(ZWEI) })[0], o);
  const eine = befund(mitKraftAm(3));
  assert.equal(eine.stufe, "warnung");
  assert.match(eine.text, /1 von mindestens 2 Krafteinheiten geplant\. Verlangt sind in dieser Woche mindestens 2\. Am ehesten passt eine weitere auf: So 22\.11\./);
  assert.equal(eine.athletenText, "In der Woche ab Mo 16.11. steht 1 von mindestens 2 Krafteinheiten im Plan. Am ehesten passt eine weitere auf So 22.11. (an Stelle der lockeren Einheit).");
  const keine = befund(OHNE_KRAFT);
  assert.equal(keine.athletenText, "In der Woche ab Mo 16.11. steht keine Krafteinheit im Plan. Vorgesehen sind mindestens 2. Am ehesten passen sie auf So 22.11. (an Stelle der lockeren Einheit).");
  for (const f of [eine, keine, befund(mitKraftAm(3), { erhalt: true })]) {
    assert.doesNotMatch(`${f.text} ${f.athletenText}`, /[Ee]ine Einheit pro Woche|1x\/Woche/);
    assert.doesNotMatch(f.athletenText, /R-\d|Abschnitt|ae|oe|ue|ß/);
  }
  assert.equal(befund(mitKraftAm(0, 3)), null);
  const ausgefallen = mitKraftAm(3).concat({ ...z(TAGE[2], "kraft"), outcome: "ausgefallen" });
  assert.match(befund(ausgefallen).athletenText, / Ausgefallen am Mi 18\.11\.$/);
});

test("die zweite Krafteinheit haelt Abstand zur ersten; nur direkt daneben Platz heisst leicht", () => {
  const netz = (zeilen) => bilanz(zeilen, { soll: soll(ZWEI) })[0].netz;
  // Kraft am Samstag: der Sonntag (die kuerzeste lockere) liegt daneben, der Montag nicht.
  const amSamstag = netz(mitKraftAm(5));
  assert.equal(amSamstag[0].datum, TAGE[0]);
  // Kraft am Montag und Donnerstag gepinnt frei: bleibt nur ein Nachbartag, dann in der leichten Fassung.
  const nurDaneben = netz(mitKraftAm(3).map((r) => (r.date === TAGE[2] || r.sessionTyp === "kraft" ? r : { ...r, pinned: true })));
  assert.deepEqual(nurDaneben.map((k) => [k.datum, k.vorSchwelle]), [[TAGE[2], true]]);
  // Zwei Ruhetage: der mit Abstand geht vor, obwohl der andere frueher kommt.
  const zweiRuhetage = netz(mitKraftAm(3).map((r, i) => (i === 2 || i === 5 ? z(r.date, "ruhe") : r)));
  assert.deepEqual(zweiRuhetage.filter((k) => k.modus === "ruhetag").map((k) => k.datum), [TAGE[5], TAGE[2], TAGE[4]]);
  // Auch die Aufzeichnung zaehlt, und der Sonntag vor der Woche.
  const nachSonntag = bilanz([z(VOR_DER_WOCHE, "kraft"), ...mitKraftAm(3)], { soll: soll(ZWEI) }).find((b) => b.montag === TAGE[0]);
  assert.ok(!nachSonntag.netz.some((k) => k.datum === TAGE[0]), "der Montag liegt neben der Kraft vom Sonntag");
  // Ohne Kraft in der Woche bleibt die Reihenfolge, wie sie war.
  assert.deepEqual(bilanz(OHNE_KRAFT, { soll: soll(ZWEI) })[0].netz, bilanz(OHNE_KRAFT)[0].netz);
});

test("Ausnahmen nehmen die Kraft aus der Pflicht — der Taper und der Deload nicht", () => {
  const mit = (art, gilt) => bilanz(OHNE_KRAFT, { soll: soll({ ...SOLL, ausnahmen: [{ art, von: TAGE[0], bis: TAGE[6], grund: `Grund ${art}`, gilt }] }) })[0];
  assert.equal(kraftBefund(mit("krank", ["kraft", "qualitaet"])), null);
  assert.equal(mit("krank", ["kraft", "qualitaet"]).kraft.ausgenommen, "Grund krank");
  assert.equal(kraftNetzTag(mit("krank", ["kraft", "qualitaet"])), null, "das Netz traegt in einer Krankheitswoche nichts ein");
  assert.ok(kraftBefund(mit("taper", ["qualitaet"])), "R-66: im Taper wird die Kraft nie auf null gesetzt");
  assert.ok(kraftBefund(mit("deload", ["qualitaet"])));
  // Die Qualitaet dagegen ist im Deload ausgenommen.
  assert.equal(mit("deload", ["qualitaet"]).qualitaet.ausgenommen, "Grund deload");
  assert.equal(mit("krank", ["kraft", "qualitaet"]).qualitaet.ausgenommen, "Grund krank");
});

test("das Netz waehlt den besten freien Tag — und nie einen geschuetzten", async (t) => {
  await t.test("Fynns Woche: nur ein Ruhetag, also ersetzt es die KUERZESTE lockere Einheit (nie den Long Run)", () => {
    const [b] = bilanz(OHNE_KRAFT);
    const k = kraftNetzTag(b);
    assert.equal(k.modus, "ersetzt");
    assert.equal(k.datum, TAGE[6], "So 22.11. mit 40 Min ist die kuerzeste");
    assert.equal(k.ersetzt.durationMin, 40);
    assert.ok(!b.netz.some((x) => x.datum === TAGE[5]), "der Long Run (95 Min) bleibt");
    assert.ok(!b.netz.some((x) => x.datum === TAGE[4]), "der einzige Ruhetag bleibt Ruhetag");
    assert.ok(!b.netz.some((x) => x.datum === TAGE[1]), "die Schwelle bleibt");
  });

  await t.test("mit zwei Ruhetagen wird einer zum Kraft-Tag, bevor eine Einheit geopfert wird", () => {
    const zwei = OHNE_KRAFT.map((r) => (r.date === TAGE[0] ? z(TAGE[0], "ruhe") : r)); // Mo und Fr frei
    const k = kraftNetzTag(bilanz(zwei)[0]);
    assert.equal(k.modus, "ruhetag");
    // Der Montag liegt direkt vor der Schwelle (Di) — der Freitag ist der bessere Tag.
    assert.equal(k.datum, TAGE[4]);
    assert.ok(bilanz(zwei)[0].netz.some((x) => x.datum === TAGE[0]), "der Montag bleibt eine Moeglichkeit, nur die schlechtere");
  });

  await t.test("nie am Tag vor HIT oder Wettkampf", () => {
    const hit = OHNE_KRAFT.map((r) => (r.date === TAGE[1] ? z(TAGE[1], "hit") : r)); // Di HIT => Mo gesperrt
    const [b] = bilanz(hit);
    assert.ok(!b.netz.some((x) => x.datum === TAGE[0]), "Mo liegt direkt vor dem HIT");
    const wett = OHNE_KRAFT.map((r) => (r.date === TAGE[6] ? z(TAGE[6], "wettkampf") : r)); // So Wettkampf => Sa gesperrt
    assert.ok(!bilanz(wett)[0].netz.some((x) => x.datum === TAGE[5]));
  });

  await t.test("der Sonntag bleibt frei, wenn am Montag der FOLGEWOCHE eine harte Einheit steht", () => {
    // Die Kandidaten sahen nur die Zeilen der eigenen Woche: fuer den Sonntag war der Montag danach unsichtbar.
    const [b] = bilanz([...OHNE_KRAFT, z("2026-11-23", "hit")]);
    assert.ok(!b.netz.some((x) => x.datum === TAGE[6]), "So 22.11. liegt direkt vor dem HIT vom Mo 23.11.");
    assert.equal(kraftNetzTag(b).datum, TAGE[0], "die naechstkuerzere lockere Einheit (Mo, 45 Min)");
  });

  await t.test("gepinnte Tage, feste Termine und das Skelett schuetzen", () => {
    const gepinnt = OHNE_KRAFT.map((r) => (r.date === TAGE[6] ? { ...r, pinned: true } : r));
    assert.equal(kraftNetzTag(bilanz(gepinnt)[0]).datum, TAGE[0], "der Sonntag ist vereinbart: die naechstkuerzere (Mo, 45) kommt dran");
    const fix = OHNE_KRAFT.map((r) => (r.date === TAGE[6] ? z(TAGE[6], "fix", { durationMin: 40 }) : r));
    assert.ok(!bilanz(fix)[0].netz.some((x) => x.datum === TAGE[6]));
    const gesperrt = bilanz(OHNE_KRAFT, { gesperrteWochentage: new Set(["So"]) })[0];
    assert.ok(!gesperrt.netz.some((x) => x.datum === TAGE[6]), "das Skelett reserviert den Sonntag");
    const anker = bilanz(OHNE_KRAFT, { geschuetzt: (r) => r.date === TAGE[6] })[0];
    assert.ok(!anker.netz.some((x) => x.datum === TAGE[6]), "ein Anker wird nie gestrichen");
    const wettkampfTag = bilanz(OHNE_KRAFT, { gesperrteTage: new Set([TAGE[6]]) })[0];
    assert.ok(!wettkampfTag.netz.some((x) => x.datum === TAGE[6]));
  });

  await t.test("ein Doppeltag wird nicht umgebaut, und eine ausgehoehlte Woche bleibt unberuehrt", () => {
    const paar = OHNE_KRAFT.flatMap((r) => (r.date === TAGE[6] ? [z(TAGE[6], "z1z2", { slot: "am", durationMin: 30 }), z(TAGE[6], "z1z2", { slot: "pm", durationMin: 30 })] : [r]));
    assert.ok(!bilanz(paar)[0].netz.some((x) => x.datum === TAGE[6]), "ein Paar umzubauen hiesse Zeilen samt Uhr-Eintraegen zu verschieben");
    // Zwei Trainingstage: Kraft wuerde die Woche aushoehlen (es bleiben keine zwei anderen Einheiten).
    const duenn = [z(TAGE[0], "z1z2"), z(TAGE[1], "schwelle"), ...TAGE.slice(2).map((d) => z(d, "ruhe"))];
    const [b] = bilanz(duenn);
    assert.equal(b.netz.find((x) => x.modus === "ersetzt"), undefined);
  });

  await t.test("fehlt nichts, tut das Netz nichts", () => {
    const [b] = bilanz(OHNE_KRAFT.map((r) => (r.date === TAGE[3] ? z(TAGE[3], "kraft") : r)));
    assert.equal(kraftNetzTag(b), null);
  });

  await t.test("kraftNetzKandidaten ist eine reine Funktion der Woche", () => {
    const k = kraftNetzKandidaten({ montag: TAGE[0], sonntag: TAGE[6] }, OHNE_KRAFT, VOR_DER_WOCHE);
    assert.equal(k[0].datum, TAGE[6]);
    // Heute zaehlt nicht mehr: nur Tage NACH heute.
    assert.ok(!kraftNetzKandidaten({ montag: TAGE[0], sonntag: TAGE[6] }, OHNE_KRAFT, TAGE[6]).some((x) => x.datum <= TAGE[6]));
  });
});

test("der Inhalt der Erhaltungseinheit ist EINER, mit Nordic nur fuer Sprint/Pivot-Sportarten", () => {
  const lauf = kraftNetzInhalt({ sprintPivot: false, erhalt: false });
  assert.equal(lauf.sessionTyp, "kraft");
  assert.equal(lauf.durationMin, 30);
  assert.doesNotMatch(lauf.detail, /Nordic/);
  // Nur die Ausfuehrung (lib/nurAusfuehrung.ts): kein "Ergänzt, weil …" und kein Bezug auf die harte Einheit.
  assert.equal(nurAusfuehrung(lauf.detail), lauf.detail);
  assert.doesNotMatch(lauf.detail, /Ergänzt|weil|harten Einheit/);
  assert.match(lauf.detail, /5–8 Wiederholungen mit schwerem/);
  const fussball = kraftNetzInhalt({ sprintPivot: true, erhalt: true });
  assert.match(fussball.detail, /Nordic Hamstring Curls/);
  assert.match(fussball.title, /Erhaltung/);
  // Einsteiger und anatomische Anpassung: leichte Lasten statt schwerer Saetze.
  const leicht = kraftNetzInhalt({ sprintPivot: false, erhalt: false, leicht: true });
  assert.match(leicht.detail, /10–15 sauberen Wiederholungen/);
  assert.doesNotMatch(leicht.detail, /schwerem/);
  // DIESER TEXT STEHT IM PLAN DES ATHLETEN: keine Regel- oder Abschnittsnummer
  // (die Trainingsgrundlagen sind intern) und echte Umlaute statt Umschrift.
  for (const t of [lauf, fussball, leicht]) {
    assert.doesNotMatch(`${t.title} ${t.detail}`, /R-\d|Abschnitt|\(\d+\.\d+\)/, "keine Regelnummer im Plantext");
    assert.doesNotMatch(`${t.title} ${t.detail}`, /ae|oe|ue|ß/, "echte Umlaute, kein ß");
  }
});

test("vereinbarte Wochenzahlen ersetzen die Standardwerte — und vergessen sich mit ihrem Datum", () => {
  const mo = TAGE[0];
  const so = TAGE[6];
  const kraft2 = wendeRegelnAn(SOLL, [{ typ: "kraft", min: 2 }], mo, so);
  assert.equal(kraft2.kraft.min, 2);
  assert.equal(kraft2.kraft.ziel, 2);
  assert.match(kraft2.kraft.grund, /vereinbart/);

  const qual = wendeRegelnAn(SOLL, [{ typ: "qualitaet", min: 2, max: 2 }], mo, so);
  assert.deepEqual(qual.qualitaet, { min: 2, max: 2, vereinbart: true }, "Erichs zwei Reize pro Woche — als Abmachung markiert");
  const nurMin = wendeRegelnAn({ ...SOLL, qualitaet: { min: 1, max: 1 } }, [{ typ: "qualitaet", min: 2 }], mo, so);
  assert.deepEqual(nurMin.qualitaet, { min: 2, max: 2, vereinbart: true }, "das Maximum zieht mit, damit die Woche nicht zugleich zu voll und zu leer ist");

  // "diese Woche keine Kraft": eine Ausnahme mit Ende.
  const pause = wendeRegelnAn(SOLL, [{ typ: "kraft", min: 0, bis: "2026-11-22", grund: "Knie" }], mo, so);
  assert.equal(pause.kraft.min, 1, "die Untergrenze bleibt im Soll stehen ...");
  assert.equal(pause.ausnahmen.at(-1).art, "regel", "... die Ausnahme hebt sie auf");
  assert.match(pause.ausnahmen.at(-1).grund, /Knie/);
  const abgelaufen = wendeRegelnAn(SOLL, [{ typ: "kraft", min: 0, bis: "2026-11-15" }], mo, so);
  assert.deepEqual(abgelaufen.ausnahmen, [], "ein Ende vor dem Montag gilt nicht mehr");

  // Die juengste Regel einer Art gewinnt.
  const mehrere = wendeRegelnAn(SOLL, [{ typ: "kraft", min: 3 }, { typ: "kraft", min: 2 }], mo, so);
  assert.equal(mehrere.kraft.min, 2);
  assert.deepEqual(wendeRegelnAn(SOLL, null, mo, so), SOLL);
  // Eine Regel mit Kraft 0 laesst die Bilanz die Kraft nicht mehr verlangen.
  const [b] = bilanz(OHNE_KRAFT, { soll: soll(pause) });
  assert.equal(kraftBefund(b), null);
});

test("die Zeile und der Block fuer den Coach", () => {
  const [b] = bilanz(OHNE_KRAFT);
  const zeile = bilanzZeile(b);
  assert.match(zeile, /Kraft 0 von 1 \(Phase sieht 2 vor\)/);
  assert.match(zeile, /passt auf/);
  assert.match(zeile, /Qualitaet 1 \(vorgesehen: 1 bis 2\)/);
  const block = bilanzBlock([b], VOR_DER_WOCHE);
  assert.match(block, /^## Wochenbilanz/);
  assert.match(block, /plane sie in diese Woche/);
  // Vergangene Wochen stehen nicht im Block.
  assert.equal(bilanzBlock([b], "2026-12-01"), "");
});

test("der Auftrag des Neuaufbaus nennt je Woche die Zahl — und sagt, dass Kraft keine Verhandlungsmasse ist", () => {
  const text = wochenvertragAuftrag({ soll: soll(), heute: "2026-11-18", tage: 14 });
  assert.match(text, /^\n\n## Wochenvertrag fuer diesen Plan/);
  assert.match(text, /Kraft mindestens 1 \(die Phase sieht 2 vor\)/);
  assert.match(text, /Qualitaetsreize \(Schwelle\/HIT\) 1 bis 2/);
  assert.match(text, /keine Verhandlungsmasse/);
  assert.match(wochenvertragAuftrag({ soll: soll(ZWEI), heute: "2026-11-18", tage: 7 }), /Kraft mindestens 2 ·/);
  // 18.11. bis 01.12.: drei Kalenderwochen
  assert.equal((text.match(/^- /gm) ?? []).length, 3);
  const mitAusnahme = wochenvertragAuftrag({
    soll: soll({ ...SOLL, ausnahmen: [{ art: "deload", von: "2026-11-23", bis: "2026-11-29", grund: "Entlastungswoche", gilt: ["qualitaet"] }] }),
    heute: "2026-11-18",
    tage: 14,
  });
  assert.match(mitAusnahme, /keine Qualitaetsgrenzen \(Entlastungswoche\)/);
  const bisher = wochenBilanzen({ zeilen: [z("2026-11-16", "kraft"), z("2026-11-17", "hit")], heute: "2026-11-18", soll: soll(), vergangenesGeliefert: true })[0];
  assert.match(wochenvertragAuftrag({ soll: soll(), heute: "2026-11-18", tage: 14, bisher }), /bis gestern in dieser Woche \(Plan und Aufzeichnung\): Kraft 1, Qualitaet 1/);
  assert.equal(wochenvertragAuftrag({ soll: () => ({ kraft: null, qualitaet: null, ausnahmen: [] }), heute: "2026-11-18", tage: 14 }), "");
});

test("das Netz gibt nie eine Qualitaetseinheit her — auch nicht, wenn sie als z1z2 getippt ist (MX) —, und nie eine ohne Dauer oder eine ausgefallene", () => {
  // Die Bilanz zaehlt eine MX-Einheit als Qualitaet, egal wie das Modell sie getippt hat. Das Netz fragte das nicht.
  // Der Titel nennt das Motorrad absichtlich nicht: an einem Fahrtag traegt das Netz seit dem 22.12.2026
  // ohnehin nie Kraft ein (eigener Test unten), hier geht es um die Frage istQualitaet allein.
  const istQualitaet = (r) => r.sessionTyp === "hit" || r.sessionTyp === "schwelle" || /kiesgrube/i.test(r.title);
  const mx = OHNE_KRAFT.map((r) => (r.date === TAGE[6] ? z(TAGE[6], "z1z2", { title: "Kiesgrube Balm", durationMin: 40 }) : r));
  assert.equal(kraftNetzTag(bilanz(mx)[0]).datum, TAGE[6], "ohne die Frage waere der Moto-Tag (40 Min) die kuerzeste lockere Einheit");
  const [b] = bilanz(mx, { istQualitaet });
  assert.ok(!b.netz.some((x) => x.datum === TAGE[6]), "der Moto-Tag wird nicht hergegeben");
  assert.equal(b.qualitaet.ist, 2, "und zaehlt in derselben Bilanz als Qualitaet");

  // Der Tag davor bleibt kraftfrei: Moto am Donnerstag, alle anderen kurzen Einheiten sind lang gemacht.
  const moDo = OHNE_KRAFT.map((r) =>
    r.date === TAGE[3] ? z(TAGE[3], "z1z2", { title: "Kiesgrube Balm", durationMin: 55 }) : r.date === TAGE[0] || r.date === TAGE[6] ? { ...r, durationMin: 90 } : r,
  );
  assert.deepEqual(bilanz(moDo, { istQualitaet })[0].netz, [], "Mi (50 Min) laege direkt vor dem Moto-Tag");
  assert.equal(kraftNetzTag(bilanz(moDo)[0]).datum, TAGE[2], "ohne die Frage waere es der Mittwoch");

  // Ohne Dauer ist nicht bekannt, ob es der lange Lauf ist: "keine Dauer" galt als kurz — und als die kuerzeste.
  const ohneDauer = OHNE_KRAFT.map((r) => (r.date === TAGE[6] ? { ...r, title: "Long Run", durationMin: null } : r));
  assert.ok(!bilanz(ohneDauer)[0].netz.some((x) => x.datum === TAGE[6]));
  // Eine als ausgefallen gemeldete Einheit ist kein Platz, an dem etwas "ersetzt" wird.
  const ausgefallen = OHNE_KRAFT.map((r) => (r.date === TAGE[6] ? { ...r, outcome: "ausgefallen" } : r));
  assert.ok(!bilanz(ausgefallen)[0].netz.some((x) => x.datum === TAGE[6]));
});

test("das Netz traegt nie Kraft an einem Fahrtag ein, am Vorabend nur die leichte Fassung und zuletzt (Fynn, 22.12.2026)", () => {
  // Der Moto-Tag waere mit 40 Minuten die kuerzeste lockere Einheit der Woche.
  const mx = OHNE_KRAFT.map((r) => (r.date === TAGE[6] ? z(TAGE[6], "z1z2", { title: "Moto Balm", durationMin: 40 }) : r));
  const netz = bilanz(mx)[0].netz;
  assert.ok(netz.length > 0, "es gibt einen anderen Platz");
  assert.ok(!netz.some((x) => x.datum === TAGE[6]), "nie am Fahrtag");
  // Gefahren, ohne dass es im Plan stand (aufgezeichnet oder Rennen): derselbe Schutz.
  const ohneMoto = OHNE_KRAFT.map((r) => (r.date === TAGE[6] ? { ...r, durationMin: 40 } : r));
  assert.ok(bilanz(ohneMoto)[0].netz.some((x) => x.datum === TAGE[6]), "Gegenprobe: ohne Fahrt ist der Tag ein Platz");
  assert.ok(!bilanz(ohneMoto, { fahrtage: new Set([TAGE[6]]) })[0].netz.some((x) => x.datum === TAGE[6]));
  // Bleibt nur der Tag davor, ist es die leichte Fassung.
  const nurDavor = OHNE_KRAFT.map((r) =>
    r.date === TAGE[3] ? z(TAGE[3], "z1z2", { title: "Moto Balm", durationMin: 55 }) : r.date === TAGE[0] || r.date === TAGE[6] ? { ...r, durationMin: 90 } : r,
  );
  const letzter = kraftNetzTag(bilanz(nurDavor)[0]);
  assert.equal(letzter.datum, TAGE[2]);
  assert.equal(letzter.vorSchwelle, true, "vor dem Fahren nur leicht");
});

test("eine VEREINBARTE Qualitaetszahl bindet auch nach unten — der Standardwert bleibt ein Hinweis", () => {
  // OHNE_KRAFT hat eine Schwelle. Vereinbart sind zwei Reize pro Woche (Erich, 10.11.2026).
  const vereinbart = { ...SOLL, qualitaet: { min: 2, max: 2, vereinbart: true } };
  const f = qualitaetBefund(bilanz(OHNE_KRAFT, { soll: soll(vereinbart) })[0]);
  assert.equal(f.woche, TAGE[0]);
  assert.match(f.text, /1 harte Einheit \(Schwelle oder HIT\) geplant — VEREINBART sind 2 je Woche/);
  assert.match(f.text, /eine Abmachung mit dem Athleten/);
  // Fuer /plan dieselbe Aussage in den Worten des Athleten — kein Auftrag ans Modell, keine Umschrift.
  assert.equal(
    f.athletenText,
    "In der Woche ab Mo 16.11. steht 1 harte Einheit im Plan. Abgemacht sind 2 pro Woche. Sag es dem Coach im Chat: er plant die fehlende ein oder erklärt, warum diese Woche davon abweicht.",
  );
  assert.doesNotMatch(f.athletenText, /VEREINBART|Skelett|Athleten|plane |sag ihm|ae|oe|ue|ß|R-\d/);
  // Null Einheiten: "keine harte Einheit", nicht "keine harte Einheiten".
  const null0 = qualitaetBefund(bilanz(OHNE_KRAFT.map((r) => (r.sessionTyp === "schwelle" ? z(r.date, "z1z2") : r)), { soll: soll(vereinbart) })[0]);
  assert.match(null0.text, /: keine harte Einheit \(Schwelle oder HIT\) geplant/);
  assert.match(null0.athletenText, /steht keine harte Einheit im Plan\. Abgemacht sind 2 pro Woche\./);
  // Derselbe Stand ohne Abmachung: kein Verstoss (Check 6 macht daraus einen Hinweis).
  assert.equal(qualitaetBefund(bilanz(OHNE_KRAFT, { soll: soll({ ...SOLL, qualitaet: { min: 2, max: 2 } }) })[0]), null);
  // Erfuellt, mit Ausnahme, oder noch nicht ausgeplant: nichts.
  const zwei = OHNE_KRAFT.map((r) => (r.date === TAGE[3] ? z(TAGE[3], "hit") : r));
  assert.equal(qualitaetBefund(bilanz(zwei, { soll: soll(vereinbart) })[0]), null);
  const deload = { ...vereinbart, ausnahmen: [{ art: "deload", von: TAGE[0], bis: TAGE[6], grund: "Entlastungswoche", gilt: ["qualitaet"] }] };
  assert.equal(qualitaetBefund(bilanz(OHNE_KRAFT, { soll: soll(deload) })[0]), null, "weniger als vereinbart ist in der Entlastungswoche die Absicht");
  assert.equal(qualitaetBefund(bilanz(OHNE_KRAFT.slice(0, 4), { soll: soll(vereinbart) })[0]), null, "eine halbe Woche wird nicht beurteilt");
});

test("die Erholung nach einem Wettkampf gehoert nicht dem Netz: der Tag danach und die Ruhetage, die daran anschliessen", () => {
  // Der Fall aus der Produktion (11.11.2026, nur gelesen): A-Wettkampf am Sonntag, Montag und Dienstag
  // "Ruhetag nach dem Rennen", Freitag der feste Ruhetag. Das Netz haette die Kraft auf den Dienstag gelegt.
  const RENNEN = "2026-11-15";
  const woche = [
    z(TAGE[0], "ruhe", { title: "Ruhetag nach dem Rennen" }),
    z(TAGE[1], "ruhe", { title: "Ruhetag nach dem Rennen" }),
    z(TAGE[2], "z1z2", { title: "Lockeres Laufen mit Antritten", durationMin: 35 }),
    z(TAGE[3], "z1z2", { title: "Lockeres Laufen", durationMin: 40 }),
    z(TAGE[4], "ruhe"),
    z(TAGE[5], "z1z2", { title: "Lockeres Laufen mit Antritten", durationMin: 45 }),
    z(TAGE[6], "z1z2", { title: "Lockeres Laufen", durationMin: 30 }),
  ];
  const skelett = new Set(["Mo", "Fr"]);
  const ohne = bilanz(woche, { gesperrteWochentage: skelett })[0];
  assert.equal(kraftNetzTag(ohne).datum, TAGE[1], "ohne die Regel faellt die Kraft auf den zweiten Ruhetag nach dem Rennen");
  const mit = bilanz(woche, { gesperrteWochentage: skelett, renntage: new Set([RENNEN]) })[0];
  assert.ok(!mit.netz.some((k) => k.datum === TAGE[0] || k.datum === TAGE[1]), JSON.stringify(mit.netz));
  assert.deepEqual([kraftNetzTag(mit).datum, kraftNetzTag(mit).modus], [TAGE[6], "ersetzt"], "bleibt die kuerzeste lockere Einheit am Sonntag");

  // Der Tag NACH dem Wettkampf ist gesperrt, was auch immer dort steht — auch ein kurzes Auslaufen.
  const auslaufen = woche.map((r) => (r.date === TAGE[0] ? z(TAGE[0], "z1z2", { title: "Auslaufen", durationMin: 20 }) : r));
  assert.ok(!bilanz(auslaufen, { renntage: new Set([RENNEN]) })[0].netz.some((k) => k.datum === TAGE[0]));
  // Ein Ruhetag NACH einem Trainingstag schliesst nicht mehr an den Wettkampf an: der Freitag bleibt ein Platz.
  const frei = bilanz(woche, { renntage: new Set([RENNEN]) })[0];
  assert.ok(frei.netz.some((k) => k.datum === TAGE[4] && k.modus === "ruhetag"), JSON.stringify(frei.netz));
  // Ohne Wettkampf in der Naehe aendert die Regel nichts.
  assert.deepEqual(bilanz(woche, { gesperrteWochentage: skelett, renntage: new Set(["2026-10-04"]) })[0].netz, ohne.netz);
});
