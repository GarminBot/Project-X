// Das "i" und die Karte dahinter (components/Erklaerung.tsx).
//
// Am 17.09.2026 gemeldet: "kann man meist nicht lesen, weil es einen
// transparenten Hintergrund hat, und es wird irgendwo angezeigt und auf dem
// Handy teils abgeschnitten." Drei Symptome, eine Ursache — die Karte hing im
// DOM unter `<section class="rise">`, und deren stehengebliebener `transform`
// macht sie zum Bezugsrahmen fuer `position: fixed` UND zu einem eigenen
// Stapelkontext.
//
// Zwei Zusagen stehen hier:
//   1. Die Karte passt IMMER ins Bild — egal, wo der Knopf sitzt.
//   2. Sie haengt an document.body, nicht im Seitenbaum.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { lageFuer } from "../lib/erklaerungLage.ts";

/** Ein Knopf von 15 px Hoehe an einer bestimmten Stelle. */
const knopf = (left, top) => ({ left, top, right: left + 15, bottom: top + 15, width: 15, height: 15 });

test("unter 640 px wird die Karte zum Blatt am unteren Rand", () => {
  assert.equal(lageFuer(knopf(100, 300), 390, 844).art, "blatt");
  assert.equal(lageFuer(knopf(10, 50), 320, 700).art, "blatt");
  assert.equal(lageFuer(knopf(100, 300), 639, 900).art, "blatt");
  assert.equal(lageFuer(knopf(100, 300), 640, 900).art, "karte", "ab sm bleibt sie beim Knopf");
});

test("DIE KARTE PASST IMMER INS BILD — an jeder Knopf-Position", () => {
  // Der gemeldete Fehler war eine Karte, die 103 px unten aus dem Bild lief:
  // max-h-[70vh] hat nichts mit dem PLATZ zu tun, der an der Stelle frei ist.
  for (const [vw, vh] of [[640, 700], [900, 620], [1024, 800], [1440, 900], [1920, 1080]]) {
    for (let y = 0; y <= vh - 15; y += 17) {
      for (const x of [0, 40, Math.round(vw / 2), vw - 200, vw - 15]) {
        const l = lageFuer(knopf(x, y), vw, vh);
        if (l.art === "blatt") continue;
        const oben = l.top ?? vh - l.bottom - l.maxHoehe;
        const unten = l.top != null ? l.top + l.maxHoehe : vh - l.bottom;
        assert.ok(oben >= 0, `y=${y} bei ${vw}x${vh}: ragt ${Math.round(-oben)} px oben raus`);
        assert.ok(unten <= vh, `y=${y} bei ${vw}x${vh}: ragt ${Math.round(unten - vh)} px unten raus`);
        assert.ok(l.left >= 0, `x=${x} bei ${vw}: ragt links raus`);
        assert.ok(l.left + l.breite <= vw, `x=${x} bei ${vw}: ragt rechts raus`);
        assert.ok(l.maxHoehe > 0, "eine Karte ohne Hoehe waere keine");
      }
    }
  }
});

test("die Karte oeffnet dorthin, wo mehr Platz ist", () => {
  const oben = lageFuer(knopf(100, 40), 1440, 900);
  assert.equal(oben.art, "karte");
  assert.ok(oben.top != null && oben.bottom == null, "Knopf oben -> Karte darunter");

  const unten = lageFuer(knopf(100, 830), 1440, 900);
  assert.equal(unten.art, "karte");
  assert.ok(unten.bottom != null && unten.top == null, "Knopf unten -> Karte darueber");
});

test("bleibt links und rechts im Bild", () => {
  const rechts = lageFuer(knopf(1420, 300), 1440, 900);
  assert.equal(rechts.art, "karte");
  assert.ok(rechts.left + rechts.breite <= 1440 - 12, "rechter Rand bleibt frei");

  const links = lageFuer(knopf(0, 300), 1440, 900);
  assert.ok(links.art === "karte" && links.left >= 12, "linker Rand bleibt frei");
});

test("wo selbst fuer eine kleine Karte kein Platz ist, wird es das Blatt", () => {
  // Ein flaches Fenster: oben wie unten weniger als die Mindesthoehe.
  const l = lageFuer(knopf(100, 100), 1440, 260);
  assert.equal(l.art, "blatt", "lieber ein Blatt als eine Karte, die niemand lesen kann");
});

test("die Karte haengt an document.body, nicht im Seitenbaum", () => {
  const quelle = fs.readFileSync(new URL("../components/Erklaerung.tsx", import.meta.url), "utf8");
  const ohneKommentare = quelle.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");
  assert.ok(ohneKommentare.includes("createPortal"), "ohne Portal verankert der naechste transform-Vorfahre die Karte bei sich");
  assert.ok(
    /createPortal\(\s*inhalt\s*,\s*document\.body\s*\)/.test(ohneKommentare),
    "und zwar an document.body",
  );
});

test("Radius und Scrollen liegen auf zwei Elementen", () => {
  // Sonst zeichnet der Browser die Bildlaufleiste rechteckig in die
  // Border-Box und schneidet die Ecken ab (derselbe Fehler wie in der
  // Aktivitaets-Detailkarte).
  const quelle = fs.readFileSync(new URL("../components/Erklaerung.tsx", import.meta.url), "utf8");
  const ohneKommentare = quelle.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");
  const dialog = ohneKommentare.slice(ohneKommentare.indexOf('role="dialog"'));
  const bisEnde = dialog.slice(0, dialog.indexOf("</div>"));
  assert.ok(bisEnde.includes("overflow-hidden"), "die aeussere Flaeche beschneidet");
  assert.ok(/rounded-t-\[|rounded-\[/.test(bisEnde), "und sie traegt den Radius");
  const innen = bisEnde.slice(bisEnde.indexOf("min-h-0"));
  assert.ok(innen.includes("overflow-y-auto"), "gescrollt wird innen");
  assert.ok(!/rounded-/.test(innen.slice(0, 120)), "das scrollende Element rundet nicht");
});

test("beim Scrollen wird nachgefuehrt statt geschlossen", () => {
  // Vorher schloss jedes Scroll-Ereignis die Karte. Wer scrollt und gleich
  // danach tippt (Traegheitsscrollen eines Touchpads), dessen Karte ging
  // sofort wieder zu — im Browser mit zwei von sieben Knoepfen reproduziert.
  const quelle = fs.readFileSync(new URL("../components/Erklaerung.tsx", import.meta.url), "utf8");
  const ohneKommentare = quelle.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");
  assert.ok(
    /addEventListener\("scroll",\s*nachfuehren/.test(ohneKommentare),
    "der Scroll-Handler fuehrt nach",
  );
  assert.ok(
    !/addEventListener\("scroll",\s*zu/.test(ohneKommentare),
    "und schliesst nicht mehr",
  );
});
