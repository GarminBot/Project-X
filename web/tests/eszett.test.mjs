// Schweizer Rechtschreibung kennt kein "ß" — der Prompt verlangt es, DeepSeek
// schrieb es trotzdem (Chats vom 24. bis 29.10.2026, fuenf Athleten). Die
// Ersetzung sitzt in ohneDokumentVerweise, durch das jeder Modelltext an
// Athleten geht (Speichern, Senden, Strom des Web-Chats).
import { test } from "node:test";
import assert from "node:assert/strict";

const { ohneDokumentVerweise, ohneEszett, verweisFilter } = await import("../lib/internesWissen.ts");

test("ß wird ss — in genau den Saetzen aus den Chats", () => {
  assert.equal(
    ohneDokumentVerweise("Gieß über den Abend 150–500 ml nach und iss kohlenhydratbetont."),
    "Giess über den Abend 150–500 ml nach und iss kohlenhydratbetont.",
  );
  assert.equal(ohneDokumentVerweise("ab Minute 45–60 regelmäßig essen"), "ab Minute 45–60 regelmässig essen");
  assert.equal(ohneDokumentVerweise("Waldstraße ist ideal"), "Waldstrasse ist ideal");
  assert.equal(ohneEszett("GROẞ"), "GROSS");
});

test("ß und ein Verweis im selben Text: beides geht weg", () => {
  const raus = ohneDokumentVerweise("Das Framework sagt (Abschnitt 4.1): regelmäßig essen, rotiert (R-52).");
  assert.ok(!/ß/.test(raus), raus);
  assert.ok(!/R-52|Abschnitt 4\.1|Framework/.test(raus), raus);
  assert.match(raus, /regelmässig/);
});

test("ohne ß und ohne Verweis bleibt der Text, wie er ist", () => {
  const t = "Locker 40 Min, Puls unter 150. Danach Gemüse und Reis.";
  assert.equal(ohneDokumentVerweise(t), t);
});

test("Strom des Web-Chats: ein ß ueber eine Lieferung hinweg kommt als ss an", () => {
  const f = verweisFilter();
  const teile = ["Iss regelmä", "ßig und gie", "ß über den Abend nach. Bis morgen, ", "das passt so."];
  let raus = "";
  for (const t of teile) raus += f.schreib(t);
  raus += f.ende();
  assert.equal(raus, "Iss regelmässig und giess über den Abend nach. Bis morgen, das passt so.");
});

test("Vergleiche falten ß auf beiden Seiten: ein Skelett-Hinweis mit ß deckt den gespeicherten Titel mit ss (Pruefung 30.10.)", async () => {
  // Gespeichert wird "Fussballtraining" (ohneDokumentVerweise); der Hinweis im
  // Skelett kann "Fußballtraining" tragen. Ohne Faltung: "fehlt im Plan" und
  // ein zweiter fester Termin.
  const { decktFixenTerminAb, fixAusdruecklichAbgesagt } = await import("../lib/skeleton.ts");
  const { decktTerminAb } = await import("../lib/partnerTermine.ts");
  const gespeichert = ohneDokumentVerweise("Fußballtraining 19:30");
  assert.equal(gespeichert, "Fussballtraining 19:30");
  assert.equal(decktFixenTerminAb({ title: gespeichert, sessionTyp: "locker" }, { hinweis: "Fußballtraining 19:30" }), true);
  assert.equal(decktFixenTerminAb({ title: "Lockerer Lauf", sessionTyp: "locker" }, { hinweis: "Fußballtraining 19:30" }), false);
  // Die andere Richtung: ein Titel von VOR der Umstellung traegt noch "ß",
  // der Hinweis schon "ss" — die Faltung muss auch den Titel treffen.
  assert.equal(decktFixenTerminAb({ title: "Fußballtraining 19:30", sessionTyp: "locker" }, { hinweis: "Fussballtraining 19:30" }), true);
  assert.equal(decktFixenTerminAb({ title: "Fußball", sessionTyp: "locker" }, { sport: "fussball" }), true);
  assert.equal(fixAusdruecklichAbgesagt({ title: "Fussballtraining fällt aus" }, { hinweis: "Fußballtraining 19:30" }), true);
  const runclub = { art: "runclub", mit: "Laufgruppe Straßenlauf", titel: "Straßenlauf am Abend", startTime: null };
  assert.equal(decktTerminAb({ title: ohneDokumentVerweise("Straßenlauf am Abend") }, runclub), true);
});
