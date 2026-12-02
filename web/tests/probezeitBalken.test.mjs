// Der Erinnerungsbalken der Probezeit (27.11.2026, Fynn: „mach ab tag 5 noch
// einen kleinen erinnerungsbalken mit einem button zum das abo abzuschliessen
// und einem countdown mit tagen bis wann das probeabo gültig ist“).
//
// Drei Teile: die Regel rein (lib/probezeit.ts erinnerungsBalken und
// erinnerungsTexte), die Darstellung gerendert (components/ProbezeitBalken.tsx,
// ueber tests/probezeitBalkenRender.mjs) und die Verdrahtung (Layout, /abo,
// Dashboard). Dazu ein Lauf gegen die lokale Datenbank: was das Layout fuer
// ein echtes Konto bekommt.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { randomUUID } from "node:crypto";

const ENV = readFileSync(new URL("../.env.local", import.meta.url), "utf8");
for (const zeile of ENV.split(String.fromCharCode(10))) {
  if (zeile.startsWith("DATABASE_URL=")) {
    process.env.DATABASE_URL = zeile.slice("DATABASE_URL=".length).trim().replace(/^"|"$/g, "");
  }
}
const lokal = /@(localhost|127\.0\.0\.1)/.test(process.env.DATABASE_URL ?? "");
process.env.ENCRYPTION_KEY ??= "0".repeat(64);
process.env.APP_URL ??= "https://sniixx.com";

const {
  ERINNERUNG_AB_TAG,
  HINWEIS_TAGE_VORHER,
  BESTAND_HINWEIS_TAGE_VORHER,
  erinnerungsBalken,
  erinnerungsBalkenFuer,
  erinnerungsTexte,
  hinweisAnzeigen,
  probezeitLage,
  probezeitCacheLeeren,
  testphaseTage,
} = await import("../lib/probezeit.ts");
const { shiftIsoDate, todayIsoIn } = await import("../lib/time.ts");

const WEB = fileURLToPath(new URL("..", import.meta.url));
const lies = (rel) => readFileSync(new URL(`../${rel}`, import.meta.url), "utf8");
/** Quelltext ohne Kommentarzeilen. */
const ohne = (rel) =>
  lies(rel)
    .split("\n")
    .filter((l) => !l.trimStart().startsWith("//") && !l.trimStart().startsWith("*") && !l.trimStart().startsWith("{/*"))
    .join("\n");

const AN = { COACH_PROBEZEIT_AKTIV: "1" };
const AUS = {};

// Ein neues Konto (14 Tage): registriert und eingerichtet am 23. November —
// Tag 5 ist der 27., der letzte Tag der 6. Dezember (ein Sonntag).
const NEU = { registriertAm: new Date("2026-11-23T07:30:00Z"), setupCompletedAt: new Date("2026-11-23T08:00:00Z"), timezone: "Europe/Zurich" };
const neuTag = (n) => shiftIsoDate("2026-11-23", n - 1);
const lage = (anker, heute) => probezeitLage({ ...anker, heute, jetzt: new Date(`${heute}T10:00:00Z`) });

// ── Die Regel ───────────────────────────────────────────────────────────────

test("ab Tag 5, nicht vorher — und bis und mit dem letzten Tag", () => {
  assert.equal(ERINNERUNG_AB_TAG, 5);
  assert.equal(erinnerungsBalken(lage(NEU, neuTag(4)), AN), null, "an Tag 4 noch kein Balken");
  const t5 = erinnerungsBalken(lage(NEU, neuTag(5)), AN);
  assert.deepEqual(t5, { verbleibend: 9, endetAm: "2026-12-06", dringend: false });
  const t14 = erinnerungsBalken(lage(NEU, neuTag(14)), AN);
  assert.deepEqual(t14, { verbleibend: 0, endetAm: "2026-12-06", dringend: true }, "der letzte Tag zaehlt noch");
  assert.equal(erinnerungsBalken(lage(NEU, neuTag(15)), AN), null, "nach dem Ende kein Countdown — dort steht der Hinweis auf dem Dashboard");
});

test("dringend genau dann, wenn die Vorwarnung faellig ist", () => {
  assert.equal(erinnerungsBalken(lage(NEU, neuTag(14 - HINWEIS_TAGE_VORHER - 1)), AN).dringend, false);
  const t11 = erinnerungsBalken(lage(NEU, neuTag(14 - HINWEIS_TAGE_VORHER)), AN);
  assert.equal(t11.dringend, true);
  assert.equal(t11.verbleibend, HINWEIS_TAGE_VORHER);
});

