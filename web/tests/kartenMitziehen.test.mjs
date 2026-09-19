// Karte und Spur bewegen sich GEMEINSAM — auch waehrend das neue Bild laedt.
//
// Gemeldet am 19.09.2026: "wenn ich einmal zoome hinkt das hintergrund
// hinterher. auch wenn ich dann verschieben moechte. es sollte ja gleichzeitig
// sein, sonst verschiebe ich die strecke, und dann erst einen moment spaeter,
// kommt das hintergrundbild hinterher."
//
// Zwei Zusagen werden hier festgehalten:
//   1. bildLage legt ein Bild so in die Flaeche, dass jeder Weltpunkt dort
//      landet, wo die Spur ihn zeichnet — egal, welchen Ausschnitt das Bild
//      abdeckt.
//   2. klemmeMitte haelt den gespeicherten Mittelpunkt in dem Bereich, der
//      tatsaechlich erreichbar ist. Ohne das driftet er am Anschlag weg und der
//      Rueckweg beginnt mit einer toten Zone.
//
// ── WARUM DER FALL MIT UNTERSCHIEDLICHEM cy PFLICHT IST ─────────────────────
// Beim Pruefen des Entwurfs wurde eine absichtlich falsche y-Formel
// (bG.y0 - bZ.y0, also y wie x behandelt) gegen die naheliegenden Testfaelle
// gerechnet — Identitaet, Hineinzoomen aus der Mitte, Verschieben nach rechts,
// Klemmen am Rand. Ergebnis: **0.00 px Abweichung in allen vieren.** Solange
// beide Boxen zur selben y-Mitte symmetrisch liegen, ist der Fehler unsichtbar.
// Ein y-Test ohne unterschiedliches cy auf beiden Seiten misst also NICHTS.
// Deshalb steht dieser Fall hier mit seiner Gegenprobe.
import test from "node:test";
import assert from "node:assert/strict";

const { baueRoute, bboxFuer, bboxAusschnitt, bildLage, klemmeMitte, punktImBild, rundeAusschnitt, ZOOM_MAX } =
  await import("../lib/route.ts");

const B = 900;
const H = 510;

const ROUTE = baueRoute(
  Array.from({ length: 60 }, (_, i) => {
    const t = (i / 60) * Math.PI * 2;
    return { lat: 47.41 + 0.012 * Math.sin(t), lon: 8.312 + 0.018 * Math.cos(t) };
  }),
  "garmin",
);
const GANZ = bboxFuer(ROUTE, B, H);

const box = (zoom, cx, cy) => bboxAusschnitt(GANZ, zoom, cx, cy);
const nah = (a, b, eps, was) =>
  assert.ok(Math.abs(a - b) < eps, `${was}: ${a} statt ${b} (Abweichung ${Math.abs(a - b)})`);

/** Die Lage, wie sie waere, wenn y wie x gerechnet wuerde — fuer die Gegenprobe. */
function falscheYLage(bild, sicht) {
  return {
    x: ((bild.x0 - sicht.x0) / (sicht.x1 - sicht.x0)) * B,
    y: ((bild.y0 - sicht.y0) / (sicht.y1 - sicht.y0)) * H,
    breite: ((bild.x1 - bild.x0) / (sicht.x1 - sicht.x0)) * B,
    hoehe: ((bild.y1 - bild.y0) / (sicht.y1 - sicht.y0)) * H,
  };
}

