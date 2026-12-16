// Was das Widget der Sync-App vom Server bekommt (lib/widgetDaten.ts).
//
// Rein: kein Netz, keine Datenbank. Die Plansicht ist von Hand gebaut, in der
// Form, die ladePlanSicht liefert. Geprueft wird zweierlei: dass die Teile
// einer Einheit dieselben Fakten tragen wie die Zeile im Messenger
// (einheitNachricht), und dass der Vertrag mit der App (Format "w1") hält —
// ios-sync/tests/widgetDaten.test.mjs prueft die Gegenseite mit derselben Form.
import { test } from "node:test";
import assert from "node:assert/strict";

const { widgetAntwortAus, naechstesRennen, WIDGET_TAGE, WIDGET_FORMAT } = await import("../lib/widgetDaten.ts");
const { einheitNachricht, einheitTeile } = await import("../lib/planRender.ts");

const HEUTE = "2026-12-16"; // ein Mittwoch

function tag(teil) {
  return {
    date: HEUTE,
    day: "Mi",
    title: "Lockerer Lauf",
    detail: "45 Min ruhig, Zone 2.",
    status: "heute",
    startTime: null,
    wettkaempfe: [],
    gemeinsam: [],
    ...teil,
  };
}

test("jeder Tag ab heute steht drin, auch ein leerer — mit Wochentag", () => {
  const a = widgetAntwortAus({ tage: [tag({ sessionTyp: "z1z2", durationMin: 45 })], races: [], heute: HEUTE, jetzt: new Date("2026-12-16T07:00:00Z") });
  assert.equal(a.ok, true);
  assert.equal(a.format, WIDGET_FORMAT);
  assert.equal(a.heute, HEUTE);
  assert.equal(a.tage.length, WIDGET_TAGE);
  assert.deepEqual(
    a.tage.slice(0, 3).map((t) => [t.datum, t.tag, t.einheiten.length]),
    [
      ["2026-12-16", "Mi", 1],
      ["2026-12-17", "Do", 0],
      ["2026-12-18", "Fr", 0],
    ],
  );
  assert.equal(a.erzeugtAm, "2026-12-16T07:00:00.000Z");
});

test("Einheit: Zeit, Titel, Kennzahlen, Rueckmeldung und Symbol-Felder", () => {
  const a = widgetAntwortAus({
    tage: [
      tag({ slot: "am", startTime: "06:30", title: "5x4 Min am Hang", sessionTyp: "hit", durationMin: 60, watchSport: "running", outcome: "erledigt" }),
      tag({ slot: "pm", title: "Kraft Rumpf", sessionTyp: "kraft", durationMin: 30, watchSport: "strength" }),
    ],
    races: [],
    heute: HEUTE,
    jetzt: new Date(),
  });
  const [morgens, abends] = a.tage[0].einheiten;
  assert.deepEqual(morgens, {
    zeit: "morgens um 06:30",
    titel: "5x4 Min am Hang",
    kennzahlen: "60 Min, Intervalle",
    ausgang: "erledigt",
    termine: [],
    typ: "hit",
    sport: "running",
  });
  assert.equal(abends.zeit, "abends");
  // "Kraft" steht schon im Titel — die Art wiederholt sich nicht (wie im Messenger).
  assert.equal(abends.kennzahlen, "30 Min");
  assert.equal(abends.ausgang, null);
});

test("keine Begruendung, kein detail: das Widget zeigt nur, was ansteht", () => {
  const a = widgetAntwortAus({ tage: [tag({ detail: "Weil die Woche lang war: locker." })], races: [], heute: HEUTE, jetzt: new Date() });
  assert.ok(!JSON.stringify(a).includes("Weil die Woche"), "detail gelangte ins Widget");
});

test("dieselben Fakten wie die Zeile im Messenger (einheitNachricht kurz)", () => {
  // Gegenprobe zur Aufteilung: setzt man die Teile so zusammen wie
  // einheitNachricht, kommt Zeichen fuer Zeichen dieselbe Zeile heraus.
  const faelle = [
    tag({ slot: "am", startTime: "06:30", title: "Intervalle", sessionTyp: "hit", durationMin: 60 }),
    tag({ title: "Ruhetag", sessionTyp: "ruhe", durationMin: 0 }),
    tag({
      title: "Longrun",
      sessionTyp: "z1z2",
      durationMin: 90,
      outcome: "teilweise",
      wettkaempfe: [{ name: "Silvesterlauf", priority: "B", kind: "wettkampf" }],
      gemeinsam: [{ art: "partner", mit: "Lea", titel: "Longrun", startTime: "09:00", dauerMin: 90, typ: "z1z2", status: "offen" }],
    }),
  ];
  for (const p of faelle) {
    const t = einheitTeile(p);
    const zusammen = `${t.zeit ? `${t.zeit}: ` : ""}${t.titel}${t.kennzahlen ? ` · ${t.kennzahlen}` : ""}${t.ausgang ? ` (${t.ausgang})` : ""}${t.termine.length > 0 ? ` — ${t.termine.join("; ")}` : ""}`;
    assert.equal(zusammen, einheitNachricht(p, true));
  }
});

