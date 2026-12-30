// Eine Aenderung aendert nur, was verlangt wurde (R-148): tauschen, einzelne Felder, Reihenfolge im
// Aufruf, Platz am Tag. Rein: lib/planTausch.ts und die Simulation. Ueber das echte Werkzeug laufen
// dieselben Faelle in tests/planUmfang.test.mjs (F-18, F-19).
import { test } from "node:test";
import assert from "node:assert/strict";
import { aufgeloest, gleicherAufbau, imWegText, ordneOperationen, platzAm, platzFuerVerschiebung, tauschZiele, uhrzeitAmPlatz, verdraengt, verlangtTausch } from "../lib/planTausch.ts";
import { abmachungenImWeg, beruehrteTage, spieleDurch, varianten } from "../lib/planAenderung.ts";

const HEUTE = "2026-11-02"; // Montag
const T = (i) => new Date(Date.parse(HEUTE) + i * 86_400_000).toISOString().slice(0, 10);
const z = (i, title, mehr = {}) => ({ date: T(i), title, detail: `Ablauf ${title}`, sessionTyp: "z1z2", durationMin: 60, arbeitMin: null, slot: "ganztags", startTime: null, pinned: false, outcome: null, ...mehr });
const ruhe = (i, mehr = {}) => z(i, "Ruhetag", { sessionTyp: "ruhe", durationMin: 0, detail: "Kein Training an diesem Tag.", ...mehr });
const fest = (i, mehr = {}) => z(i, "Fussballtraining", { sessionTyp: "fix", durationMin: 90, ...mehr });
/** Was an den Tagen steht: Tag:Haelfte:Titel, mit * wenn geschuetzt. */
const kurz = (zs) => zs.map((x) => `${Number(x.date.slice(8))}:${x.slot}:${x.title}${x.pinned ? "*" : ""}`);
const spiele = (zeilen, ops, verlangt = false) => kurz(spieleDurch(zeilen, ordneOperationen(ops, zeilen, verlangt), HEUTE));
const form = (ops) => ops.map((o) => [o.action, o.date?.slice(8), o.toDate?.slice(8), o.slot, o.toSlot].filter(Boolean).join(" "));

// ── DER PLATZ AM TAG ────────────────────────────────────────────────────────

test("Platz: ein leerer Tag, ein Ruhetag und eine ausgefallene Einheit sind frei", () => {
  assert.deepEqual(platzAm([]), { slot: "ganztags", weicht: null, weg: [] });
  const r = ruhe(1);
  assert.deepEqual(platzAm([r]), { slot: "ganztags", weicht: null, weg: [r] });
  const aus = z(1, "Lauf", { outcome: "ausgefallen", slot: "am" });
  assert.deepEqual(platzAm([aus]).weg, [aus]);
  assert.deepEqual(platzAm([aus], "pm"), { slot: "pm", weicht: null, weg: [] }, "die andere Haelfte bleibt, wie sie ist");
});

test("Platz: neben einer eigenen Einheit ist nur auf der anderen Tageshaelfte Platz", () => {
  const ganz = z(1, "Lauf");
  assert.deepEqual(platzAm([ganz]).imWeg, [ganz]);
  assert.deepEqual(platzAm([ganz], "pm").imWeg, [ganz], "ob sie bleiben oder weichen soll, hat niemand gesagt");
  const am = z(1, "Lauf", { slot: "am" });
  const pm = z(1, "Kraft", { slot: "pm" });
  assert.equal(platzAm([am], "pm").slot, "pm");
  assert.deepEqual(platzAm([am], "am").imWeg, [am]);
  assert.deepEqual(platzAm([am]).imWeg, [am]);
  assert.deepEqual(platzAm([am, pm]).imWeg, [am, pm]);
  assert.deepEqual(platzAm([am, pm], "pm").imWeg, [pm]);
});

test("Platz: ein fester Termin bleibt und behaelt seine Haelfte, die neue Einheit nimmt die andere", () => {
  const abends = fest(1, { slot: "pm" });
  assert.deepEqual(platzAm([abends]), { slot: "am", weicht: null, weg: [] });
  assert.deepEqual(platzAm([abends], "pm").imWeg, [abends]);
  // Allein steht er oft ohne Tageshaelfte da: seine Uhrzeit sagt, welche er bekommt.
  const ohne = fest(1, { detail: "Fester Vereinstermin 19:30-21:00 Uhr." });
  assert.deepEqual(platzAm([ohne]), { slot: "am", weicht: { zeile: ohne, slot: "pm" }, weg: [] });
  const morgens = fest(1, { startTime: "09:00" });
  assert.deepEqual(platzAm([morgens]), { slot: "pm", weicht: { zeile: morgens, slot: "am" }, weg: [] });
  assert.deepEqual(platzAm([morgens], "am").imWeg, [morgens]);
  // Ohne jede Zeit: abends, ausser die neue will den Abend.
  const offen = fest(1);
  assert.equal(platzAm([offen]).weicht.slot, "pm");
  assert.equal(platzAm([offen], "pm").weicht.slot, "am");
  assert.equal(platzAm([offen], null, "18:00").imWeg?.[0] ?? null, offen, "um 18 Uhr ist beides am Abend");
});

test("Platz: ein abgemachter Ruhetag haelt eine Verschiebung auf — ausser derselbe Aufruf hat ihn gesetzt", () => {
  const r = ruhe(2, { pinned: true });
  const op = { action: "move", date: T(0), toDate: T(2) };
  assert.deepEqual(platzFuerVerschiebung([r], z(0, "Lauf"), op, false).imWeg, [r]);
  assert.deepEqual(platzFuerVerschiebung([r], z(0, "Lauf"), op, true).weg, [r]);
  assert.deepEqual(platzFuerVerschiebung([ruhe(2)], z(0, "Lauf"), op, false).slot, "ganztags");
});

