// Nach der Rueckfrage genuegt ein Ja oder ein Knopf, um ueber das Hoechste der Woche zu gehen
// (29.12.2026, Entscheid Fynn; lib/engines/umfangZustimmung.ts, lib/planAenderungNetz.ts).
//
// Der Anlass: der Coach nannte die Grenze und bot drei Knoepfe an, der Athlet tippte den mit der hoeheren
// Zahl, und das Werkzeug lehnte ab, weil als Beleg nur ein Zitat aus mindestens zwei Woertern galt.
import { after, test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import "./hook.mjs";

const { umfangZustimmung } = await import("../lib/engines/umfangZustimmung.ts");
const { ablehnungsText, entscheide, rechnungsText, ueberDieWoche } = await import("../lib/planAenderung.ts");
const { stehtDa, zitatBelegt } = await import("../lib/festeRegelnPruefung.ts");
const { fragtNach, wartetAufAntwort } = await import("../lib/engines/quickReply.ts");
const { bezugsMontag } = await import("../lib/wochenumfang.ts");
const { shiftIsoDate, wochenMontag } = await import("../lib/time.ts");
const { KNOPF_TITEL_MAX } = await import("../lib/whatsappFassung.ts");

const JETZT = new Date("2026-10-05T18:00:00Z");
/** Die Woche steht bei 170 Minuten, hoechstens 180. Mit der Ausfahrt von 90 statt 40 Minuten waeren es 220. */
const WOCHE = { jetzt: 170, grenzen: [{ minuten: 220, hoechstens: 180 }], einheiten: [90] };
/** Coach und Athlet im Wechsel, der letzte Satz vor einer Minute. Eine Zahl davor setzt, vor wie vielen Minuten es war. */
const verlauf = (...saetze) => saetze.map(([wer, content, vor], i) => ({ role: wer === "er" ? "user" : "assistant", content, createdAt: new Date(JETZT.getTime() - (vor ?? saetze.length - i) * 60_000) }));
const sagt = (frage, antwort, woche = WOCHE) => umfangZustimmung(verlauf(["er", "Mach die Ausfahrt 90 Min"], ["coach", frage], ["er", antwort]), woche, JETZT);

const FRAGE = "Die Ausfahrt am Freitag auf 90 Minuten: damit kämst du diese Woche auf 220 Minuten, vorgesehen sind höchstens 180. Willst du sie trotzdem so?";
const ZWEI_WEGE =
  "90 Minuten gehen diese Woche nicht durch: das wären 220 Min, höchstens 180 sind drin. Zwei Wege:\n- **50 Minuten** am Freitag, dann sind es genau 180\n- **90 Minuten**, dafür fällt der lockere Lauf heute weg, dann landest du bei 185 Min\nWas soll ich eintragen?";
const KNOEPFE = "\n\n[[antworten: 50 Min | 90 Min, Lauf weg | Trotzdem 220 Min]]";

// ── WAS GENUEGT ─────────────────────────────────────────────────────────────

test("Auf die Rueckfrage mit beiden Zahlen genuegt ein kurzes Ja", () => {
  for (const a of ["ja", "Ja!", "ok", "👍", "Passt", "Ja bitte, trag es ein", "Mach das", "🎤 Ja, mach das.", "trotzdem", "Ich fahre sie trotzdem", "90", "Ja, 220", "ja, am 28.", "Ja, Samstag um 10 Uhr"]) {
    assert.equal(sagt(FRAGE, a), "ja", a);
  }
  assert.equal(sagt("Das wären 220 Min, die Grenze liegt bei 180. Das mache ich nur auf dein ausdrückliches Ja.", "ja"), "ja", "ohne Fragezeichen");
  assert.equal(sagt("Damit bist du 40 Minuten über der Grenze von 180. Trotzdem eintragen?", "ja"), "ja", "der Abstand zur Grenze sagt es auch");
  assert.equal(sagt("Mit 90 am Freitag wären es 220, und rein gehen höchstens 180. Soll ich sie so eintragen?", "ja"), "ja", "Zahlen ohne Einheit");
  assert.equal(sagt("Willst du die 220 Min trotzdem, ohne etwas zu kürzen? Höchstens wären 180.", "ja"), "ja");
});

test("Ein Knopf genuegt, wenn er den vollen Wunsch meint", () => {
  assert.equal(sagt(`${FRAGE}\n\n[[antworten: 220 Min | Bei 180 bleiben]]`, "220 Min"), "ja");
  assert.equal(sagt(ZWEI_WEGE + KNOEPFE, "Trotzdem 220 Min"), "ja");
  assert.equal(sagt("Das wären 220 Min, höchstens gehen 180.\n[[antworten: So eintragen | Bei 180 bleiben]]", "So eintragen"), "ja");
  assert.equal(sagt("90 Min gehen nicht durch: das wären 220 Min, höchstens 180. Wie lang soll sie werden?\n[[antworten: 50 Min | 90 Min]]", "90 Min"), "ja", "er waehlt die Einheit, die ihm eben abgelehnt wurde");
  for (const [frage, a] of [
    [`${FRAGE}\n\n[[antworten: 220 Min | Bei 180 bleiben]]`, "Bei 180 bleiben"],
    [ZWEI_WEGE + KNOEPFE, "50 Min"],
    [ZWEI_WEGE + KNOEPFE, "90 Min, Lauf weg"],
    // Dieselbe Einheit, aber im Text steht noch ein Weg: mit einem Ausgleich, oder mit einer kleineren Woche.
    ["Das wären 220 Min, höchstens gehen 180. Möglich wäre es, wenn dafür der Lauf am Dienstag wegfällt.\n[[antworten: 90 Min | 50 Min]]", "90 Min"],
    ["Das wären 220 Min, höchstens gehen 180. Läufst du am Dienstag kürzer, landet die Woche bei 190 Min.\n[[antworten: 90 Min | 50 Min]]", "90 Min"],
  ]) {
    assert.notEqual(sagt(frage, a), "ja", `${a}: ${frage}`);
  }
});

test("Nennt er die Summe selbst, gilt sie bis zu dieser Zahl", () => {
  // Gerechnet sind es 415 Minuten, der Coach sprach von 7 h, und mehr ist auch gemeint.
  const woche = { jetzt: 250, grenzen: [{ minuten: 415, hoechstens: 250 }], einheiten: [90, 75, 60] };
  const frage = "Diese Woche sind höchstens 250 Min vorgesehen. Möglich wären:\n1. 7 h (420 Min), verteilt auf fünf Tage\n2. Volle 9 h, dann ist jeder Tag belegt\nBeides liegt klar darüber. Was nehmen wir?\n\n[[antworten: 7 h | Volle 9 h | Bei 250 Min bleiben]]";
  for (const a of ["7 h", "Volle 9 h", "7h bitte", "Lieber 9 h", "Trag mir die 7h in den Plan ein", "Bau die 7 h bitte in die Woche ein"]) assert.equal(sagt(frage, a, woche), "ja", a);
  for (const a of ["5 h", "Bei 250 Min bleiben", "ja", "Schlaf 7 h", "Ich habe heute 9 h gearbeitet"]) assert.notEqual(sagt(frage, a, woche), "ja", a);
  assert.notEqual(sagt("Mehr geht diese Woche nicht, das ist die Grenze.", "Plan 400 ein"), "ja", "ohne die Zahlen dieser Woche kennt er sie nicht");
  assert.equal(sagt("Diese Woche gehen höchstens 180 Min.", "Mach 4 h"), "ja");
});

test("Eine Sportart mit eigener Grenze zaehlt wie die Woche", () => {
  const woche = { jetzt: 200, grenzen: [{ minuten: 160, hoechstens: 130 }], einheiten: [70] };
  assert.equal(sagt("Mit dem langen Lauf wären es 160 Min Laufen, höchstens 130 sind vorgesehen. Trotzdem so?", "ja", woche), "ja");
  assert.notEqual(sagt("Mit dem langen Lauf wären es 145 Min Laufen, höchstens 130 sind vorgesehen. Soll ich ihn so eintragen?", "ja", woche), "ja", "genannt war weniger");
});

// ── WAS NICHT GENUEGT ───────────────────────────────────────────────────────

test("Nein, ein Aber oder etwas anderes ist keine Zustimmung", () => {
  for (const a of ["nein", "Nein, lass es bei 180", "ja, aber nur 60 Minuten", "Ja, 60 Min", "lieber 50", "Ist das schlimm?", "Danke, schlaf gut", "Bin trotzdem müde", "Trotzdem danke", "Trag trotzdem nur 60 ein", "Nicht mehr als 200", "Weiss nicht", "Letzte Woche waren es 400", "Ich habe heute 240 Min gearbeitet", "Mach 200 km", "Merci, bis morgen",
    // Wer so viel schreibt, sagt selbst, was er will: das liest der Coach.
    "Ich fahre am Freitag trotzdem mit den Kollegen die grosse Runde, die wir letztes Jahr schon einmal gefahren sind, das wird schön",
    "Ich fahre trotzdem, aber erst nächste Woche", "90 Min, dafür den Lauf streichen"]) {
    assert.notEqual(sagt(FRAGE, a), "ja", a);
  }
});

test("Ein Ja auf eine Frage, die diese Woche nicht hergibt, bleibt offen", () => {
  for (const [frage, warum] of [
    ["Das ist eher viel für diese Woche. Soll ich sie so eintragen?", "keine Zahl"],
    ["Soll ich die Ausfahrt auf 90 Min verlängern?", "keine Grenze"],
    [ZWEI_WEGE, "zwei Wege"],
    [`${FRAGE} Oder 50 Minuten, dann passt es genau?`, "zwei Wege in der Frage"],
    ["Mit 90 am Freitag wären es 220, und rein gehen höchstens 180. Soll ich 50 eintragen?", "die Frage nennt den kleineren Weg"],
    ["Soll ich es trotzdem eintragen und dafür den Lauf streichen? Sonst wären es 220 Min bei höchstens 180.", "der Ausgleich"],
    ["220 Min gehen nicht, der Deckel dieser Woche liegt bei 180 Min. Was geht: Freitag 50 Min. Macht 180 Min statt 170 Min diese Woche. Soll ich es so eintragen?", "gemeint ist, was passt"],
    ["Letzte Woche waren es 400 Min, diese Woche gehen höchstens 180. Soll ich sie so eintragen?", "die Summe einer anderen Woche"],
    [`${FRAGE} Und wie geht es der Wade?`, "daneben eine zweite Frage"],
  ]) {
    assert.equal(sagt(frage, "ja"), "unklar", warum);
  }
  assert.equal(sagt("Wie lief es heute?", "Mach die Ausfahrt am Freitag 90 Min"), null, "eine neue Bitte ist keine Antwort");
  const seither = [["coach", "Soll ich sie auch auf die Uhr laden?", 28], ["er", "Wie wird das Wetter am Freitag?", 1]];
  assert.equal(umfangZustimmung(verlauf(["coach", "Soll ich die Ausfahrt auf 90 Min verlängern?", 30], ["er", "ja", 29], ...seither), WOCHE, JETZT), null, "«eben zugestimmt» gilt nur fuer seine letzte Antwort");
  assert.equal(umfangZustimmung([], WOCHE, JETZT), null);
  assert.equal(umfangZustimmung(verlauf(["er", "ja"]), WOCHE, JETZT), null);
});

test("Es gilt nur bis zu den Minuten, die er kannte", () => {
  assert.equal(sagt(FRAGE, "ja", { ...WOCHE, grenzen: [{ minuten: 226, hoechstens: 180 }] }), "ja", "gerundet");
  assert.notEqual(sagt(FRAGE, "ja", { ...WOCHE, grenzen: [{ minuten: 260, hoechstens: 180 }] }), "ja", "mehr, als er gehoert hat");
  assert.equal(sagt(FRAGE, "ja", { ...WOCHE, grenzen: [{ minuten: 200, hoechstens: 180 }] }), "ja", "weniger ist in der Zusage enthalten");
});

// ── WANN ER ZUGESTIMMT HAT ──────────────────────────────────────────────────

test("Eine Frage dazwischen nimmt die Zustimmung nicht weg, ein Rueckzieher schon", () => {
  const nach = (...z) => umfangZustimmung(verlauf(["coach", FRAGE, 30], ["er", "ja", 29], ...z), WOCHE, JETZT);
  assert.equal(nach(["coach", "Soll ich sie auch auf die Uhr laden?", 28], ["er", "nein", 1]), "ja");
  assert.equal(nach(["coach", "Soll ich sie auch auf die Uhr laden?", 28], ["er", "doch nicht, lass es", 1]), null);
  assert.equal(nach(["coach", "Damit sind es 220 von höchstens 180 Min. Sicher?", 28], ["er", "nein", 1]), null);
  // Seine juengste Wahl zu dieser Woche gilt.
  assert.notEqual(nach(["coach", "Mit 50 Min am Freitag sind es genau 180 Min diese Woche, das ist die Grenze. Soll ich das eintragen?", 28], ["er", "ja", 1]), "ja");
});

test("Ein Ja gilt der letzten Nachricht und nur, solange das Gespraech laeuft", () => {
  assert.equal(umfangZustimmung(verlauf(["coach", FRAGE, 900], ["er", "ja", 1]), WOCHE, JETZT), "ja", "er antwortet am naechsten Morgen");
  assert.equal(umfangZustimmung(verlauf(["coach", FRAGE, 600], ["er", "ja", 599], ["coach", "Gute Nacht.", 598], ["er", "Mach die Ausfahrt 90 Min", 1]), WOCHE, JETZT), null, "das Ja von heute frueh traegt am Abend nichts mehr");
  const dazwischen = [["coach", FRAGE, 30], ["coach", "Schöner Lauf heute! Wie anstrengend war es, 1 bis 10?", 10]];
  assert.notEqual(umfangZustimmung(verlauf(...dazwischen, ["er", "ja", 1]), WOCHE, JETZT), "ja");
  assert.equal(umfangZustimmung(verlauf(...dazwischen, ["er", "Trotzdem 220", 1]), WOCHE, JETZT), "ja", "damit ist klar, was er meint");
});

// ── DER ENTSCHEID ───────────────────────────────────────────────────────────

const MO = "2026-10-05";
const umfang = (mehr = {}) => ({ stufe: "warnung", art: "umfang", datum: MO, minuten: 220, hoechstens: 180, text: "Woche ab 05.10.: 220 Min geplant, höchstens 180 Min.", ...mehr });
const stunden = (mehr = {}) => ({ stufe: "warnung", art: "struktur", datum: MO, text: "Woche ab 05.10.: 6 h geplant, abgemacht sind 4 h.", vorgabe: { was: "stunden", soll: 4, ist: 6, zuViel: true, ...mehr } });
const setze = { action: "set", date: shiftIsoDate(MO, 4), title: "Lockere Ausfahrt", durationMin: 90 };

test("Nur zu viele Minuten der Woche gehen mit einem Ja durch, jede andere Regel braucht seinen Satz", () => {
  assert.equal(ueberDieWoche(umfang()), true);
  assert.equal(ueberDieWoche(umfang({ sport: "lauf" })), true);
  assert.equal(ueberDieWoche(stunden()), true, "die Stunden, die er sich selbst vorgegeben hat");
  assert.equal(ueberDieWoche(stunden({ von: "trainer" })), false, "der Plan seines Trainers");
  assert.equal(ueberDieWoche(stunden({ zuViel: false })), false, "zu wenig ist keine volle Woche");
  assert.equal(ueberDieWoche(umfang({ hoechstens: undefined })), false, "zu wenig in einer Entlastungswoche");
  const andere = [
    { stufe: "warnung", art: "intensitaet", datum: setze.date, text: "zwei harte Tage" },
    { stufe: "warnung", art: "kraft", woche: MO, datum: MO, text: "keine Kraft" },
    { stufe: "warnung", art: "struktur", vereinbarung: "doppeltag", datum: setze.date, text: "abgemacht war eine" },
    { stufe: "warnung", art: "gesundheit", datum: setze.date, text: "krank" },
    stunden({ was: "fahrtage" }),
    stunden({ von: "trainer" }),
  ];
  for (const b of andere) assert.equal(ueberDieWoche(b), false, b.text);
  const e = entscheide([umfang(), stunden(), ...andere], [setze], (_, b) => ueberDieWoche(b));
  assert.deepEqual(e.genannt.map((b) => b.text), [umfang().text, stunden().text]);
  assert.equal(e.sperrt.length, andere.length);
  assert.equal(entscheide([umfang()], [{ ...setze, vereinbart: false }], () => true).sperrt.length, 1, "was der Coach von sich aus tut, hat er nicht verlangt");
});

test("Ein kurzes Zitat bleibt fuer feste Regeln zu wenig", () => {
  for (const kurz of ["ja", "7 h", "trotzdem", "einverstanden"]) {
    assert.equal(zitatBelegt(kurz, [kurz]), false, kurz);
    assert.equal(stehtDa(kurz, [`Hallo, ${kurz}!`]), true, kurz);
  }
  assert.equal(stehtDa("trag es ein", ["Danke dir"]), false);
  assert.equal(stehtDa("👍", ["👍"]), false, "ohne ein Wort steht nichts da");
});

// ── WAS DER COACH ZU LESEN BEKOMMT ──────────────────────────────────────────

const minuten = (frage) => ({ gerechnet: ["Woche ab 05.10.: jetzt 170 Min, mit dieser Änderung 220 Min, höchstens 180 Min"], nur: "NUR", frage });

test("Geht es nur um die Minuten, fragt er mit beiden Zahlen und einem Knopf, der danach gilt", () => {
  const e = { sperrt: [umfang()], genannt: [] };
  const text = ablehnungsText(e, ["«Lockere Ausfahrt» aber 50 statt 90 Minuten"], false, minuten({ knopf: "Trotzdem 220 Min", unklar: false }));
  assert.match(text, /^Nichts geändert/);
  assert.match(text, /\nNenn ihm beide Zahlen, was die Woche damit trägt und was sie höchstens tragen darf, biete ihm genau das Durchgerechnete an, und gib ihm als letzten Knopf «Trotzdem 220 Min»\./);
  assert.match(text, /Du darfst abraten, aber nicht ablehnen/);
  assert.match(text, /Speichere erst, was er wählt\. .*sagt er Ja dazu, ruf das Werkzeug gleich mit DENSELBEN Operationen noch einmal auf/);
  assert.doesNotMatch(text, /aufWunsch|eben zugestimmt/);
  assert.match(ablehnungsText(e, [], false, minuten({ knopf: "Trotzdem 220 Min", unklar: false })), /tragen darf, und gib ihm als letzten Knopf/, "ohne Auswege");
  assert.match(ablehnungsText(e, [], false, minuten({ knopf: "Trotzdem so", unklar: true })), /Er hat eben zugestimmt, aber in deiner Frage stand diese Summe nicht/);
  // Ohne den Knopf (ein anderer Konflikt daneben, eine KI-App) bleibt es beim ganzen Satz.
  assert.match(ablehnungsText(e, [], false, minuten()), /mit aufWunsch auf \(seine Worte, wörtlich\)/);
  assert.doesNotMatch(ablehnungsText(e, [], true, minuten({ knopf: "Trotzdem 220 Min", unklar: false })), /Trotzdem 220 Min/, "von sich aus bietet er es nicht an");
});

test("Auch beim Durchrechnen steht der Knopf da, und ob er schon Ja gesagt hat", () => {
  const basis = { gerechnet: minuten().gerechnet, regeln: [], vorschlaege: [], ohneWirkung: [], nur: "NUR" };
  const offen = rechnungsText({ ...basis, e: { sperrt: [umfang()], genannt: [] }, frage: { knopf: "Trotzdem 220 Min", unklar: false } });
  assert.match(offen, /Hat ER genau das verlangt, nenn ihm beide Zahlen, .*, und gib ihm als letzten Knopf «Trotzdem 220 Min»\. Du darfst abraten, aber nicht ablehnen/);
  assert.match(offen, /War es deine Idee, lass diesen Knopf weg/);
  assert.doesNotMatch(offen, /aufWunsch/);
  const zugesagt = rechnungsText({ ...basis, e: { sperrt: [], genannt: [umfang()] }, zugesagt: true });
  assert.match(zugesagt, /eben Ja gesagt\. .* jetzt ohne nurPruefen auf, ohne noch einmal zu fragen/);
  assert.match(zugesagt, /220 Min geplant/, "was es kostet, steht dabei");
  assert.match(rechnungsText({ ...basis, e: { sperrt: [umfang()], genannt: [] } }), /aufWunsch, seine Worte/);
});

// ── EIN JA, DAS IM DAUMEN HOCH ENDETE ───────────────────────────────────────

test("Bittet der Coach ohne Fragezeichen um eine Wahl, geht die Antwort zu ihm", () => {
  for (const t of [
    "Zwei Wege: 50 Minuten am Freitag, oder 90 und der Lauf heute fällt weg. Sag mir, welchen Weg du willst — beim zweiten muss ich heute ran.",
    "Das ist fast das Doppelte. Sag mir, ob du es so willst, dann lasse ich es, sonst kürze ich den Samstag oder den Sonntag um eine halbe Stunde.",
    "90 trage ich nur auf dein ausdrückliches Ja ein.",
  ]) {
    assert.equal(fragtNach(t), true, t);
    assert.equal(wartetAufAntwort([{ role: "assistant", content: t, createdAt: JETZT }, { role: "user", content: "Ja", createdAt: JETZT }]), true);
  }
  for (const t of ["Sag mir nachher kurz, wie sich die Beine angefühlt haben.", "Melde dich nachher, wie es lief.", "Ich habe dir gesagt, was wichtig ist. Schlaf gut."]) assert.equal(fragtNach(t), false, t);
});

// ── GEGEN DIE DATENBANK ─────────────────────────────────────────────────────

const ENV = readFileSync(new URL("../.env.local", import.meta.url), "utf8");
for (const zeile of ENV.split(String.fromCharCode(10))) {
  if (zeile.startsWith("DATABASE_URL=")) process.env.DATABASE_URL = zeile.slice("DATABASE_URL=".length).trim().replace(/^"|"$/g, "");
}
const LOKAL = /@(localhost|127\.0\.0\.1)/.test(process.env.DATABASE_URL ?? "");
const konten = [];
after(async () => {
  if (konten.length === 0) return;
  const { db } = await import("../db/index.ts");
  const { users } = await import("../db/schema.ts");
  const { inArray } = await import("drizzle-orm");
  await db.delete(users).where(inArray(users.id, konten));
});

/** Vier Wochen mit je 150 Minuten, die naechste Woche ist geplant und zehn Minuten unter ihrem Hoechsten. */
async function volleWoche() {
  const { db } = await import("../db/index.ts");
  const { activities, athleteProfiles, coachMessages, users } = await import("../db/schema.ts");
  const { getPlannedWorkoutsByDate, setPlannedWorkout } = await import("../lib/repo.ts");
  const { executePlanEditTool } = await import("../lib/planEditTool.ts");
  const { normalisiereRegeln } = await import("../lib/festeRegeln.ts");
  const { eq } = await import("drizzle-orm");
  const { todayIsoZurich } = await import("../lib/time.ts");
  const id = randomUUID();
  konten.push(id);
  await db.insert(users).values({ id, email: `zustimmung-${id}@test.invalid`, name: "Zustimmung", createdAt: new Date("2026-01-05T00:00:00Z") });
  await db.insert(athleteProfiles).values({ userId: id, sport: "laufsport", level: "einsteiger", birthYear: 1995, coachIntroCompleted: true });
  const laufend = wochenMontag(todayIsoZurich());
  for (let w = 1; w <= 4; w++) {
    for (const [tag, type, durationMin] of [[1, "running", 40], [3, "cycling", 60], [5, "running", 50]]) {
      const d = shiftIsoDate(laufend, -7 * w + tag);
      await db.insert(activities).values({ userId: id, date: d, title: type, type, distanceKm: 8, durationMin, source: "Garmin", externalId: `zustimmung-${id}-${w}-${tag}`, startedAt: `${d} 07:00:00` });
    }
  }
  const montag = shiftIsoDate(laufend, 7);
  const grenze = 150 + 30 * (bezugsMontag(todayIsoZurich()) === montag ? 1 : 2);
  const zeilen = [["Kraft", 20, "kraft"], ["Lockerer Lauf", 40, "z1z2"], ["Kraft", 20, "kraft"], ["Lockere Ausfahrt Rad", grenze - 145, "z1z2"], ["Ruhetag", 0, "ruhe"], ["Langer Lauf", 55, "z1z2"], ["Ruhetag", 0, "ruhe"]];
  for (const [i, [title, durationMin, sessionTyp]] of zeilen.entries()) await setPlannedWorkout(id, shiftIsoDate(montag, i), { day: "x", title, detail: `${durationMin} Min locker.`, sessionTyp, durationMin, note: "Test" });
  const ausfahrt = shiftIsoDate(montag, 3);
  /** Die Ausfahrt vierzig Minuten laenger: dreissig ueber dem Hoechsten. */
  const op = { action: "edit", date: ausfahrt, durationMin: grenze - 105, detail: `${grenze - 105} Min locker.` };
  return {
    summe: grenze + 30,
    grenze,
    op,
    schreibt: (...zs) => db.insert(coachMessages).values(zs.map(([wer, content, vor], i) => ({ userId: id, role: wer === "er" ? "user" : "assistant", content, createdAt: new Date(Date.now() - (vor ?? zs.length - i) * 60_000) }))),
    ruft: (text, mehr = {}, ops = [op]) => executePlanEditTool(id, { operations: ops, ...mehr }, text),
    dauer: async () => (await getPlannedWorkoutsByDate(id, ausfahrt))[0]?.durationMin,
    regel: (r) => db.update(athleteProfiles).set({ trainingSkeleton: { eintraege: [], festeRegeln: normalisiereRegeln([r]), gesetztAm: new Date().toISOString(), quelle: "chat" } }).where(eq(athleteProfiles.userId, id)),
  };
}
const frageNach = (k) => `Die längere Ausfahrt am Donnerstag: damit kämst du nächste Woche auf ${k.summe} Minuten, vorgesehen sind höchstens ${k.grenze}. Willst du sie trotzdem so?`;

test("Ganz durch: abgelehnt, gefragt, «ja», eingetragen", { skip: !LOKAL }, async () => {
  const k = await volleWoche();
  const vorher = await k.dauer();
  await k.schreibt(["er", "Mach die Ausfahrt am Donnerstag 40 Minuten länger", 9]);
  const nein = await k.ruft("Mach die Ausfahrt am Donnerstag 40 Minuten länger");
  assert.match(nein, /^Nichts geändert/);
  assert.ok(nein.includes(`mit dieser Änderung ${k.summe} Min, höchstens ${k.grenze} Min`), nein);
  assert.ok(nein.includes(`«Trotzdem ${k.summe} Min»`), nein);
  assert.ok("Trotzdem 1234 Min".length <= KNOPF_TITEL_MAX, "der Knopf kommt in WhatsApp ungekuerzt zurueck");
  assert.doesNotMatch(nein, /aufWunsch/);
  assert.equal(await k.dauer(), vorher);

  // Erst nur durchgerechnet: er hat schon Ja gesagt, gefragt wird nicht noch einmal.
  await k.schreibt(["coach", frageNach(k), 5], ["er", "ja", 1]);
  assert.match(await k.ruft("ja", { nurPruefen: true }), /eben Ja gesagt/);
  assert.equal(await k.dauer(), vorher);
  const ja = await k.ruft("ja");
  assert.match(ja, /^Direkt im Trainingsplan geändert/, ja);
  assert.match(ja, /Nenn ihm in dieser Antwort einmal, was es kostet/, "nie still");
  assert.match(ja, /Die Woche bleibt so voll, wie er sie will: kürz dafür nichts/);
  assert.doesNotMatch(ja, /ACHTUNG, der Wochenumfang|Kuerze /, "sonst nimmt der Coach es gleich wieder zurueck");
  assert.equal(await k.dauer(), k.op.durationMin);
});

test("Ganz durch: der Knopf, und die Nachricht ist noch nicht gespeichert", { skip: !LOKAL }, async () => {
  const k = await volleWoche();
  await k.schreibt(["coach", `Mit der längeren Ausfahrt sind es ${k.summe} Min, höchstens ${k.grenze} gehen rein. Zwei Wege:\n- 10 Minuten länger, dann passt es\n- voll, dafür fällt der Lauf weg\nWas soll ich eintragen?\n\n[[antworten: 10 Min länger | Lauf weg | Trotzdem ${k.summe} Min]]`]);
  assert.match(await k.ruft(`Trotzdem ${k.summe} Min`), /^Direkt im Trainingsplan geändert/);
  assert.equal(await k.dauer(), k.op.durationMin);
});

test("Nicht durch: ohne Zahlen in der Frage, von sich aus, aus einer KI-App oder fuer mehr als gefragt", { skip: !LOKAL }, async () => {
  const k = await volleWoche();
  const vorher = await k.dauer();
  await k.schreibt(["coach", "Das ist eher viel für die Woche. Soll ich die Ausfahrt so eintragen?"], ["er", "ja"]);
  const unklar = await k.ruft("ja", {}, [{ ...k.op, aufWunsch: "ja" }]);
  assert.match(unklar, /Er hat eben zugestimmt, aber in deiner Frage stand diese Summe nicht/);
  assert.doesNotMatch(unklar, /steht so nicht in seinen Nachrichten/, "er hat es ja geschrieben");
  assert.match(await k.ruft("ja", {}, [{ ...k.op, aufWunsch: "trag es bitte trotzdem ein" }]), /steht so nicht in seinen Nachrichten/, "ein erfundenes Zitat faellt weiter auf");

  await k.schreibt(["coach", frageNach(k)], ["er", "ja"]);
  assert.match(await k.ruft("ja", {}, [{ ...k.op, vereinbart: false }]), /^Nichts geändert/);
  assert.match(await k.ruft(undefined), /mit aufWunsch auf/, "ohne sein Gespraech gilt nur der ganze Satz");
  const mehr = k.op.durationMin + 45;
  assert.match(await k.ruft("ja", {}, [{ ...k.op, durationMin: mehr, detail: `${mehr} Min locker.` }]), /^Nichts geändert/);
  assert.equal(await k.dauer(), vorher);
});

test("Ein Rueckzieher zaehlt, auch wenn er noch nicht gespeichert ist", { skip: !LOKAL }, async () => {
  const k = await volleWoche();
  const vorher = await k.dauer();
  await k.schreibt(["coach", frageNach(k)], ["er", "ja"]);
  // Zwei Nachrichten kurz hintereinander: die zweite kommt beim Werkzeug an, bevor sie im Verlauf steht.
  assert.match(await k.ruft("Doch nicht, lass es"), /^Nichts geändert/);
  assert.equal(await k.dauer(), vorher);
});

test("Fragt er nur, wie viel drinliegt, steht auch da, dass mehr seine Entscheidung ist", { skip: !LOKAL }, async () => {
  const k = await volleWoche();
  const imChat = await k.ruft("Ich will nächste Woche sicher 5 Stunden", {}, []);
  assert.match(imChat, /^Nichts geändert, nur durchgerechnet/);
  assert.match(imChat, /Will er mehr, als die Woche höchstens trägt, und ist er gesund, darfst du abraten, aber nicht ablehnen/);
  assert.doesNotMatch(await k.ruft(undefined, {}, []), /nicht ablehnen/, "ohne sein Gespraech gibt es nichts freizugeben");
});

test("Steht noch etwas anderes im Weg, genuegt ein Ja nicht, und der Knopf fehlt", { skip: !LOKAL }, async () => {
  const k = await volleWoche();
  const vorher = await k.dauer();
  // Beide Krafteinheiten werden zu Ausfahrten: die Woche ist zu voll, und ihr fehlt die Kraft.
  const ops = [-3, -1].map((n) => ({ action: "set", date: shiftIsoDate(k.op.date, n), title: "Lockere Ausfahrt Rad", detail: "50 Min locker.", sessionTyp: "z1z2", durationMin: 50 }));
  const erst = await k.ruft("Mach am Montag und am Mittwoch je 50 Min Rad", {}, ops);
  assert.match(erst, /^Nichts geändert/);
  assert.match(erst, /höchstens \d+ Min/, erst);
  assert.match(erst, /Kraft/, erst);
  assert.doesNotMatch(erst, /Trotzdem \d+ Min/, "ein Knopf, der danach nicht genuegt");
  assert.match(erst, /mit aufWunsch auf/);
  await k.schreibt(["coach", `Damit sind es nächste Woche ${k.grenze + 50} Min, höchstens ${k.grenze} sind vorgesehen. Willst du es trotzdem so?`], ["er", "ja"]);
  assert.match(await k.ruft("ja", {}, ops), /^Nichts geändert[\s\S]*Kraft/);
  assert.equal(await k.dauer(), vorher);
});

test("Bricht die Einheit daneben eine feste Regel, bietet das Durchrechnen keinen Knopf an", { skip: !LOKAL }, async () => {
  const k = await volleWoche();
  await k.regel({ art: "ohne", begriffe: ["Sprints"], in: "rad", wortlaut: "keine sprints auf dem velo" });
  const mitSprints = { ...k.op, detail: `${k.op.durationMin} Min locker, am Schluss drei Sprints.` };
  const t = await k.ruft("Mach die Ausfahrt am Donnerstag länger, mit Sprints", { nurPruefen: true }, [mitSprints]);
  assert.match(t, /keine sprints auf dem velo/);
  assert.doesNotMatch(t, /Trotzdem \d+ Min/, "das Werkzeug lehnte danach trotzdem ab");
  assert.match(await k.ruft("Mach die Ausfahrt am Donnerstag länger", { nurPruefen: true }), new RegExp(`Trotzdem ${k.summe} Min`), "ohne Sprints schon");
});
