// Wächter: die Leiste statt des Menüs (02.12.2026).
//
// Fynn: „Ich will den menü button "entfernen" und die wichtigsten punkte wie
// bei tiktok lder insta unten in eine leiste packen.“ Entschieden per
// Vorschlag und „Go, analyse an platz 4 passt“:
//   - fünf Punkte: Heute, Plan, Coach (Mitte, Signalrot), Analyse, Mehr
//     (☰; hiess zuerst «Profil» — Fynn am selben Abend: „Und wo sind die
//     anderen menüpunkte? Admin für mich, freunde etc???“, dann „Bau ersteres“);
//   - alles andere als Kachel oben auf /profil, dazu Darstellung und Abmelden;
//   - auf Handy und Tablet unten, ab lg dieselben Punkte in der Kopfzeile;
//   - keine Leiste ohne Sitzung und in Anmeldung/Einrichtung;
//   - beim Tippen weicht sie, und auf dem iPhone hält sie den Home-Balken frei.
// Wo der Coach die Wege nennt, prüft tests/appWegweiser.test.mjs.

import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { APP_MENUE, LEISTE, UNTER_PROFIL } from "../lib/appMenue.ts";

const lies = (p) => readFileSync(new URL(`../${p}`, import.meta.url), "utf8");
const ohneKommentare = (code) => code.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:"'`\\])\/\/[^\n]*/g, "$1");
const seiteDatei = (href) => (href === "/" ? "app/page.tsx" : `app${href}/page.tsx`);

test("die Leiste: fünf Punkte, der Coach in der Mitte, «Mehr» ganz rechts", () => {
  assert.deepEqual(
    LEISTE.map((m) => m.label),
    ["Heute", "Plan", "Coach", "Analyse", "Mehr"],
    "Folge der Leiste geändert — mit Fynn abgesprochen?",
  );
  assert.equal(LEISTE[Math.floor(LEISTE.length / 2)].href, "/coach", "der Coach gehört in die Mitte");
  assert.equal(LEISTE.at(-1).href, "/profil", "ganz rechts steht «Mehr» (/profil) — der Weg zu allem anderen");
  // Drei Striche, nicht die Person: unter einem Personen-Symbol suchte
  // niemand Freunde oder Admin.
  assert.match(lies("components/NavSymbol.tsx"), /case "\/profil":[\s\S]{0,400}?M4 6\.5h16M4 12h16M4 17\.5h16/, "«Mehr» zeigt nicht ☰");
  // Unter einem Symbol hat bei 320 px ein Fünftel Platz: „Trainingsplan“
  // passte nicht, deshalb heissen die Punkte kurz.
  for (const m of LEISTE) assert.ok(m.label.length <= 8, `«${m.label}» ist zu lang für die Leiste`);
});

test("jede Seite steht genau einmal: in der Leiste oder als Kachel unter «Mehr»", () => {
  for (const m of APP_MENUE) {
    assert.ok(m.ort === "leiste" || m.ort === "profil", `«${m.label}»: ort ${m.ort}`);
    assert.ok(existsSync(new URL(`../${seiteDatei(m.href)}`, import.meta.url)), `«${m.label}»: ${seiteDatei(m.href)} fehlt`);
  }
  assert.equal(new Set(APP_MENUE.map((m) => m.href)).size, APP_MENUE.length, "ein Ziel steht doppelt");
  assert.equal(new Set(APP_MENUE.map((m) => m.label)).size, APP_MENUE.length, "ein Name steht doppelt");
  assert.deepEqual([...LEISTE, ...UNTER_PROFIL].map((m) => m.href).sort(), APP_MENUE.map((m) => m.href).sort());
  assert.ok(UNTER_PROFIL.some((m) => m.href === "/abo"), "die AGB versprechen die Kündigung über die Abo-Seite in der App");
});

