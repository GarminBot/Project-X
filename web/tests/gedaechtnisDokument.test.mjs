// Ein eingelesenes Dokument im Chat (20.12.2026).
//
// Ein Athlet lud seinen Plan als PDF hoch. Gelesen wurde es (21 s, ohne
// Fehler), im Chat kam davon aber nur der Anfang an: jeder Gedaechtnis-Eintrag
// war dort auf 900 Zeichen gekuerzt, auch ein Dokument. Ein PDF mit 7'000
// Zeichen ging mit 925 in die Antwort auf den Upload, waehrend die Planung
// 12'000 bekam. Der Coach sollte den Plan uebernehmen und kannte nur Woche 1.
//
// Dazu stand dasselbe Dokument bei jedem Stichwort-Treffer ein zweites Mal im
// fluechtigen Block "Dazu passend aus dem Gedaechtnis", ungekuerzt.
//
// Seit R-131 (Dezember 2026) steht es drei Tage lang ganz im Chat, so lange sie darueber reden.
// Danach mit Name und Anfang, und auf eine Frage hin kommt die Stelle, die dazu passt. Die
// Planung behaelt es ganz.
import { test } from "node:test";
import assert from "node:assert/strict";

const { planungsGedaechtnis, istDokumentEintrag, PLANUNG } = await import("../lib/engines/memory.ts");
const { gespraechsGedaechtnis, passendesGedaechtnis } = await import("../lib/engines/gedaechtnisGespraech.ts");
const { STARTWERTE } = await import("../lib/startwerte.ts");
const { jetztBlock } = await import("../lib/coach.ts");
const G = STARTWERTE.gedaechtnis;

const TAG = 86_400_000;
const jetzt = Math.floor(Date.now() / TAG) * TAG;
const vor = (tage) => new Date(jetzt - tage * TAG + 8 * 3_600_000);
// Eigene Woerter je Eintrag, sonst fasst das Entdoppeln aehnliche zusammen.
const eigen = (i, k) => `merk${String.fromCharCode(97 + (i % 26))}${String.fromCharCode(97 + (Math.floor(i / 26) % 26))}${"xyzw"[k]}`;

/** Ein Dokument mit `laenge` Zeichen Inhalt und einer Schlusszeile, an der man sieht, ob es ganz ist. */
function dokument(id, tage, laenge, name = "plan.pdf") {
  const satz = `Woche ${eigen(tage, 0)}: drei Laeufe ${eigen(tage, 1)}, ein Longrun ${eigen(tage, 2)}. `;
  const ende = `Ende des Dokuments ${id}.`;
  const rumpf = satz.repeat(Math.ceil(laenge / satz.length)).slice(0, laenge - ende.length);
  return { id, source: `pdf:${name}`, createdAt: vor(tage), content: `${name}:\n${rumpf}${ende}` };
}

test("Chat: ein frisches PDF mit 7'000 Zeichen kommt ganz an, nicht mit 900", () => {
  const sel = gespraechsGedaechtnis([dokument("a", 0, 7_000)]);
  assert.ok(sel.text.includes("Ende des Dokuments a."), `nur ${sel.zeichen} Zeichen im Chat`);
  assert.ok(sel.zeichen > 7_000);
});

test("Chat: so viel vom frischen Dokument wie die Planung — und darueber gekuerzt", () => {
  assert.equal(G.dokumentVollZeichen, PLANUNG.dokumentZeichen, "Chat und Planung sehen dasselbe Dokument");
  for (const auswahl of [gespraechsGedaechtnis, planungsGedaechtnis]) {
    const sel = auswahl([dokument("lang", 0, 20_000)]);
    assert.ok(!sel.text.includes("Ende des Dokuments lang."), "ein Dokument ueber der Grenze bleibt gekuerzt");
    assert.ok(sel.text.includes("…"), "mit Auslassungszeichen");
    assert.ok(sel.zeichen > G.dokumentVollZeichen && sel.zeichen < G.dokumentVollZeichen + 200, `${sel.zeichen} Zeichen`);
  }
});

