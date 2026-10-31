// Waechter: welche Geraete sich verbinden lassen, steht an EINER Stelle.
//
// Bis zum 29.10.2026 sagte jede Stelle ihren eigenen Stand. Die Website
// schrieb „im Einsatz (Beta)“, „vorbereitet“ und „beantragt“, die Startseite
// der App „gebaut, aber noch nicht in Betrieb“. /verbindungen bot jeden
// Anbieter mit gesetzten Schluesseln zum Verbinden an — auch Wahoo, Google
// Health, Zwift und MyWhoosh, die nie bei einem echten Konto geliefert hatten.
// Und der Coach schickte Athleten fuer WHOOP auf /verbindungen, wo es keinen
// Knopf gab. Fynn: „es steht teilweise, dass es möglich ist zu verbinden, aber
// noch niemand das benutzt oder dass apple health beta ist... das ist falsch
// so“.
//
// Seither gilt lib/geraeteStand.ts: verfuegbar (ein echtes Konto hat
// geliefert) oder bald. Dieser Test haelt App, Coach, Marketing und die
// Startseite der App an der Liste; site/tests/geraete.test.mjs die Website.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";

const lies = (p) => readFileSync(new URL(`../${p}`, import.meta.url), "utf8");

const { GERAETE, baldAlsVerbindbar, baldOhneBald, geraetZu, istVerfuegbar, namenMitStand, teileAnbieter } = await import("../lib/geraeteStand.ts");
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

