// Die Einwilligung vor der Nutzung (24.09.2026, lib/einwilligung.ts) und das
// Loeschen fuer Konten ohne Passwort (lib/kontoLoeschen.ts).
//
// Vorher: die Datenschutzerklaerung behauptete eine Einwilligung "mit dem
// Verbinden eines Geraets", die App holte keine ein; die Kasse pruefte das
// AGB-Haekchen und vergass es; ein Konto nur mit Google konnte sich nicht
// selbst loeschen.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { agbFassung, einwilligungsAdresse, einwilligungsFassung, einwilligungsZiel, standAus } from "../lib/einwilligung.ts";
import { FRISCHE_ANMELDUNG_MS, pruefeLoeschFreigabe } from "../lib/kontoLoeschen.ts";

const lies = (rel) => readFileSync(new URL(`../${rel}`, import.meta.url), "utf8");

test("die Fassung kommt aus dem Stand der Texte — auch im Maerz, und ehrlich, wenn er fehlt", () => {
  assert.equal(standAus("x\nStand: 24. September 2026\n"), "2026-09-24");
  assert.equal(standAus("Stand: 3. März 2027"), "2027-03-03");
  assert.equal(standAus("Stand: 1. Januar 2027"), "2027-01-01");
  assert.equal(standAus("*Stand: 24. September 2026*"), null, "eine Zeile mit Sternchen ist keine Stand-Zeile");
  assert.equal(standAus("kein Stand"), null);
  assert.equal(einwilligungsFassung({ agb: "Stand: 24. September 2026", datenschutz: "Stand: 20. September 2026" }), "agb 2026-09-24 · datenschutz 2026-09-20");
  assert.equal(einwilligungsFassung({ agb: "", datenschutz: "Stand: 20. September 2026" }), "agb unbekannt · datenschutz 2026-09-20");
  assert.equal(agbFassung("Stand: 24. September 2026"), "agb 2026-09-24");
  // Und die echten Dateien haben einen lesbaren Stand — sonst stuende in
  // jedem Nachweis "unbekannt".
  for (const d of ["agb", "datenschutz"]) assert.match(standAus(lies(`content/${d}.md`)) ?? "", /^\d{4}-\d{2}-\d{2}$/, `${d}.md ohne lesbaren Stand`);
});

test("zurueck geht es nur in die App — nie auf eine fremde Adresse, nie im Kreis", () => {
  assert.equal(einwilligungsZiel("/plan"), "/plan");
  assert.equal(einwilligungsZiel("/einrichten?schritt=ziel"), "/einrichten?schritt=ziel");
  for (const boese of ["//boese.example", "https://boese.example", "/\\boese.example", "javascript:alert(1)", "", null, 42, "/einwilligung", "/einwilligung?weiter=/plan"]) {
    assert.equal(einwilligungsZiel(boese), "/", `${JSON.stringify(boese)} fuehrt woanders hin`);
  }
});

test("wer eingewilligt hat, wird nicht umgeleitet — wer nicht, landet mit Ruecksprung auf /einwilligung", () => {
  assert.equal(einwilligungsAdresse({ einwilligungAm: new Date() }, "/plan"), null);
  assert.equal(einwilligungsAdresse({ einwilligungAm: null }, "/plan"), "/einwilligung?weiter=%2Fplan");
  assert.equal(einwilligungsAdresse({ einwilligungAm: null }, "//boese.example"), "/einwilligung?weiter=%2F");
});

test("Dashboard, Plan, Coach und Einrichtung fragen ZUERST nach der Einwilligung — das Profil nicht", () => {
  for (const [datei, pfad, weiche] of [
    ["app/page.tsx", "/", "if (!profile.coachIntroCompleted)"],
    ["app/plan/page.tsx", "/plan", "if (!profile.coachIntroCompleted)"],
    ["app/coach/page.tsx", "/coach", "if (!profile.coachIntroCompleted)"],
    ["app/einrichten/page.tsx", "/einrichten", "if (profile.coachIntroCompleted)"],
  ]) {
    const q = lies(datei);
    const e = q.indexOf(`einwilligungsAdresse(profile, "${pfad}")`);
    const r = q.indexOf("if (einwilligung) redirect(einwilligung);");
    const w = q.indexOf(weiche);
    assert.ok(e >= 0 && r >= 0 && w >= 0, `${datei}: Weiche oder Anker fehlt (e=${e}, r=${r}, w=${w})`);
    assert.ok(e < r && r < w, `${datei}: die Einwilligung muss VOR der Einrichtungs-Weiche kommen`);
  }
  // Exportieren und loeschen muss ohne Einwilligung gehen — gerade dann.
  assert.doesNotMatch(lies("app/profil/page.tsx"), /einwilligungsAdresse/);
});