test("nach drei Tagen steht im Chat noch Name und Anfang, die Planung behaelt es ganz", () => {
  const alt = [dokument("alt", G.dokumentFrischTage + 1, 7_000, "aufbau.pdf")];
  const chat = gespraechsGedaechtnis(alt);
  assert.match(chat.text, /- \[Dokument, \d{4}-\d{2}-\d{2}\] «aufbau\.pdf», Anfang: aufbau\.pdf: Woche/);
  assert.ok(chat.text.length < 600, `${chat.text.length} Zeichen`);
  assert.ok(planungsGedaechtnis(alt).text.includes("Ende des Dokuments alt."));
  // Der letzte Tag, an dem es noch ganz dasteht.
  assert.ok(gespraechsGedaechtnis([dokument("neu", G.dokumentFrischTage - 1, 7_000)]).text.includes("Ende des Dokuments neu."));
});

test("ein Laborbericht von letzter Woche steht beim Hochladen ganz da, spaeter mit Name und Anfang, nie als ueberholt", () => {
  // Ein Text, in dem alle Daten vorbei sind, gilt sonst als Momentaufnahme und faellt weg.
  const datum = new Date(jetzt - 9 * TAG).toISOString().slice(0, 10).split("-").reverse().join(".");
  const bericht = (tage) => ({ id: "labor", source: "pdf:labor.pdf", createdAt: vor(tage), content: `labor.pdf:\nLaktatstufentest vom ${datum}. ${"Stufe mit Puls und Laktat. ".repeat(60)}Ende des Berichts.` });
  const frisch = gespraechsGedaechtnis([bericht(0)]);
  assert.ok(frisch.text.includes("Ende des Berichts."), frisch.text.slice(0, 200));
  const spaeter = gespraechsGedaechtnis([bericht(8)]);
  assert.match(spaeter.text, /«labor\.pdf», Anfang: labor\.pdf: Laktatstufentest vom/);
  assert.doesNotMatch(frisch.text + spaeter.text, /UEBERHOLT/);
  assert.deepEqual([frisch.abgelaufen, spaeter.abgelaufen], [0, 0]);
  assert.match(passendesGedaechtnis([bericht(8)], "Was sagt der Laktatstufentest?"), /^- \[aus «labor\.pdf»/);
});

test("Ein langes Dokument verdraengt keine Abmachung: die Notizen sind dieselben wie ohne es", () => {
  const memory = [];
  // Rauschen aus einer harten Kategorie, das den Platz fuellt (wie in gedaechtnisHunderte).
  for (let i = 0; i < 360; i++) {
    memory.push({ id: `n${i}`, source: i % 3 ? "coach-memo" : "chat", createdAt: vor(1 + (i % 40)), content: `Ernaehrung ${eigen(i, 0)} ${eigen(i, 1)} ${eigen(i, 2)}: ${"Kohlenhydrate und kcal am Trainingstag beobachtet ".repeat(6)}${eigen(i, 3)}` });
  }
  const abmachungen = ["doppel", "ruhe", "samstag", "arzt"];
  memory.push({ id: "doppel", source: "coach-memo", createdAt: vor(90), content: "Feste Doppeltage-Abmachung: Di und Do sind Doppeleinheiten — morgens Lauf, abends Kraft." });
  memory.push({ id: "ruhe", source: "manual", createdAt: vor(95), content: "Mo und Fr Ruhetag." });
  memory.push({ id: "samstag", source: "coach-memo", createdAt: vor(85), content: "Fix: Samstag ist der Longrun-Tag mit dem Verein." });
  memory.push({ id: "arzt", source: "arzt", createdAt: vor(120), content: "Aerztlich: keine Spruenge bis zur Kontrolle." });
  memory.sort((a, b) => b.createdAt - a.createdAt);
  const woche = "Montag: Ruhetag. Dienstag: 6x1000 m Intervalle. Mittwoch: 45 min locker. Samstag: Longrun 18 km. ";
  const frisch = { id: "frisch", source: "pdf:plan.pdf", createdAt: vor(0), content: `plan.pdf:\n${woche.repeat(110)}Ende des Dokuments frisch.` };

  const ohne = gespraechsGedaechtnis(memory);
  const mit = gespraechsGedaechtnis([frisch, ...memory]);
  assert.deepEqual(mit.eintraege.map((e) => e.id), ["frisch", ...ohne.eintraege.map((e) => e.id)], "dieselben Notizen wie ohne das Dokument");
  for (const id of abmachungen) assert.ok(mit.eintraege.some((e) => e.id === id), `${id} fehlt`);
  assert.ok(mit.text.includes("Ende des Dokuments frisch."), "der frisch hochgeladene Plan steht ganz da");
  assert.ok(ohne.text.length < 5_000, `${ohne.text.length} Zeichen ohne das Dokument`);
});

test("Mehrere Dokumente: die neuesten ganz, was nicht mehr passt, kurz — keines faellt heraus", () => {
  const memory = [
    dokument("d1", 0, 11_000, "eins.pdf"),
    dokument("d2", 1, 11_000, "zwei.pdf"),
    dokument("d3", 2, 11_000, "drei.pdf"),
    dokument("d4", 9, 11_000, "vier.pdf"),
    { id: "notiz", source: "coach-memo", createdAt: vor(10), content: "Mo und Fr Ruhetag." },
  ];
  const sel = gespraechsGedaechtnis(memory);
  assert.deepEqual(sel.eintraege.map((e) => e.id), ["d1", "d2", "d3", "d4", "notiz"], "alle vier Dokumente und die Notiz sind dabei");
  for (const id of ["d1", "d2"]) assert.ok(sel.text.includes(`Ende des Dokuments ${id}.`), `${id} sollte ganz sein`);
  for (const [id, name] of [["d3", "drei.pdf"], ["d4", "vier.pdf"]]) {
    assert.ok(!sel.text.includes(`Ende des Dokuments ${id}.`), `${id} passt nicht mehr ganz`);
    assert.ok(sel.text.includes(`«${name}»`), `${name} ist wenigstens genannt`);
  }
});

test("Dazu passend: ein Dokument, das oben ganz steht, kommt nicht ein zweites Mal; aus einem aelteren nur die passende Stelle", () => {
  const notizen = Array.from({ length: 15 }, (_, i) => ({ id: `n${i}`, source: "coach-memo", createdAt: vor(i + 1), content: `Notiz ${eigen(i, 0)} Krafttraining Beobachtung ${"mit eigenem Inhalt ".repeat(20)}` }));
  const frage = `Kannst du den Longrun ${eigen(0, 2)} aus Woche ${eigen(0, 0)} uebernehmen?`;
  const block = jetztBlock({ timezone: "Europe/Zurich", city: "Bern" }, null, { memory: [dokument("treffer", 0, 7_000), ...notizen], frage });
  assert.ok(!block.includes("Ende des Dokuments treffer."), "das Dokument steht im Gedaechtnis-Block, nicht ein zweites Mal hier");
  assert.ok(!block.includes("plan.pdf"), "auch nicht gekuerzt");

  const zeilen = ["Woche 1: drei lockere Laeufe, ein Longrun ueber 14 km.", "Woche 2: Bergsprints am Donnerstag, sonst locker.", "Woche 3: Entlastung, nur zwei Laeufe."].map((z) => `${z} ${"Dazu Mobilitaet nach Gefuehl und genug Schlaf. ".repeat(4)}`);
  const plan = { id: "alt", source: "pdf:fruehling.pdf", createdAt: vor(20), content: `fruehling.pdf:\n${zeilen.join("\n")}` };
  const passend = passendesGedaechtnis([plan], "Was stand im Plan zu den Bergsprints?");
  assert.match(passend, /^- \[aus «fruehling\.pdf», \d{4}-\d{2}-\d{2}\] .*Bergsprints am Donnerstag/);
  assert.doesNotMatch(passend, /Entlastung, nur zwei Laeufe/, "nur die Stelle, nicht das ganze Dokument");
});

test("istDokumentEintrag erkennt PDF, Fremdplan und Phasenplan an der Herkunft", () => {
  for (const source of ["pdf:plan.pdf", "plan:alt", "phaseplan:2026"]) assert.equal(istDokumentEintrag({ source }), true, source);
  for (const source of ["coach-memo", "manual", "chat", "arzt", null]) assert.equal(istDokumentEintrag({ source }), false, String(source));
});