test("jede Laenge ab Tag 5: der Bestand mit 30 Tagen und eine Einladung mit 44", () => {
  // Vor dem Stichtag registriert: 30 Tage, Vorwarnung 7 Tage vorher.
  const BESTAND = { registriertAm: new Date("2026-10-20T08:00:00Z"), setupCompletedAt: new Date("2026-11-23T08:00:00Z"), timezone: "Europe/Zurich" };
  assert.equal(erinnerungsBalken(lage(BESTAND, neuTag(4)), AN), null);
  assert.equal(erinnerungsBalken(lage(BESTAND, neuTag(5)), AN).verbleibend, 25);
  assert.equal(erinnerungsBalken(lage(BESTAND, neuTag(30 - BESTAND_HINWEIS_TAGE_VORHER)), AN).dringend, true);
  const EINLADUNG = { ...NEU, bonusTage: 30 };
  assert.equal(erinnerungsBalken(lage(EINLADUNG, neuTag(5)), AN).verbleibend, 39);
});

test("ohne Schalter nichts — wie jeder Hinweis der Probezeit", () => {
  assert.equal(erinnerungsBalken(lage(NEU, neuTag(5)), AUS), null);
  assert.equal(erinnerungsBalken(lage(NEU, neuTag(12)), AUS), null);
  assert.equal(erinnerungsBalken(null, AN), null);
});

test("nur in der laufenden Probezeit: Abo, Pause, Freischaltung und offene Einrichtung haben keinen Countdown", () => {
  const heute = neuTag(8);
  const abo = lage({ ...NEU, abo: { status: "active", bis: "2027-01-01", plan: "monat", kuendigt: false } }, heute);
  assert.equal(abo.status, "abo");
  assert.equal(erinnerungsBalken(abo, AN), null);
  const frei = lage({ ...NEU, freiDauerhaft: true }, heute);
  assert.equal(erinnerungsBalken(frei, AN), null);
  const befristet = lage({ ...NEU, freiBis: new Date(`${shiftIsoDate(heute, 3)}T11:00:00Z`) }, heute);
  assert.equal(befristet.status, "freigeschaltet");
  assert.equal(erinnerungsBalken(befristet, AN), null, "eine Freischaltung ist keine Probezeit — ihr Ende steht als Hinweis auf dem Dashboard");
  const offen = lage({ ...NEU, setupCompletedAt: null }, heute);
  assert.equal(erinnerungsBalken(offen, AN), null);
});

test("der Balken deckt jeden Hinweis zur laufenden Probezeit ab — das Dashboard darf ihn weglassen", () => {
  // Fuer jede Laenge und jeden Tag: steht der Hinweis, steht auch der Balken.
  // Sonst verschwaende die Restzeit an einem Tag ganz von der Seite.
  for (const anker of [NEU, { ...NEU, bonusTage: 30 }, { ...NEU, registriertAm: new Date("2026-10-20T08:00:00Z") }]) {
    for (let n = 1; n <= 50; n++) {
      const l = lage(anker, neuTag(n));
      if (l.status === "laeuft" && hinweisAnzeigen(l, AN)) assert.ok(erinnerungsBalken(l, AN), `Tag ${n}: Hinweis ohne Balken`);
    }
  }
});

// ── Die Worte ───────────────────────────────────────────────────────────────

test("Countdown und Datum: '9 Tage', 'Probezeit bis Sonntag, 6. Dezember 2026'", () => {
  const t = erinnerungsTexte({ verbleibend: 9, endetAm: "2026-12-06", dringend: false });
  assert.equal(t.zaehler, "9 Tage");
  assert.equal(t.lang, "Probezeit bis Sonntag, 6. Dezember 2026");
  assert.equal(t.kurz, "Probezeit bis 6. Dezember", "aufs Handy ohne Wochentag und Jahr, und ohne Umbruch im Datum");
  assert.match(t.zusatz, /zählen die restlichen Tage trotzdem/);
  assert.equal(t.vorgelesen, "Noch 9 Tage Probezeit, bis Sonntag, 6. Dezember 2026. Schliesst du vorher ab, zählen die restlichen Tage trotzdem.");
  assert.equal(erinnerungsTexte({ verbleibend: 1, endetAm: "2026-12-06", dringend: true }).zaehler, "1 Tag");
  assert.match(erinnerungsTexte({ verbleibend: 3, endetAm: "2026-12-06", dringend: true }).zusatz, /^Danach pausiert der Coach, bis ein Abo läuft\.$/);
});

test("am letzten Tag 'Heute' und was morgen passiert", () => {
  const t = erinnerungsTexte({ verbleibend: 0, endetAm: "2026-12-06", dringend: true });
  assert.equal(t.zaehler, "Heute");
  assert.equal(t.kurz, "letzter Tag deiner Probezeit");
  assert.match(t.zusatz, /^Ab morgen pausiert der Coach/);
  assert.match(t.vorgelesen, /^Heute ist der letzte Tag deiner Probezeit\./);
});

