// Die Umplanung EINER Woche (lib/umplanung.ts): wann sie reicht, welche Tage sie anfassen darf, was sie dem
// Modell zeigt und was sie von seiner Antwort nimmt. Rein, ohne Datenbank. Alle Personen und Werte erfunden,
// alles in der Woche Mo 11.01. bis So 17.01.2027.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import {
  alsVorschlag, aenderbareZeilen, ausgefalleneZeilen, besser, BLOECKE_WEG, festeZeilen, fuehreZusammen, harteFielAus, KAPITEL_BESCHWERDE, KAPITEL_IMMER, KAPITEL_MX, kapitelAuszug,
  nochEinVersuch, offeneTage, REGELN_WEG, schlankerKontext, stehendeZeilen, umplanungsAnlaesse, umplanungsFrage, umplanungsKorrektur, umplanungSystem, umplanungsWeg, wirklichGeaendert,
} from "../lib/umplanung.ts";
import { planRefreshNeed, reichtUmplanung } from "../lib/plan.ts";
import { geplantAbTag, zuletztGeplantAm } from "../lib/planFenster.ts";

const ch = (iso, hhmm) => new Date(`${iso}T${hhmm}:00+01:00`);
/** Die Wochenplanung vom Sonntagabend davor. */
const GEPLANT = ch("2027-01-10", "18:31");
const DI = "2027-01-12", MI = "2027-01-13", SA = "2027-01-16", SO = "2027-01-17";

const tag = (date, outcome, mehr = {}) => ({ date, day: "", planned: "Schwelle 3x8 Min", outcome, actual: "", ...mehr });
const termin = (mehr = {}) => ({ datum: SA, startTime: "09:00", dauerMin: 90, typ: "lang", status: "zugesagt", mit: "Mia", eingetragen: true, eigeneAbsage: false, geaendertAm: ch(MI, "05:50"), ...mehr });
const absage = (datum, am) => ({ datum, sport: "mx", moeglich: false, grund: "die Strecke ist zu", am: am.toISOString(), quelle: "chat" });
const wade = (am, mehr = {}) => ({ id: "b1", art: "schmerz", ort: "linke Wade", sportarten: ["lauf"], stufe: "pause", seit: MI, stufeSeit: MI, verlauf: [], geaendertAm: am.toISOString(), ...mehr });
const anlaesse = (mehr = {}) => umplanungsAnlaesse({ heute: MI, zuletzt: GEPLANT, einhaltung: [], termine: [], ...mehr });
const arten = (l) => l.map((a) => `${a.art} ${a.datum}`);

// ── WAS PASSIERT IST ────────────────────────────────────────────────────────

test("Anlass ist, was seit dem letzten Plan dazwischenkam: Ausfall, Fahrtag, Verabredung, Beschwerde", () => {
  const l = anlaesse({
    einhaltung: [tag(DI, "ausgefallen", { note: "Musste länger arbeiten" })],
    termine: [termin()],
    verfuegbarkeit: [absage(SA, ch(MI, "05:00"))],
    beschwerden: [wade(ch(MI, "05:30"))],
  });
  assert.deepEqual(arten(l), [`ausfall ${DI}`, `fahrtag ${SA}`, `verabredung ${SA}`, `beschwerde ${MI}`]);
  assert.match(l[0].text, /«Schwelle 3x8 Min» ist ausgefallen\. Rueckmeldung: «Musste länger arbeiten»\./);
  assert.match(l[1].text, /Der Fahrtag ist abgesagt \(die Strecke ist zu\)/);
  assert.match(l[2].text, /mit Mia \(lang, 09:00 Uhr, 90 Min\) ist neu oder geaendert/);
});