test("bildLage legt ein Bild an seinen Platz", async (t) => {
  await t.test("dasselbe Bild, dieselbe Ansicht: unveraendert", () => {
    // Der Ruhezustand. Waere er nicht exakt, laege ein Streifen am Rand leer.
    for (const [z, cx, cy] of [
      [1, 0.5, 0.5],
      [2, 0.5, 0.5],
      [4, 0.3, 0.7],
      [8, 0.9, 0.1],
    ]) {
      const b = box(z, cx, cy);
      const l = bildLage(b, b, B, H);
      nah(l.x, 0, 1e-9, `x bei zoom ${z}`);
      nah(l.y, 0, 1e-9, `y bei zoom ${z}`);
      nah(l.breite, B, 1e-9, `breite bei zoom ${z}`);
      nah(l.hoehe, H, 1e-9, `hoehe bei zoom ${z}`);
    }
  });

  await t.test("Hineinzoomen aus der Mitte: das alte Bild waechst um den Faktor", () => {
    const l = bildLage(box(1, 0.5, 0.5), box(2, 0.5, 0.5), B, H);
    nah(l.breite, 2 * B, 1e-6, "breite");
    nah(l.hoehe, 2 * H, 1e-6, "hoehe");
    nah(l.x, -B / 2, 1e-6, "x");
    nah(l.y, -H / 2, 1e-6, "y");
  });

  await t.test("Herauszoomen: das alte Bild schrumpft in die Mitte", () => {
    const l = bildLage(box(2, 0.5, 0.5), box(1, 0.5, 0.5), B, H);
    nah(l.breite, B / 2, 1e-6, "breite");
    nah(l.x, B / 4, 1e-6, "x");
    nah(l.y, H / 4, 1e-6, "y");
  });

  await t.test("nach rechts ziehen: das alte Bild wandert nach links", () => {
    const l = bildLage(box(2, 0.5, 0.5), box(2, 0.6, 0.5), B, H);
    // 0.1 der Gesamtbox, bei zoom 2 sind das 0.2 der Sichtbreite.
    nah(l.x, -0.2 * B, 1e-6, "x");
    nah(l.y, 0, 1e-9, "y bleibt");
  });

  await t.test("DER PFLICHTFALL: nach unten ziehen — und die falsche Formel faellt durch", () => {
    // cy waechst = weiter unten = das alte Bild muss nach OBEN (negatives y).
    const bild = box(2, 0.5, 0.5);
    const sicht = box(2, 0.5, 0.6);
    const l = bildLage(bild, sicht, B, H);
    nah(l.y, -0.2 * H, 1e-6, "y");
    nah(l.x, 0, 1e-9, "x bleibt");

    // Die Gegenprobe IM Test: ohne sie waere dieser Fall so wertlos wie die
    // vier naheliegenden. Die falsche Formel liegt hier um eine halbe
    // Bildhoehe daneben.
    const falsch = falscheYLage(bild, sicht);
    assert.ok(
      Math.abs(falsch.y - l.y) > H / 4,
      `die falsche y-Formel liegt nur ${Math.abs(falsch.y - l.y)} px daneben — dieser Fall misst nichts`,
    );

    // Und der Beleg, dass die vier naheliegenden Faelle es NICHT tun:
    for (const [bz, bcx, bcy, sz, scx, scy] of [
      [1, 0.5, 0.5, 1, 0.5, 0.5],
      [1, 0.5, 0.5, 2, 0.5, 0.5],
      [2, 0.5, 0.5, 2, 0.6, 0.5],
      [2, 0.99, 0.99, 2, 0.97, 0.97],
    ]) {
      const bb = box(bz, bcx, bcy);
      const ss = box(sz, scx, scy);
      nah(
        falscheYLage(bb, ss).y,
        bildLage(bb, ss, B, H).y,
        1e-6,
        "dieser Fall unterscheidet die zwei Formeln NICHT (deshalb reicht er nicht)",
      );
    }
  });

  await t.test("beide Achsen zugleich", () => {
    // Bild bei cx 0.4 / cy 0.4, Ansicht bei 0.5 / 0.6. Das Bild liegt also
    // 0.1 weiter links UND 0.2 weiter oben (cy zaehlt von oben) — beides
    // muss es in dieselbe Richtung verschieben wie die Ansicht gewandert ist.
    const l = bildLage(box(4, 0.4, 0.4), box(4, 0.5, 0.6), B, H);
    nah(l.x, -0.1 * 4 * B, 1e-6, "x");
    nah(l.y, -0.2 * 4 * H, 1e-6, "y");
  });
});

