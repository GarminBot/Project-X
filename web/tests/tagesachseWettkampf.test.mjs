// EIN Block je Verabredung auf der Tagesachse (lib/tagesachse.ts): ein
// Kalendertermin, der ein Wettkampf aus dem Programm ist oder den eine feste
// Einheit des Plans zeitlich abdeckt, bekommt keinen zweiten Block. Das
// Fussballspiel stand sonst als "belegt" UND als geplante Einheit uebereinander.
import test from "node:test";
import assert from "node:assert/strict";
import { baueAchse } from "../lib/tagesachse.ts";

const match = {
  id: "ev1",
  title: "FC Taegerig 1a (4.) - FC Meisterschwanden 1b (4.)",
  startTime: "20:00",
  endTime: "22:00",
  allDay: false,
  busy: true,
  quelle: "kalender",
  wettkampf: { name: "FC Taegerig 1a (4.) - FC Meisterschwanden 1b (4.)", prio: "C" },
};
const fixEinheit = { id: "p1", title: "Fussballspiel (Meisterschaft)", detail: "", slot: "ganztags", durationMin: 90, startTime: "20:00" };
const bloecke = (a) => a.bloecke.map((b) => `${b.art}:${b.titel}@${b.von}-${b.bis}`);

test("der Produktionsfall: Kalendertermin + Fix-Einheit + Wettkampf ergeben EINEN Block, den der Plan stellt", () => {
  const a = baueAchse({
    aktivitaeten: [],
    geplant: [fixEinheit],
    termine: [match],
    festeEinheiten: [{ startTime: "20:00", durationMin: 90 }],
    jetzt: 10.2,
  });
  assert.deepEqual(bloecke(a), ["geplant:Fussballspiel (Meisterschaft)@20-21.5"]);
  assert.equal(a.bloecke.filter((b) => b.art === "belegt").length, 0);
});

test("ein Wettkampf-Termin ohne Einheit dazu wird selbst als Training gezeigt, mit dem Namen des Wettkampfs", () => {
  const a = baueAchse({ aktivitaeten: [], geplant: [], termine: [match], jetzt: 10.2 });
  assert.equal(a.bloecke.length, 1);
  const b = a.bloecke[0];
  assert.equal(b.art, "geplant");
  assert.equal(b.titel, match.wettkampf.name);
  assert.equal(b.detail, "Wettkampf, Prio C");
  assert.equal(b.von, 20);
  assert.equal(b.bis, 22);
  assert.equal(b.unscharf, undefined);
  assert.equal(b.quelle, "kalender");
});

test("ist das Match schon aufgezeichnet, deckt die Aufzeichnung den Termin — kein belegt-Block daneben", () => {
  const a = baueAchse({
    aktivitaeten: [{ id: "a1", title: "Fussball", startedAt: "2026-09-04 20:04:00", durationMin: 95 }],
    geplant: [],
    termine: [match],
    jetzt: 22.5,
  });
  assert.deepEqual(
    a.bloecke.map((b) => b.art),
    ["gemacht"],
  );
});

test("ein unscharfer Plan-Block (nur Tagesabschnitt) deckt nichts: der Wettkampf bleibt als eigener Block", () => {
  const a = baueAchse({
    aktivitaeten: [],
    geplant: [{ id: "p2", title: "Fussballspiel", detail: "", slot: "pm", durationMin: 90, startTime: null }],
    termine: [match],
    jetzt: 10,
  });
  const arten = a.bloecke.map((b) => `${b.art}${b.unscharf ? "~" : ""}:${b.titel}`);
  assert.ok(arten.includes("geplant~:Fussballspiel"), arten.join(", "));
  assert.ok(arten.includes(`geplant:${match.wettkampf.name}`), arten.join(", "));
  assert.equal(a.bloecke.filter((b) => b.art === "belegt").length, 0);
});

test("Vereinstraining im Kalender + Fix-Einheit im Plan: derselbe Termin, ein Block — auch wenn die Einheit schon absolviert ist", () => {
  const training = { id: "ev2", title: "Training FC Taegerig", startTime: "19:30", endTime: "21:00", allDay: false, busy: true, quelle: "kalender" };
  // offen: der Plan stellt den Block
  const offen = baueAchse({
    aktivitaeten: [],
    geplant: [{ id: "p3", title: "Fussballtraining (fix)", detail: "", slot: "pm", durationMin: 90, startTime: "19:30" }],
    termine: [training],
    festeEinheiten: [{ startTime: "19:30", durationMin: 90 }],
    jetzt: 12,
  });
  assert.deepEqual(bloecke(offen), ["geplant:Fussballtraining (fix)@19.5-21"]);
  // absolviert: die Einheit ist aus `geplant` raus (nochOffen), die Aufzeichnung steht — der Termin bleibt trotzdem weg,
  // weil die feste Einheit (auch die erledigte) ihn abdeckt.
  const erledigt = baueAchse({
    aktivitaeten: [{ id: "a2", title: "Fussballtraining", startedAt: "2026-09-04 19:32:00", durationMin: 88 }],
    geplant: [],
    termine: [training],
    festeEinheiten: [{ startTime: "19:30", durationMin: 90 }],
    jetzt: 22,
  });
  assert.deepEqual(
    erledigt.bloecke.map((b) => b.art),
    ["gemacht"],
  );
});

test("Regression: ein normales Training zur Zeit eines Termins ist ein echter Konflikt und bleibt doppelt sichtbar", () => {
  const sitzung = { id: "ev3", title: "Sitzung", startTime: "18:00", endTime: "19:00", allDay: false, busy: true, quelle: "kalender" };
  const a = baueAchse({
    aktivitaeten: [],
    geplant: [{ id: "p4", title: "Intervalle", detail: "", slot: "pm", durationMin: 60, startTime: "18:00" }],
    termine: [sitzung],
    festeEinheiten: [],
    jetzt: 12,
  });
  assert.deepEqual(bloecke(a).sort(), ["belegt:Sitzung@18-19", "geplant:Intervalle@18-19"]);
});

