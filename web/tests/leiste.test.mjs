// Wächter: die Leiste statt des Menüs (02.12.2026).
//
// Fynn: „Ich will den menü button "entfernen" und die wichtigsten punkte wie
// bei tiktok lder insta unten in eine leiste packen.“ Entschieden per
// Vorschlag und „Go, analyse an platz 4 passt“, am selben Abend zweimal
// nachgebessert („Und wo sind die anderen menüpunkte? Admin für mich, freunde
// etc???“, dann mit eingezeichnetem Rahmen „wenn ich auf mehr klicke soll wie
// ein drop up menü kommen … wo dann die verschiedenen sachen sind“):
//   - fünf Plätze: Heute, Plan, Coach (Mitte, Signalrot), Analyse und der
//     Knopf «Mehr» (☰);
//   - «Mehr» öffnet eine Liste über der Leiste: Profil, Freunde, Ernährung,
//     Verbindungen, KI-Apps, Abo, Tools, Runclubs und Admin nach Rolle, ganz
//     unten Abmelden. Davor führte der Punkt («Profil», dann «Mehr») auf
//     /profil mit Kacheln;
//   - auf dem Handy unten, ab md (Tablet, Rechner) dieselben Plätze
//     rechtsbündig in der Kopfzeile („Auf tablet laptop etc soll es rechts
//     bündig sein oben in der kopfzeile... also das ganze menüband“), die
//     Liste klappt dort nach unten auf;
//   - keine Leiste ohne Sitzung und in Anmeldung/Einrichtung;
//   - beim Tippen weicht sie, und auf dem iPhone hält sie den Home-Balken frei.
// Wo der Coach die Wege nennt, prüft tests/appWegweiser.test.mjs.

import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { APP_MENUE, IM_MEHR, LEISTE, MEHR } from "../lib/appMenue.ts";

const lies = (p) => readFileSync(new URL(`../${p}`, import.meta.url), "utf8");
const ohneKommentare = (code) => code.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:"'`\\])\/\/[^\n]*/g, "$1");
const seiteDatei = (href) => (href === "/" ? "app/page.tsx" : `app${href}/page.tsx`);

test("die Leiste: vier Seiten und «Mehr», der Coach in der Mitte", () => {
  assert.deepEqual(
    [...LEISTE.map((m) => m.label), MEHR],
    ["Heute", "Plan", "Coach", "Analyse", "Mehr"],
    "Folge der Leiste geändert — mit Fynn abgesprochen?",
  );
  assert.equal(LEISTE[2].href, "/coach", "der Coach gehört in die Mitte der fünf Plätze");
  // Unter einem Symbol hat bei 320 px ein Fünftel Platz: „Trainingsplan“
  // passte nicht, deshalb heissen die Punkte kurz.
  for (const name of [...LEISTE.map((m) => m.label), MEHR]) assert.ok(name.length <= 8, `«${name}» ist zu lang für die Leiste`);
  // Drei Striche, nicht die Person: unter einem Personen-Symbol suchte
  // niemand Freunde oder Admin.
  assert.match(lies("components/NavSymbol.tsx"), /case "mehr":[\s\S]{0,400}?M4 6\.5h16M4 12h16M4 17\.5h16/, "«Mehr» zeigt nicht ☰");
  const unten = ohneKommentare(lies("components/Nav.tsx"));
  const leiste = unten.slice(unten.indexOf("function UntereLeiste"));
  assert.match(leiste, /grid-cols-5/);
  assert.ok(leiste.indexOf("LEISTE.map(") < leiste.indexOf("data-mehr-knopf"), "«Mehr» steht rechts der vier Seiten");
});

test("jede Seite steht genau einmal: in der Leiste oder in der Liste hinter «Mehr»", () => {
  for (const m of APP_MENUE) {
    assert.ok(m.ort === "leiste" || m.ort === "mehr", `«${m.label}»: ort ${m.ort}`);
    assert.ok(existsSync(new URL(`../${seiteDatei(m.href)}`, import.meta.url)), `«${m.label}»: ${seiteDatei(m.href)} fehlt`);
  }
  assert.equal(new Set(APP_MENUE.map((m) => m.href)).size, APP_MENUE.length, "ein Ziel steht doppelt");
  assert.equal(new Set([...APP_MENUE.map((m) => m.label), MEHR]).size, APP_MENUE.length + 1, "ein Name steht doppelt");
  assert.deepEqual([...LEISTE, ...IM_MEHR].map((m) => m.href).sort(), APP_MENUE.map((m) => m.href).sort());
  assert.equal(IM_MEHR[0].href, "/profil", "das Profil steht zuoberst in der Liste");
  assert.ok(IM_MEHR.some((m) => m.href === "/abo"), "die AGB versprechen die Kündigung über die Abo-Seite in der App");
});

