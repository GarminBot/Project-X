// Die Schnellantworten im Messenger (lib/engines/quickReply.ts): was ohne
// Modell beantwortet wird — und vor allem, was NICHT.
//
// Rein: kein Netz, keine Datenbank. Der Athletenzustand ist von Hand gebaut.
import { test } from "node:test";
import assert from "node:assert/strict";

const { schnellAntwort, istSchnellKandidat, fragtNach } = await import("../lib/engines/quickReply.ts");

/** Der kleinste Zustand, den die Regeln lesen. */
function zustand(teil = {}) {
  return { activities: [], ...teil };
}

// ── Quittung oder Antwort? ──────────────────────────────────────────────────

test("ein „ja“ auf eine Frage des Coachs ist die Antwort, keine Quittung", () => {
  // Der echte Fall vom 24.09.2026: das Essplan-Angebot endet mit Knoepfen,
  // der Athlet tippt „Ja" — und bekam ein 👍, der Coach sah es nie.
  const angebot =
    "Willst du das? Dann sag einfach **ja** — ich schicke ihn dir jeweils am Montagmorgen.\n\n[[antworten: Ja, montags | Ja, an einem anderen Tag | Nein, danke]]";
  assert.equal(schnellAntwort("Ja", zustand(), angebot), null);
  // 26.08.2026: eine blanke Frage ohne Knoepfe.
  assert.equal(schnellAntwort("Ja", zustand(), "Soll ich dir jetzt die **Bestzeit auf \"Letzte Brücke\"** holen?"), null);
  assert.equal(schnellAntwort("ok", zustand(), "Passt dir 18 Uhr? Sonst schiebe ich es auf morgen früh."), null);
});

test("nach einer Aussage bleibt es die Quittung", () => {
  const aussage = "Gut gemacht heute — morgen steht der Longrun an. Schlaf gut.";
  assert.deepEqual(schnellAntwort("danke", zustand(), aussage), { art: "quittung", text: "👍" });
  assert.deepEqual(schnellAntwort("👍", zustand(), aussage), { art: "quittung", text: "👍" });
  // Ohne bekannte letzte Nachricht (neuer Chat) ebenso.
  assert.deepEqual(schnellAntwort("ok", zustand(), ""), { art: "quittung", text: "👍" });
});

test("fragtNach: Knoepfe, ein Fragezeichen am Ende — und ein Fragezeichen weit oben zaehlt nicht", () => {
  assert.equal(fragtNach("[[vorschlaege: Sub-3 | Erster Halbmarathon]]"), true);
  assert.equal(fragtNach("Wie lief es?"), true);
  assert.equal(fragtNach("Wie lief es?\n\n[[antworten: Gut | Zaeh]]"), true);
  assert.equal(fragtNach("Morgen: Longrun 90 Min. Trink genug."), false);
  // Eine rhetorische Frage im ersten Absatz, danach 200 Zeichen Aussage.
  assert.equal(fragtNach(`Warum so locker? ${"Weil die Woche lang war und die Beine es brauchen. ".repeat(4)}`), false);
  assert.equal(fragtNach(""), false);
});

test("Gegenprobe: ohne die Frage-Pruefung waere das „ja“ verschluckt", () => {
  // Beweist, dass der Test oben den Fehler unterscheiden kann: dieselbe
  // Nachricht ist fuer die Textpruefung weiterhin ein Kandidat — erst der
  // Zusammenhang macht sie zur Antwort.
  assert.equal(istSchnellKandidat("Ja"), true);
  assert.deepEqual(schnellAntwort("Ja", zustand(), "Alles klar, bis morgen."), { art: "quittung", text: "👍" });
});
