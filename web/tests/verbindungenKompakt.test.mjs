// /verbindungen nach dem Umbau vom 08.09.2026: eine verbundene Quelle ist EINE
// Zeile mit Kurzstand, alles Weitere hinter einem Aufklapper — und Apple
// Health kennt nur noch die eigene Sync-App. Geprueft wird der Stand-Helfer
// als reine Funktion und der Quelltext als Waechter (die Seite braucht fuer
// einen Render eine Datenbank, die Zusage hier nicht).
import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { syncAppLage, syncAppStand, zeitspanne } from "../lib/syncAppStand.ts";
import { verbundenListe } from "../lib/verbindungenKlartext.ts";

const lies = (p) => readFileSync(new URL(`../${p}`, import.meta.url), "utf8");

/** Die Eintraege der Anbieterliste auf /verbindungen: Kennung, Zeile (description) und «i» (info). */
function anbieterTexte() {
  const s = lies("app/verbindungen/page.tsx");
  const start = s.indexOf("const PROVIDERS: Provider[]");
  return s
    .slice(start, s.indexOf("\n];", start))
    .split(/\n {2}\{\n/)
    .slice(1)
    .map((e) => ({
      id: e.match(/^ {4}id: "([a-z_]+)",/m)?.[1],
      zeile: e.match(/^ {4}description:\s*\n?\s*"([^"]+)"/m)?.[1],
      info: e.match(/^ {4}info:\s*\n?\s*"([^"]+)"/m)?.[1] ?? null,
    }));
}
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