test("jedes Ziel hat ein eigenes Symbol — auch Runclubs, Admin und «Mehr»", () => {
  const symbol = ohneKommentare(lies("components/NavSymbol.tsx"));
  for (const href of [...APP_MENUE.map((m) => m.href), "/runclubs", "/admin", "mehr"]) {
    assert.match(symbol, new RegExp(`case "${href.replace(/\//g, "\\/")}":`), `kein Symbol für ${href}`);
  }
  // Die Plätze der Leiste brauchen eine gefüllte Fassung für die aktive Seite
  // (der Coach nicht: er steht immer weiss auf Rot).
  const faelle = symbol.split(/case "/).slice(1);
  for (const href of [...LEISTE.filter((m) => m.href !== "/coach").map((m) => m.href), "mehr"]) {
    const fall = faelle.find((f) => f.startsWith(`${href}"`));
    assert.match(fall, /gefuellt/, `${href}: keine gefüllte Fassung`);
  }
});

test("«Mehr» ist ein Knopf, der eine Liste auf- und zuklappt — kein Link aufs Profil, kein Menü oben rechts", () => {
  const nav = ohneKommentare(lies("components/Nav.tsx"));
  assert.match(nav, /import \{ LEISTE, MEHR \} from "@\/lib\/appMenue";/);
  assert.equal((nav.match(/LEISTE\.map\(/g) ?? []).length, 2, "unten und in der Kopfzeile dieselbe Liste");
  // Zwei Knöpfe (Leiste unten, Kopfzeile ab md), beide mit aria-expanded.
  assert.equal((nav.match(/data-mehr-knopf=""/g) ?? []).length, 2);
  assert.equal((nav.match(/aria-expanded=\{mehr\.offen\}/g) ?? []).length, 2);
  // Sie steht genau dann da, wenn «Mehr» offen ist — unten nach oben, oben nach unten.
  assert.match(nav, /\{mehr\.offen && <MehrMenue id="mehr-unten" richtung="hoch"/, "über der Leiste klappt sie nicht nach oben auf");
  assert.match(nav, /\{mehr\.offen && <MehrMenue id="mehr-oben" richtung="runter"/, "in der Kopfzeile klappt sie nicht nach unten auf");
  assert.doesNotMatch(nav, /href="\/profil"/, "«Mehr» führt wieder direkt aufs Profil");
  assert.doesNotMatch(nav, /aria-haspopup="menu"|>\s*Menü\s*</, "oben rechts steht wieder ein Menü-Knopf");
  // Zu geht sie mit Escape, mit einem Tipp daneben, mit jedem Eintrag und Punkt
  // und mit jedem Seitenwechsel (offen heisst: offen AUF DIESER SEITE).
  assert.match(nav, /e\.key !== "Escape"/);
  assert.match(nav, /aria-label="Mehr schliessen"/);
  assert.match(nav, /const offen = offenAuf === pathname;/);
  assert.ok((nav.match(/onClick=\{mehr\.schliessen\}/g) ?? []).length >= 4, "ein Punkt der Leiste schliesst die Liste nicht");
  assert.match(ohneKommentare(lies("components/MehrMenue.tsx")), /onClick=\{schliessen\}/, "ein Eintrag schliesst die Liste nicht");
  // «Mehr» leuchtet, solange die Liste offen ist oder man auf einer ihrer Seiten steht.
  assert.match(nav, /leuchtet: offen \|\| mehrEintraege\(admin\)\.some\(\(e\) => istHier\(e\.href\)\)/);
  // Untere Leiste nur auf dem Handy (unter md), ab md die Plätze in der Kopfzeile —
  // als ganzes Band rechtsbündig vor dem Mond, nicht links neben dem Logo.
  assert.match(nav, /data-leiste=""[\s\S]*?className=\{`fixed inset-x-0 bottom-0[^`]*md:hidden/);
  assert.match(nav, /aria-label="Hauptnavigation" className="[^"]*hidden[^"]*md:flex/);
  // ({} sind die Reste der JSX-Kommentare nach ohneKommentare.)
  assert.match(nav, /<div className="ml-auto flex shrink-0 items-center gap-1">\s*(?:\{\}\s*)*\{mitLeiste && <KopfReiter [^>]*\/>\}\s*(?:\{\}\s*)*<ThemeSchalter \/>/, "das Band steht nicht rechtsbündig vor dem Mond");
});

test("die Liste hinter «Mehr»: Profil zuerst, Runclubs und Admin nach Rolle, Abmelden ganz unten", () => {
  const menue = ohneKommentare(lies("components/MehrMenue.tsx"));
  assert.match(menue, /\.\.\.IM_MEHR,/);
  assert.match(menue, /\.\.\.\(darfRunclubsSehen\(admin\) \? \[\{ href: "\/runclubs"/);
  assert.match(menue, /\.\.\.\(admin \? \[\{ href: "\/admin"/, "Admin nur mit Admin-Zugang");
  assert.match(menue, /<AbmeldenKnopf art="zeile" \/>/);
  assert.ok(menue.indexOf("mehrEintraege(admin).map(") < menue.indexOf("<AbmeldenKnopf"), "Abmelden steht unter den Seiten");
  // Die Rolle kommt aus dem Layout, nicht aus jeder Seite.
  const layout = ohneKommentare(lies("app/layout.tsx"));
  assert.match(layout, /isAdmin\(user\.sub\)/);
  assert.match(layout, /<Nav angemeldet=\{Boolean\(user\)\} admin=\{admin\} \/>/);
  const abmelden = ohneKommentare(lies("components/AbmeldenKnopf.tsx"));
  assert.match(abmelden, /fetch\("\/api\/auth\/logout", \{ method: "POST" \}\)/);
  assert.match(abmelden, /router\.push\("\/login"\)/);
  // So nennt ihn der Coach (lib/appWegweiser.ts) — der Wegweiser-Test fände
  // „Abmelden“ auch in Bezeichnern wie AbmeldenKnopf, deshalb hier die Beschriftung selbst.
  assert.match(abmelden, /\? "Wird abgemeldet…" : "Abmelden"\}/, "der Knopf heisst nicht mehr «Abmelden»");
  // /profil ist wieder nur das Profil — die Kacheln hat die Liste ersetzt.
  const profil = ohneKommentare(lies("app/profil/page.tsx"));
  assert.doesNotMatch(profil, /MehrKacheln/);
  assert.match(profil, /<Abschnitt id="darstellung" titel="Darstellung">\s*<ThemeSchalter voll \/>/);
  // Aufklappen kurz, bei reduzierter Bewegung nur eingeblendet.
  const css = lies("app/globals.css");
  assert.match(css, /\.aufklappen-hoch \{[^}]*animation: aufklappenHoch 160ms/);
  assert.match(css, /@media \(prefers-reduced-motion: reduce\) \{\s*\.aufklappen-hoch,\s*\.aufklappen-runter \{ animation: aufklappenBlende/);
});

test("Signalrot nur für den Coach; die aktive Seite in Tinte, nie in Rot", () => {
  const nav = ohneKommentare(lies("components/Nav.tsx"));
  assert.equal((nav.match(/bg-brand-fill/g) ?? []).length, 1, "nur der Coach-Knopf der unteren Leiste steht auf Signalrot");
  assert.match(nav, /m\.href === "\/coach"\) \{\s*return \(\s*<Link[^>]*className="knopf-klein/, "in der Kopfzeile ist der Coach der rote Knopf");
  const menue = ohneKommentare(lies("components/MehrMenue.tsx"));
  for (const [name, code] of [["Nav.tsx", nav], ["MehrMenue.tsx", menue]]) {
    assert.doesNotMatch(code, /text-brand\b/, `${name}: eine aktive Seite in roter Schrift — Rot heisst nie „gut“`);
  }
  assert.doesNotMatch(menue, /bg-brand-fill/, "in der Liste ist nichts Hauptaktion");
});

test("ohne Sitzung und in Anmeldung und Einrichtung keine Leiste — dort steht „Abmelden“ oben", () => {
  const nav = ohneKommentare(lies("components/Nav.tsx"));
  const liste = nav.match(/const OHNE_LEISTE = \[([^\]]*)\]/);
  assert.ok(liste, "OHNE_LEISTE fehlt");
  for (const p of ["/login", "/passwort-neu", "/willkommen", "/einwilligung", "/einrichten", "/kennenlernen"]) {
    assert.ok(liste[1].includes(`"${p}"`), `${p}: dort gehört keine Leiste hin`);
  }
  assert.match(nav, /const mitLeiste = angemeldet && !ohneLeiste\(pathname\);/);
  assert.match(nav, /\{angemeldet && !mitLeiste && <AbmeldenKnopf art="klein" \/>\}/, "in der Einrichtung käme niemand mehr hinaus");
  assert.match(nav, /\{mitLeiste && <UntereLeiste /);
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
  assert.match(css, /@media \(width < 48rem\) \{\s*:root:has\(\[data-leiste\]\) \{\s*--leiste-hoehe: calc\(3\.5rem \+ 1px \+ env\(safe-area-inset-bottom, 0px\)\);/);
  assert.match(css, /body \{\s*padding-bottom: var\(--leiste-hoehe\);/, "die Fusszeile läge unter der Leiste");
  // Die Zahl in der Variable ist die Höhe der Leiste: h-14 = 3.5rem.
  assert.match(lies("components/Nav.tsx"), /<ul className="mx-auto grid h-14 /);
  assert.match(lies("components/Nav.tsx"), /pb-\[env\(safe-area-inset-bottom\)\]/);
  const chat = lies("components/CoachChat.tsx");
  assert.equal((chat.match(/-var\(--leiste-hoehe,0px\)\)\]/g) ?? []).length, 2, "der Chat zieht die Leiste nicht in beiden Breiten ab");
  assert.match(lies("app/layout.tsx"), /viewportFit: "cover"/, "ohne cover meldet das iPhone den Home-Balken nicht");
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
