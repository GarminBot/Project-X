// Das Streckenbild fuer den Messenger.
//
// Geprueft wird das SVG, NICHT das PNG: sharp ist ein natives Modul, und ein
// Test, der es laedt, prueft am Ende die Bildbibliothek statt unserer
// Geometrie. Dass sharp aus diesem SVG ein PNG macht, ist einmal von Hand
// belegt (17.09.2026) und braucht keinen Test bei jedem Lauf.

import test from "node:test";
import assert from "node:assert/strict";

const { routeAlsSvg, BILD_BREITE, BILD_HOEHE } = await import("../lib/routeBild.ts");
const { baueRoute } = await import("../lib/route.ts");

function runde() {
  const lat0 = 47.0;
  const punkte = [];
  for (let i = 0; i <= 40; i++) {
    const w = (i / 40) * 2 * Math.PI;
    punkte.push({ lat: lat0 + 0.01 * Math.sin(w), lon: 8.0 + 0.015 * Math.cos(w) });
  }
  return baueRoute(punkte, "garmin");
}

test("SVG hat die erwarteten Masse, einen Hintergrund und genau zwei Pfade", () => {
  const svg = routeAlsSvg(runde(), "Morgenlauf");
  assert.ok(svg.startsWith("<svg"), "muss ein SVG sein");
  assert.ok(svg.includes(`width="${BILD_BREITE}"`) && svg.includes(`height="${BILD_HOEHE}"`));
  assert.ok(svg.includes("<rect"), "ohne Hintergrund waere das Bild in Telegram mal hell, mal dunkel");
  // Zwei Pfade: der blasse breite darunter, der kraeftige darueber.
  assert.equal(svg.match(/<path /g).length, 2);
  assert.ok(svg.endsWith("</svg>"));
});

test("Titel und Laenge stehen im Bild, der Rundkurs wird benannt", () => {
  const r = runde();
  const svg = routeAlsSvg(r, "Morgenlauf");
  assert.ok(svg.includes("Morgenlauf"), "Titel fehlt");
  assert.ok(svg.includes("Rundkurs"), "eine geschlossene Runde muss als solche benannt sein");
  // Die Laenge in km, eine Nachkommastelle.
  const km = (r.laengeM / 1000).toFixed(1);
  assert.ok(svg.includes(`${km} km`), `Laenge ${km} km fehlt im Bild`);
});

test("Ein Hin-und-Zurueck heisst NICHT Rundkurs und bekommt den zweiten Markierungsring", () => {
  const r = baueRoute(
    [
      { lat: 47.0, lon: 8.0 },
      { lat: 47.03, lon: 8.02 },
    ],
    "garmin",
  );
  const svg = routeAlsSvg(r, "Punkt zu Punkt");
  assert.ok(!svg.includes("Rundkurs"));
  assert.equal(svg.match(/<circle /g).length, 2, "Start gefuellt UND Ende als Ring");
});

test("Ein Titel mit Sonderzeichen kann das SVG nicht zerreissen", () => {
  const boese = 'Lauf </text><script>alert("x")</script> & "Tempo" <5:00';
  const svg = routeAlsSvg(runde(), boese);
  assert.ok(!svg.includes("<script>"), "Markup im Titel muss maskiert sein");
  assert.ok(svg.includes("&amp;") && svg.includes("&lt;"), "kaufmaennisches Und und Kleinerzeichen werden maskiert");
  // Trotzdem noch ein gueltiges, vollstaendiges SVG.
  assert.ok(svg.startsWith("<svg") && svg.endsWith("</svg>"));
  // Genau zwei Text-Knoten, und zwar die BEIDEN vorgesehenen: haette der Titel
  // seinen Knoten vorzeitig geschlossen, stuende hier eine dritte oeffnende
  // Marke. Oeffnende und schliessende muessen sich ausserdem die Waage halten.
  assert.equal(svg.match(/<text /g).length, 2, "Titel und Zusatzzeile");
  assert.equal(svg.match(/<\/text>/g).length, 2, "kein zusaetzlicher Knoten aus dem Titel");
});

test("Ohne Titel bleibt die Zeile mit Laenge trotzdem stehen", () => {
  const svg = routeAlsSvg(runde());
  assert.equal(svg.match(/<text /g).length, 1);
  assert.ok(svg.includes("km"));
});

test("Kurze Strecken werden in Metern beschriftet, nicht als 0.2 km", () => {
  const r = baueRoute(
    [
      { lat: 47.0, lon: 8.0 },
      { lat: 47.0018, lon: 8.0 },
    ],
    "garmin",
  );
  const svg = routeAlsSvg(r);
  assert.ok(/\d+ m<\/text>/.test(svg), `Meter-Beschriftung fehlt: ${svg.slice(-200)}`);
  assert.ok(!svg.includes("0.2 km"));
});

test("Eine Route ohne zeichenbare Spur ergibt kein Bild statt eines leeren", () => {
  const kaputt = { version: 1, polyline: "", punkte: 0, minLat: 0, maxLat: 0, minLon: 0, maxLon: 0, laengeM: 0, quelle: "garmin" };
  assert.equal(routeAlsSvg(kaputt), "");
});

test("Die Beschriftung liegt unterhalb der Zeichenflaeche, nicht darin", () => {
  const svg = routeAlsSvg(runde(), "Test");
  const yWerte = [...svg.matchAll(/<text [^>]*y="(\d+)"/g)].map((m) => Number(m[1]));
  assert.ok(yWerte.length > 0);
  for (const y of yWerte) {
    assert.ok(y > BILD_HOEHE - 70, `Text bei y=${y} liegt in der Zeichenflaeche und verdeckt die Spur`);
    assert.ok(y < BILD_HOEHE, `Text bei y=${y} liegt ausserhalb des Bildes`);
  }
});
