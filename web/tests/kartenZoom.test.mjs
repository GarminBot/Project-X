// Hineinzoomen in die eigene Strecke — und die Grenze, die dabei halten muss.
//
// Gemeldet am 19.09.2026: "ich muss zoomen koennen um es genauer sehen zu
// koennen, wo ich durchgerannt bin".
//
// DIE SICHERHEITSZUSAGE: app/api/karte/[id] begruendet ausdruecklich, dass die
// Bounding-Box aus der DATENBANK kommt und nicht aus der Adresse — sonst waere
// die Route ein offener Bildabruf fuer beliebige Ausschnitte der Welt, auf
// unsere Rechnung und unter unserem Fair-Use-Kontingent. Der Zoom nimmt jetzt
// doch Parameter entgegen; dass die Zusage trotzdem haelt, haengt an genau
// einer Eigenschaft: jeder erreichbare Ausschnitt liegt INNERHALB der Box der
// eigenen, gespeicherten Spur.
//
// DIE ZWEITE ZUSAGE: Karte und Spur rechnen aus derselben Box. Die Karte kommt
// vom Server, die Linie zeichnet der Browser — runden sie verschieden, liegt
// die Spur neben der Strasse.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const { baueRoute, bboxFuer, bboxAusschnitt, rundeAusschnitt, zeichneAufKarte, ZOOM_MAX } =
  await import("../lib/route.ts");

const ROUTE = baueRoute(
  Array.from({ length: 50 }, (_, i) => ({ lat: 47.4 + i * 0.001, lon: 8.3 + (i % 9) * 0.0008 })),
  "garmin",
);
const GANZ = bboxFuer(ROUTE, 900, 510);

/** Liegt `a` vollstaendig in `b`? Mit Toleranz gegen Gleitkomma-Rauschen. */
function liegtIn(a, b, eps = 1e-6) {
  return a.x0 >= b.x0 - eps && a.x1 <= b.x1 + eps && a.y0 >= b.y0 - eps && a.y1 <= b.y1 + eps;
}

test("Der Ausschnitt verlaesst die eigene Strecke nie", async (t) => {
  await t.test("auch bei Mittelpunkten weit ausserhalb", () => {
    // DIE ZUSAGE. Wer die Adresse von Hand schreibt, kommt nicht an einen
    // Ausschnitt irgendwo sonst auf der Welt.
    const boese = [
      { cx: -50, cy: -50 },
      { cx: 99, cy: 99 },
      { cx: 0, cy: 0 },
      { cx: 1, cy: 1 },
      { cx: Number.NaN, cy: Number.NaN },
      { cx: Infinity, cy: -Infinity },
    ];
    for (const z of [1, 2, 4, 8, 99, -3]) {
      for (const { cx, cy } of boese) {
        const a = bboxAusschnitt(GANZ, z, cx, cy);
        assert.ok(
          liegtIn(a, GANZ),
          `zoom=${z} cx=${cx} cy=${cy} ergab einen Ausschnitt ausserhalb der Streckenbox`,
        );
      }
    }
  });

  await t.test("der Ausschnitt behaelt das Seitenverhaeltnis", () => {
    // Sonst laege die Spur nach dem Zuschneiden neben der Karte.
    const soll = (GANZ.x1 - GANZ.x0) / (GANZ.y1 - GANZ.y0);
    for (const z of [1, 2, 4, 8]) {
      for (const [cx, cy] of [[0.5, 0.5], [0, 0], [1, 1], [0.1, 0.9]]) {
        const a = bboxAusschnitt(GANZ, z, cx, cy);
        const ist = (a.x1 - a.x0) / (a.y1 - a.y0);
        assert.ok(Math.abs(ist - soll) < 1e-9, `zoom=${z}: ${ist} statt ${soll}`);
      }
    }
  });

  await t.test("zoom 1 laesst die Box unveraendert", () => {
    // Regression: die allermeisten Aufrufe zoomen gar nicht.
    assert.deepEqual(bboxAusschnitt(GANZ, 1, 0.5, 0.5), GANZ);
    assert.deepEqual(bboxAusschnitt(GANZ, 0.5, 0.2, 0.8), GANZ, "unter 1 gibt es nichts zu zeigen");
  });

  await t.test("hoeherer Zoom zeigt weniger", () => {
    const flaeche = (b) => (b.x1 - b.x0) * (b.y1 - b.y0);
    const eins = flaeche(bboxAusschnitt(GANZ, 1, 0.5, 0.5));
    const zwei = flaeche(bboxAusschnitt(GANZ, 2, 0.5, 0.5));
    const vier = flaeche(bboxAusschnitt(GANZ, 4, 0.5, 0.5));
    assert.ok(Math.abs(zwei - eins / 4) < eins * 1e-9, "zoom 2 zeigt ein Viertel der Flaeche");
    assert.ok(Math.abs(vier - eins / 16) < eins * 1e-9);
  });

  await t.test("ueber ZOOM_MAX geht nichts", () => {
    const max = bboxAusschnitt(GANZ, ZOOM_MAX, 0.5, 0.5);
    assert.deepEqual(bboxAusschnitt(GANZ, 1000, 0.5, 0.5), max);
  });
});