test("die Seite fragt zwei Dinge getrennt, beide Pflicht, und die Aktion prueft sie noch einmal", () => {
  const seite = lies("app/einwilligung/page.tsx");
  assert.match(seite, /name="gesundheit" value="ja" required/);
  assert.match(seite, /name="agb" value="ja" required/);
  assert.match(seite, /<input type="hidden" name="weiter" value=\{weiter\} \/>/);
  assert.match(seite, /KI-Sprachmodell/, "die Auswertung durch KI steht nicht im Einwilligungstext");
  const aktion = lies("lib/einwilligungActions.ts");
  assert.match(aktion, /formData\.get\("gesundheit"\) !== "ja" \|\| formData\.get\("agb"\) !== "ja"/);
  assert.match(aktion, /await setzeEinwilligung\(user\.sub, fassung\)/);
});

test("die Kasse verlangt den sofortigen Beginn als eigenes Haekchen und haelt beides fest", () => {
  const seite = lies("app/abo/page.tsx");
  assert.match(seite, /name="agb"[^>]*required/);
  assert.match(seite, /name="sofortbeginn"[^>]*required/);
  const aktion = lies("lib/aboActions.ts");
  const agb = aktion.indexOf('formData.get("agb") !== "on"');
  const sofort = aktion.indexOf('formData.get("sofortbeginn") !== "on"');
  const nachweis = aktion.indexOf("await setzeKassenBestaetigung(user.sub, agbFassung(");
  const stripe = aktion.indexOf("findeOderErstelleKunde(");
  assert.ok(agb >= 0 && sofort >= 0 && nachweis >= 0 && stripe >= 0, "Anker fehlt");
  assert.ok(sofort < nachweis && nachweis < stripe, "der Nachweis muss vor der Weiterleitung zu Stripe stehen");
  // Und die AGB beschreiben, was das Haekchen bedeutet, samt Muster-Formular.
  const agbText = lies("content/agb.md");
  assert.match(agbText, /mit einem eigenen Häkchen ausdrücklich/);
  assert.match(agbText, /\*\*Muster-Widerrufsformular\.\*\*/);
});

test("Loeschen: mit Passwort das Passwort, ohne Passwort eine frische Anmeldung", () => {
  const jetzt = new Date("2026-09-24T12:00:00Z");
  const vor = (min) => new Date(jetzt.getTime() - min * 60_000);
  assert.deepEqual(pruefeLoeschFreigabe({ mitPasswort: true, passwortStimmt: true, letzteAnmeldung: vor(600), jetzt }), { ok: true });
  assert.equal(pruefeLoeschFreigabe({ mitPasswort: true, passwortStimmt: false, letzteAnmeldung: vor(1), jetzt }).ok, false, "eine frische Anmeldung ersetzt kein falsches Passwort");
  assert.deepEqual(pruefeLoeschFreigabe({ mitPasswort: false, passwortStimmt: null, letzteAnmeldung: vor(5), jetzt }), { ok: true });
  assert.equal(pruefeLoeschFreigabe({ mitPasswort: false, passwortStimmt: null, letzteAnmeldung: vor(FRISCHE_ANMELDUNG_MS / 60_000 + 1), jetzt }).ok, false);
  assert.equal(pruefeLoeschFreigabe({ mitPasswort: false, passwortStimmt: null, letzteAnmeldung: null, jetzt }).ok, false);
  assert.deepEqual(pruefeLoeschFreigabe({ mitPasswort: false, passwortStimmt: null, letzteAnmeldung: new Date(jetzt.getTime() + 20_000), jetzt }), { ok: true }, "Uhren-Versatz von Sekunden");
  assert.equal(pruefeLoeschFreigabe({ mitPasswort: false, passwortStimmt: null, letzteAnmeldung: new Date(jetzt.getTime() + 10 * 60_000), jetzt }).ok, false, "eine Anmeldung zehn Minuten in der Zukunft ist keine");
});

test("Loeschen ist verdrahtet: Aktion fragt die Anmeldeart, das Formular zeigt ohne Passwort den Hinweis", () => {
  const aktion = lies("lib/actions.ts");
  assert.match(aktion, /const art = await anmeldeArt\(user\.sub\);/);
  assert.match(aktion, /passwortStimmt: mitPasswort \? await passwortStimmt\(user\.email, passwort\) : null/);
  assert.match(aktion, /if \(!freigabe\.ok\) return \{ ok: false, text: freigabe\.text \};/);
  const panel = lies("components/KontoPanel.tsx");
  assert.match(panel, /\{mitPasswort \? \(\s*<input name="passwort" type="password"/);
  assert.match(lies("app/profil/page.tsx"), /mitPasswort=\{anmeldung\?\.mitPasswort \?\? true\}/);
});