test("Jeder Weltpunkt landet dort, wo die Spur ihn zeichnet", async (t) => {
  await t.test("ueber alle Zoom-Paare und Mittelpunkte", () => {
    // DIE eigentliche Zusage — nicht Formel gegen Formel, sondern die Wirkung:
    // ein Punkt im Bild und derselbe Punkt in der Spur muessen auf demselben
    // Pixel liegen. Alles andere (Klemmen, Runden, der Frueh-Ausstieg bei
    // zoom 1) faellt dabei automatisch mit heraus.
    const punkte = [
      { lat: 47.41, lon: 8.312 },
      { lat: 47.422, lon: 8.33 },
      { lat: 47.398, lon: 8.294 },
      { lat: 47.415, lon: 8.325 },
    ];
    let groesster = 0;
    for (const bz of [1, 2, 4, 8]) {
      for (const sz of [1, 2, 4, 8]) {
        for (const [bcx, bcy, scx, scy] of [
          [0.5, 0.5, 0.5, 0.5],
          [0.5, 0.5, 0.3, 0.7],
          [0.2, 0.8, 0.9, 0.1],
          [0.0, 0.0, 1.0, 1.0],
          [0.45, 0.55, 0.55, 0.45],
        ]) {
          const bild = box(bz, bcx, bcy);
          const sicht = box(sz, scx, scy);
          const l = bildLage(bild, sicht, B, H);
          for (const p of punkte) {
            // Wo der Punkt IM BILD sitzt (Anteil 0..1), dorthin gelegt:
            const imBild = punktImBild(p, bild, B, H);
            const aufFlaeche = {
              x: l.x + (imBild.x / B) * l.breite,
              y: l.y + (imBild.y / H) * l.hoehe,
            };
            // Wo die Spur ihn zeichnet:
            const inSpur = punktImBild(p, sicht, B, H);
            groesster = Math.max(
              groesster,
              Math.abs(aufFlaeche.x - inSpur.x),
              Math.abs(aufFlaeche.y - inSpur.y),
            );
          }
        }
      }
    }
    assert.ok(groesster < 1e-6, `groesster Versatz Karte gegen Spur: ${groesster} px`);
  });

  await t.test("auch fuer die Spur selbst (sie wird als Ganzes transformiert)", () => {
    // Die Anzeige zeichnet die Spur EINMAL fuer die ganze Box und legt sie mit
    // derselben Rechnung hin. Das muss dasselbe ergeben wie ein Neuzeichnen
    // fuer den Ausschnitt — sonst waere der schnelle Weg der falsche.
    const p = { lat: 47.4155, lon: 8.3202 };
    for (const [z, cx, cy] of [
      [2, 0.5, 0.5],
      [4, 0.35, 0.65],
      [8, 0.5, 0.5],
    ]) {
      const sicht = box(z, cx, cy);
      const l = bildLage(GANZ, sicht, B, H);
      const imGanzen = punktImBild(p, GANZ, B, H);
      const transformiert = {
        x: l.x + imGanzen.x * (l.breite / B),
        y: l.y + imGanzen.y * (l.hoehe / H),
      };
      const direkt = punktImBild(p, sicht, B, H);
      nah(transformiert.x, direkt.x, 1e-6, `x bei zoom ${z}`);
      nah(transformiert.y, direkt.y, 1e-6, `y bei zoom ${z}`);
    }
  });
});