test("kein Anlass: was der letzte Plan schon wusste, was niemand aufzeichnet, was nicht eingetragen oder schon vorbei ist", () => {
  // Der Plan entstand am Mittwochmorgen: der Ausfall vom Dienstag war bekannt.
  assert.deepEqual(anlaesse({ zuletzt: ch(MI, "05:00"), einhaltung: [tag(DI, "ausgefallen")] }), []);
  // Am Dienstagabend geplant, der Ausfall steht erst am Mittwoch fest.
  assert.equal(anlaesse({ zuletzt: ch(DI, "20:00"), einhaltung: [tag(DI, "ausgefallen")] }).length, 1);
  assert.deepEqual(anlaesse({ einhaltung: [tag(DI, "ausgefallen", { ohneAufzeichnung: true }), tag(DI, "gemacht"), tag(DI, "ruhetag"), tag(DI, "trotzdem trainiert"), tag(MI, "ausgefallen")] }), []);
  assert.equal(anlaesse({ einhaltung: [tag(DI, "teilweise", { actual: "20 Min" })] }).length, 1);
  const spaeter = ch(MI, "05:55");
  assert.deepEqual(anlaesse({ zuletzt: spaeter, termine: [termin()], verfuegbarkeit: [absage(SA, ch(MI, "05:00"))], beschwerden: [wade(ch(MI, "05:30"))] }), []);
  assert.deepEqual(anlaesse({ termine: [termin({ eingetragen: false }), termin({ datum: DI }), termin({ geaendertAm: null })] }), [], "eine offene Anfrage, ein vergangener Tag, ein Clublauf");
  assert.deepEqual(anlaesse({ beschwerden: [wade(ch(MI, "05:30"), { ende: MI })], verfuegbarkeit: [{ ...absage(SA, ch(MI, "05:00")), moeglich: true }] }), []);
  assert.match(anlaesse({ termine: [termin({ status: "abgesagt" })] })[0].text, /mit Mia ist abgesagt/);
});

test("R-61: bei hoher Dichte wird ein verpasster Tag uebersprungen — ein abgesagter Fahrtag nicht", () => {
  const l = anlaesse({ hoheDichte: true, einhaltung: [tag(DI, "ausgefallen")], verfuegbarkeit: [absage(SA, ch(MI, "05:00"))] });
  assert.deepEqual(arten(l), [`fahrtag ${SA}`]);
});

test("zuletzt geplant ist das Spaetere von beidem: der ganze Plan oder nur die Woche", () => {
  const frueh = ch(DI, "06:00"), spaet = ch(MI, "06:00");
  assert.equal(zuletztGeplantAm({ planLastRegeneratedAt: frueh, planUmgeplantAm: spaet }), spaet);
  assert.equal(zuletztGeplantAm({ planLastRegeneratedAt: spaet, planUmgeplantAm: frueh }), spaet);
  assert.equal(zuletztGeplantAm({ planLastRegeneratedAt: frueh }), frueh);
  assert.equal(zuletztGeplantAm({ planLastRegeneratedAt: null, planUmgeplantAm: spaet }), spaet);
  assert.equal(zuletztGeplantAm({}), null);
});

// ── KLEIN, VOLL ODER GAR NICHT ──────────────────────────────────────────────

const ausfall = (datum) => ({ art: "ausfall", datum, text: "x" });
const verabredung = (datum) => ({ art: "verabredung", datum, text: "x" });
const weg = (l, iso, hhmm, mehr = {}) => umplanungsWeg({ anlaesse: l, jetzt: ch(iso, hhmm), heute: iso, stunde: Number(hhmm.slice(0, 2)), anker: GEPLANT, heuteErledigt: false, ...mehr });
const spanne = (w) => (w.weg === "klein" ? `${w.fenster.von}/${w.fenster.bis}` : w.weg);

test("das Fenster beginnt heute; ab 10 Uhr bleibt der heutige Tag stehen, wenn nur Vergangenes der Anlass ist", () => {
  assert.equal(spanne(weg([ausfall(DI)], MI, "06:01")), `${MI}/${SO}`);
  assert.equal(spanne(weg([ausfall(DI)], MI, "09:59")), `${MI}/${SO}`);
  assert.equal(spanne(weg([ausfall(DI)], MI, "10:00")), `2027-01-14/${SO}`);
  assert.equal(spanne(weg([ausfall(DI)], MI, "06:01", { heuteErledigt: true })), `2027-01-14/${SO}`, "der Tag ist schon gelaufen");
  // Ein Termin oder eine Beschwerde von heute kann den heutigen Tag betreffen.
  assert.equal(spanne(weg([ausfall(DI), verabredung(SA)], MI, "14:00")), `${MI}/${SO}`);
  assert.equal(spanne(weg([{ art: "beschwerde", datum: MI, text: "x" }], MI, "14:00")), `${MI}/${SO}`);
});