test("was sich nicht verbinden laesst, steht in EINEM zugeklappten Block, nicht als Zeilen — und nur das", () => {
  const s = lies("app/verbindungen/page.tsx");
  // Die Zusage ist die TRENNUNG, nicht ihre Schreibweise. Bis zum 11.09.2026
  // stand hier die woertliche Zeile mit `byProvider.has`, bis zum 29.10.2026
  // die Trennung nach envReady allein. Seither entscheidet der Stand
  // (lib/geraeteStand.ts, teileAnbieter) — gesetzte Schluessel reichten fuer
  // einen Knopf bei Wahoo, Google Health, Zwift und MyWhoosh, die nie bei
  // einem echten Konto geliefert hatten. Das Verhalten pruefen die Faelle in
  // tests/geraeteStand.test.mjs, hier steht nur, dass die Seite es benutzt.
  assert.match(s, /= teileAnbieter\(sichtbareProvider, \{ aktiv: istAktiv, inEinrichtung \}\)/);
  const block = s.slice(s.indexOf("BALD VERFUEGBAR"), s.indexOf("Betriebsdiagnose"));
  // Der Block bildet NUR `bald` ab (und, fuer den Betreiber, was ohne
  // Schluessel ist). Bis zum 18.10.2026 stand daneben eine Handliste
  // "geplanter" Anbieter, und alle vier Eintraege waren veraltet.
  const listen = [...block.matchAll(/\{([\w.]+)\.map\(/g)].map((m) => m[1]);
  assert.deepEqual(listen, ["bald", "ohneSchluessel"], `der Block zeigt wieder eine andere Liste: ${listen.join(", ")}`);
  assert.match(block, /Bald verfügbar · \{bald\.length\}/);
  // Der Block ist ein details OHNE open — zugeklappt ist die Vorgabe.
  assert.match(block, /<details className="group border-t border-hairline pt-4">/);
  // Betreiber-Notizen (Beleg, Umgebungsvariablen, Portale) sieht nur der Admin.
  assert.match(block, /\{istAdmin && \(/);
});

test("Apple Health nennt die Apps, die darueber mitkommen — wer Cronometer nutzt, findet es", () => {
  // Die Ernaehrungs-Apps, deren Tagesbilanz der Code als solche erkennt
  // (db/schema.ts). Kommt eine dazu, gehoert sie auch in die Zeile — sonst
  // steht sie wieder nirgends. Aus dem Quelltext gelesen statt importiert:
  // der Import des Schemas kostete hier 36 s.
  const roh = lies("db/schema.ts").match(/EXTERNE_TAGESBILANZ_QUELLEN[^=]*=\s*new Set\((\[[^\]]*\])\)/)?.[1];
  assert.ok(roh, "EXTERNE_TAGESBILANZ_QUELLEN nicht gefunden — Schreibweise in db/schema.ts geaendert?");
  // Seit dem 06.12.2026 hat die Zeile hoechstens fuenf Woerter: Cronometer
  // steht darin (Fynns Beispiel „Essen aus Cronometer“), die uebrigen Apps im
  // «i» daneben. Gefunden werden muessen sie weiterhin alle.
  const apple = anbieterTexte().find((e) => e.id === "apple_health");
  assert.match(apple?.zeile ?? "", /Cronometer/);
  const beschreibung = `${apple?.zeile ?? ""} ${apple?.info ?? ""}`;
  for (const app of [...JSON.parse(roh), "Withings"]) {
    assert.ok(beschreibung.includes(app), `Apple Health nennt ${app} weder in der Zeile noch im «i»: "${beschreibung}"`);
  }
});

// Was ein Satz nicht sagen darf: was ein Geraet nicht kann oder nur halb.
const VERNEINUNG = /\b(nicht|nie|kein\w*|nur|ohne|höchstens|leider|fehlt)\b/i;

test("jedes Geraet: Name und hoechstens fuenf Woerter, wofuer — mehr nur im «i», und nie, was nicht geht", () => {
  // Fynn, 06.12.2026: „lasse den text bei den geräten weg. Nur titel und 4-5
  // worte max für was es gut ist dieses gerät zu verbinden. Umzb zwift fahrten,
  // oder essen aus cronometer … du kannst etwas mehr schreiben wenn du i
  // infopunkte dazu machst. Es soll nie stehen, was nicht geht und was
  // vielleicht nicht so gut ist.“
  const eintraege = anbieterTexte();
  assert.ok(eintraege.length >= 16, `nur ${eintraege.length} Anbieter gelesen`);
  for (const e of eintraege) {
    assert.ok(e.id && e.zeile, `ein Eintrag ohne Kennung oder Zeile: ${JSON.stringify(e)}`);
    const woerter = e.zeile.split(/\s+/).filter(Boolean).length;
    assert.ok(woerter <= 5, `${e.id}: ${woerter} Wörter („${e.zeile}“) — mehr gehört ins «i»`);
    for (const t of [e.zeile, e.info].filter(Boolean)) assert.doesNotMatch(t, VERNEINUNG, `${e.id} sagt, was nicht geht: „${t}“`);
  }
  assert.ok(eintraege.filter((e) => e.info).length >= 5, "die «i»-Texte werden nicht mehr gelesen");

  const s = lies("app/verbindungen/page.tsx");
  // Das «i» steht neben dem Namen (components/Erklaerung.tsx, derselbe Baustein wie ueberall).
  const offen = s.slice(s.indexOf("const offeneZeile ="), s.indexOf("const aktion ="));
  assert.match(offen, /\{p\.info && <Erklaerung zu=\{p\.name\} titel=\{p\.name\} text=\{p\.info\} \/>\}/);
  // Eine verbundene Zeile traegt weder die Beschreibung noch Eigenheiten
  // (was ein Geraet nicht liefert) — dort steht, was man tun kann.
  const verbunden = s.slice(s.indexOf("const verbundeneZeile ="), s.indexOf("const nurDatenZeile ="));
  assert.doesNotMatch(verbunden, /p\.description|p\.info/, "die verbundene Zeile zeigt wieder die Beschreibung");
  assert.doesNotMatch(s, /Body Battery gibt es nicht|liefert nur, was nach dem Verbinden|höchstens 90 Tage/, "eine Eigenheit steht wieder auf der Seite");
});

test("Google: die Offenlegung steht im Weg zu Google — nicht in der Liste und nicht hinter dem «i»", () => {
  // Googles Verifizierung verlangt sie IN der App, gut sichtbar und VOR dem
  // Verbinden. Seit dem 06.12.2026 klappt «Anmelden ›» sie auf, und erst
  // darunter steht der Knopf zu Google: wer verbindet, hat sie gesehen.
  const s = lies("app/verbindungen/page.tsx");
  const start = s.indexOf("const OFFENLEGUNG");
  assert.ok(start > 0, "die Tabelle der Offenlegungen fehlt");
  const tabelle = s.slice(start, s.indexOf("\n};", start));
  for (const [id, dienst] of [["google_health", "Google Health"], ["google_calendar", "Google Kalender"]]) {
    const satz = tabelle.match(new RegExp(`${id}: \`([^\`]+)\``))?.[1] ?? "";
    assert.match(satz, new RegExp(`^Sniixx liest über ${dienst} .+, um `), `${id}: nicht im Format „Sniixx liest … um …“`);
    assert.match(satz, /\$\{KI_HINWEIS\}/, `${id}: der Satz zum Sprachmodell fehlt`);
    assert.match(satz, /Beim Trennen werden diese Daten gelöscht\./, `${id}: das Löschen beim Trennen fehlt`);
  }
  const zeile = s.slice(s.indexOf("const offeneZeile ="), s.indexOf("/* Garmin, zweiter Schritt"));
  assert.match(zeile, /const offenlegung = p\.id === "strava" && stravaVoll \? undefined : OFFENLEGUNG\[p\.id\];/);
  assert.match(zeile, /\|\| offenlegung != null;/, "Google hat keinen Aufklapper mehr");
  // Im Aufklapper zuerst die Offenlegung, dann der Knopf.
  const schritt = zeile.slice(zeile.indexOf("{offenlegung ? ("), zeile.indexOf(') : p.kind === "api-key" ? ('));
  const satzStelle = schritt.indexOf("{offenlegung}");
  assert.ok(satzStelle > 0 && satzStelle < schritt.indexOf("href={anmelden(p.authorizeHref)}"), "der Knopf zu Google steht nicht hinter der Offenlegung");
  // Der direkte Knopf (aktion) steht nur in Zeilen OHNE Aufklapper.
  assert.match(zeile, /\) : \(\s*<div className="[^"]*">\s*\{kopfZeile\}\s*\{aktion\}/);
  assert.equal(zeile.split("{aktion}").length - 1, 1);
});

test("Garmin: verbunden wird auf Garmins eigener Seite, ein Passwort fragt hier niemand mehr ab", () => {
  const s = lies("app/verbindungen/page.tsx");
  const eintrag = s.slice(s.indexOf('id: "garmin",'), s.indexOf('id: "whoop",'));
  assert.match(eintrag, /kind: "oauth",[\s\S]*authorizeHref: GARMIN_ANMELDEN,/);
  // Die Formulare mit Passwort sind Zwift, MyWhoosh und der Kalender-Schluessel, nie Garmin.
  assert.match(s, /<form action=\{p\.id === "zwift" \? connectZwiftAction : connectMyWhooshAction\}/);
  for (const datei of ["app/verbindungen/page.tsx", "lib/actions.ts"]) assert.doesNotMatch(lies(datei), /garminPassword|connectGarminAction|garminMfa|Benutzername und Passwort/i, datei);
});

test("Garmin: eine Verbindung aus der Zeit des Passworts sagt, dass sie nicht mehr gilt, und wie es weitergeht", () => {
  const s = lies("app/verbindungen/page.tsx");
  // Dieselbe Frage fuer den Kurzstand, die Schlagzeile und den Knopf.
  assert.match(s, /import \{ garminNeuVerbinden, [^}]*\} from "@\/lib\/garminWeg";/);
  assert.match(s, /neuVerbinden: garminNeuVerbinden\(byProvider\.get\(p\.id\)\),/);
  assert.match(s, /\} else if \(garminNeuVerbinden\(connection\)\) \{\s*stand = \{ ton: "warn", text: "neu verbinden" \};/);
  const block = s.slice(s.indexOf('{p.id === "garmin" && garminNeuVerbinden(connection) && ('), s.indexOf('{p.id === "garmin" && !garminNeuVerbinden(connection) && fehlendeRechte'));
  assert.match(block, /href=\{anmelden\(GARMIN_ANMELDEN\)\}[\s\S]*Neu mit Garmin verbinden/);
  assert.match(block, /Nicht vorher trennen: so bleiben deine bisherigen Daten\./);
  assert.match(block, /GARMIN_OFFENLEGUNG/, "es kommt mehr an als frueher: das steht vor dem Knopf");
});

test("Strava (10.12.2026): vor dem Knopf steht, was Stravas Policy 2.1 verlangt — und der Knopf steht nur dort", () => {
  // Strava lehnte am 10.12.2026 den Antrag auf mehr Plaetze ab. Policy 2.1/7.2:
  // vor dem Zugriff erfaehrt der Athlet, welche Daten, wie sie kommen, wie er
  // widerruft, wie er loeschen laesst, und dass das Loeschen bestaetigt wird.
  const s = lies("app/verbindungen/page.tsx");
  const start = s.indexOf("const OFFENLEGUNG");
  const tabelle = s.slice(start, s.indexOf("\n};", start));
  // Seit dem 23.12.2026 ohne KI_HINWEIS: Strava-Daten gehen an kein Sprachmodell (lib/stravaGrenze.ts).
  const satz = tabelle.match(/strava: "([^"]+)"/)?.[1] ?? "";
  assert.match(satz, /^Sniixx holt über Strava deine Aktivitäten, auch private, und braucht sie für genau zwei Dinge: /);
  const pflicht = [
    [/deine Aktivitäten, auch private/, "welche Daten"],
    [/meldet Strava von selbst/, "wie sie kommen"],
    [/Du siehst deine Einheiten der letzten sieben Tage in der Analyse/, "erster Zweck"],
    [/steht eine Zeile in der Beschreibung deiner Aktivität, jederzeit abschaltbar/, "zweiter Zweck"],
    [/Sonst sieht sie niemand\. Auch der Coach und seine KI bekommen sie nie, ebenso wenig KI-Apps oder andere Dienste\./, "wer sie nicht bekommt (Policy 2.3, 5.3)"],
    [/nach sieben Tagen löscht Sniixx sie wieder/, "wie lange (Policy 6.2)"],
    [/Widerrufen kannst du hier mit «Trennen» oder bei Strava/, "wie er widerruft"],
    [/Dann werden alle Strava-Daten gelöscht, und Sniixx bestätigt es dir\./, "Loeschen und Bestaetigung"],
    [/Was du bei Strava löschst, verschwindet auch hier\./, "Loeschungen bei Strava (Policy 6.3)"],
  ];
  for (const [muster, was] of pflicht) assert.match(satz, muster, `Strava-Offenlegung ohne: ${was}`);

  // Stravas Knopf genau einmal, im Aufklapper hinter der Offenlegung.
  const zeile = s.slice(s.indexOf("const offeneZeile ="), s.indexOf("/* Garmin, zweiter Schritt"));
  assert.equal(s.split("src={STRAVA_GRAFIK.verbinden.src}").length - 1, 1, "Stravas Knopf steht mehr als einmal auf der Seite");
  const schritt = zeile.slice(zeile.indexOf("{offenlegung ? ("), zeile.indexOf(') : p.kind === "api-key" ? ('));
  const text = schritt.indexOf("{offenlegung}");
  assert.ok(text >= 0 && schritt.indexOf("src={STRAVA_GRAFIK.verbinden.src}") > text, "der Strava-Knopf steht nicht hinter der Offenlegung");
  // Ist Strava voll, kein Aufklapper — dann steht der Ausweg in der Zeile.
  assert.match(zeile, /p\.id === "strava" && stravaVoll \? \(\s*\/\/[^\n]*\n\s*<p [^>]*>\{STRAVA_VOLL_TEXT\}<\/p>/);
});

test("«Verbunden» ist zugleich die Reihenfolge der Quellen: sortiert, sichtbare Nachbarn, Intervals und Kalender darunter", () => {
  // Fynn, 06.12.2026: „fasse zusammen: verbunden und welche quelle zuerst“ —
  // bis dahin standen dieselben Geraete zweimal untereinander.
  const reihenfolge = ["Garmin", "Strava", "Polar", "Suunto", "Apple Health", "Google Health"];
  const verbunden = [
    { anbieter: "strava", quelle: "Strava" },
    { anbieter: "garmin", quelle: "Garmin" },
    { anbieter: "intervals", quelle: null },
    { anbieter: "apple_health", quelle: "Apple Health" },
    { anbieter: "google_calendar", quelle: null },
  ];
  const z = verbundenListe(reihenfolge, verbunden, new Set(["Garmin", "Strava"]));
  assert.deepEqual(z.map((x) => x.anbieter), ["garmin", "strava", "apple_health", "intervals", "google_calendar"]);
  // Polar und Suunto (weder verbunden noch Daten) sind keine Nachbarn: dorthin sähe ein Schritt wirkungslos aus.
  assert.deepEqual(z.map((x) => [x.oben, x.unten]), [[null, "Strava"], ["Garmin", "Apple Health"], ["Strava", null], [null, null], [null, null]]);
  assert.deepEqual(z.map((x) => x.pfeile), [true, true, true, false, false]);

  // Eine Quelle ohne Verbindung, deren Daten noch zaehlen, bleibt verschiebbar.
  const alt = verbundenListe(reihenfolge, [{ anbieter: "strava", quelle: "Strava" }], new Set(["Garmin", "Strava"]));
  assert.deepEqual(alt.map((x) => [x.anbieter, x.quelle, x.pfeile]), [[null, "Garmin", true], ["strava", "Strava", true]]);
  // Mit einer einzigen Quelle gibt es nichts abzuwaegen: keine Pfeile.
  const eine = verbundenListe(reihenfolge, [{ anbieter: "garmin", quelle: "Garmin" }, { anbieter: "intervals", quelle: null }], new Set(["Garmin"]));
  assert.deepEqual(eine.map((x) => [x.anbieter, x.pfeile]), [["garmin", false], ["intervals", false]]);

  // Die Seite zeichnet die Liste daraus; den Abschnitt «Welche Quelle gilt» gibt es nicht mehr.
  const s = lies("app/verbindungen/page.tsx");
  assert.match(s, /const verbundenZeilen = verbundenListe\(\s*profile\.sourcePriority,/);
  assert.match(s, /<QuellenPfeile quelle=\{z\.quelle\} name=\{p\?\.name \?\? z\.quelle\} oben=\{z\.oben\} unten=\{z\.unten\} \/>/);
  assert.doesNotMatch(s, /SourcePriorityPanel|titel="Welche Quelle gilt"/);
  // Die Pfeile liegen ausserhalb des Aufklappers: ein Formular darf nicht in ein <summary>.
  const zeile = s.slice(s.indexOf("const verbundeneZeile ="), s.indexOf("const nurDatenZeile ="));
  assert.ok(zeile.indexOf("{pfeile &&") > zeile.indexOf("</details>"), "die Pfeile stehen im Aufklapper");
  // Sie schicken den sichtbaren Nachbarn mit (verschiebeQuelle in lib/sourcePriority.ts).
  const pfeile = lies("components/QuellenReihenfolge.tsx");
  assert.match(pfeile, /name="nachbar" value=\{oben \?\? ""\}/);
  assert.match(pfeile, /name="nachbar" value=\{unten \?\? ""\}/);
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