test("klemmeMitte beseitigt die tote Zone", async (t) => {
  /** Der Bereich, in dem cx bei diesem Zoom ueberhaupt wirkt. */
  const bereich = (z) => [1 / (2 * z), 1 - 1 / (2 * z)];

  await t.test("ein Wert ausserhalb kommt als Anschlag zurueck", () => {
    for (const z of [2, 4, 8]) {
      const [min, max] = bereich(z);
      for (const [cx, cy] of [
        [-5, -5],
        [0, 0],
        [1, 1],
        [99, 99],
      ]) {
        const m = klemmeMitte(GANZ, z, cx, cy);
        assert.ok(m.cx >= min - 1e-9 && m.cx <= max + 1e-9, `cx ${m.cx} ausserhalb [${min}, ${max}]`);
        assert.ok(m.cy >= min - 1e-9 && m.cy <= max + 1e-9, `cy ${m.cy} ausserhalb [${min}, ${max}]`);
      }
    }
  });

  await t.test("ein Wert innerhalb bleibt unveraendert", () => {
    // Regression: die Klemmung darf das gewoehnliche Ziehen nicht antasten.
    for (const z of [2, 4, 8]) {
      for (const [cx, cy] of [
        [0.5, 0.5],
        [0.45, 0.55],
      ]) {
        const m = klemmeMitte(GANZ, z, cx, cy);
        nah(m.cx, cx, 1e-9, `cx bei zoom ${z}`);
        nah(m.cy, cy, 1e-9, `cy bei zoom ${z}`);
      }
    }
  });

  await t.test("zweimal klemmen aendert nichts mehr", () => {
    for (const z of [2, 4, 8]) {
      const einmal = klemmeMitte(GANZ, z, -3, 7);
      const zweimal = klemmeMitte(GANZ, z, einmal.cx, einmal.cy);
      assert.deepEqual(zweimal, einmal, `nicht idempotent bei zoom ${z}`);
    }
  });

  await t.test("DER GEMELDETE EFFEKT: der Rueckweg wirkt sofort", () => {
    // Eine Ziehbewegung bei zweifachem Zoom: erst weit ueber den linken
    // Anschlag hinaus, dann wieder zurueck. Frueher merkte sich die Anzeige
    // den ungeklemmten Wert (0.1), und die naechste Bewegung musste erst die
    // Differenz bis 0.25 aufholen — 450 Pixel Leerlauf.
    const z = 2;
    const [min] = bereich(z);
    const amAnschlag = klemmeMitte(GANZ, z, 0.1, 0.5);
    nah(amAnschlag.cx, min, 1e-9, "am Anschlag");

    // Der gespeicherte Wert ist jetzt der Anschlag, nicht 0.1. Eine Bewegung
    // um 0.02 nach rechts wirkt damit voll.
    const zurueck = klemmeMitte(GANZ, z, amAnschlag.cx + 0.02, 0.5);
    nah(zurueck.cx, min + 0.02, 1e-9, "der Rueckweg wirkt sofort");

    // Die Gegenprobe: mit der alten Klemmung auf [0,1] bliebe 0.1 stehen —
    // und 0.1 + 0.02 = 0.12 liegt immer noch unter dem Anschlag, wirkt also
    // NICHT. Genau das war die tote Zone.
    const alt = rundeAusschnitt({ zoom: z, cx: 0.1, cy: 0.5 });
    nah(alt.cx, 0.1, 1e-9, "rundeAusschnitt klemmt weiterhin nur auf [0,1]");
    const altZurueck = box(z, alt.cx + 0.02, 0.5);
    assert.deepEqual(
      altZurueck,
      box(z, alt.cx, 0.5),
      "ohne klemmeMitte haette die Rueckbewegung dieselbe Box ergeben (tote Zone)",
    );
  });

  await t.test("bei voller Ansicht gibt es nur eine Lage", () => {
    // zoom 1 zeigt die ganze Box — cx/cy haben dort keine Bedeutung.
    for (const [cx, cy] of [
      [0, 0],
      [0.5, 0.5],
      [1, 1],
    ]) {
      const m = klemmeMitte(GANZ, 1, cx, cy);
      nah(m.cx, 0.5, 1e-9, "cx");
      nah(m.cy, 0.5, 1e-9, "cy");
    }
  });

  await t.test("Muell fuehrt nicht zu Muell", () => {
    for (const [z, cx, cy] of [
      [Number.NaN, 0.5, 0.5],
      [2, Number.NaN, Infinity],
      [8, -Infinity, Number.NaN],
    ]) {
      const m = klemmeMitte(GANZ, z, cx, cy);
      assert.ok(Number.isFinite(m.cx) && Number.isFinite(m.cy), `${z}/${cx}/${cy} ergab ${JSON.stringify(m)}`);
    }
  });
});

test("Die Rundung ist fein genug fuers Schnappen", async (t) => {
  await t.test("eine halbe Rundungsstufe bleibt unter vier Pixeln", () => {
    // Beim Loslassen schnappt die Ansicht auf den gerundeten Wert, damit das
    // nachgeladene Bild exakt passt. Dieser Sprung darf nicht auffallen.
    //
    // Eine Stufe von cx entspricht `stufe * zoom * BREITE` Pixeln: cx zaehlt in
    // der GANZEN Box, und bei zoom z sind davon nur 1/z auf 900 px zu sehen.
    const stufe = 0.001;
    for (const z of [2, 4, 8]) {
      const halbeStufe = (stufe / 2) * z * B;
      assert.ok(halbeStufe <= 3.6 + 1e-9, `bei zoom ${z} sind es ${halbeStufe} px`);
    }
    // Und der Beleg, warum zwei Stellen nicht mehr reichen: dort waeren es 36.
    nah((0.01 / 2) * 8 * B, 36, 1e-9, "zwei Stellen bei achtfachem Zoom");
  });

  await t.test("die Rundung trifft die Stufe wirklich", () => {
    const a = rundeAusschnitt({ zoom: 4, cx: 0.4567891, cy: 0.1234567 });
    nah(a.cx, 0.457, 1e-12, "cx");
    nah(a.cy, 0.123, 1e-12, "cy");
    // Zweimal runden aendert nichts mehr — sonst driftete es beim Ziehen.
    assert.deepEqual(rundeAusschnitt(a), a);
  });

  await t.test("die Zoomstufen bleiben exakt", () => {
    // Sie sind ganzzahlig; die Rundung darf daraus nie 1.9999 machen, sonst
    // waere jede Zoomstufe eine andere Bildadresse.
    for (const z of [1, 2, 4, 8, ZOOM_MAX]) {
      assert.equal(rundeAusschnitt({ zoom: z, cx: 0.5, cy: 0.5 }).zoom, z);
    }
  });
});