test("jedes Ziel hat ein eigenes Symbol — auch Runclubs und Admin", () => {
  const symbol = ohneKommentare(lies("components/NavSymbol.tsx"));
  for (const href of [...APP_MENUE.map((m) => m.href), "/runclubs", "/admin"]) {
    assert.match(symbol, new RegExp(`case "${href.replace(/\//g, "\\/")}":`), `kein Symbol für ${href}`);
  }
  // Die fünf der Leiste brauchen eine gefüllte Fassung für die aktive Seite
  // (der Coach nicht: er steht immer weiss auf Rot).
  const faelle = symbol.split(/case "/).slice(1);
  for (const m of LEISTE.filter((m) => m.href !== "/coach")) {
    const fall = faelle.find((f) => f.startsWith(`${m.href}"`));
    assert.match(fall, /gefuellt/, `${m.href}: keine gefüllte Fassung`);
  }
});

test("die Kopfzeile hat keinen Menü-Knopf mehr, und beide Leisten zeichnen LEISTE", () => {
  const nav = ohneKommentare(lies("components/Nav.tsx"));
  assert.doesNotMatch(nav, /aria-haspopup|setOffen|Hauptmenü/, "das alte Menü ist zurück");
  assert.equal((nav.match(/LEISTE\.map\(/g) ?? []).length, 2, "unten und in der Kopfzeile dieselbe Liste");
  assert.match(nav, /import \{ LEISTE, UNTER_PROFIL \} from "@\/lib\/appMenue";/);
  // Auf einer Kachel-Seite (Verbindungen, Abo …) leuchtet «Mehr» — aria-current nur auf der Seite selbst.
  assert.match(nav, /href === "\/profil" && UNTER_PROFIL\.some\(\(m\) => isActive\(pathname, m\.href\)\)/);
  assert.equal((nav.match(/const aktiv = leuchtet\(pathname, m\.href\);/g) ?? []).length, 2);
  // Untere Leiste nur unter lg, die Punkte in der Kopfzeile nur ab lg.
  assert.match(nav, /data-leiste=""[\s\S]*?className=\{`fixed inset-x-0 bottom-0[^`]*lg:hidden/);
  assert.match(nav, /aria-label="Hauptnavigation" className="[^"]*hidden[^"]*lg:flex/);
});

test("Signalrot nur für den Coach; die aktive Seite in Tinte, nie in Rot", () => {
  const nav = ohneKommentare(lies("components/Nav.tsx"));
  assert.equal((nav.match(/bg-brand-fill/g) ?? []).length, 1, "nur der Coach-Knopf der unteren Leiste steht auf Signalrot");
  assert.match(nav, /m\.href === "\/coach"\) \{\s*return \(\s*<Link[^>]*className="knopf-klein/, "in der Kopfzeile ist der Coach der rote Knopf");
  assert.doesNotMatch(nav, /text-brand\b/, "eine aktive Seite in roter Schrift — Rot heisst nie „gut“");
});

test("ohne Sitzung und in Anmeldung und Einrichtung keine Leiste — dort steht „Abmelden“ oben", () => {
  const nav = ohneKommentare(lies("components/Nav.tsx"));
  const liste = nav.match(/const OHNE_LEISTE = \[([^\]]*)\]/);
  assert.ok(liste, "OHNE_LEISTE fehlt");
  for (const p of ["/login", "/passwort-neu", "/willkommen", "/einwilligung", "/einrichten", "/kennenlernen"]) {
    assert.ok(liste[1].includes(`"${p}"`), `${p}: dort gehört keine Leiste hin`);
  }
  assert.match(nav, /const mitLeiste = angemeldet && !ohneLeiste\(pathname\);/);
  assert.match(nav, /\{angemeldet && !mitLeiste && <AbmeldenKnopf klein \/>\}/, "in der Einrichtung käme niemand mehr hinaus");
  assert.match(nav, /\{mitLeiste && <UntereLeiste /);
  assert.match(ohneKommentare(lies("app/layout.tsx")), /<Nav angemeldet=\{Boolean\(user\)\} \/>/);
});

test("beim Tippen weicht die Leiste (nur mit Finger), ohne dass die Seite springt", () => {
  const nav = ohneKommentare(lies("components/Nav.tsx"));
  assert.match(nav, /matchMedia\("\(pointer: coarse\)"\)/);
  assert.match(nav, /addEventListener\("focusin"/);
  assert.match(nav, /addEventListener\("focusout"/);
  assert.match(nav, /visualViewport\?\.addEventListener\("resize"/);
  // invisible statt hidden: das Element bleibt, --leiste-hoehe bleibt — der Chat springt nicht.
  assert.match(nav, /tippt \? "invisible" : ""/);
});

test("Platz für die Leiste: Seite gepolstert, Chat kürzer, Home-Balken frei", () => {
  const css = lies("app/globals.css");
  assert.match(css, /@media \(width < 64rem\) \{\s*:root:has\(\[data-leiste\]\) \{\s*--leiste-hoehe: calc\(3\.5rem \+ 1px \+ env\(safe-area-inset-bottom, 0px\)\);/);
  assert.match(css, /body \{\s*padding-bottom: var\(--leiste-hoehe\);/, "die Fusszeile läge unter der Leiste");
  // Die Zahl in der Variable ist die Höhe der Leiste: h-14 = 3.5rem.
  assert.match(lies("components/Nav.tsx"), /<ul className="mx-auto grid h-14 /);
  assert.match(lies("components/Nav.tsx"), /pb-\[env\(safe-area-inset-bottom\)\]/);
  const chat = lies("components/CoachChat.tsx");
  assert.equal((chat.match(/-var\(--leiste-hoehe,0px\)\)\]/g) ?? []).length, 2, "der Chat zieht die Leiste nicht in beiden Breiten ab");
  assert.match(lies("app/layout.tsx"), /viewportFit: "cover"/, "ohne cover meldet das iPhone den Home-Balken nicht");
});

test("auf /profil: die Kacheln, die Darstellung und Abmelden", () => {
  const profil = ohneKommentare(lies("app/profil/page.tsx"));
  assert.match(profil, /<MehrKacheln admin=\{hatAdminZugang\(profile\.role\)\} \/>/);
  assert.ok(profil.indexOf("<MehrKacheln") < profil.indexOf('id="sport"'), "die Kacheln stehen gleich unter dem Kopf");
  assert.match(profil, /<Abschnitt id="darstellung" titel="Darstellung">\s*<ThemeSchalter voll \/>/);
  assert.match(profil, /<AbmeldenKnopf \/>/);
  const kacheln = ohneKommentare(lies("components/profil/MehrKacheln.tsx"));
  assert.match(kacheln, /\.\.\.UNTER_PROFIL,/);
  assert.match(kacheln, /\.\.\.\(admin \? \[\{ href: "\/admin"/, "Admin nur mit Admin-Zugang");
  const abmelden = ohneKommentare(lies("components/AbmeldenKnopf.tsx"));
  assert.match(abmelden, /fetch\("\/api\/auth\/logout", \{ method: "POST" \}\)/);
  assert.match(abmelden, /router\.push\("\/login"\)/);
  // So nennt ihn der Coach (lib/appWegweiser.ts) — der Wegweiser-Test fände
  // „Abmelden“ auch in Bezeichnern wie AbmeldenKnopf, deshalb hier die Beschriftung selbst.
  assert.match(abmelden, /\? "Wird abgemeldet…" : "Abmelden"\}/, "der Knopf heisst nicht mehr «Abmelden»");
});

test("kein Text schickt mehr «unter Trainingsplan», «zum Dashboard» oder «unter Profil» — die Punkte heissen «Plan», «Heute» und «Mehr»", async () => {
  // Am 02.12.2026 sagten zehn Texte (Begrüssung im Chat, Werkzeug-Antworten,
  // Meldungen nach dem Planbau) noch „unter Trainingsplan“, drei Knöpfe „Zum
  // Dashboard“. Den Punkt gibt es so nicht mehr: wer ihn sucht, findet ihn nicht.
  // Am Abend desselben Tags wurde «Profil» zu «Mehr»: „unter Profil
  // hochladen“, „auf deiner Profilseite“, „auf /profil erteilen“ ebenso.
  const { readdirSync, statSync } = await import("node:fs");
  const wurzel = new URL("../", import.meta.url);
  const dateien = [];
  const sammle = (rel) => {
    for (const name of readdirSync(new URL(rel, wurzel))) {
      const r = `${rel}/${name}`;
      if (statSync(new URL(r, wurzel)).isDirectory()) sammle(r);
      else if (/\.(ts|tsx)$/.test(name)) dateien.push(r);
    }
  };
  for (const d of ["app", "components", "lib"]) sammle(d);
  assert.ok(dateien.length > 200, `nur ${dateien.length} Dateien gelesen — sucht der Test noch richtig?`);
  const alt = /unter «?Trainingsplan»?\b|[Zz]um Dashboard|zurück zum Dashboard|auf dem Dashboard oder|unter «?Profil»?\b|Profilseite|jederzeit in deinem Profil|auf \/profil erteilen|auf \/profil im Abschnitt/;
  const funde = dateien.filter((d) => alt.test(ohneKommentare(lies(d))));
  assert.deepEqual(funde, []);
});