test("Was im Weg steht: die Antwort nennt es und die genauen Aufrufe", () => {
  const op = { action: "move", date: T(0), toDate: T(2) };
  const einzeln = imWegText([z(2, "Rad locker")], z(0, "Longrun"), op);
  assert.match(einzeln, /dort steht schon eine Einheit \("Rad locker"\)/);
  assert.match(einzeln, /'swap' mit date 2026-11-02 und toDate 2026-11-04/);
  assert.match(einzeln, /zuerst "Rad locker" mit 'move', date 2026-11-04 und toSlot am, danach "Longrun" mit 'move' und toSlot pm/);
  assert.match(einzeln, /Hat er nicht gesagt, was mit ihr werden soll, frag ihn/);
  assert.match(einzeln, /Faellt "Rad locker" weg: 'clear' und danach 'move'/);
  assert.match(imWegText([z(2, "Rad locker", { slot: "am" })], z(0, "Longrun"), op), /noch einmal 'move' mit toSlot pm/);
  assert.doesNotMatch(imWegText([z(2, "A", { slot: "am" }), z(2, "B", { slot: "pm" })], z(0, "Longrun"), op), /Beide am selben Tag/, "ein Tag hat hoechstens zwei");
  assert.match(imWegText([z(0, "Kraft", { slot: "pm" })], z(0, "Lauf", { slot: "am" }), { action: "move", date: T(0), slot: "am", toSlot: "pm" }), /die Tageszeit tauschen: 'swap' mit date und toDate 2026-11-02/);
  assert.match(imWegText([ruhe(2, { pinned: true })], z(0, "Longrun"), op), /als Ruhetag vereinbart.*unpin/);
  assert.match(imWegText([fest(2, { slot: "pm" })], z(0, "Longrun"), op), /"Fussballtraining" am Abend, ein fester Termin/);
});

// ── TAUSCHEN (F-19) ─────────────────────────────────────────────────────────

test("F-19: zwei Tage tauschen, der Inhalt beider Einheiten bleibt Wort fuer Wort", () => {
  const zeilen = [z(1, "Schwelle", { sessionTyp: "schwelle", arbeitMin: 30, startTime: "18:00", durationMin: 65 }), z(3, "Longrun", { durationMin: 100, startTime: "07:30" }), z(4, "Kraft", { sessionTyp: "kraft" })];
  const nach = spieleDurch(zeilen, [{ action: "swap", date: T(1), toDate: T(3) }], HEUTE);
  const inhalt = (x) => ({ ...x, date: null, pinned: null });
  assert.deepEqual(inhalt(nach.find((x) => x.date === T(3))), inhalt(zeilen[0]));
  assert.deepEqual(inhalt(nach.find((x) => x.date === T(1))), inhalt(zeilen[1]));
  assert.deepEqual(nach.find((x) => x.date === T(4)), zeilen[2], "der Rest der Woche bleibt");
  assert.deepEqual(kurz(nach), ["3:ganztags:Longrun*", "5:ganztags:Schwelle*", "6:ganztags:Kraft"]);
});

test("Tausch: ein Ruhetag, ein leerer Tag und ein ganzes Paar gehen mit", () => {
  assert.deepEqual(spiele([z(1, "Lauf"), ruhe(2, { pinned: true })], [{ action: "swap", date: T(1), toDate: T(2) }]), ["3:ganztags:Ruhetag*", "4:ganztags:Lauf*"]);
  assert.deepEqual(spiele([z(1, "Lauf")], [{ action: "swap", date: T(1), toDate: T(2) }]), ["3:ganztags:Ruhetag", "4:ganztags:Lauf*"]);
  const paar = [z(1, "Lauf", { slot: "am" }), z(1, "Kraft", { slot: "pm" }), z(3, "Rad")];
  assert.deepEqual(spiele(paar, [{ action: "swap", date: T(1), toDate: T(3) }]), ["3:ganztags:Rad*", "5:am:Lauf*", "5:pm:Kraft*"]);
  // Nur die Abendeinheit: jede nimmt den Platz der anderen, also nie ein Ganztag neben einem Morgen.
  assert.deepEqual(spiele(paar, [{ action: "swap", date: T(1), slot: "pm", toDate: T(3) }]), ["3:am:Lauf", "3:pm:Rad*", "5:ganztags:Kraft*"]);
  assert.deepEqual(spiele(paar, [{ action: "swap", date: T(1), toDate: T(1) }]), ["3:am:Kraft*", "3:pm:Lauf*", "5:ganztags:Rad"], "Morgen und Abend");
});

test("Tausch: wer die Tageshaelfte wechselt, bekommt die Uhrzeit des Platzes", () => {
  const zeilen = [z(1, "Lauf", { slot: "am", startTime: "06:30" }), z(1, "Kraft", { slot: "pm", startTime: "18:00" })];
  const { ziele } = tauschZiele(zeilen, { action: "swap", date: T(1), toDate: T(1) });
  assert.deepEqual(ziele.map((x) => [x.zeile.title, x.slot, x.startTime]), [["Lauf", "pm", "18:00"], ["Kraft", "am", "06:30"]]);
});