test("Wettkampf und gemeinsamer Termin am Tag kommen aus der Aufloesung mit", () => {
  const a = widgetAntwortAus({
    tage: [tag({ wettkaempfe: [{ name: "Silvesterlauf", priority: "B", kind: "wettkampf" }] })],
    races: [],
    heute: HEUTE,
    jetzt: new Date(),
  });
  assert.deepEqual(a.tage[0].einheiten[0].termine, ["Wettkampf: Silvesterlauf (Prio B)"]);
});

test("naechster Wettkampf: ab heute, ohne Lager, Pflichttermin und Abgesagtes", () => {
  const races = [
    { name: "Vergangen", date: "2026-12-10", priority: "A", kind: "wettkampf" },
    { name: "Lager Teneriffa", date: "2026-12-20", priority: "C", kind: "trainingslager" },
    { name: "Hochzeit", date: "2026-12-21", priority: "C", kind: "pflichttermin" },
    { name: "Abgesagt", date: "2026-12-22", priority: "A", kind: "wettkampf", cancelledAt: new Date() },
    { name: "Silvesterlauf", date: "2026-12-31", priority: "B", kind: "wettkampf", sport: "run" },
    { name: "Marathon", date: "2027-04-25", priority: "A", kind: "wettkampf" },
  ];
  assert.deepEqual(naechstesRennen(races, HEUTE), { name: "Silvesterlauf", datum: "2026-12-31", prio: "B", sport: "run" });
  // Heute zaehlt noch.
  assert.equal(naechstesRennen([{ name: "Heute", date: HEUTE, priority: "C" }], HEUTE)?.name, "Heute");
  // Ohne kind (aeltere Zeile) ist es ein Wettkampf.
  assert.equal(naechstesRennen([{ name: "Alt", date: "2027-01-01", priority: "B", kind: null }], HEUTE)?.name, "Alt");
  assert.equal(naechstesRennen([], HEUTE), null);
});

test("zwei Rennen am selben Tag: das wichtigere zuerst", () => {
  const races = [
    { name: "Vorlauf", date: "2027-01-10", priority: "C" },
    { name: "Hauptlauf", date: "2027-01-10", priority: "A" },
  ];
  assert.equal(naechstesRennen(races, HEUTE)?.name, "Hauptlauf");
});

// ── Der Vertrag mit der Sync-App ────────────────────────────────────────────
//
// Die App liest die Antwort mit ios-sync/src/widgetDaten.ts (ohne Import ueber
// die Ordnergrenze, wie beim Sync). Hier laeuft die echte Server-Antwort durch
// JSON in die echte Pruefung der App: ein umbenanntes Feld liesse das Widget
// still beim alten Stand stehen — und die App wird nur alle paar Wochen gebaut.
test("die Antwort des Servers ist genau das, was die Sync-App liest", async () => {
  const app = await import("../../ios-sync/src/widgetDaten.ts");
  const server = widgetAntwortAus({
    tage: [
      tag({ slot: "am", startTime: "06:30", title: "Intervalle", sessionTyp: "hit", durationMin: 60, watchSport: "running", outcome: "erledigt" }),
      tag({ date: "2026-12-18", day: "Fr", title: "Longrun", sessionTyp: "z1z2", durationMin: 90, wettkaempfe: [{ name: "Silvesterlauf", priority: "B", kind: "wettkampf" }] }),
    ],
    races: [{ name: "Silvesterlauf", date: "2026-12-31", priority: "B", kind: "wettkampf", sport: "run" }],
    heute: HEUTE,
    jetzt: new Date("2026-12-16T06:14:00Z"),
  });
  const gelesen = app.widgetAntwortAus(JSON.parse(JSON.stringify(server)));
  assert.ok(gelesen, "die App verwirft die Antwort des Servers");
  // Nichts geht verloren: was die App liest, ist Feld fuer Feld die Antwort.
  assert.deepEqual(gelesen, JSON.parse(JSON.stringify(server)));
  const z = app.zeitleiste(gelesen, new Date("2026-12-16T08:00:00Z"));
  assert.equal(z[0].props.heute.einheiten[0].titel, "Intervalle");
  // Der Server schickt das Wort, die App setzt das Zeichen davor (ausgangText).
  assert.equal(z[0].props.heute.einheiten[0].ausgang, "✓ erledigt");
  assert.equal(z[0].props.rennen.name, "Silvesterlauf");
  assert.equal(z.at(-1).props.hinweis, app.HINWEIS_NICHT_AKTUELL);
});
