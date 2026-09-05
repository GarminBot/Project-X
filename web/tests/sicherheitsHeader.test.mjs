// Die Produktion lieferte keinen einzigen Sicherheitsheader (05.09.2026, per
// GET /login gemessen — nur "X-Powered-By: Next.js"). Dieser Test haelt fest,
// dass die Liste vollstaendig ist UND dass next.config.ts sie fuer jede Route
// einbindet. Das Zweite ist der wichtigere Teil: eine korrekte Liste, die
// niemand ausliefert, ist gar keine.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const { SICHERHEITS_HEADER } = await import("../lib/sicherheitsHeader.ts");
const wert = (k) => SICHERHEITS_HEADER.find((h) => h.key.toLowerCase() === k.toLowerCase())?.value;

test("die Header, die in Produktion gefehlt haben, sind gesetzt", () => {
  // Den ZAHLENWERT pruefen, nicht die Stellenzahl: sieben Ziffern waren ab
  // 1'000'000 s erfuellt, also ab 11.6 Tagen — die Meldung sagte "ein Jahr".
  const hstsSekunden = Number(/max-age=(\d+)/.exec(wert("Strict-Transport-Security") ?? "")?.[1]);
  assert.ok(hstsSekunden >= 31_536_000, `HSTS mindestens ein Jahr (31'536'000 s), ist ${hstsSekunden}`);
  assert.doesNotMatch(
    wert("Strict-Transport-Security"),
    /preload/,
    "preload ist eine Verpflichtung in einer Browser-Liste, keine Einstellung — nicht ohne eigene Domain",
  );
  assert.equal(wert("X-Frame-Options"), "DENY");
  assert.match(wert("Content-Security-Policy"), /frame-ancestors 'none'/);
  assert.equal(wert("X-Content-Type-Options"), "nosniff");
  assert.equal(wert("Referrer-Policy"), "strict-origin-when-cross-origin");
});

test("das Mikrofon bleibt fuer die eigene Herkunft erlaubt — sonst ist die Sprachaufnahme tot", () => {
  const p = wert("Permissions-Policy");
  assert.match(p, /microphone=\(self\)/);
  assert.match(p, /camera=\(\)/, "die Kamera wird nirgends per getUserMedia genutzt");
  assert.match(p, /geolocation=\(\)/);
});

test("die Sprachaufnahme verlangt nichts, was die Policy sperrt", () => {
  // Wer hier `video: true` ergaenzt, muss die Kamera in der Policy freigeben —
  // sonst bricht die Aufnahme still, und der Knopf tut nichts.
  const src = readFileSync(new URL("../components/SprachAufnahme.tsx", import.meta.url), "utf8");
  assert.match(src, /getUserMedia\(\{\s*audio:\s*true\s*\}\)/);
  assert.doesNotMatch(src, /video:\s*true/);
});

test("next.config bindet die Liste fuer JEDE Route ein und schaltet X-Powered-By ab", () => {
  const cfg = readFileSync(new URL("../next.config.ts", import.meta.url), "utf8");
  assert.match(cfg, /SICHERHEITS_HEADER/);
  assert.match(cfg, /poweredByHeader:\s*false/);
  assert.match(cfg, /source:\s*"\/\(\.\*\)"/, "die Header muessen auch fuer API-Routen gelten, nicht nur fuer Seiten");
});