test("Tausch: ein fester Termin bleibt, die eigene Einheit daneben tauscht", () => {
  const zeilen = [fest(1, { slot: "pm" }), z(1, "Lauf", { slot: "am" }), z(3, "Kraft")];
  assert.deepEqual(spiele(zeilen, [{ action: "swap", date: T(1), toDate: T(3) }]), ["3:am:Kraft*", "3:pm:Fussballtraining", "5:ganztags:Lauf*"]);
  assert.match(tauschZiele([fest(1), z(3, "Kraft")], { action: "swap", date: T(1), toDate: T(3) }).fehlt, /"Fussballtraining".*fester Termin und bleibt/);
  assert.match(tauschZiele([ruhe(1), ruhe(3)], { action: "swap", date: T(1), toDate: T(3) }).fehlt, /weder am/);
  assert.match(tauschZiele([z(1, "Lauf")], { action: "swap", date: T(1) }).fehlt, /braucht date und toDate/);
  assert.match(tauschZiele([z(1, "A", { slot: "am" }), z(1, "B", { slot: "pm" }), z(3, "C", { slot: "am" }), z(3, "D", { slot: "pm" })], { action: "swap", date: T(1), slot: "am", toDate: T(3) }).fehlt, /nicht klar, welche/);
});

test("Tausch in die Vergangenheit und eine Bitte des Coachs: das eine nie, das andere nicht an einer Abmachung vorbei", () => {
  const zeilen = [z(0, "Lauf"), z(2, "Kraft", { pinned: true })];
  assert.deepEqual(kurz(spieleDurch(zeilen, [{ action: "swap", date: T(2), toDate: T(-1) }], HEUTE)), kurz(zeilen));
  assert.deepEqual(abmachungenImWeg(zeilen, { action: "swap", date: T(0), toDate: T(2), vereinbart: false }).map((x) => x.title), ["Kraft"]);
  assert.equal(abmachungenImWeg(zeilen, { action: "swap", date: T(0), toDate: T(2) }).length, 0, "auf seine Bitte schon");
  assert.deepEqual([...beruehrteTage([{ action: "swap", date: T(0), toDate: T(2) }])], [T(0), T(2)]);
});

// ── NIE STILL LOESCHEN ──────────────────────────────────────────────────────

test("Verschieben auf einen belegten Tag loescht nichts — auch kein Vereinstraining", () => {
  const zeilen = [z(0, "Longrun"), z(2, "Rad locker")];
  assert.deepEqual(spiele(zeilen, [{ action: "move", date: T(0), toDate: T(2) }]), kurz(zeilen));
  assert.deepEqual(spiele(zeilen, [{ action: "move", date: T(0), toDate: T(2), toSlot: "pm" }]), kurz(zeilen), "auch mit Tageshaelfte: «dazu» oder «statt» sagt er");
  // Der Weg fuer beides am selben Tag, wie ihn die Antwort nennt.
  assert.deepEqual(spiele(zeilen, [{ action: "move", date: T(0), toDate: T(2), toSlot: "pm" }, { action: "move", date: T(2), toSlot: "am" }]), ["2:ganztags:Ruhetag", "4:am:Rad locker*", "4:pm:Longrun*"]);
  const verein = [z(0, "Longrun"), fest(2, { detail: "19:30-21:00 Uhr" })];
  assert.deepEqual(spiele(verein, [{ action: "move", date: T(0), toDate: T(2) }]), ["2:ganztags:Ruhetag", "4:am:Longrun*", "4:pm:Fussballtraining"]);
});

test("Setzen neben eine Einheit ohne Tageshaelfte: nichts faellt still weg", () => {
  const zeilen = [z(1, "Lauf locker")];
  const kraft = { action: "set", date: T(1), slot: "pm", title: "Kraft", detail: "3 x 8 Kniebeugen", sessionTyp: "kraft" };
  assert.deepEqual(spiele(zeilen, [kraft]), kurz(zeilen));
  assert.match(aufgeloest(kraft, zeilen).fehlt, /dort steht schon "Lauf locker".*"Lauf locker" mit 'move' und toSlot am, danach 'set' mit slot pm.*Soll "Lauf locker" weg: 'clear' und danach 'set'/);
  assert.deepEqual(spiele(zeilen, [kraft, { action: "move", date: T(1), toSlot: "am" }]), ["3:am:Lauf locker*", "3:pm:Kraft"], "beide, in jeder Reihenfolge");
  assert.deepEqual(spiele(zeilen, [{ action: "clear", date: T(1) }, kraft]), ["3:pm:Kraft"], "statt");
});

test("Setzen auf ein Paar: es sagt niemand, welche der beiden weg soll", () => {
  const paar = [z(1, "Lauf", { slot: "am" }), z(1, "Kraft", { slot: "pm", sessionTyp: "kraft" })];
  const rad = { action: "set", date: T(1), title: "Rad", detail: "60 Min locker" };
  assert.match(aufgeloest(rad, paar).fehlt, /zwei Einheiten \("Lauf" am Morgen und "Kraft" am Abend\).*sag mit slot/);
  assert.deepEqual(spiele(paar, [rad]), kurz(paar));
  assert.deepEqual(spiele(paar, [{ ...rad, slot: "am" }]), ["3:am:Rad", "3:pm:Kraft"]);
  assert.deepEqual(aufgeloest({ ...rad, slot: "am" }, paar).ersetzt.map((x) => x.title), ["Lauf"], "und das Werkzeug nennt sie");
  assert.deepEqual(spiele(paar, [{ action: "set", date: T(1), title: "Ruhetag", detail: "Frei." }]), ["3:ganztags:Ruhetag"], "ein Ruhetag meint den ganzen Tag");
});

