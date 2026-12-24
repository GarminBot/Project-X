// Waechter: welche Geraete sich verbinden lassen, steht an EINER Stelle.
//
// Bis zum 29.10.2026 sagte jede Stelle ihren eigenen Stand. Die Website
// schrieb „im Einsatz (Beta)“, „vorbereitet“ und „beantragt“, die Startseite
// der App „gebaut, aber noch nicht in Betrieb“. Und der Coach schickte
// Athleten fuer WHOOP auf /verbindungen, wo es keinen Knopf gab. Fynn: „es
// steht teilweise, dass es möglich ist zu verbinden, aber noch niemand das
// benutzt oder dass apple health beta ist... das ist falsch so“.
//
// Seither gilt lib/geraeteStand.ts: verfuegbar oder bald. Seit dem 03.11.2026
// heisst verfuegbar „laesst sich heute verbinden“ (Fynn: „bei bald verfügbar
// sollen nur geräte hin, die wirklich noch gar nicht verbunden werden
// können“) — vorher „ein echtes Konto hat geliefert“, und Wahoo, Google
// Health, Zwift und MyWhoosh standen unter Bald. Dieser Test haelt App, Coach,
// Marketing und die Startseite der App an der Liste; site/tests/geraete.test.mjs
// die Website.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";

const lies = (p) => readFileSync(new URL(`../${p}`, import.meta.url), "utf8");

const { GERAETE, baldAlsVerbindbar, baldOhneBald, geraetZu, istVerfuegbar, namenMitStand, suchworte, teileAnbieter } = await import("../lib/geraeteStand.ts");
const { aufzaehlung } = await import("../lib/verbindungenKlartext.ts");
const { pruefeText } = await import("../lib/marketing/pruefung.ts");
const { baldFuerKarte } = await import("../lib/verbindungsStatus.ts");

// Alle top-level awaits stehen VOR dem ersten test() (siehe tests/morgenVonHand).

/** Was ein Athlet nicht als Stand lesen soll — dieselbe Liste wie site/tests/geraete.test.mjs. */
const STANDWOERTER = [
  /(?<![a-zäöü])beta(?![a-zäöü])/i,
  /vorbereitet/i,
  /beantragt/i,
  /in betrieb/i,
  /bei niemandem/i,
  /noch niemand/i,
  /bei keinem/i,
  /gebaut, aber/i,
  /nicht freigeschaltet/i,
  /im einsatz/i,
];
const standWorte = (text) => STANDWOERTER.filter((w) => w.test(text)).map((w) => w.source);

test("jeder Anbieter hat genau einen Stand — ein neuer erscheint erst mit Eintrag", () => {
  // Aus dem Quelltext statt importiert: lib/repo.ts zieht die Datenbank
  // (derselbe Weg wie tests/anbieterListen.test.mjs).
  const repo = lies("lib/repo.ts");
  const union = [...repo.slice(repo.indexOf("export type ConnectionProvider ="), repo.indexOf(";\n", repo.indexOf("export type ConnectionProvider ="))).matchAll(/\|\s*"([a-z_]+)"/g)].map((m) => m[1]);
  const kalender = [...repo.slice(repo.indexOf("export const CALENDAR_PROVIDERS"), repo.indexOf("] as const", repo.indexOf("export const CALENDAR_PROVIDERS"))).matchAll(/"([a-z_]+)"/g)].map((m) => m[1]);
  assert.ok(union.length >= 15, `ConnectionProvider: nur ${union.length} gelesen`);
  assert.ok(kalender.length >= 4, `CALENDAR_PROVIDERS: nur ${kalender.length} gelesen`);
  const bekannt = new Set([...union, ...kalender]);
  for (const p of bekannt) {
    const treffer = GERAETE.filter((g) => g.anbieter.includes(p));
    assert.equal(treffer.length, 1, `${p}: ${treffer.length} Eintraege in lib/geraeteStand.ts (genau einer verlangt)`);
  }
  for (const g of GERAETE) for (const p of g.anbieter) assert.ok(bekannt.has(p), `${g.name}: unbekannte Kennung „${p}“`);
  // Unbekannt heisst nicht verfuegbar.
  assert.equal(istVerfuegbar("gibt_es_nicht"), false);
});

