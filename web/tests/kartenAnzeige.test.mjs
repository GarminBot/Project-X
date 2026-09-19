// Die Anzeige haelt sich an die drei Zustaende.
//
// Gemeldet am 19.09.2026: "wenn ich einmal zoome hinkt das hintergrund
// hinterher … es sollte ja gleichzeitig sein". Zwei Ursachen, und beide
// koennen nur an je einer Stelle zurueckkommen — die stehen hier.
//
// Waechter auf dem Quelltext, und die sind in diesem Projekt schon mehrfach
// hohl gewesen. Deshalb prueft jeder hier die ZUSAGE an der Stelle, an der sie
// gebrochen wuerde, und jeder hat eine belegte Gegenprobe (siehe den
// Sessionbericht).
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const QUELLE = readFileSync("components/RouteKarte.tsx", "utf8");

/**
 * Der Rumpf einer Funktion, OHNE Kommentare.
 *
 * Kommentare muessen raus: ein Waechter, der eine Erwaehnung im Fliesstext
 * fuer einen Aufruf haelt, misst nichts — genau so ist in diesem Projekt schon
 * ein Test gruen geblieben, waehrend die Regel verschwunden war.
 */
function rumpf(name) {
  const start = QUELLE.indexOf(`function ${name}(`);
  assert.ok(start >= 0, `${name} wurde umbenannt — Suchmuster pruefen`);
  const auf = QUELLE.indexOf("{", start);
  let tiefe = 0;
  for (let i = auf; i < QUELLE.length; i++) {
    if (QUELLE[i] === "{") tiefe++;
    else if (QUELLE[i] === "}" && --tiefe === 0) {
      return QUELLE.slice(auf, i)
        .split("\n")
        .filter((z) => !z.trim().startsWith("//"))
        .join("\n");
    }
  }
  throw new Error(`Klammern von ${name} nicht gefunden`);
}

test("Ein Abruf je Geste, nicht je Mausbewegung", async (t) => {
  await t.test("waehrend des Ziehens entsteht KEINE neue Bildadresse", () => {
    // Die teuerste Zusage. Haengt die Adresse wieder am Zeigerwert, sind es
    // 26 Bildabrufe je Ziehbewegung statt einem — nachgerechnet mit der echten
    // Rundung, bei zweifachem Zoom ueber die halbe Breite; diagonal 50. Jeder
    // davon ist ein WMS-Abruf auf unser Kontingent.
    const b = rumpf("bewege");
    assert.doesNotMatch(b, /setAngefordert/, "bewege fordert wieder ein Bild an");
    assert.doesNotMatch(b, /\bzeige\(/, "bewege ruft zeige() — und das fordert ein Bild an");
    assert.match(b, /setZiel/, "bewege bewegt die Ansicht gar nicht mehr");
  });

  await t.test("das Ende der Geste fordert eines an", () => {
    // Die Gegenrichtung: ohne das bliebe die Karte nach dem Ziehen dauerhaft
    // unscharf und verschoben.
    assert.match(rumpf("ende"), /zeige\(/, "nach dem Loslassen wird nichts nachgeladen");
  });

  await t.test("auch eine abgebrochene Geste endet", () => {
    // setPointerCapture steht in einem try/catch. Schlaegt es fehl und man
    // laesst ausserhalb der Flaeche los, kommt kein Ende-Ereignis an: die Spur
    // folgte weiter dem Zeiger, die Karte bliebe stehen — das Gegenteil dessen,
    // was hier gebaut wird.
    assert.match(QUELLE, /onLostPointerCapture=\{ende\}/, "verlorener Zeiger beendet die Geste nicht");
    assert.match(
      rumpf("bewege"),
      /e\.buttons === 0/,
      "ohne diesen Riegel bliebe eine Geste offen, deren Ende nie ankam",
    );
  });
});

test("Karte und Spur bewegen sich gemeinsam", async (t) => {
  await t.test("jedes Bild wird ueber bildLage an seinen Platz gerechnet", () => {
    // Ohne das liegt das Bild fest in der Flaeche, waehrend die Spur wandert —
    // genau das gemeldete Nachhinken.
    assert.match(QUELLE, /bildLage\(/, "die Anzeige rechnet die Bildlage nicht mehr");
    assert.doesNotMatch(
      QUELLE,
      /<image[\s\S]{0,200}width=\{BREITE\}/,
      "ein Bild liegt wieder fest in der Flaeche statt an seinem Platz",
    );
  });

  await t.test("die Spur wird als Ganzes transformiert, nicht neu gezeichnet", () => {
    // zeichneAufKarte MIT Ausschnitt hiesse: bei jeder Mausbewegung ein neuer
    // 30-KB-Pfad (gemessen 2.4 ms auf dem Rechner, 8-15 ms auf dem Handy) — und
    // Spur und Karte koennten wieder auseinanderlaufen, weil zwei Stellen
    // dieselbe Box rechnen.
    assert.match(
      QUELLE,
      /zeichneAufKarte\(route, BREITE, HOEHE\)/,
      "die Spur wird wieder fuer den Ausschnitt gezeichnet",
    );
    assert.match(QUELLE, /vectorEffect="non-scaling-stroke"/, "die Linie wuerde mitskaliert");
  });

  await t.test("der Ausschnitt wird beim Setzen geklemmt", () => {
    // Sonst driftet der gespeicherte Mittelpunkt am Anschlag weg und der
    // Rueckweg beginnt mit einer toten Zone (gemessen: 450 Pixel bei
    // zweifachem Zoom).
    assert.match(rumpf("bewege"), /klemmeMitte/, "der Mittelpunkt wird beim Ziehen nicht geklemmt");
    assert.match(rumpf("setzeZoom"), /klemmeMitte/, "beim Herauszoomen wird nicht nachgeklemmt");
  });
});

test("Ein Bild ohne Inhalt laesst kein altes stehen", () => {
  // Die Route antwortet mit 204, wenn der Kartendienst nichts liefert oder die
  // Quellenangabe unlesbar waere — beim Hineinzoomen ist das kein Randfall,
  // ein enger Ausschnitt wird einfarbiger. Bliebe das alte Bild stehen, zeigte
  // es zwar lagerichtig, traegt seine Quellenangabe aber ausserhalb der
  // Flaeche. Die ist Lizenzbedingung, keine Hoeflichkeit.
  const stelle = QUELLE.indexOf("onError");
  assert.ok(stelle > 0, "onError fehlt");
  const nah = QUELLE.slice(stelle, stelle + 800).replace(/\/\/[^\n]*/g, "");
  assert.match(nah, /setGeladen\(null\)/, "onError laesst das alte Bild stehen");
  assert.match(nah, /setFehlAdresse/, "die leere Antwort wird nicht gemerkt");
});

test("Die Karte laedt nie direkt beim Anbieter", () => {
  // Dieselbe Zusage wie in kartenHintergrund.test.mjs, hier fuer die zweite
  // Komponente: der Kartendienst darf die IP des Athleten nie sehen.
  for (const datei of ["components/RouteKarte.tsx", "components/RouteBild.tsx"]) {
    const t = readFileSync(datei, "utf8");
    assert.doesNotMatch(t, /wms\.geo\.admin\.ch|data\.geopf\.fr|tile\.openstreetmap/, datei);
  }
});