test("Ein fester Termin wird nie ueberschrieben — ausser er faellt ausdruecklich aus", () => {
  const verein = [fest(1, { detail: "19:30-21:00 Uhr" })];
  const schwelle = { action: "set", date: T(1), title: "Schwellenlauf", detail: "3 x 10 Min", sessionTyp: "schwelle", arbeitMin: 30 };
  assert.deepEqual(spiele(verein, [schwelle]), ["3:am:Schwellenlauf", "3:pm:Fussballtraining"]);
  assert.match(aufgeloest({ ...schwelle, slot: "pm" }, verein).fehlt, /"Fussballtraining", ein fester Termin.*andere Tageshaelfte.*fixFaelltAus/);
  assert.deepEqual(spiele(verein, [{ ...schwelle, fixFaelltAus: true }]), ["3:ganztags:Schwellenlauf"]);
  assert.match(aufgeloest({ action: "set", date: T(1), title: "Ruhetag", detail: "Frei." }, verein).fehlt, /fester Termin.*fixFaelltAus/);
  assert.match(aufgeloest({ action: "set", date: T(1), title: "Match", detail: "90 Min", sessionTyp: "fix" }, verein).fehlt, /fester Termin.*wann der andere stattfindet/);
  // Er selbst laesst sich anpassen: «heute nur 60 Minuten».
  const kurzes = aufgeloest({ action: "set", date: T(1), title: "Fussballtraining", detail: verein[0].detail, durationMin: 60 }, verein);
  assert.deepEqual(kurzes.geaendert, ["Dauer"]);
  assert.equal(kurzes.op.sessionTyp, "fix");
  // Faellt er aus, bleibt die eigene Einheit daneben stehen.
  const mitLauf = [z(1, "Lauf", { slot: "am" }), fest(1, { slot: "pm" })];
  assert.deepEqual(spiele(mitLauf, [{ ...schwelle, fixFaelltAus: true }]), ["3:am:Lauf", "3:pm:Schwellenlauf"]);
});

// Das Rennen aus dem Kalender (R-155): bis zum 26.12.2026 galt seine Zeile als gewoehnliche Einheit und liess sich
// tauschen, ueberschreiben und raeumen. Der Kalender wusste davon nichts, der naechste Planlauf legte es wieder hin.
test("Ein Rennen weicht keiner anderen Einheit und laesst sich nicht wegtauschen", () => {
  const lauf = z(1, "Stauseelauf", { sessionTyp: "wettkampf", rennen: true });
  const rad = { action: "set", date: T(1), title: "Rad", detail: "45 Min locker", sessionTyp: "z1z2" };
  const danach = [lauf, z(3, "Longrun")];
  assert.deepEqual(spiele(danach, [{ action: "swap", date: T(1), toDate: T(3) }]), kurz(danach));
  assert.match(tauschZiele(danach, { action: "swap", date: T(1), toDate: T(3) }).fehlt, /"Stauseelauf".*bleibt/);
  assert.deepEqual(spiele(danach, [{ action: "clear", date: T(1) }]), kurz(danach));
  assert.deepEqual(spiele(danach, [{ action: "move", date: T(3), toDate: T(1), toSlot: "pm" }]), ["3:am:Stauseelauf", "3:pm:Longrun*", "5:ganztags:Ruhetag"], "daneben, nie statt");
  // Eine andere Einheit nimmt die andere Tageshaelfte; ein Ruhetag oder ein zweiter Ganztag geht nur nach der Absage.
  assert.deepEqual(spiele([lauf], [{ ...rad, slot: "pm" }]), ["3:am:Stauseelauf", "3:pm:Rad"]);
  assert.match(aufgeloest({ ...rad, slot: "am" }, [{ ...lauf, slot: "am" }]).fehlt, /Rennen aus dem Kalender.*andere Tageshaelfte.*manage_races.*cancel/);
  assert.match(aufgeloest({ action: "set", date: T(1), title: "Ruhetag", detail: "Frei." }, [lauf]).fehlt, /Rennen aus dem Kalender.*action cancel/);
  // Daneben raeumt 'clear' die eigene Einheit.
  assert.deepEqual(spiele([{ ...lauf, slot: "am" }, z(1, "Rad", { slot: "pm" })], [{ action: "clear", date: T(1) }]), ["3:am:Stauseelauf"]);
  // Abgesagt ist es eine gewoehnliche Zeile.
  assert.deepEqual(spiele([{ ...lauf, rennen: false }], [rad]), ["3:ganztags:Rad"]);
});

test("Ein Rennen bleibt ein Rennen, auch mit neuem Namen oder Text", () => {
  const lauf = z(1, "Stauseelauf", { sessionTyp: "wettkampf", rennen: true, detail: "12 Min einlaufen, dann das Rennen." });
  const text = aufgeloest({ action: "edit", date: T(1), detail: "20 Min einlaufen, dann das Rennen.", sessionTyp: "hit" }, [lauf]);
  assert.equal(text.op.sessionTyp, "wettkampf");
  assert.deepEqual(text.geaendert, ["Beschreibung"], "der falsche Typ zaehlt nicht als Aenderung");
  const name = aufgeloest({ action: "set", date: T(1), title: "Gippingen, 7.5 km", detail: lauf.detail, sessionTyp: "wettkampf" }, [lauf]);
  assert.deepEqual([name.op.title, name.op.sessionTyp, name.ersetzt.length], ["Gippingen, 7.5 km", "wettkampf", 0]);
});