test("am Sonntag: morgens ist noch der Tag zu retten, danach bleibt der Plan stehen, ohne das Modell zu fragen", () => {
  assert.equal(spanne(weg([ausfall(SA)], SO, "06:01")), `${SO}/${SO}`);
  assert.equal(spanne(weg([ausfall(SA)], SO, "12:01")), "keiner");
});

test("was in der Vorwoche ausfiel, ist verfallen: die neue Woche wusste es schon", () => {
  const anker = ch(SO, "18:31");
  assert.equal(spanne(weg([ausfall(SO)], "2027-01-18", "06:01", { anker })), "keiner");
  // Kommt etwas von dieser Woche dazu, zaehlt nur das.
  const w = weg([ausfall(SO), verabredung("2027-01-21")], "2027-01-18", "06:01", { anker });
  assert.equal(spanne(w), "2027-01-18/2027-01-24");
  assert.deepEqual(w.anlaesse.map((a) => a.art), ["verabredung"]);
});

test("eine spaetere Woche wird ganz umgeplant, zwei Wochen zugleich sind Sache des Neuaufbaus", () => {
  assert.equal(spanne(weg([verabredung("2027-01-20")], MI, "06:01")), "2027-01-18/2027-01-24");
  assert.equal(spanne(weg([verabredung(SA), verabredung("2027-01-20")], MI, "06:01")), "voll");
  assert.equal(spanne(weg([ausfall(DI), verabredung("2027-01-20")], MI, "06:01")), "voll");
});

test("eine Beschwerde reicht bis ans Ende der genau geplanten Tage: am Sonntagabend gehoert die neue Woche dazu", () => {
  const b = [{ art: "beschwerde", datum: SO, text: "x" }];
  assert.equal(spanne(weg(b, SO, "19:00", { anker: ch(SO, "18:31") })), `${SO}/2027-01-24`);
  assert.equal(spanne(weg(b, SO, "17:00")), `${SO}/${SO}`, "vor der Wochenplanung nur der Rest dieser Woche");
});

test("der Neuaufbau ist zustaendig, wenn die Wochenplanung faellig ist oder niemand einen Anlass findet", () => {
  assert.equal(spanne(weg([ausfall(SA)], SO, "19:00")), "voll");
  assert.equal(spanne(weg([ausfall("2027-01-18")], "2027-01-19", "06:01")), "voll", "sie laesst sich bis Dienstag nachholen");
  assert.equal(spanne(weg([], MI, "06:01")), "voll");
});

// ── DIE ZEILEN ──────────────────────────────────────────────────────────────

const zeile = (id, date, mehr = {}) => ({ id, date, title: `Einheit ${id}`, detail: "40 Min locker.", slot: "ganztags", sessionTyp: "z1z2", durationMin: 40, arbeitMin: null, startTime: null, watchEligible: true, watchPlan: { sport: "running" }, pinned: false, ...mehr });
const FENSTER = { von: MI, genauBis: SO, bis: SO };
const WOCHE = [
  zeile("mo", "2027-01-11"),
  zeile("di", DI, { title: "Schwelle 3x8 Min", sessionTyp: "schwelle", arbeitMin: 24 }),
  zeile("mi", MI),
  zeile("do-am", "2027-01-14", { slot: "am", pinned: true, title: "Kraft mit Jan" }),
  zeile("do-pm", "2027-01-14", { slot: "pm" }),
  zeile("sa", SA),
  zeile("so", SO, { title: "Langer Lauf", durationMin: 80 }),
  zeile("mo2", "2027-01-18"),
  zeile("mi2", "2027-01-20", { pinned: true }),
  zeile("do2", "2027-01-21"),
];
const ids = (l) => l.map((z) => z.id);

test("ein vereinbarter Tag ist als Ganzes zu, auch die zweite Einheit daneben", () => {
  assert.deepEqual([...offeneTage(WOCHE, FENSTER)], [MI, "2027-01-15", SA, SO]);
  assert.deepEqual(ids(aenderbareZeilen(WOCHE, FENSTER)), ["mi", "sa", "so"]);
  // Die ersten drei Tage danach sind dabei: harte Tage brauchen Abstand auch ueber den Sonntag hinweg.
  assert.deepEqual(ids(festeZeilen(WOCHE, FENSTER)), ["do-am", "do-pm", "mo2", "mi2"]);
});

