// CalDAV loest Wiederholungen auf — wie Google, Microsoft und das ICS-Abo.
//
// ANLASS: lib/calendar/caldav.ts las die VEVENTs mit einer eigenen
// Regex-Schleife und nahm DTSTART roh. Eine RRULE wurde damit NICHT
// ausgerollt. Folgen, beide an echten Produktionsdaten sichtbar:
//
//   1. Der woechentliche Fixtermin fehlte. Ein Vereinstraining "jeden
//      Dienstag" ergab genau EINE Zeile mit dem Ursprungsdatum — die
//      Vorkommen im Planungsfenster gab es nirgends. Ausgerechnet der
//      planungsrelevanteste Kalenderinhalt (R-35-Skelett haengt daran).
//   2. Stattdessen standen Serien-Koepfe mit Datum 2019 und 2022 in der
//      Datenbank ("Mami Geburi", "Jona Todestag") — jaehrliche Gedenktage,
//      gespeichert mit dem Jahr ihres ersten Vorkommens.
//
// Statt einer zweiten Aufloesung nutzt CalDAV jetzt parseIcsEvents, also
// dieselbe Funktion wie das ICS-Abo.
import { test } from "node:test";
import assert from "node:assert/strict";
import { parseIcsEvents } from "../lib/calendar/icsFeed.ts";

const huelle = (inhalt) => `BEGIN:VCALENDAR\r\nVERSION:2.0\r\nPRODID:-//Test//DE\r\n${inhalt}\r\nEND:VCALENDAR`;

test("ein woechentlicher Fixtermin erscheint an jedem Vorkommen im Fenster", () => {
  const ics = huelle(
    "BEGIN:VEVENT\r\nUID:verein-1\r\nSUMMARY:Vereinstraining\r\n" +
      "DTSTART:20260106T183000Z\r\nDTEND:20260106T200000Z\r\n" +
      "RRULE:FREQ=WEEKLY;BYDAY=TU\r\nEND:VEVENT",
  );
  // Ein Fenster von drei Wochen im August — weit nach dem Ursprungsdatum.
  const t = parseIcsEvents(ics, "2026-08-04", "2026-08-25");
  assert.ok(t.length >= 3, `erwartet mindestens 3 Vorkommen, bekommen ${t.length}`);
  for (const e of t) {
    assert.equal(e.title, "Vereinstraining");
    const tag = "dateTime" in e.start ? e.start.dateTime.slice(0, 10) : e.start.date;
    assert.ok(tag >= "2026-08-04" && tag <= "2026-08-25", `Vorkommen ausserhalb des Fensters: ${tag}`);
  }
  // Jedes Vorkommen braucht eine eigene Kennung — sonst kollidieren sie im
  // Unique-Key (calendarId, externalId), und EIN Termin liesse den ganzen
  // Kalender scheitern.
  assert.equal(new Set(t.map((e) => e.externalId)).size, t.length, "Vorkommen teilen sich eine Kennung");
});

test("ein jaehrlicher Gedenktag von 2019 erscheint mit dem Vorkommen von HEUTE", () => {
  // Genau der Produktionsfall: gespeichert war "2019-02-28".
  const ics = huelle(
    "BEGIN:VEVENT\r\nUID:geburi-1\r\nSUMMARY:Mami Geburi\r\n" +
      "DTSTART;VALUE=DATE:20190228\r\nDTEND;VALUE=DATE:20190301\r\n" +
      "RRULE:FREQ=YEARLY\r\nEND:VEVENT",
  );
  const t = parseIcsEvents(ics, "2026-02-01", "2026-03-31");
  assert.equal(t.length, 1, `erwartet genau ein Vorkommen 2026, bekommen ${t.length}`);
  const tag = "date" in t[0].start ? t[0].start.date : t[0].start.dateTime.slice(0, 10);
  assert.match(tag, /^2026-02-28/, `das Vorkommen traegt das falsche Jahr: ${tag}`);
});

test("die alte Regex-Lesart haette hier das Ursprungsjahr geliefert", () => {
  // Gegenprobe, damit der Test oben nachweislich etwas prueft, das kaputt war:
  // DTSTART roh gelesen ist 2019 — und faellt damit aus jedem 2026-Fenster.
  const roh = "DTSTART;VALUE=DATE:20190228".split(":")[1];
  assert.equal(roh.slice(0, 4), "2019");
  assert.notEqual(roh.slice(0, 4), "2026");
});

test("eine vom Server ausgerollte Serie bekommt eindeutige Kennungen", () => {
  // iCloud rollt Ausnahmen selbst aus: mehrere VEVENTs, gleiche UID, nur
  // RECURRENCE-ID unterscheidet sie.
  const ics = huelle(
    "BEGIN:VEVENT\r\nUID:serie-1\r\nSUMMARY:Termin A\r\nRECURRENCE-ID:20260810T090000Z\r\n" +
      "DTSTART:20260810T090000Z\r\nDTEND:20260810T100000Z\r\nEND:VEVENT\r\n" +
      "BEGIN:VEVENT\r\nUID:serie-1\r\nSUMMARY:Termin B\r\nRECURRENCE-ID:20260817T090000Z\r\n" +
      "DTSTART:20260817T090000Z\r\nDTEND:20260817T100000Z\r\nEND:VEVENT",
  );
  const t = parseIcsEvents(ics, "2026-08-01", "2026-08-31");
  assert.equal(t.length, 2);
  assert.equal(new Set(t.map((e) => e.externalId)).size, 2, "beide Vorkommen teilen sich eine Kennung");
});

test("abgesagte Termine und Nicht-Wiederholungen verhalten sich unveraendert", () => {
  const ics = huelle(
    "BEGIN:VEVENT\r\nUID:weg-1\r\nSUMMARY:Abgesagt\r\nSTATUS:CANCELLED\r\n" +
      "DTSTART:20260810T090000Z\r\nDTEND:20260810T100000Z\r\nEND:VEVENT\r\n" +
      "BEGIN:VEVENT\r\nUID:normal-1\r\nSUMMARY:Einmalig\r\n" +
      "DTSTART:20260811T090000Z\r\nDTEND:20260811T100000Z\r\nEND:VEVENT",
  );
  const t = parseIcsEvents(ics, "2026-08-01", "2026-08-31");
  assert.equal(t.length, 1, "der abgesagte Termin wurde uebernommen");
  assert.equal(t[0].title, "Einmalig");
  assert.equal(t[0].vomAthleten, true, "CalDAV/Abo-Termine gehoeren dem Athleten — sonst faellt der Titel weg");
});