// ── DIE REIHENFOLGE IM AUFRUF ───────────────────────────────────────────────

test("Zwei Verschiebungen ueber Kreuz sind ein Tausch, ein Ring aus drei Tagen auch", () => {
  const zeilen = [z(1, "A"), z(2, "B"), z(3, "C")];
  const m = (a, b, mehr = {}) => ({ action: "move", date: T(a), toDate: T(b), ...mehr });
  assert.deepEqual(form(ordneOperationen([m(1, 2), m(2, 1)], zeilen)), ["swap 03 04"]);
  assert.deepEqual(spiele(zeilen, [m(1, 2), m(2, 1)]), ["3:ganztags:B*", "4:ganztags:A*", "5:ganztags:C"]);
  for (const ring of [[m(1, 2), m(2, 3), m(3, 1)], [m(3, 1), m(1, 2), m(2, 3)], [m(2, 3), m(1, 2), m(3, 1)]]) {
    assert.deepEqual(spiele(zeilen, ring), ["3:ganztags:C*", "4:ganztags:A*", "5:ganztags:B*"]);
  }
  // Eine neue Uhrzeit gilt nach dem Tausch, am neuen Tag.
  const nach = spieleDurch(zeilen, ordneOperationen([m(1, 2, { startTime: "18:00" }), m(2, 1)], zeilen), HEUTE);
  assert.deepEqual(nach.map((x) => [x.title, x.startTime]), [["B", null], ["A", "18:00"], ["C", null]]);
  // Aus einem Paar nur die eine Haelfte.
  const paar = [z(1, "Lauf", { slot: "am" }), z(1, "Kraft", { slot: "pm" }), z(2, "Rad")];
  assert.deepEqual(spiele(paar, [m(1, 2, { slot: "pm" }), m(2, 1)]), ["3:am:Lauf", "3:pm:Rad*", "4:ganztags:Kraft*"]);
});

test("Eine Kette laeuft von hinten: wer den Tag verlaesst, geht vor dem, der kommt", () => {
  const zeilen = [z(1, "A"), z(2, "B")];
  const ops = [{ action: "move", date: T(1), toDate: T(2) }, { action: "move", date: T(2), toDate: T(3) }];
  assert.deepEqual(form(ordneOperationen(ops, zeilen)), ["move 04 05", "move 03 04"]);
  assert.deepEqual(spiele(zeilen, ops), ["3:ganztags:Ruhetag", "4:ganztags:A*", "5:ganztags:B*"]);
});

test("Raeumen und verschieben im selben Aufruf: der eben gesetzte Ruhetag haelt nichts auf", () => {
  const zeilen = [z(1, "A"), z(2, "B")];
  const [weg, hin] = [{ action: "clear", date: T(2) }, { action: "move", date: T(1), toDate: T(2) }];
  for (const ops of [[weg, hin], [hin, weg]]) assert.deepEqual(spiele(zeilen, ops), ["3:ganztags:Ruhetag", "4:ganztags:A*"]);
  // Den Tag raeumen, von dem etwas weggeht: die Einheit geht vor.
  assert.deepEqual(spiele(zeilen, [{ action: "clear", date: T(1) }, { action: "move", date: T(1), toDate: T(3) }]), ["3:ganztags:Ruhetag*", "4:ganztags:B", "5:ganztags:A*"]);
});

test("Verschieben und den alten Tag neu belegen: in jeder Reihenfolge verliert niemand etwas", () => {
  const zeilen = [z(1, "Longrun")];
  const [hin, neu] = [{ action: "move", date: T(1), toDate: T(3) }, { action: "set", date: T(1), title: "Mobility", detail: "20 Min" }];
  for (const ops of [[hin, neu], [neu, hin]]) assert.deepEqual(spiele(zeilen, ops), ["3:ganztags:Mobility", "5:ganztags:Longrun*"]);
  // «Kuerze sie und schieb sie auf Freitag»: das 'set' davor meint die Einheit, die danach geht.
  const kuerzer = { action: "set", date: T(1), title: "Longrun", detail: "80 Min", durationMin: 80 };
  const nach = spieleDurch(zeilen, ordneOperationen([kuerzer, hin], zeilen), HEUTE);
  assert.deepEqual(kurz(nach), ["3:ganztags:Ruhetag", "5:ganztags:Longrun*"]);
  assert.equal(nach[1].durationMin, 80);
});

test("Ging eine Verschiebung nicht, ueberschreibt nichts die Einheit, die weg sollte", () => {
  const zeilen = [z(1, "Longrun"), z(3, "Rad")];
  const hin = { action: "move", date: T(1), toDate: T(3) };
  assert.deepEqual(spiele(zeilen, [hin, { action: "set", date: T(1), title: "Mobility", detail: "20 Min" }]), kurz(zeilen));
  assert.deepEqual(spiele(zeilen, [hin, { action: "clear", date: T(1) }]), kurz(zeilen));
});