test("beim Schreiben stehen alle Zeilen fest, deren Tag niemand geaendert hat", () => {
  assert.deepEqual(ids(stehendeZeilen(WOCHE, FENSTER, new Set([SA]))), ["mi", "do-am", "do-pm", "so", "mo2", "mi2"]);
  // Eine vereinbarte Zeile bleibt fest, auch wenn ihr Tag genannt waere.
  assert.ok(ids(stehendeZeilen(WOCHE, FENSTER, new Set(["2027-01-14"]))).includes("do-am"));
});

test("aus der Antwort zaehlt nur, was offen ist und danach wirklich anders dasteht", () => {
  const bisher = aenderbareZeilen(WOCHE, FENSTER).map(alsVorschlag);
  const offen = offeneTage(WOCHE, FENSTER);
  const gleich = { ...bisher[0], detail: "40 Min   locker. " };
  const zu = { ...alsVorschlag(WOCHE[4]), title: "Rad statt Lauf" };
  const danach = { ...alsVorschlag(WOCHE[7]), title: "Anders" };
  const vergangen = { ...alsVorschlag(WOCHE[0]), title: "Anders" };
  assert.deepEqual(wirklichGeaendert(bisher, [gleich, zu, danach, vergangen], offen), []);
  const neu = { ...bisher[1], title: "Rad locker", watchSport: "cycling" };
  const dazu = { ...alsVorschlag(zeile("fr", "2027-01-15")), title: "Schwelle 3x8 Min" };
  assert.deepEqual(wirklichGeaendert(bisher, [gleich, neu, dazu], offen).map((w) => w.date), [SA, "2027-01-15"]);
  // Nur die Uhr betrifft es auch: dieselbe Einheit, aber eine andere Sportart im Protokoll.
  assert.equal(wirklichGeaendert(bisher, [{ ...bisher[1], watchSport: "cycling" }], offen).length, 1);
});

test("genannte Tage werden ganz ersetzt, alle anderen bleiben Wort fuer Wort", () => {
  const bisher = [zeile("a", MI, { slot: "am" }), zeile("b", MI, { slot: "pm" }), zeile("c", SA)].map(alsVorschlag);
  const neu = [{ ...bisher[0], slot: null, title: "Neu" }];
  const danach = fuehreZusammen(bisher, neu);
  assert.deepEqual(danach.map((w) => w.title), ["Neu", "Einheit c"]);
  assert.equal(danach[1], bisher[2]);
  assert.deepEqual(fuehreZusammen(bisher, []), bisher, "eine leere Liste laesst die Woche stehen");
});

// ── DER ZWEITE VERSUCH ──────────────────────────────────────────────────────

test("ein zweiter Versuch nur, wenn der Vorschlag etwas Festes neu bricht oder nichts behob", () => {
  const g = (fest, dazu = []) => ({ fest, alle: [...fest, ...dazu] });
  assert.equal(nochEinVersuch(g([]), g([])), false);
  assert.equal(nochEinVersuch(g([]), g(["Umfang"])), true);
  assert.equal(nochEinVersuch(g([]), g([], ["zu wenig harte Einheiten"])), false, "eine harte Einheit darf verfallen");
  assert.equal(nochEinVersuch(g(["a", "b"]), g(["a"])), false, "was schon so dastand und weniger wurde");
  assert.equal(nochEinVersuch(g(["a"]), g(["a"])), true, "nichts behoben");
  assert.equal(nochEinVersuch(g(["a"]), g(["b"])), true);
  assert.equal(besser(g(["a"]), g(["a", "b"])), true);
  assert.equal(besser(g(["a"]), g(["a"], ["k"])), true, "bei gleich viel Festem zaehlt der Rest");
  assert.equal(besser(g(["a"]), g(["a"])), false);
  assert.equal(besser(g(["a", "b"]), g(["a"], ["k", "l"])), false, "zuerst das Feste");
});

// ── WAS DAS MODELL SIEHT ────────────────────────────────────────────────────