test("verfuegbar heisst geliefert — ohne Lieferung nur als benannte Ausnahme, und nur einmal", () => {
  // An Feldern, nicht am Wortlaut des Belegs: die erste Fassung suchte
  // „noch nie|nie mit“ im Text und blieb gruen, als Wahoo („nie eine echte
  // Aufzeichnung“) auf verfuegbar stand (Pruefer, 29.10.2026).
  for (const g of GERAETE) {
    if (g.geliefert !== null) assert.match(g.geliefert, /^\d{2}\.\d{2}\.\d{4}$/, `${g.name}: geliefert „${g.geliefert}“ ist kein Datum`);
    if (g.stand === "verfuegbar") {
      assert.ok(g.geliefert || g.ausnahme, `${g.name} steht unter verfuegbar, hat aber nie geliefert und ist keine benannte Ausnahme`);
    } else {
      assert.equal(g.ausnahme, undefined, `${g.name}: eine Ausnahme gibt es nur fuer verfuegbar`);
    }
  }
  // Intervals.icu steht auf Fynns Entscheid vom 29.10.2026 weiter unter
  // verfuegbar, bis die eigene Session es belegt. Eine zweite solche Ausnahme
  // waere genau der Fehler, gegen den die Liste steht.
  const ausnahmen = GERAETE.filter((g) => g.ausnahme);
  assert.ok(ausnahmen.length <= 1, `mehr als eine Ausnahme: ${ausnahmen.map((g) => g.name).join(", ")}`);
  for (const g of ausnahmen) {
    assert.equal(g.geliefert, null, `${g.name}: geliefert UND Ausnahme — dann ist es keine Ausnahme mehr`);
    assert.match(g.ausnahme, /\d{2}\.\d{2}\.\d{4}/, `${g.name}: die Ausnahme nennt kein Datum des Entscheids`);
  }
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

test("teileAnbieter: einen Knopf bekommt nur, was belegt ist — gesetzte Schluessel reichen nicht", () => {
  const p = (id, envReady) => ({ id, envReady });
  const strava = p("strava", true);
  const stravaOhne = p("strava", false);
  const wahoo = p("wahoo", true); // Schluessel gesetzt, nie geliefert: der Fall vom 29.10.
  const whoop = p("whoop", false);
  const garmin = p("garmin", true);
  const neu = p("ganz_neu", true);
  const leer = { aktiv: () => false, inEinrichtung: () => false };

  const t = teileAnbieter([strava, wahoo, whoop, garmin, neu], leer);
  assert.deepEqual(t.offene.map((x) => x.id), ["strava", "garmin"]);
  assert.deepEqual(t.bald.map((x) => x.id), ["wahoo", "whoop", "ganz_neu"]);
  assert.deepEqual(t.ohneSchluessel, []);

  // Belegt, aber ohne Schluessel: weder Knopf noch „bald“ — ein Fehler, den
  // nur der Betreiber sieht.
  const ohne = teileAnbieter([stravaOhne], leer);
  assert.deepEqual([ohne.offene.length, ohne.bald.length, ohne.ohneSchluessel.length], [0, 0, 1]);

  // Eine angefangene Einrichtung bleibt verbindbar, damit sie sich
  // abschliessen oder trennen laesst — auch unter Bald.
  const mitte = teileAnbieter([wahoo], { aktiv: () => false, inEinrichtung: (x) => x.id === "wahoo" });
  assert.deepEqual(mitte.offene.map((x) => x.id), ["wahoo"]);
  assert.deepEqual(mitte.bald, []);

  // Was verbunden ist, steht in keiner der drei Listen.
  const aktiv = teileAnbieter([strava, wahoo], { aktiv: () => true, inEinrichtung: () => false });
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

test("/verbindungen: die Beschreibung eines verfuegbaren Anbieters nennt kein Bald-Geraet", () => {
  // Bis zum 29.10.2026 stand bei Intervals.icu „Geplante Trainings auf Garmin,
  // Wahoo, COROS, Suunto und Zwift“ — vier Bald-Geraete, die jeder Athlet wie
  // verbindbar las (Pruefer). Die Beschreibung eines Bald-Anbieters selbst
  // steht unter „Bald verfügbar“ und darf seinen Namen tragen.
  const s = lies("app/verbindungen/page.tsx");
  const block = s.slice(s.indexOf("const PROVIDERS: Provider[]"), s.indexOf("\n];", s.indexOf("const PROVIDERS: Provider[]")));
  const eintraege = [...block.matchAll(/^ {4}id: "([a-z_]+)",[\s\S]*?^ {4}description:\s*\n?\s*"([^"]+)"/gm)].map((m) => ({ id: m[1], text: m[2] }));
  assert.ok(eintraege.length >= 14, `nur ${eintraege.length} Beschreibungen gelesen`);
  const treffer = eintraege.filter((e) => istVerfuegbar(e.id) && baldOhneBald(e.text).length > 0).map((e) => `${e.id}: ${e.text}`);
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
  assert.deepEqual(ids.filter((id) => !istVerfuegbar(id)).sort(), ["google_health", "health_connect", "mywhoosh", "oura", "suunto", "wahoo", "whoop", "zwift"].sort());
});

test("baldFuerKarte: die Bald-Zeile der Karte laesst weg, was schon verbunden ist", () => {
  const status = { wahoo: { verbunden: true, konfiguriert: true }, garmin: { verbunden: true, konfiguriert: true } };
  const namen = baldFuerKarte(status);
  assert.ok(!namen.includes("Wahoo"), "ein verbundenes Bald-Geraet steht zugleich als Zeile und unter Bald");
  assert.deepEqual(namen, namenMitStand("bald").filter((n) => n !== "Wahoo"));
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
  assert.equal(gesperrt("Verbinde jetzt deinen Wahoo mit Sniixx.").length, 1);
  assert.equal(gesperrt("Fitbit-Daten fliessen direkt in deinen Plan.").length, 1, "Google Health heisst auch Fitbit");
  assert.equal(gesperrt("Ouras Readiness fliesst in deinen Plan.").length, 1, "Genitiv");
  assert.equal(gesperrt("Die Google-Health-App liefert alles an Sniixx.").length, 1, "Bindestrich");
  // Ein „bald“ weiter hinten deckt nicht, was davor als verbindbar steht (Pruefer, 29.10.).
  assert.equal(gesperrt("Wahoo und Suunto verbindest du heute, bald auch WHOOP.").length, 2);
  assert.equal(gesperrt("Heute verbindest du Garmin und Wahoo; bald auch Oura.").length, 1);
  // Ohne „heute“ und Strichpunkt: das Verb zwischen Geraet und „bald“ gehoert zum Geraet.
  assert.equal(gesperrt("Suunto verbindest du mit einem Klick, bald auch Oura.").length, 1);
  // Erlaubt: „bald“, „noch nicht“, Abkuerzungen, blosse Nennung.
  assert.deepEqual(gesperrt("Wahoo, Suunto und COROS kommen bald dazu."), []);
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
  assert.deepEqual(baldOhneBald("Bald dazu: WHOOP, Oura, COROS, Suunto, Wahoo, Google Health (Fitbit, Pixel Watch), Zwift und MyWhoosh."), []);
  // Und das Marketing ist eine Teilmenge davon, nie mehr.
  for (const t of ["Verbinde deinen Wahoo.", "Ein Oura-Ring misst nachts.", "Bald kommt COROS."]) {
    assert.ok(baldAlsVerbindbar(t).length <= baldOhneBald(t).length, t);
  }
});

test("geraetZu findet den Eintrag auch fuer jeden Kalender", () => {
  for (const k of ["apple_calendar", "caldav", "ics_feed", "google_calendar", "microsoft_calendar"]) {
    assert.equal(geraetZu(k)?.name, "Kalender", k);
  }
});