test("Zwei neu getippte Tage, die nur den Inhalt des anderen wiederholen, sind ein Tausch", () => {
  const zeilen = [
    z(1, "Schwellenlauf 3 x 10 Min", { sessionTyp: "schwelle", detail: "15 Min einlaufen, 3 x 10 Min an der Schwelle, 10 Min auslaufen.", durationMin: 65, arbeitMin: 30, startTime: "18:00" }),
    z(3, "Langer Lauf", { detail: "100 Min locker.", durationMin: 100 }),
  ];
  const lang = { action: "set", date: T(1), title: "Langer Lauf", detail: "100 Minuten ruhig, locker.", durationMin: 100 };
  const hart = { action: "set", date: T(3), title: "Schwellenlauf 3x10", detail: "15 Min ein, 3x10 Min Schwelle, 10 Min aus", sessionTyp: "schwelle", arbeitMin: 30 };
  assert.deepEqual(form(ordneOperationen([lang, hart], zeilen)), ["swap 03 05"]);
  const nach = spieleDurch(zeilen, ordneOperationen([lang, hart], zeilen), HEUTE);
  assert.equal(nach[1].detail, zeilen[0].detail, "Wort fuer Wort");
  // Ein anderer Aufbau ist eine echte Aenderung — ausser er hat ausdruecklich einen Tausch verlangt.
  const kuerzer = { ...hart, detail: "15 Min ein, 3x8 Min Schwelle, 10 Min aus", arbeitMin: 24 };
  assert.deepEqual(form(ordneOperationen([lang, kuerzer], zeilen)), ["set 03", "set 05"]);
  assert.deepEqual(form(ordneOperationen([lang, kuerzer], zeilen, true)), ["swap 03 05"]);
  // Verschoben und der alte Tag mit der anderen Einheit belegt: dasselbe.
  assert.deepEqual(form(ordneOperationen([{ action: "move", date: T(1), toDate: T(3) }, lang], zeilen)), ["swap 03 05"]);
  assert.equal(verlangtTausch("Kannst du Dienstag und Donnerstag tauschen?"), true);
  for (const t of ["Montag und Mittwoch bitte umgekehrt", "Dreh die beiden Tage um", "Können die zwei die Plätze wechseln?", "Dreh Samstag und Sonntag um, bitte", "Samstag auf Sonntag und den Sonntag auf den Samstag"]) assert.equal(verlangtTausch(t), true, t);
  for (const t of ["Verschieb den Longrun auf Sonntag", "Verschieb Samstag auf Sonntag und Montag auf Dienstag", "Dreh das Tempo etwas runter", "Ich drehe am Samstag eine Runde um den See", "Wir haben zwei Plätze im Kurs", "Sind das Umdrehungen?"]) assert.equal(verlangtTausch(t), false, t);
});

test("Welche Einheit einer anderen weicht: auf jedem Weg, den das Modell nehmen kann", () => {
  const [a, b, ruhe] = [z(1, "Schwelle 3x8"), z(3, "Longrun"), z(4, "Ruhetag", { sessionTyp: "ruhe" })];
  const wer = (ops, zeilen = [a, b, ruhe]) => verdraengt(zeilen, spieleDurch(zeilen, ordneOperationen(ops, zeilen), HEUTE)).map((w) => [w.zeile.title, w.durch.title, w.nach]);
  const neu = (n, x) => ({ action: "set", date: T(n), title: x.title, detail: `${x.detail} Angepasst.`, durationMin: 50, arbeitMin: 24 });
  const beide = [["Schwelle 3x8", "Longrun", T(3)], ["Longrun", "Schwelle 3x8", T(1)]];
  assert.deepEqual(wer([{ action: "swap", date: T(1), toDate: T(3) }]), beide);
  assert.deepEqual(wer([neu(1, b), neu(3, a)]), beide, "zwei neu getippte Tage");
  assert.deepEqual(wer([{ action: "clear", date: T(1) }, { action: "move", date: T(3), toDate: T(1) }]), [["Schwelle 3x8", "Longrun", null]]);
  assert.deepEqual(wer([neu(1, b), { action: "clear", date: T(3) }]), [["Schwelle 3x8", "Longrun", null]]);
  // Eine Kette: der Longrun geht einen Tag weiter, damit die Schwelle Platz hat.
  assert.deepEqual(wer([{ action: "move", date: T(3), toDate: T(4) }, { action: "move", date: T(1), toDate: T(3) }]), [["Longrun", "Schwelle 3x8", T(4)]]);
  // Nichts weicht: mit einem Ruhetag getauscht, gestrichen, angepasst, ersetzt oder Morgen und Abend gewechselt.
  for (const ops of [
    [{ action: "swap", date: T(1), toDate: T(4) }],
    [{ action: "clear", date: T(1) }],
    [neu(1, { ...a, title: "Schwelle 3x10" })],
    [neu(1, z(1, "Mobility"))],
    [{ action: "clear", date: T(1) }, { action: "clear", date: T(3) }],
    [{ action: "move", date: T(3), toDate: T(1) }],
  ]) assert.deepEqual(wer(ops), [], JSON.stringify(ops));
  assert.deepEqual(wer([{ action: "swap", date: T(1), toDate: T(1) }], [z(1, "Lauf", { slot: "am" }), z(1, "Kraft", { slot: "pm" })]), []);
  const dazu = [z(1, "Lauf", { slot: "am" }), b];
  assert.deepEqual(wer([{ action: "move", date: T(3), toDate: T(1), toSlot: "pm" }], dazu), [], "beide haben Platz am selben Tag");
});

// ── EINZELNE FELDER (F-18) ──────────────────────────────────────────────────