test("Karte und Spur rechnen aus derselben Box", async (t) => {
  await t.test("rundeAusschnitt liefert beiden Seiten dasselbe", () => {
    // Geprueft wird die ZUSAGE (beide Seiten kommen auf denselben Wert, und
    // zweimal runden aendert nichts mehr), nicht die Zahl der Stellen — die
    // steht mitsamt ihrer Begruendung in tests/kartenMitziehen.test.mjs.
    const roh = { zoom: 2, cx: 0.4567891, cy: 0.1234567 };
    const a = rundeAusschnitt(roh);
    const b = rundeAusschnitt(roh);
    assert.deepEqual(a, b);
    assert.deepEqual(rundeAusschnitt(a), a);
    assert.ok(Math.abs(a.cx - roh.cx) < 0.001, "gerundet, aber nicht verschoben");
    assert.ok(Math.abs(a.cy - roh.cy) < 0.001);
  });

  await t.test("Muell wird zu brauchbaren Werten", () => {
    const a = rundeAusschnitt({ zoom: Number.NaN, cx: Infinity, cy: -5 });
    assert.equal(a.zoom, 1);
    assert.equal(a.cx, 0.5, "unbrauchbar heisst Mitte, nicht Rand");
    assert.equal(a.cy, 0);
  });

  await t.test("die Spur folgt dem Ausschnitt", () => {
    // Beim Hineinzoomen muss sich die Zeichnung aendern — sonst waere der
    // Parameter durchgereicht und ignoriert (genau so verschwinden Werte
    // lautlos).
    const ohne = zeichneAufKarte(ROUTE, 900, 510);
    const mit = zeichneAufKarte(ROUTE, 900, 510, { zoom: 4, cx: 0.3, cy: 0.7 });
    assert.notEqual(ohne.pfad, mit.pfad, "der Ausschnitt wirkt nicht auf die Spur");
    assert.ok(mit.pfad.length > 0);
  });

  await t.test("ohne Ausschnitt zeichnet sie wie bisher", () => {
    // Regression fuer jede Anzeige, die nicht zoomt.
    const a = zeichneAufKarte(ROUTE, 900, 510);
    const b = zeichneAufKarte(ROUTE, 900, 510, undefined);
    const c = zeichneAufKarte(ROUTE, 900, 510, { zoom: 1, cx: 0.5, cy: 0.5 });
    assert.equal(a.pfad, b.pfad);
    assert.equal(a.pfad, c.pfad, "zoom 1 darf die Zeichnung nicht veraendern");
  });
});

test("Der Weg durch die Adresse aendert den Ausschnitt nicht", async (t) => {
  /**
   * Der Rundlauf, den die Anzeige tatsaechlich geht: runden, in die Adresse
   * schreiben, der Server liest sie und rundet erneut. Kommt dabei etwas
   * anderes heraus, zeichnet der Browser einen anderen Ausschnitt als die
   * Karte zeigt — die Spur laege neben der Strasse.
   */
  function rundlauf(roh) {
    const client = rundeAusschnitt(roh);
    const q = new URLSearchParams({
      z: String(client.zoom),
      cx: String(client.cx),
      cy: String(client.cy),
    });
    const server = rundeAusschnitt({
      zoom: Number(q.get("z")),
      cx: Number(q.get("cx")),
      cy: Number(q.get("cy")),
    });
    return { client, server };
  }

  await t.test("beide Seiten kommen auf dieselbe Box", () => {
    const faelle = [
      { zoom: 2, cx: 0.456789, cy: 0.123456 },
      { zoom: 4, cx: 0.005, cy: 0.995 },
      { zoom: 8, cx: 0, cy: 1 },
      { zoom: 3.7, cx: 0.333333, cy: 0.666666 },
      { zoom: 1, cx: 0.5, cy: 0.5 },
    ];
    for (const f of faelle) {
      const { client, server } = rundlauf(f);
      assert.deepEqual(server, client, `Rundlauf verschiebt ${JSON.stringify(f)}`);
      // Und die daraus gerechneten Boxen sind identisch — das ist, was zaehlt.
      assert.deepEqual(
        bboxAusschnitt(GANZ, server.zoom, server.cx, server.cy),
        bboxAusschnitt(GANZ, client.zoom, client.cx, client.cy),
      );
    }
  });

  await t.test("beide Seiten rufen dieselbe Funktion", () => {
    // Ohne das koennte der Rundlauf oben stimmen und der Produktivcode
    // trotzdem zwei verschiedene Rundungen benutzen.
    assert.match(
      readFileSync("app/api/karte/[id]/route.ts", "utf8"),
      /rundeAusschnitt\(/,
      "die Karten-Route rundet nicht mit der gemeinsamen Funktion",
    );
    assert.match(
      readFileSync("components/RouteKarte.tsx", "utf8"),
      /rundeAusschnitt\(/,
      "die Anzeige rundet nicht mit der gemeinsamen Funktion",
    );
  });
});