test("jeder Eintrag traegt einen Beleg mit Datum, jeder Name steht einmal", () => {
  const namen = GERAETE.map((g) => g.name);
  assert.equal(new Set(namen).size, namen.length, "ein Name steht doppelt");
  for (const g of GERAETE) {
    assert.ok(g.stand === "verfuegbar" || g.stand === "bald", `${g.name}: Stand „${g.stand}“`);
    assert.match(g.beleg, /\d{2}\.\d{2}\.\d{4}/, `${g.name}: der Beleg nennt kein Datum`);
  }
});

test("bald heisst: es fehlt etwas, das nur Betreiber oder Anbieter beheben — und das steht da", () => {
  // An Feldern, nicht am Wortlaut des Belegs: eine Pruefung auf Woerter im
  // Beleg („noch nie|nie mit“) blieb am 29.10.2026 gruen, als ein Eintrag
  // falsch stand (Pruefer).
  for (const g of GERAETE) {
    if (g.geliefert !== null) assert.match(g.geliefert, /^\d{2}\.\d{2}\.\d{4}$/, `${g.name}: geliefert „${g.geliefert}“ ist kein Datum`);
    if (g.stand === "bald") {
      assert.ok((g.fehlt ?? "").trim().length >= 10, `${g.name} steht unter bald, ohne zu sagen, was fehlt`);
    } else {
      assert.equal(g.fehlt, undefined, `${g.name} ist verfuegbar, und trotzdem fehlt etwas — dann gehoert es unter bald`);
    }
    // Die benannte Ausnahme der alten Regel (Intervals.icu) gibt es seit dem
    // 03.11.2026 nicht mehr: was sich verbinden laesst, ist verfuegbar.
    assert.equal(g.ausnahme, undefined, `${g.name}: „ausnahme“ gibt es nicht mehr`);
  }
});