// Am 24.12.2026 ging so eine Einheit verloren: der Tag geraeumt, die neue Einheit ohne Tageshaelfte, dann das Dehnen am Abend.
test("zwei neue Einheiten an einem leeren Tag stehen nebeneinander, auch wenn nur eine ihre Tageshaelfte nennt", () => {
  const set = (title, mehr = {}) => ({ action: "set", date: T(3), title, detail: "Ablauf", sessionTyp: "z1z2", durationMin: 40, ...mehr });
  const weg = { action: "clear", date: T(3) };
  const paar = [z(3, "Motocross", { slot: "am" }), z(3, "Dehnen", { slot: "pm" })];
  const kraft = set("Kraft");
  const dehnen = set("Stretching", { slot: "pm" });
  assert.deepEqual(spiele(paar, [weg, kraft, dehnen]).map((t) => t.replace("*", "")), ["5:am:Kraft", "5:pm:Stretching"]);
  assert.deepEqual(spiele(paar, [weg, dehnen, kraft]).map((t) => t.replace("*", "")).sort(), ["5:am:Kraft", "5:pm:Stretching"]);
  const formen = (zeilen, ops) => form(ordneOperationen(ops, zeilen));
  assert.deepEqual(formen([ruhe(3)], [kraft, set("Lauf", { slot: "am" })]), ["set 05 pm", "set 05 am"], "ein Ruhetag ist leer");
  for (const [warum, zeilen, ops, soll] of [
    ["dort steht noch eine Einheit", [z(3, "Schwelle")], [kraft, dehnen], ["set 05", "set 05 pm"]],
    ["nur die eine Haelfte ist geraeumt", paar, [{ ...weg, slot: "pm" }, kraft, dehnen], ["clear 05 pm", "set 05", "set 05 pm"]],
    ["seine Uhrzeit liegt in derselben Haelfte", [ruhe(3)], [set("Kraft", { startTime: "18:00" }), dehnen], ["set 05", "set 05 pm"]],
    ["dieselbe Einheit, nur korrigiert", [ruhe(3)], [set("Stretching"), dehnen], ["set 05", "set 05 pm"]],
    ["ein anderer Tag", [ruhe(3), ruhe(4)], [kraft, { ...dehnen, date: T(4) }], ["set 05", "set 06 pm"]],
    ["keine nennt eine Haelfte", [ruhe(3)], [kraft, set("Stretching")], ["set 05", "set 05"]],
  ]) assert.deepEqual(formen(zeilen, ops), soll, warum);
});

const SCHWELLE = z(1, "Schwelle 3 x 10 Min", {
  sessionTyp: "schwelle", detail: "15 Min einlaufen, 3 x 10 Min bei Puls 165–170, 10 Min auslaufen.", durationMin: 65, arbeitMin: 30, startTime: "18:00",
  watchPlan: { sport: "running", steps: [{ type: "warmup" }] },
});

test("F-18: von Puls auf Tempo umstellen aendert nur die Beschreibung", () => {
  const neu = "15 Min einlaufen, 3 x 10 Min in 4:20–4:25/km, 10 Min auslaufen.";
  for (const op of [{ action: "edit", date: T(1), detail: neu }, { action: "set", date: T(1), title: SCHWELLE.title, detail: neu }]) {
    const a = aufgeloest(op, [SCHWELLE]);
    assert.deepEqual(a.geaendert, ["Beschreibung"], op.action);
    const { title, detail, durationMin, arbeitMin, startTime, sessionTyp, watchEligible, watchSport, watchSteps } = a.op;
    assert.deepEqual({ title, detail, durationMin, arbeitMin, startTime, sessionTyp, watchEligible, watchSport }, { title: SCHWELLE.title, detail: neu, durationMin: 65, arbeitMin: 30, startTime: "18:00", sessionTyp: "schwelle", watchEligible: true, watchSport: "running" });
    assert.equal(watchSteps, undefined, "die Schritte der Uhr entstehen aus dem neuen Text neu");
  }
  const andere = [SCHWELLE, z(3, "Longrun"), z(5, "Kraft")];
  const nach = spieleDurch(andere, [{ action: "edit", date: T(1), detail: neu }], HEUTE);
  assert.deepEqual(nach.slice(1), andere.slice(1), "andere Tage bleiben");
});

test("Einzelne Felder: Ungenanntes bleibt, die Arbeitszeit nur solange der Aufbau bleibt", () => {
  const dauer = aufgeloest({ action: "edit", date: T(1), durationMin: 50 }, [SCHWELLE]);
  assert.deepEqual([dauer.geaendert, dauer.op.detail, dauer.op.arbeitMin], [["Dauer"], SCHWELLE.detail, 30]);
  const kuerzer = aufgeloest({ action: "edit", date: T(1), detail: "15 Min einlaufen, 3 x 8 Min bei Puls 165–170, 10 Min auslaufen." }, [SCHWELLE]);
  assert.equal(kuerzer.op.arbeitMin, undefined, "das Werkzeug fragt nach der neuen Zahl (R-84)");
  const vonDerUhr = aufgeloest({ action: "edit", date: T(1), watchEligible: false }, [SCHWELLE]);
  assert.deepEqual([vonDerUhr.geaendert, vonDerUhr.op.watchEligible], [["Uhr"], false]);
  const titel = aufgeloest({ action: "edit", date: T(1), title: "Schwelle am Hang" }, [SCHWELLE]);
  assert.deepEqual(titel.op.watchSteps, SCHWELLE.watchPlan.steps, "ein neuer Name aendert den Ablauf nicht");
  // «Schwelle 4 x 8» ist dieselbe Einheit, angepasst: Uhrzeit und Uhr bleiben.
  const anders = aufgeloest({ action: "set", date: T(1), title: "Schwelle 4 x 8 Min", detail: "15 Min ein, 4 x 8 Min, 10 Min aus", arbeitMin: 32 }, [SCHWELLE]);
  assert.deepEqual([anders.geaendert, anders.op.startTime, anders.op.watchSport, anders.ersetzt], [["Titel", "Beschreibung", "Arbeitszeit"], "18:00", "running", []]);
  // Aus der Schwelle wird ein lockerer Lauf: der Typ folgt dem neuen Text.
  assert.equal(aufgeloest({ action: "edit", date: T(1), title: "Locker im Grundlagenbereich", detail: "45 Min locker" }, [SCHWELLE]).op.sessionTyp, "z1z2");
});

