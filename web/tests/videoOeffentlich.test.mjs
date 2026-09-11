// Ein Demo-Video fuer die App-Review muss ohne Anmeldung abrufbar sein.
//
// Apple verlangt fuer eine App, deren Umgebung sich schwer nachstellen laesst,
// ein Demo-Video — und ausdruecklich einen DIREKTEN Link auf die Videodatei,
// nicht auf einen Hoster. Der einzige Ort dafuer ist unsere eigene Domain.
//
// Warum als Waechter: das haengt an EINER Regex-Zeile im Proxy. Bis zum
// 11.09.2026 fehlten dort die Video-Endungen, und /review-demo.mp4 antwortete
// mit 307 auf /login — gegen Produktion gemessen. Ein solcher Link an Apple
// ist keine halbe Loesung, sondern eine Anmeldeseite, und kostet eine weitere
// Ablehnungsrunde. Wer die Endungen kuerzt, soll es hier merken.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

/**
 * Das Pfad-Muster, mit dem Next entscheidet, ob der Proxy ueberhaupt laeuft.
 * Gelesen wird der ECHTE Wert aus proxy.ts — eine Kopie hier waere ein
 * Waechter, der sich selbst bestaetigt. Der matcher steht als JSON-Array in
 * der Zeile, deshalb JSON.parse statt eigenem Escaping.
 */
function proxyMuster() {
  const quelle = readFileSync(new URL("../proxy.ts", import.meta.url), "utf8");
  const zeile = quelle.split("\n").find((z) => z.includes("matcher:"));
  assert.ok(zeile, "matcher-Zeile in proxy.ts nicht gefunden — der Waechter misst sonst nichts");
  const roh = zeile.slice(zeile.indexOf("["), zeile.lastIndexOf("]") + 1);
  const muster = JSON.parse(roh)[0];
  return new RegExp("^" + muster + "$");
}

/** true = der Proxy laeuft und leitet Ausgeloggte auf /login um. */
const laeuftDurchDenProxy = (pfad) => proxyMuster().test(pfad);

test("Videodateien sind ohne Anmeldung erreichbar", () => {
  for (const pfad of ["/review-demo.mp4", "/demo.mov", "/clip.webm", "/marke/film.mp4"]) {
    assert.equal(
      laeuftDurchDenProxy(pfad),
      false,
      pfad + " laeuft durch den Proxy und landet auf /login — ein Demo-Video-Link fuer Apple waere wertlos",
    );
  }
});

test("Bilder bleiben erreichbar (Regression)", () => {
  for (const pfad of ["/marke/sniixx.svg", "/icon.png", "/foto.jpeg", "/bild.webp"]) {
    assert.equal(laeuftDurchDenProxy(pfad), false, pfad + " war bisher oeffentlich");
  }
});

test("geschuetzte Seiten laufen weiterhin durch den Proxy", () => {
  // Die Gegenrichtung: der Ausschluss darf nicht versehentlich Seiten oeffnen.
  for (const pfad of ["/", "/plan", "/coach", "/admin", "/verbindungen", "/api/coach"]) {
    assert.equal(laeuftDurchDenProxy(pfad), true, pfad + " umgeht den Proxy — das waere ein offener Zugang");
  }
});

test("eine Seite mit Video-Wort im Namen ist NICHT ausgenommen", () => {
  // Nur die ENDUNG zaehlt. "/mp4" oder "/plan-mp4-uebersicht" sind Seiten.
  for (const pfad of ["/mp4", "/plan-mp4-uebersicht", "/mov"]) {
    assert.equal(laeuftDurchDenProxy(pfad), true, pfad + " ist eine Seite, keine Datei");
  }
});