test("was keine Schluessel des Betreibers braucht, laesst sich verbinden — und steht nie unter bald", () => {
  // Fynn, 03.11.2026: „bei bald verfügbar sollen nur geräte hin, die wirklich
  // noch gar nicht verbunden werden können“. Zwift und MyWhoosh brauchen nur
  // die Anmeldung des Athleten (envReady: true auf /verbindungen) und standen
  // bis dahin trotzdem unter Bald. Fuer Anbieter mit Schluesseln entscheidet,
  // ob sie in der Produktion gesetzt sind — das steht im Beleg, lesen kann
  // es kein Test.
  const s = lies("app/verbindungen/page.tsx");
  const block = s.slice(s.indexOf("const PROVIDERS: Provider[]"), s.indexOf("\n];", s.indexOf("const PROVIDERS: Provider[]")));
  // Garmin fragt lib/garmin.ts, ob seine Schluessel gesetzt sind.
  const zeilen = [...block.matchAll(/^ {4}id: "([a-z_]+)",[\s\S]*?^ {4}envReady: (true|Boolean|garminOffiziellBereit)\b/gm)];
  assert.equal(zeilen.length, [...block.matchAll(/^ {4}id: "/gm)].length, "ein Anbieter mit einer unbekannten envReady-Form");
  assert.ok(zeilen.length >= 14, `nur ${zeilen.length} Anbieter mit envReady gelesen`);
  const ohneSchluessel = zeilen.filter((m) => m[2] === "true").map((m) => m[1]);
  assert.ok(ohneSchluessel.length >= 4, `nur ${ohneSchluessel.length} Anbieter ohne Schluessel gelesen: ${ohneSchluessel.join(", ")}`);
  const falsch = ohneSchluessel.filter((id) => !istVerfuegbar(id));
  assert.deepEqual(falsch, [], `braucht keine Schluessel, steht aber nicht unter verfuegbar: ${falsch.join(", ")}`);
});

test("die Liste mit den Belegen landet nie im Browser", () => {
  // Die Karte im Chat ist eine Client-Komponente. Importierte sie
  // lib/geraeteStand.ts, stuenden alle Belege („keine Schlüssel in Vercel“,
  // „noch nie mit einem echten Konto“) im JavaScript jedes Athleten (Pruefer,
  // 29.10.2026). Den Stand rechnet lib/verbindungsStatus.ts auf dem Server.
  const dateien = [];
  const sammle = (rel) => {
    for (const e of readdirSync(new URL(`../${rel}`, import.meta.url), { withFileTypes: true })) {
      if (e.isDirectory()) sammle(`${rel}/${e.name}`);
      else if (/\.(ts|tsx)$/.test(e.name)) dateien.push(`${rel}/${e.name}`);
    }
  };
  for (const ordner of ["app", "components", "lib"]) sammle(ordner);
  const client = dateien.filter((d) => /^\s*["']use client["']/.test(lies(d)));
  assert.ok(client.length >= 10, `nur ${client.length} Client-Komponenten gefunden`);
  const treffer = client.filter((d) => /from\s+["'](@\/lib\/|\.\.?\/(\.\.\/)*lib\/|\.\/)geraeteStand["']/.test(lies(d)));
  assert.deepEqual(treffer, [], `Client-Komponenten importieren lib/geraeteStand.ts: ${treffer.join(", ")}`);
  assert.ok(client.includes("components/ChatVerbindungen.tsx"), "die Karte im Chat ist keine Client-Komponente mehr — dann diesen Test anpassen");
});

test("kein „Beta“ in Texten der App — Apple Health laeuft ueber TestFlight, ist aber kein Beta", () => {
  // Fynn, 29.10.2026: „dass apple health beta ist... das ist falsch so“. Bis
  // dahin hiess die Frist der Sync-App „Beta-Build“, auf /verbindungen und in
  // den Ausfall-Nachrichten (lib/syncAppStand.ts, lib/quellenAusfall.ts).
  const treffer = [];
  const sammle = (rel) => {
    for (const e of readdirSync(new URL(`../${rel}`, import.meta.url), { withFileTypes: true })) {
      if (e.isDirectory()) sammle(`${rel}/${e.name}`);
      else if (/\.(ts|tsx)$/.test(e.name)) {
        lies(`${rel}/${e.name}`).split(/\r?\n/).forEach((z, i) => {
          const code = z.trim();
          if (/^(\/\/|\*|\/\*|\{\/\*)/.test(code)) return;
          if (/(?<![A-Za-zäöü])Beta(?![a-zäöü])/.test(code)) treffer.push(`${rel}/${e.name}:${i + 1}`);
        });
      }
    }
  };
  for (const ordner of ["app", "components", "lib"]) sammle(ordner);
  for (const datei of ["content/landing.md"]) if (/(?<![A-Za-zäöü])Beta(?![a-zäöü])/.test(lies(datei))) treffer.push(datei);
  assert.deepEqual(treffer, [], `„Beta“ steht wieder in einem Text der App: ${treffer.join(", ")}`);
});

test("die Website liest die Liste so, wie sie hier steht", () => {
  // site/lib/zahlen.ts liest per Regex aus dem Quelltext. Aendert jemand die
  // Form der Eintraege, faellt das sonst erst in den Tests der Website auf —
  // und die laufen nicht mit `npm test` in web/.
  const zahlen = lies("../site/lib/zahlen.ts");
  const block = /konstante\("lib\/geraeteStand\.ts", (\/.*\/)\);/.exec(zahlen)?.[1];
  const eintrag = /geraeteBlock\.matchAll\((\/.*\/g)\)/.exec(zahlen)?.[1];
  assert.ok(block && eintrag, "site/lib/zahlen.ts liest geraeteStand.ts nicht mehr (oder anders)");
  const alsRegex = (s) => {
    const m = /^\/(.*)\/([a-z]*)$/.exec(s);
    return new RegExp(m[1], m[2]);
  };
  const quelle = lies("lib/geraeteStand.ts");
  const inhalt = alsRegex(block).exec(quelle)?.[1];
  assert.ok(inhalt, "der Block GERAETE ist mit dem Muster der Website nicht zu finden");
  const gelesen = [...inhalt.matchAll(alsRegex(eintrag))].map((m) => ({ name: m[1], stand: m[2] }));
  assert.deepEqual(gelesen, GERAETE.map((g) => ({ name: g.name, stand: g.stand })));
});

test("teileAnbieter: einen Knopf bekommt, was verfuegbar ist — Schluessel allein machen ein Bald-Geraet nicht verbindbar", () => {
  const p = (id, envReady) => ({ id, envReady });
  const strava = p("strava", true);
  const stravaOhne = p("strava", false);
  const whoop = p("whoop", true); // hier Schluessel gesetzt, aber unter bald: kein Knopf fuer Athleten
  const oura = p("oura", false);
  const garmin = p("garmin", true);
  const neu = p("ganz_neu", true);
  const leer = { aktiv: () => false, inEinrichtung: () => false };

  const t = teileAnbieter([strava, whoop, oura, garmin, neu], leer);
  assert.deepEqual(t.offene.map((x) => x.id), ["strava", "garmin"]);
  assert.deepEqual(t.bald.map((x) => x.id), ["whoop", "oura", "ganz_neu"]);
  assert.deepEqual(t.ohneSchluessel, []);

  // Seit dem 03.11.2026: was sich verbinden laesst, bekommt seinen Knopf,
  // auch ohne dass schon ein echtes Konto geliefert hat.
  const neuOben = teileAnbieter(["wahoo", "google_health", "zwift", "mywhoosh"].map((id) => p(id, true)), leer);
  assert.deepEqual(neuOben.offene.map((x) => x.id), ["wahoo", "google_health", "zwift", "mywhoosh"]);
  assert.deepEqual(neuOben.bald, []);

  // Verfuegbar, aber ohne Schluessel: weder Knopf noch „bald“ — ein Fehler,
  // den nur der Betreiber sieht.
  const ohne = teileAnbieter([stravaOhne], leer);
  assert.deepEqual([ohne.offene.length, ohne.bald.length, ohne.ohneSchluessel.length], [0, 0, 1]);

  // Eine angefangene Einrichtung bleibt verbindbar, damit sie sich
  // abschliessen oder trennen laesst — auch unter Bald.
  const mitte = teileAnbieter([whoop], { aktiv: () => false, inEinrichtung: (x) => x.id === "whoop" });
  assert.deepEqual(mitte.offene.map((x) => x.id), ["whoop"]);
  assert.deepEqual(mitte.bald, []);

  // Was verbunden ist, steht in keiner der drei Listen.
  const aktiv = teileAnbieter([strava, whoop], { aktiv: () => true, inEinrichtung: () => false });
  assert.deepEqual([aktiv.offene.length, aktiv.bald.length, aktiv.ohneSchluessel.length], [0, 0, 0]);
});

test("/verbindungen teilt ueber teileAnbieter, und unter „Bald“ sieht nur der Betreiber Knopf und Notiz", () => {
  const s = lies("app/verbindungen/page.tsx");
  assert.match(s, /const \{ offene, bald, ohneSchluessel \} = teileAnbieter\(sichtbareProvider, \{ aktiv: istAktiv, inEinrichtung \}\);/);
  // Keine zweite Aufteilung daneben (bis zum 29.10.: `p.envReady` allein).
  assert.doesNotMatch(s, /sichtbareProvider\.filter\(\(p\) => !istAktiv\(p\) && p\.envReady\)/);
  const block = s.slice(s.indexOf("BALD VERFUEGBAR"), s.indexOf("Betriebsdiagnose"));
  assert.ok(block.length > 200, "der Block „Bald verfügbar“ fehlt");
  const listen = [...block.matchAll(/\{([\w.]+)\.map\(/g)].map((m) => m[1]);
  assert.deepEqual(listen, ["bald", "ohneSchluessel"], `der Block zeigt eine andere Liste: ${listen.join(", ")}`);
  assert.match(block, /Bald verfügbar · \{bald\.length\}/);
  assert.match(block, /<details className="group border-t border-hairline pt-4">/, "zugeklappt ist die Vorgabe");
  // Der Weg zum Testen und die Betreiber-Notizen nur fuer den Admin.
  assert.match(block, /\{istAdmin && p\.envReady && <ul className="mt-1">\{offeneZeile\(p\)\}<\/ul>\}/);
  assert.match(block, /\{istAdmin && \(\s*<p[^>]*>\s*Betreiber:/);
  assert.match(block, /\{istAdmin && ohneSchluessel\.length > 0 && \(/);
  // Der Athlet liest „bald“ — keinen Zwischenstand.
  assert.doesNotMatch(s, /Noch nicht freigeschaltet|Noch nicht verfügbar ·/);
});

test("/verbindungen: die Betreiber-Teile sieht nur der Betreiber, kein weiteres Admin-Konto", () => {
  // Fynn, 03.11.2026: „diese bemerkungen in gelb sollen nur in meinem konto
  // erscheinen sonst in keinem“ — am selben Tag, an dem Erich als Mitgruender
  // den Admin-Bereich bekam. "Admin-Bereich" (hatAdminZugang, lib/rollen.ts)
  // ist hier die falsche Frage; gefragt ist die Rolle des Betreibers.
  const s = lies("app/verbindungen/page.tsx");
  assert.match(
    s,
    /const istAdmin = (?:profile\.role === "admin"|istBetreiber\(profile\.role\));/,
    "die Betreiber-Teile haengen nicht mehr an der Rolle des Betreibers",
  );
  assert.doesNotMatch(s, /hatAdminZugang/, "/verbindungen fragt nach dem Admin-Bereich statt nach dem Betreiber");
  // Jeder Betreiber-Teil der Seite haengt an istAdmin: die gelben Zeilen und
  // der Testweg unter Bald (oben), dazu Strava-Push, Schluessel und Takt.
  assert.match(s, /\{istAdmin && \(\s*<p[^>]*text-amber-700[^>]*>\s*Betreiber:/);
  assert.match(s, /\{p\.id === "strava" && istAdmin && <StravaPushSetup \/>\}/);
  assert.match(s, /\{istAdmin && ohneSchluessel\.length > 0 && \(/);
  assert.match(s, /\{hasSyncableConnection && istAdmin && \(/);
});

test("/verbindungen: die Beschreibung eines verfuegbaren Anbieters nennt kein Bald-Geraet", () => {
  // Bis zum 29.10.2026 stand bei Intervals.icu „Geplante Trainings auf Garmin,
  // Wahoo, COROS, Suunto und Zwift“ — vier Bald-Geraete, die jeder Athlet wie
  // verbindbar las (Pruefer). Die Beschreibung eines Bald-Anbieters selbst
  // steht unter „Bald verfügbar“ und darf seinen Namen tragen.
  // Seit dem 06.12.2026 hat jeder Eintrag eine Zeile (description) und oft
  // ein «i» (info) — beides liest der Athlet, also gilt die Regel fuer beides.
  const s = lies("app/verbindungen/page.tsx");
  const block = s.slice(s.indexOf("const PROVIDERS: Provider[]"), s.indexOf("\n];", s.indexOf("const PROVIDERS: Provider[]")));
  const eintraege = block
    .split(/\n {2}\{\n/)
    .slice(1)
    .map((e) => ({
      id: e.match(/^ {4}id: "([a-z_]+)",/m)?.[1],
      texte: ["description", "info"].map((f) => e.match(new RegExp(`^ {4}${f}:\\s*\\n?\\s*"([^"]+)"`, "m"))?.[1]).filter(Boolean),
    }));
  assert.ok(eintraege.length >= 14 && eintraege.every((e) => e.id && e.texte.length >= 1), `nur ${eintraege.length} Eintraege mit Beschreibung gelesen`);
  assert.ok(eintraege.filter((e) => e.texte.length === 2).length >= 5, "die «i»-Texte (info) werden nicht mehr gelesen");
  const treffer = eintraege
    .filter((e) => istVerfuegbar(e.id))
    .flatMap((e) => e.texte.filter((t) => baldOhneBald(t).length > 0).map((t) => `${e.id}: ${t}`));
  assert.deepEqual(treffer, []);
});

test("die Verbindungskarte im Chat bietet nur Verfuegbares an und nennt den Rest als „Bald“", () => {
  const s = lies("components/ChatVerbindungen.tsx");
  // Der Stand kommt vom Server (st(id).verfuegbar), wie auf /verbindungen nur
  // mit Schluesseln — „nicht eingerichtet“ sieht ein Athlet nicht mehr.
  assert.match(s, /const angeboten = \(id: string\) => \(st\(id\)\.verfuegbar === true && st\(id\)\.konfiguriert\) \|\| st\(id\)\.verbunden;/);
  assert.match(s, /\{OAUTH\.filter\(\(p\) => angeboten\(p\.id\)\)\.map\(/);
  assert.match(s, /\{MIT_UMWEG\.filter\(\(p\) => angeboten\(p\.id\)\)\.map\(/);
  assert.match(s, /Bald: \{aufzaehlung\(bald\)\}\./);
  // Den Stand setzt lib/verbindungsStatus.ts fuer JEDEN Eintrag aus der Liste.
  const v = lies("lib/verbindungsStatus.ts");
  assert.match(v, /\[id, \{ \.\.\.s, verfuegbar: istVerfuegbar\(id\) \}\]/);
  assert.match(v, /return mitStand\(\{/);
  // Beide Orte der Karte reichen die Bald-Zeile vom Server durch.
  assert.match(lies("app/einrichten/page.tsx"), /bald=\{baldFuerKarte\(status\)\}/);
  assert.match(lies("app/coach/page.tsx"), /baldGeraete=\{baldFuerKarte\(status\)\}/);
  assert.match(lies("components/CoachChat.tsx"), /bald=\{baldGeraete\}/);
  // Was die Karte kennt und unter Bald steht: genau die Bald-Eintraege der Liste.
  const ids = [...s.matchAll(/\{ id: "([a-z_]+)", name: "/g)].map((m) => m[1]);
  assert.ok(ids.length >= 12, `nur ${ids.length} Anbieter in der Karte gelesen`);
  // Seit dem 03.11.2026 stehen Wahoo, Google Health, Zwift und MyWhoosh
  // nicht mehr darunter; Health Connect, bis die Android-App verteilt ist.
  assert.deepEqual(ids.filter((id) => !istVerfuegbar(id)).sort(), ["health_connect", "oura", "suunto", "whoop"]);
});

test("baldFuerKarte: die Bald-Zeile der Karte laesst weg, was schon verbunden ist", () => {
  const status = { whoop: { verbunden: true, konfiguriert: true }, garmin: { verbunden: true, konfiguriert: true } };
  const namen = baldFuerKarte(status);
  assert.ok(!namen.includes("WHOOP"), "ein verbundenes Bald-Geraet steht zugleich als Zeile und unter Bald");
  assert.deepEqual(namen, namenMitStand("bald").filter((n) => n !== "WHOOP"));
  // COROS hat keine Zeile in der Karte, gehoert aber in die Bald-Zeile — wie auf der Website.
  assert.ok(namen.includes("COROS"));
});

test("die Startseite der App: Tabelle = verfuegbar, eine Zeile Bald, kein Zwischenstand", () => {
  const t = lies("content/landing.md");
  const teil = t.slice(t.indexOf("## Deine Geräte"), t.indexOf("## ", t.indexOf("## Deine Geräte") + 5));
  const zeilen = teil.split(/\r?\n/).filter((z) => z.startsWith("|"));
  assert.doesNotMatch(zeilen[0] ?? "", /Stand/, "die Tabelle hat wieder eine Spalte Stand");
  assert.deepEqual(zeilen.slice(2).map((z) => z.split("|")[1].trim()), namenMitStand("verfuegbar"));
  assert.ok(teil.includes(`Bald dazu: ${aufzaehlung(namenMitStand("bald"))}.`), "die Zeile „Bald dazu“ nennt nicht genau die Bald-Liste");
  assert.deepEqual(standWorte(t), []);
  assert.deepEqual(baldOhneBald(t), []);
});

test("Marketing: gesperrt ist die Behauptung einer Verbindung, nicht die Nennung", () => {
  const gesperrt = (text) => pruefeText(text).filter((b) => b.stufe === "sperren" && /noch nicht verbinden/.test(b.regel));
  // Behauptet eine Verbindung — gesperrt.
  assert.equal(gesperrt("Verbinde jetzt deinen Suunto mit Sniixx.").length, 1);
  assert.equal(gesperrt("Ouras Readiness fliesst in deinen Plan.").length, 1, "Genitiv");
  assert.equal(gesperrt("Der Oura-Ring liefert alles an Sniixx.").length, 1, "Bindestrich");
  // Ein „bald“ weiter hinten deckt nicht, was davor als verbindbar steht (Pruefer, 29.10.).
  assert.equal(gesperrt("COROS und Suunto verbindest du heute, bald auch WHOOP.").length, 2);
  assert.equal(gesperrt("Heute verbindest du Garmin und COROS; bald auch Oura.").length, 1);
  // Ohne „heute“ und Strichpunkt: das Verb zwischen Geraet und „bald“ gehoert zum Geraet.
  assert.equal(gesperrt("Suunto verbindest du mit einem Klick, bald auch Oura.").length, 1);
  // Seit dem 03.11.2026 verfuegbar: Wahoo und Fitbit (Google Health) zu nennen, sperrt nichts mehr.
  assert.deepEqual(gesperrt("Verbinde jetzt deinen Wahoo mit Sniixx."), []);
  assert.deepEqual(gesperrt("Fitbit-Daten fliessen direkt in deinen Plan."), []);
  // Erlaubt: „bald“, „noch nicht“, Abkuerzungen, blosse Nennung.
  assert.deepEqual(gesperrt("WHOOP, Suunto und COROS kommen bald dazu."), []);
  assert.deepEqual(gesperrt("Bald verbindest du auch weitere Uhren, z. B. COROS und Suunto."), []);
  assert.deepEqual(gesperrt("WHOOP lässt sich noch nicht verbinden."), []);
  assert.deepEqual(gesperrt("Ein Oura-Ring misst die HRV nachts."), [], "eine blosse Nennung im Wissensartikel");
  assert.deepEqual(gesperrt("Anders als WHOOP Coach rechnet Sniixx jeden Tag nach."), [], "ein Vergleich");
  assert.deepEqual(gesperrt("Garmin, Strava und Polar lassen sich heute verbinden."), []);
});

test("eigene Texte: jede Nennung eines Bald-Geraets braucht ihr „bald“", () => {
  // Strenger als das Marketing: auf Website und App-Startseite gehoert ein
  // Bald-Geraet nur in die Bald-Zeile.
  assert.equal(baldOhneBald("Ein Oura-Ring misst die HRV nachts.").length, 1);
  assert.equal(baldOhneBald("| WHOOP | Workouts, Recovery |").length, 1);
  assert.deepEqual(baldOhneBald("Bald dazu: WHOOP, Oura, COROS und Suunto."), []);
  // Und das Marketing ist eine Teilmenge davon, nie mehr.
  for (const t of ["Verbinde deinen Suunto.", "Ein Oura-Ring misst nachts.", "Bald kommt COROS."]) {
    assert.ok(baldAlsVerbindbar(t).length <= baldOhneBald(t).length, t);
  }
});

test("suchworte: ein Name mit Klammer heisst im Text auch wie in der Klammer", () => {
  // Bis zum 03.11.2026 stand ein solcher Name unter bald (Google Health) und
  // die Pruefung oben deckte das mit ab; heute traegt kein Bald-Name eine
  // Klammer. Die Regel bleibt fuer den naechsten.
  assert.deepEqual(suchworte({ name: "Google Health (Fitbit, Pixel Watch)" }), ["Google Health", "Fitbit", "Pixel Watch"]);
  assert.deepEqual(suchworte({ name: "WHOOP" }), ["WHOOP"]);
});

test("geraetZu findet den Eintrag auch fuer jeden Kalender", () => {
  for (const k of ["apple_calendar", "caldav", "ics_feed", "google_calendar", "microsoft_calendar"]) {
    assert.equal(geraetZu(k)?.name, "Kalender", k);
  }
});