test("Einzelne Felder: nur eine neue Uhrzeit bewegt die Zeile, ohne sie neu zu schreiben", () => {
  const a = aufgeloest({ action: "edit", date: T(1), startTime: "19:00" }, [SCHWELLE]);
  assert.deepEqual([a.op.action, a.op.startTime, a.op.toSlot, a.weg], ["move", "19:00", undefined, []]);
  assert.equal(uhrzeitAmPlatz("07:00", "pm"), null, "«auf den Abend» heisst nicht 07:00");
  assert.equal(uhrzeitAmPlatz("18:00", "pm"), "18:00");
  assert.equal(uhrzeitAmPlatz("07:00", "ganztags"), "07:00");
  const nach = spieleDurch([z(1, "Lauf", { startTime: "07:00" })], [{ action: "move", date: T(1), toSlot: "pm" }], HEUTE);
  assert.deepEqual([nach[0].slot, nach[0].startTime], ["pm", null]);
});

test("Einzelne Felder: ohne Einheit, bei zweien oder ohne Aenderung wird nichts geschrieben", () => {
  assert.match(aufgeloest({ action: "edit", date: T(1), durationMin: 40 }, []).fehlt, /keine Einheit/);
  assert.match(aufgeloest({ action: "edit", date: T(1), durationMin: 40 }, [ruhe(1)]).fehlt, /keine Einheit/);
  const paar = [z(1, "Lauf", { slot: "am" }), z(1, "Kraft", { slot: "pm" })];
  assert.match(aufgeloest({ action: "edit", date: T(1), durationMin: 40 }, paar).fehlt, /zwei Einheiten.*sag mit slot/);
  assert.equal(aufgeloest({ action: "edit", date: T(1), slot: "pm", durationMin: 40 }, paar).op.title, "Kraft");
  assert.match(aufgeloest({ action: "edit", date: T(1), durationMin: 60 }, [z(1, "Lauf")]).fehlt, /schon genau so/);
  // Neben dem festen Termin ist die eigene Einheit gemeint.
  assert.equal(aufgeloest({ action: "edit", date: T(1), durationMin: 40 }, [fest(1, { slot: "pm" }), z(1, "Lauf", { slot: "am" })]).op.title, "Lauf");
});

test("Anpassen und verlegen in einem: zuerst umlegen, dann am neuen Tag anpassen", () => {
  const ops = ordneOperationen([{ action: "edit", date: T(1), toDate: T(3), durationMin: 50, startTime: "09:00" }], [SCHWELLE]);
  assert.deepEqual(form(ops), ["move 03 05", "edit 05"]);
  const nach = spieleDurch([SCHWELLE], ops, HEUTE).find((x) => x.date === T(3));
  assert.deepEqual([nach.title, nach.durationMin, nach.startTime, nach.detail], [SCHWELLE.title, 50, "09:00", SCHWELLE.detail]);
  assert.deepEqual(form(ordneOperationen([{ action: "edit", date: T(1), toSlot: "pm" }], [SCHWELLE])), ["move 03 pm"]);
});

test("Eine andere Einheit an derselben Stelle: sie uebernimmt Tageshaelfte und Uhrzeit, die alte wird genannt", () => {
  const morgen = z(1, "Lauf", { slot: "am", startTime: "06:30" });
  const a = aufgeloest({ action: "set", date: T(1), title: "Rad", detail: "60 Min locker" }, [morgen]);
  assert.deepEqual([a.geaendert, a.ersetzt, a.op.slot, a.op.startTime], [null, [morgen], "am", "06:30"]);
});

test("Aufbau: Minuten, Wiederholungen und Strecken zaehlen, Zielwerte nicht", () => {
  assert.ok(gleicherAufbau("3 x 10 Min bei Puls 165", "3×10' in 4:20 min/km"));
  assert.ok(gleicherAufbau("60 Min locker", "60 Minuten ruhig"));
  assert.ok(!gleicherAufbau("60 Min locker", "50 Min locker"));
  assert.ok(!gleicherAufbau("5 x 3 Min", "5 x 4 Min"));
  assert.ok(gleicherAufbau("12 km locker, 5:30 min/km", "12 Kilometer locker mit 11 km/h"));
  assert.ok(!gleicherAufbau("8 x 400 m", "6 x 400 m"));
  assert.ok(!gleicherAufbau("je 8–10 Min", "je 8–12 Min"));
});

// ── VARIANTEN ───────────────────────────────────────────────────────────────

test("Varianten: eine angepasste Einheit wird nicht an einem zweiten Tag angeboten", () => {
  const op = { action: "set", date: T(1), title: SCHWELLE.title, detail: "15 Min ein, 4 x 10 Min, 10 Min aus", arbeitMin: 40, durationMin: 80, sessionTyp: "schwelle" };
  const v = varianten({ ops: [op], zeilen: [SCHWELLE, ruhe(2), ruhe(3)], heute: HEUTE, sperrt: [{ stufe: "warnung", art: "umfang", text: "x" }], gehtDurch: () => true });
  assert.deepEqual(v, ["«Schwelle 3 x 10 Min» am Di 3.11., aber 60 statt 80 Minuten"]);
});