test("der Zusatz vor der Vorwarnung stimmt: /abo rechnet die restlichen Tage an", () => {
  // „zählen die restlichen Tage trotzdem“ ist ein Versprechen. Es haelt, weil
  // der Checkout die Resttage als Testphase an Stripe gibt — seit dem
  // 28.11.2026 ueber testphaseTage (lib/probezeit.ts). Ausgefuehrt, nicht nur
  // gesucht: an Tag 10 von 14 sind es 5.
  const aktion = ohne("lib/aboActions.ts");
  assert.match(aktion, /const trialTage = testphaseTage\(lage\);/);
  assert.equal(testphaseTage(lage(NEU, neuTag(10))), 5);
  assert.equal(testphaseTage(lage(NEU, neuTag(14))), 1, "am letzten Tag genau 1, Stripes Untergrenze");
});

// ── Die Darstellung ─────────────────────────────────────────────────────────

const html = JSON.parse(
  execFileSync(process.execPath, ["--import", "tsx", "tests/probezeitBalkenRender.mjs"], {
    cwd: WEB,
    encoding: "utf8",
    maxBuffer: 10 * 1024 * 1024,
    env: { ...process.env, APP_URL: "https://sniixx.com" },
  }),
);
// [ \n]+ statt \s+: \s faengt auch das geschuetzte Leerzeichen im Datum, um das es geht.
const sichtbar = (h) => h.replace(/<span class="sr-only">[^<]*<\/span>/g, "").replace(/<!-- -->/g, "").replace(/<[^>]+>/g, " ").replace(/[ \n]+/g, " ").trim();

test("gerendert: Zaehler, Datum, ein Knopf auf /abo — und fuer Screenreader der ganze Satz", () => {
  const h = html.normal;
  assert.match(h, /<aside aria-label="Probezeit"/);
  assert.match(h, /<a class="knopf-klein shrink-0" href="\/abo">Abo abschliessen<\/a>/);
  assert.match(sichtbar(h), /^9 Tage Probezeit bis 6\. Dezember Probezeit bis Sonntag, 6\. Dezember 2026 · Schliesst du vorher ab/);
  assert.match(h, /<span class="sr-only">Noch 9 Tage Probezeit, bis Sonntag, 6\. Dezember 2026\./);
  assert.match(h, /class="chip tnum shrink-0">9 Tage</, "vor der Vorwarnung die Toenung, nicht Signalrot");
  assert.equal((h.match(/href=/g) ?? []).length, 1, "genau ein Ziel");
});

test("gerendert: in den letzten Tagen Signalrot mit Weiss, am letzten Tag 'Heute'", () => {
  assert.match(html.dringend, /class="chip tnum shrink-0 bg-brand-fill text-brand-foreground">3 Tage</);
  assert.match(html.dringend, /Danach pausiert der Coach, bis ein Abo läuft\./);
  assert.match(html.letzter, />Heute</);
  assert.match(html.letzter, /letzter Tag deiner Probezeit/);
  assert.match(html.letzter, /Ab morgen pausiert der Coach/);
});