test("Regression: ein Termin ohne Wettkampf und ohne feste Einheit bleibt ein belegt-Block wie bisher", () => {
  const zahnarzt = { id: "ev4", title: "Zahnarzt", startTime: "14:00", endTime: "15:00", allDay: false, busy: true, quelle: "kalender" };
  const a = baueAchse({ aktivitaeten: [], geplant: [], termine: [zahnarzt], jetzt: 12 });
  assert.deepEqual(bloecke(a), ["belegt:Zahnarzt@14-15"]);
});

test("eine feste Einheit deckt nur, was sie zeitlich beruehrt — ein Termin am Vormittag bleibt", () => {
  const arzt = { id: "ev5", title: "Arzt", startTime: "09:00", endTime: "10:00", allDay: false, busy: true, quelle: "kalender" };
  const a = baueAchse({
    aktivitaeten: [],
    geplant: [fixEinheit],
    termine: [arzt, match],
    festeEinheiten: [{ startTime: "20:00", durationMin: 90 }],
    jetzt: 8,
  });
  assert.deepEqual(bloecke(a).sort(), ["belegt:Arzt@9-10", "geplant:Fussballspiel (Meisterschaft)@20-21.5"]);
});

// ── Die Zuordnung Kalendertermin -> Wettkampf (lib/engines/wettkampf.ts) ────
import { wettkampfZuKalendertermin } from "../lib/engines/wettkampf.ts";

const heute = "2026-09-04";
const termin = { calendarId: "kal-1", externalId: "4322600@football.ch", title: "FC Tägerig 1a (4.) - FC Meisterschwanden 1b (4.)" };

test("Zuordnung ueber die Herkunft: source_event_id + source_calendar_id, auch bei anderem Namen", () => {
  const rennen = [{ id: "r1", date: heute, name: "Meisterschaftsspiel", kind: "wettkampf", sourceCalendarId: "kal-1", sourceEventId: "4322600@football.ch" }];
  assert.equal(wettkampfZuKalendertermin(rennen, termin, heute)?.id, "r1");
  // derselbe Termin-Schluessel aus einem ANDEREN Kalender zaehlt nicht
  assert.equal(wettkampfZuKalendertermin(rennen, { ...termin, calendarId: "kal-2", title: "irgendwas" }, heute), null);
});

test("Zuordnung ueber Tag und Name — Umlaut und ausgeschriebene Form gelten als gleich", () => {
  const rennen = [{ id: "r2", date: heute, name: "FC Taegerig 1a (4.) - FC Meisterschwanden 1b (4.)", kind: "wettkampf", sourceCalendarId: null, sourceEventId: null }];
  assert.equal(wettkampfZuKalendertermin(rennen, termin, heute)?.id, "r2");
  // ohne Titel-Freigabe gibt es keinen Namen und damit keine Zuordnung
  assert.equal(wettkampfZuKalendertermin(rennen, { ...termin, title: null }, heute), null);
});

test("kein Wettkampf am anderen Tag, kein Trainingslager", () => {
  const rennen = [
    { id: "r3", date: "2026-09-05", name: termin.title, kind: "wettkampf", sourceCalendarId: "kal-1", sourceEventId: termin.externalId },
    { id: "r4", date: heute, name: termin.title, kind: "trainingslager", sourceCalendarId: "kal-1", sourceEventId: termin.externalId },
  ];
  assert.equal(wettkampfZuKalendertermin(rennen, termin, heute), null);
});

test("ein ABGESAGTER Wettkampf am Kalendertermin: der Block bleibt, gekennzeichnet", () => {
  // Der reale Fall: das Vereinsspiel steht weiter im Vereinskalender, der
  // Athlet hat es abgesagt und faehrt stattdessen Rad. Ohne die Kennzeichnung
  // stuende dort "20:00 bis 22:00 belegt" — als waere der Abend verplant.
  const a = baueAchse({
    jetzt: 16,
    aktivitaeten: [],
    geplant: [{ title: "Radtour mit Papa", slot: "ganztags", durationMin: 75, id: "p1", zeilen: [] }],
    termine: [
      {
        title: "FC A - FC B",
        startTime: "20:00",
        endTime: "22:00",
        allDay: false,
        busy: true,
        id: "t1",
        wettkampf: { name: "FC A - FC B", prio: "C", abgesagt: true },
        zeilen: [],
      },
    ],
  });
  const block = a.bloecke.find((b) => b.titel === "FC A - FC B");
  assert.ok(block, "der Termin bleibt sichtbar");
  assert.equal(block.abgesagt, true, "und ist als abgesagt gekennzeichnet");
  assert.equal(block.detail, null, "kein zweites 201Eabgesagt201C — das Wort steht schon vorne");
  assert.notEqual(block.art, "belegt", "nicht als anonyme Belegung");
});

test("Regression: ein STATTFINDENDER Wettkampf am Termin bleibt unveraendert", () => {
  const a = baueAchse({
    jetzt: 16,
    aktivitaeten: [],
    geplant: [],
    termine: [
      {
        title: "FC A - FC B",
        startTime: "20:00",
        endTime: "22:00",
        allDay: false,
        busy: true,
        id: "t1",
        wettkampf: { name: "FC A - FC B", prio: "C" },
        zeilen: [],
      },
    ],
  });
  const block = a.bloecke.find((b) => b.titel === "FC A - FC B");
  assert.equal(block.abgesagt, false);
  assert.equal(block.detail, "Wettkampf, Prio C");
});
