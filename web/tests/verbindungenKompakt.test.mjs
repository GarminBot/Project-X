// /verbindungen nach dem Umbau vom 08.09.2026: eine verbundene Quelle ist EINE
// Zeile mit Kurzstand, alles Weitere hinter einem Aufklapper — und Apple
// Health kennt nur noch die eigene Sync-App. Geprueft wird der Stand-Helfer
// als reine Funktion und der Quelltext als Waechter (die Seite braucht fuer
// einen Render eine Datenbank, die Zusage hier nicht).
import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { syncAppLage, syncAppStand, zeitspanne } from "../lib/syncAppStand.ts";

const lies = (p) => readFileSync(new URL(`../${p}`, import.meta.url), "utf8");
const JETZT = Date.parse("2026-09-08T10:00:00Z");
const vor = (min) => ({ syncApp: { letzterLauf: { at: new Date(JETZT - min * 60000).toISOString(), trigger: "wecker", samples: 12, app: "1.0.3" } } });

test("syncAppStand rechnet die Zeitspanne gegen das uebergebene jetzt, nicht gegen die Uhr", () => {
  assert.equal(syncAppStand(vor(0), JETZT)?.wann, "gerade eben");
  assert.equal(syncAppStand(vor(5), JETZT)?.wann, "vor 5 Min");
  assert.equal(syncAppStand(vor(7 * 60), JETZT)?.wann, "vor 7 Std");
  assert.equal(syncAppStand(vor(3 * 1440), JETZT)?.wann, "vor 3 Tagen");
  assert.equal(syncAppStand(vor(1440), JETZT)?.wann, "vor 1 Tag");
  assert.equal(syncAppStand(null, JETZT), null);
  assert.equal(syncAppStand({ syncApp: { letzterLauf: { at: "kaputt" } } }, JETZT), null);
  assert.equal(zeitspanne(0), "gerade eben");
});

test("syncAppLage: gruen bis 6 h, gelb bis 24 h, danach rot — und ohne Lauf 'leer'", () => {
  assert.equal(syncAppLage(syncAppStand(vor(5), JETZT)).ton, "gut");
  assert.equal(syncAppLage(syncAppStand(vor(6 * 60), JETZT)).ton, "gut");
  assert.equal(syncAppLage(syncAppStand(vor(6 * 60 + 1), JETZT)).ton, "warn");
  assert.equal(syncAppLage(syncAppStand(vor(24 * 60), JETZT)).ton, "warn");
  const rot = syncAppLage(syncAppStand(vor(24 * 60 + 1), JETZT));
  assert.equal(rot.ton, "schlecht");
  assert.match(rot.kurz, /^seit .* nichts$/);
  assert.match(rot.satz, /App-Switcher/);
  const leer = syncAppLage(null);
  assert.equal(leer.ton, "leer");
  assert.match(leer.satz, /installiert und gekoppelt/);
  // Die Kurzform nennt die Werte nicht — die gehoeren in die Karte.
  assert.ok(!syncAppLage(syncAppStand(vor(5), JETZT)).kurz.includes("Werte"));
});

test("verbundene Quellen sind Aufklapper, die Rueckmeldung eines Sprungs (fokus) oeffnet sie", () => {
  const s = lies("app/verbindungen/page.tsx");
  const zeile = s.slice(s.indexOf("const verbundeneZeile ="), s.indexOf("const offeneZeile ="));
  assert.match(zeile, /<details open=\{fokus === p\.id \|\| undefined\} className="group">/);
  assert.match(zeile, /<summary/);
  // Der Kurzstand folgt derselben Rangfolge wie die Schlagzeile: Pause vor Stille vor Fehler vor Lieferung.
  const reihenfolge = ["pausiert bis", "Tagen nichts", "letzter Abruf fehlgeschlagen", "Daten ${lief.wann}", "noch nie Daten geliefert"];
  let pos = -1;
  for (const t of reihenfolge) {
    const i = zeile.indexOf(t);
    assert.ok(i > pos, `Kurzstand "${t}" fehlt oder steht an der falschen Stelle`);
    pos = i;
  }
  // Der ehrliche Satz fuer eine Verbindung ohne jeden Abruf bleibt (oauthRueckweg.test haelt ihn ebenfalls).
  assert.ok(s.includes("die ersten Daten kommen mit dem nächsten Abruf"));
});