test("der Chat zieht die Hoehe des Balkens ab — sonst rollt die Seite um genau ihn", () => {
  // Der Chat rechnet seine Hoehe aus dem Bildschirm (100dvh minus Kopfzeile,
  // Polster, Fusszeile). Ohne Abzug rollte die Chat-Seite mit Balken um 53 px,
  // und die Eingabezeile laege auf dem Handy unter dem Rand (gemessen am
  // 27.11.2026 in Chromium: 47 px Ueberstand bei 390 x 844, mit Abzug 0).
  // Seit dem 02.12.2026 geht unter lg auch die Leiste am unteren Rand ab
  // (--leiste-hoehe, tests/leiste.test.mjs) — der Abzug des Balkens bleibt.
  const chat = lies("components/CoachChat.tsx");
  assert.match(chat, / h-\[calc\(100dvh-12rem-var\(--balken-hoehe,0px\)-var\(--leiste-hoehe,0px\)\)\] /);
  assert.match(chat, / sm:h-\[calc\(100dvh-10rem-var\(--balken-hoehe,0px\)-var\(--leiste-hoehe,0px\)\)\]/);
  const css = lies("app/globals.css");
  assert.match(css, /:root \{\n {2}--balken-hoehe: 0px;\n\}/);
  assert.match(css, /:root:has\(\[data-probezeit-balken\]\) \{\n {2}--balken-hoehe: calc\(3\.25rem \+ 1px\);\n\}/);
  // Die Zahl ist die Hoehe des Balkens: der kleine Knopf (2.25rem) plus py-2
  // (2 x 0.5rem) plus die Linie darunter. Aendert sich eins davon, stimmt sie nicht mehr.
  assert.match(html.normal, /^<aside aria-label="Probezeit" data-probezeit-balken="" class="border-b border-surface-border bg-surface"><div class="flex items-center gap-3 px-4 py-2 /);
  assert.match(css, /\.knopf-klein,\n {2}\.knopf-zweit-klein \{\n {4}height: 2\.25rem;/);
  assert.match(html.normal, /class="chip tnum shrink-0"/);
  assert.match(css, /\.chip \{[^}]*height: 1\.75rem;/, "der Chip ist niedriger als der Knopf");
});

test("auf /abo steht er nicht — dort ist man schon am Ziel", () => {
  assert.equal(html.aufAbo, "");
  assert.equal(html.unterAbo, "");
  assert.notEqual(html.aehnlich, "", "/abonnieren ist nicht /abo");
});

// ── Die Verdrahtung ─────────────────────────────────────────────────────────

test("das Layout fragt erinnerungsBalkenFuer und rendert den Balken unter der Kopfzeile", () => {
  const layout = ohne("app/layout.tsx");
  assert.match(layout, /erinnerungsBalkenFuer\(user\.sub\)/);
  assert.match(layout, /\{balken && <ProbezeitBalken balken=\{balken\} \/>\}/);
  assert.ok(layout.indexOf("<Nav ") < layout.indexOf("<ProbezeitBalken") && layout.indexOf("<ProbezeitBalken") < layout.indexOf("<main "), "der Balken steht zwischen Kopfzeile und Seite");
  const balken = ohne("components/ProbezeitBalken.tsx");
  assert.match(balken, /<NichtAuf pfade=\{\["\/abo"\]\}>/);
  assert.match(balken, /erinnerungsTexte\(balken\)/, "die Worte kommen aus lib/probezeit.ts, nicht aus der Komponente");
});

test("nur das Layout rendert den Balken — keine Seite bringt einen zweiten mit", () => {
  const dateien = [];
  const sammle = (dir) => {
    for (const name of readdirSync(dir)) {
      const pfad = `${dir}/${name}`;
      if (statSync(pfad).isDirectory()) sammle(pfad);
      else if (/\.(ts|tsx)$/.test(name)) dateien.push(pfad);
    }
  };
  for (const d of ["app", "components"]) sammle(`${WEB}${d}`);
  const mitBalken = dateien.filter((d) => /<ProbezeitBalken\b/.test(readFileSync(d, "utf8"))).map((d) => d.slice(WEB.length));
  assert.deepEqual(mitBalken, ["app/layout.tsx"]);
});

test("das Dashboard laesst seinen Hinweis zur laufenden Probezeit weg, wo der Balken steht", () => {
  const p = ohne("app/page.tsx");
  assert.match(p, /const probezeitHinweis = hinweisAnzeigen\(probezeit\) && !erinnerungsBalken\(probezeit\);/);
});

// ── Gegen die lokale Datenbank ──────────────────────────────────────────────

test("was das Layout fuer ein echtes Konto bekommt: an Tag 4 nichts, an Tag 5 der Balken", { skip: !lokal && "nur gegen eine lokale Datenbank" }, async () => {
  const { db } = await import("../db/index.ts");
  const { users, athleteProfiles } = await import("../db/schema.ts");
  const { inArray } = await import("drizzle-orm");
  const heute = todayIsoIn("Europe/Zurich");
  const tag4 = randomUUID();
  const tag5 = randomUUID();
  try {
    for (const [id, n] of [[tag4, 4], [tag5, 5]]) {
      await db.insert(users).values({ id, email: `balken-${id}@test.invalid`, name: "Bea Balken" });
      await db.insert(athleteProfiles).values({
        userId: id,
        sport: "laufsport",
        level: "amateur",
        timezone: "Europe/Zurich",
        setupCompletedAt: new Date(`${shiftIsoDate(heute, -(n - 1))}T10:00:00Z`),
      });
    }
    probezeitCacheLeeren();
    assert.equal(await erinnerungsBalkenFuer(tag5, AUS), null, "ohne Schalter nichts, und ohne Abfrage");
    assert.equal(await erinnerungsBalkenFuer(tag4, AN), null);
    const b = await erinnerungsBalkenFuer(tag5, AN);
    assert.deepEqual(b, { verbleibend: 9, endetAm: shiftIsoDate(heute, 9), dringend: false });
    assert.equal(await erinnerungsBalkenFuer(randomUUID(), AN), null, "ein unbekanntes Konto hat keinen Balken");
  } finally {
    probezeitCacheLeeren();
    await db.delete(users).where(inArray(users.id, [tag4, tag5])).catch(() => {});
  }
});