test("jeder weggelassene Block und jede weggelassene Regel gibt es wirklich, und jedes Kapitel auch", async () => {
  const lib = new URL("../lib/", import.meta.url);
  const quellen = ["", "engines/"].flatMap((d) => readdirSync(new URL(d, lib)).filter((f) => f.endsWith(".ts") && f !== "umplanung.ts").map((f) => readFileSync(new URL(d + f, lib), "utf8"))).join("\n");
  for (const b of BLOECKE_WEG) assert.ok(quellen.includes(`## ${b}`), `kein Block «${b}» mehr: sein neuer Name ginge ungefragt mit`);
  const { planSystemRahmen } = await import("../lib/phasePlan.ts");
  const { frameworkDocFuerPlanung } = await import("../lib/frameworkDoc.ts");
  const rahmen = planSystemRahmen(), dokument = frameworkDocFuerPlanung();
  for (const r of REGELN_WEG) assert.ok(rahmen.includes(`\n${r}`), `keine Regel «${r}» mehr`);
  const kapitel = [...KAPITEL_IMMER, ...KAPITEL_BESCHWERDE, ...KAPITEL_MX];
  for (const k of kapitel) {
    const t = kapitelAuszug(dokument, [k]);
    assert.match(t, new RegExp(`^#{2,4} ${k.replaceAll(".", "\\.")}\\.? `), `Kapitel ${k} fehlt`);
    assert.ok(t.length > 200, `Kapitel ${k} ist leer`);
  }
  assert.equal(kapitelAuszug(dokument, ["5.5"]).match(/^#{2,4} /gm).length, 1, "nur das Kapitel selbst, nicht das naechste");

  const system = umplanungSystem(rahmen, kapitelAuszug(dokument, kapitel));
  for (const r of REGELN_WEG) assert.ok(!system.includes(`\n${r}`), r);
  assert.ok(system.length < rahmen.length / 5, `${system.length} von ${rahmen.length} Zeichen`);
  // Die Regeln zur Ausfuehrung, zum Umfang und zu den internen Grundlagen gehen mit.
  const { INTERNE_GRUNDLAGEN_KURZ } = await import("../lib/internesWissen.ts");
  const { DETAIL_REGEL } = await import("../lib/nurAusfuehrung.ts");
  for (const pflicht of [INTERNE_GRUNDLAGEN_KURZ, DETAIL_REGEL]) assert.ok(system.includes(pflicht), pflicht.slice(0, 60));
  // Und keine Regel, die bleibt, schickt das Modell in einen Block, den es nicht bekommt.
  for (const b of BLOECKE_WEG) assert.ok(!system.includes(`## ${b}`), `ein Verweis auf «${b}» blieb stehen`);
});

test("der schlanke Kontext laesst Bekanntes weg und kuerzt die Tageslisten, nichts sonst", () => {
  const k = [
    "## Athletenprofil", "Name: Lea",
    "## Letzte Trainings", "- Di 2027-01-12: Schwelle", "  Runde 1", "- So 2026-12-20: Dauerlauf", "  Runde 1 alt", "Summe: 2",
    "## Gesundheitsdaten", "- Mi 2027-01-13: 7 h", "- Di 2027-01-05: 6 h",
    "## Ernährung heute", "Haferflocken",
    "## Wiedereinstieg (gerechnet aus den Trainingstagen, Abschnitt 11)", "Nicht aktiv.",
    "## Ueberlastung (gerechnet)", "Drei Wochen auffaellig",
    "## Etwas Neues", "geht mit",
  ].join("\n");
  assert.equal(
    schlankerKontext(k, MI),
    ["## Athletenprofil", "Name: Lea", "## Letzte Trainings", "- Di 2027-01-12: Schwelle", "  Runde 1", "Summe: 2", "## Gesundheitsdaten", "- Mi 2027-01-13: 7 h", "## Ueberlastung (gerechnet)", "Drei Wochen auffaellig", "## Etwas Neues", "geht mit"].join("\n"),
  );
});

test("die Frage zeigt die Woche Tag fuer Tag: was vorbei ist, was fest ist, was sich aendern darf, was passiert ist", () => {
  const basis = { kontext: "## Athletenprofil\nLea", heute: MI, fenster: FENSTER, zeilen: WOCHE, einhaltung: [tag("2027-01-11", "gemacht", { planned: "Einheit mo", actual: "40 Min" }), tag(DI, "ausgefallen", { note: "Musste länger arbeiten" })], anlaesse: anlaesse({ einhaltung: [tag(DI, "ausgefallen")] }) };
  const t = umplanungsFrage({ ...basis, verstoesse: [] });
  const teil = (von, bis) => t.slice(t.indexOf(von), bis ? t.indexOf(bis) : undefined);
  const vorbei = teil("Vorbei:", "Was ausfiel");
  assert.match(vorbei, /Einheit mo → gemacht \(40 Min\)/);
  assert.match(vorbei, /Schwelle 3x8 Min → ausgefallen — «Musste länger arbeiten»/);
  assert.match(teil("Was ausfiel, im Wortlaut:", "Vereinbart, bleibt:"), /"title":"Schwelle 3x8 Min".*"arbeitMin":24/, "verlegen heisst woertlich uebernehmen");
  const fest = teil("Vereinbart, bleibt:", "Diese Tage darfst du aendern:");
  assert.match(fest, /morgens: Kraft mit Jan/);
  assert.match(fest, /abends: Einheit do-pm/);
  const offen = teil("Diese Tage darfst du aendern:", "Danach (nur zum Mitlesen):");
  assert.deepEqual([...offen.matchAll(/"date":"([^"]+)"/g)].map((m) => m[1]), [MI, SA, SO]);
  assert.match(offen, /15\.01\.: noch nichts geplant/);
  assert.match(teil("Danach (nur zum Mitlesen):", "## Was passiert ist"), /Einheit mo2/);
  assert.match(teil("## Was passiert ist"), /«Schwelle 3x8 Min» ist ausgefallen/);
  assert.ok(!t.includes("## Was am bisherigen Plan jetzt nicht mehr stimmt"));
  assert.match(t, /Pass die Woche von 2027-01-13 bis 2027-01-17 an und liefere nur die Tage, die sich aendern\.$/);

  const mit = umplanungsFrage({ ...basis, verstoesse: ["Zu viel Umfang"] });
  assert.match(mit, /## Was am bisherigen Plan jetzt nicht mehr stimmt\n- Zu viel Umfang/);
  // Beginnt die Aenderung erst morgen, steht der heutige Tag unter «Vorbei» und ist zu.
  const morgen = umplanungsFrage({ ...basis, fenster: { ...FENSTER, von: "2027-01-14" }, verstoesse: [] });
  assert.match(morgen, /Einheit mi, 40 Min \[z1z2\] \(heute, bleibt\)/);
  assert.ok(!morgen.includes(`"date":"${MI}"`));
});

test("am Doppeltag gilt die Einheit, die ausfiel: nur eine harte wird zurueckverlangt", () => {
  const zeilen = [
    { id: "am", date: DI, slot: "am", title: "Lockerer Dauerlauf", detail: "", sessionTyp: "z1z2" },
    { id: "pm", date: DI, slot: "pm", title: "Schwelle 3x8 Min", detail: "", sessionTyp: "schwelle" },
  ];
  const fiel = (planned) => anlaesse({ einhaltung: [tag(DI, "ausgefallen", { planned })] });
  assert.deepEqual(ausgefalleneZeilen(fiel("Lockerer Dauerlauf"), zeilen).map((z) => z.id), ["am"]);
  assert.equal(harteFielAus(fiel("Lockerer Dauerlauf"), zeilen), false);
  assert.equal(harteFielAus(fiel("Schwelle 3x8 Min"), zeilen), true);
  assert.equal(harteFielAus(anlaesse({ termine: [termin()] }), zeilen), false, "eine Verabredung laesst nichts ausfallen");
});

test("der Nachsatz zum zweiten Versuch nennt, was geaendert war und was dagegen spricht", () => {
  const t = umplanungsKorrektur([alsVorschlag(WOCHE[5])], ["Zwei harte Tage hintereinander"]);
  assert.match(t, /\(geaendert: Sa 16\.01\.\)/);
  assert.match(t, /\n- Zwei harte Tage hintereinander\n/);
  assert.match(umplanungsKorrektur([], ["x"]), /\(nichts geaendert\)/);
});

// ── WANN DIE WOCHE REICHT ───────────────────────────────────────────────────

const PROFIL = { coachIntroCompleted: true, planLastRegeneratedAt: GEPLANT, planLastAttemptAt: GEPLANT, planUmgeplantAm: null, trainingSkeleton: null, settingsChangedAt: null };
/** planRefreshNeed am Mittwoch, mit benannten Werten statt der langen Reihe. */
const bedarf = (o = {}) =>
  planRefreshNeed({ ...PROFIL, ...o.profil }, "planBis" in o ? o.planBis : "2027-01-24", MI, o.einhaltung ?? [], o.rennen ?? [], false, [{ date: DI }], o.jeWoche ?? 5, o.termine ?? [], null, [], o.beschwerdeAm ?? null, null);
const RENNEN = { date: "2027-02-14", priority: "A", updatedAt: ch(MI, "05:40") };

test("eine Woche betreffen Ausfall, abgesagter Fahrtag, Verabredung und Beschwerde — sonst nichts", () => {
  for (const [name, o] of [
    ["Ausfall", { einhaltung: [tag(DI, "ausgefallen")] }],
    ["Fahrtag", { profil: { verfuegbarkeit: [absage(SA, ch(MI, "05:00"))] } }],
    ["Verabredung", { termine: [termin()] }],
    ["Beschwerde", { beschwerdeAm: ch(MI, "05:30") }],
  ]) {
    const n = bedarf(o);
    assert.deepEqual([n.needed, n.klein], [true, true], name);
    // Derselbe Anlass nach der Umplanung: angesehen. Und der Stand der Woche zaehlt, nicht nur der Neuaufbau.
    const danach = bedarf({ ...o, profil: { ...o.profil, planUmgeplantAm: ch(MI, "06:01"), planLastAttemptAt: GEPLANT } });
    assert.equal(danach.needed, false, `${name}: nach der Umplanung`);
  }
  for (const [name, o] of [
    ["neues Rennen", { rennen: [RENNEN] }],
    ["Einstellungen", { profil: { settingsChangedAt: ch(MI, "05:30") } }],
    ["Plan reicht nicht mehr", { planBis: "2027-01-15" }],
    ["noch kein Plan", { planBis: null }],
  ]) {
    const n = bedarf(o);
    assert.deepEqual([n.needed, n.klein], [true, undefined], name);
  }
});

test("was der Planlauf um 00:01 Uhr geplant hat, gehoert zum neuen Tag: derselbe Ausfall plant in der naechsten Nacht nicht noch einmal", () => {
  // Nach der Weltzeit ist es dann noch der Vortag, im Sommer bis 02:00 Uhr.
  assert.equal(geplantAbTag(ch(MI, "00:02"), MI), true);
  assert.equal(geplantAbTag(new Date("2027-07-14T01:58:00+02:00"), "2027-07-14"), true);
  assert.equal(geplantAbTag(ch(DI, "23:58"), MI), false, "vor Mitternacht war der Tag nicht vorbei");
  assert.equal(geplantAbTag(ch("2027-01-14", "05:00"), MI), true, "ein spaeterer Plan kennt ihn auch");
  assert.equal(geplantAbTag(null, MI), false, "nie geplant");

  const DO = "2027-01-14", ausfall = [tag(DI, "ausgefallen")];
  const amDonnerstag = (profil) => planRefreshNeed({ ...PROFIL, ...profil }, "2027-01-24", DO, ausfall, [], false, [{ date: DI }], 5);
  for (const wann of [{ planUmgeplantAm: ch(MI, "00:02") }, { planLastRegeneratedAt: ch(MI, "00:02") }]) {
    assert.equal(amDonnerstag({ ...wann, planLastAttemptAt: ch(MI, "00:02") }).needed, false, Object.keys(wann)[0]);
  }
  // Am Dienstag kurz vor Mitternacht geplant: der Ausfall war noch nicht bekannt.
  assert.equal(amDonnerstag({ planUmgeplantAm: ch(DI, "23:58"), planLastAttemptAt: ch(DI, "23:58") }).klein, true);
  // Der Anlass fuer das Modell folgt demselben Tag, sonst nennt ihn die naechste Umplanung noch einmal.
  assert.deepEqual(anlaesse({ zuletzt: ch(MI, "00:02"), einhaltung: ausfall }), []);
  assert.equal(anlaesse({ zuletzt: ch(DI, "23:58"), einhaltung: ausfall }).length, 1);
});

test("ein neues Rennen und neue Einstellungen stossen auch nach einer Umplanung an: die Woche kennt sie nicht", () => {
  const umgeplant = { planUmgeplantAm: ch(MI, "05:59"), planLastAttemptAt: ch(MI, "05:59") };
  assert.equal(bedarf({ rennen: [RENNEN], profil: umgeplant }).needed, true);
  assert.equal(bedarf({ profil: { ...umgeplant, settingsChangedAt: ch(MI, "05:30") } }).needed, true);
});

test("die Woche reicht nicht, wenn auch sonst etwas ansteht oder der letzte Versuch scheiterte", () => {
  const nichts = { needed: false, reason: "" };
  const woche = bedarf({ einhaltung: [tag(DI, "ausgefallen")] });
  assert.equal(reichtUmplanung(woche, nichts, { planLastRegenerationError: null }), true);
  assert.equal(reichtUmplanung(woche, bedarf({ rennen: [RENNEN] }), { planLastRegenerationError: null }), false);
  assert.equal(reichtUmplanung(woche, nichts, { planLastRegenerationError: "Zeitüberschreitung" }), false);
  assert.equal(reichtUmplanung(bedarf({ rennen: [RENNEN] }), nichts, { planLastRegenerationError: null }), false);
  assert.equal(reichtUmplanung({ ...woche, needed: false }, nichts, { planLastRegenerationError: null }), false);
});

const lies = (p) => readFileSync(new URL(p, import.meta.url), "utf8");
/** Die Argumente eines Aufrufs, ohne Kommentare, an den Kommas der obersten Ebene getrennt. */
function argumente(code, ab) {
  const s = code.slice(ab).replace(/\/\/[^\n]*/g, "");
  const raus = [];
  let tiefe = 0, teil = "";
  for (const c of s.slice(s.indexOf("("))) {
    if ("([{".includes(c) && tiefe++ === 0) continue;
    if (")]}".includes(c) && --tiefe === 0) break;
    if (c === "," && tiefe === 1) {
      raus.push(teil);
      teil = "";
    } else teil += c;
  }
  return [...raus, teil].map((t) => t.replace(/\s+/g, " ").trim()).filter(Boolean);
}

test("die Planpflege fragt zweimal dasselbe, beim zweiten Mal ohne die vier Anlaesse der Woche", () => {
  const route = lies("../app/api/cron/plan-review/route.ts");
  const erste = route.indexOf("planRefreshNeed(", route.indexOf("const need = "));
  const a = argumente(route, erste), b = argumente(route, route.indexOf("planRefreshNeed(", erste + 1));
  assert.equal(a.length, 13);
  assert.equal(b.length, a.length, "ein neuer Ausloeser gehoert in beide Aufrufe");
  const anders = a.flatMap((x, i) => (x === b[i] ? [] : [[i, b[i]]]));
  assert.deepEqual(anders, [
    [0, "{ ...planProfil, verfuegbarkeit: null }"],
    [3, "undefined"],
    [8, "undefined"],
    [11, "null"],
  ]);
});

test("nur eine Woche verlangt, wer eine Spur hinterlaesst, an der die Umplanung den Anlass findet", () => {
  const dateien = ["lib", "app"].flatMap((d) => readdirSync(new URL(`../${d}/`, import.meta.url), { recursive: true }).filter((f) => /\.tsx?$/.test(f)).map((f) => `../${d}/${f.replaceAll("\\", "/")}`));
  const rufer = dateien.filter((f) => f !== "../lib/plan.ts" && /\bdeferUmplanung\(/.test(lies(f))).sort();
  assert.deepEqual(rufer, ["../lib/fahrtagAntwort.ts", "../lib/injuryTool.ts", "../lib/partnerActions.ts", "../lib/settingsTool.ts"]);
  // Was keine Spur laesst, plant ganz neu: die zurueckgenommene Absage, die abgeschlossene Beschwerde, die geloeschte Verabredung.
  assert.match(lies("../lib/fahrtagAntwort.ts"), /if \(moeglich\) deferPlanRegeneration\(userId, "Fahrtag doch möglich"\);/);
  assert.match(lies("../lib/injuryTool.ts"), /if \(ergebnis\.abgeschlossen\) deferPlanRegeneration\(/);
  assert.match(lies("../lib/partnerActions.ts"), /if \(v\.datum && !geloescht\) \{\s*deferUmplanung\(/);
});