test("nicht freigeschaltete und geplante Anbieter stehen in EINEM zugeklappten Block, nicht als Zeilen", () => {
  const s = lies("app/verbindungen/page.tsx");
  // Die Zusage ist die TRENNUNG nach envReady, nicht ihre Schreibweise. Bis
  // zum 11.09.2026 stand hier die woertliche Zeile mit `byProvider.has` —
  // seit "oben steht nur, was wirklich verbunden ist" heisst die Pruefung
  // `istAktiv` (lib/verbindungsLage.ts), und der Test fiel um, obwohl die
  // Zusage unveraendert galt.
  assert.match(s, /const offene = sichtbareProvider\.filter\(\(p\) => !istAktiv\(p\) && p\.envReady\)/);
  assert.match(s, /const gesperrte = sichtbareProvider\.filter\(\(p\) => !istAktiv\(p\) && !p\.envReady\)/);
  assert.match(s, /Noch nicht verfügbar · \{gesperrte\.length \+ PLANNED_PROVIDERS\.length\}/);
  // Der Block ist ein details OHNE open — zugeklappt ist die Vorgabe.
  const block = s.slice(s.indexOf("NOCH NICHT VERFUEGBAR"), s.indexOf("Betriebsdiagnose"));
  assert.match(block, /<details className="group border-t border-hairline pt-4">/);
  // Betreiber-Notizen (Umgebungsvariablen, Portale) sieht nur der Admin.
  assert.match(block, /istAdmin \? \(/);
});

test("Apple Health: nur die Sync-App — Kurzbefehl und Export-App sind samt Libs weg", () => {
  const karte = lies("components/AppleHealthConnect.tsx");
  for (const alt of ["Kurzbefehl hinzufügen", "Health Auto Export", "Export-App", "Adresse anzeigen", "APPLE_HEALTH_SHORTCUT_URL"]) {
    assert.ok(!karte.includes(alt), `Apple-Karte enthaelt wieder: ${alt}`);
  }
  assert.ok(karte.includes("result.pairLink") && karte.includes("result.qrSvg") && karte.includes("result.testflightUrl"));
  for (const weg of ["lib/appleShortcutLink.ts", "lib/healthAutoExportLink.ts"]) {
    assert.ok(!existsSync(new URL(`../${weg}`, import.meta.url)), `${weg} ist wieder da`);
  }
  // Niemand im Code liest die Variable mehr, und die Umgebungs-Pruefliste kennt sie nicht mehr.
  for (const p of ["lib/actions.ts", "lib/umgebung.ts", "app/verbindungen/page.tsx"]) {
    assert.ok(!lies(p).includes("APPLE_HEALTH_SHORTCUT_URL"), `${p} nennt APPLE_HEALTH_SHORTCUT_URL`);
  }
  // Die Seite gibt der Karte keine Ingest-Adresse mehr mit — die App kennt sie aus dem Kopplungslink.
  const seite = lies("app/verbindungen/page.tsx");
  assert.ok(!seite.includes("adresse={"), "die Seite reicht wieder eine Adresse an die Apple-Karte");
  // Die Zusage: die Karte im verbundenen Zustand bekommt den Stand der
  // Sync-App UND den alten Eingang — sonst koennte sie einen laufenden
  // Kurzbefehl nicht von "nichts angekommen" unterscheiden. Geprueft wird
  // das jetzt an den Props, nicht an der Schreibweise der Zeile: der
  // Schalter `connected` ist am 11.09.2026 einem dritten Zustand gewichen
  // ("einrichtung"), die Zusage blieb dieselbe.
  assert.match(seite, /<AppleHealthConnect[^>]*zustand="verbunden"[^>]*syncApp=\{appStand\}[^>]*alterEingang=\{alterEingang\(meta\)\}/);
});
