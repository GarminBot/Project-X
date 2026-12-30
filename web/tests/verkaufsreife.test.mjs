// Verkaufsreife-Audit vom 08.09.2026 — die Befunde, die vor dem ersten
// zahlenden Fremden geschlossen wurden, als Waechter.
//
// Fuenf unabhaengige Pruefer haben den Weg eines Fremden vom ersten Klick bis
// zur Kuendigung am Code nachgezeichnet. Jeder Befund hier war belegt
// (datei:zeile), keiner vermutet. Der Test haelt fest, dass sie nicht
// zurueckkommen — und er prueft die BEHEBUNG, nicht nur die Abwesenheit des
// alten Zustands (Gegenprobe je Punkt im Commit).
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { randomUUID } from "node:crypto";

const lies = (p) => readFileSync(new URL(p, import.meta.url), "utf8");

// ── 1) Ein verlorener Bestaetigungslink ist keine Sackgasse mehr ────────────
test("Signup: keine Sackgasse fuer unbestaetigte Konten, und kein Adressverzeichnis", () => {
  const t = lies("../app/api/auth/signup/route.ts");

  // (1) SACKGASSE. Der Einladungscode ist nach dem ersten Versuch verbraucht.
  //     Stand die Einloesung davor, endete "registrier dich nochmal" (was die
  //     Oberflaeche woertlich raet) mit 403 — nur der Betreiber konnte den
  //     Kunden befreien. Seit dem 09.09.2026 ist der Code optional, aber ein
  //     EINGETIPPTER verbrauchter Code weist weiterhin ab; die Reihenfolge
  //     bleibt also noetig.
  const bekannt = t.indexOf("const bekannt = await findUserByEmail(email);");
  const resend = t.indexOf("neuerBestaetigungsToken(email, password, name)");
  // Seit dem 04.11.2026 loest pruefeCode den Einladungscode ein (lib/codeEinloesen.ts).
  const einloesung = t.indexOf("await pruefeCode(invite)");
  assert.ok(bekannt > 0 && resend > 0 && einloesung > 0, "eine der drei Stellen fehlt");
  assert.ok(bekannt < einloesung, "die Adresse wird erst NACH der Code-Einloesung nachgeschlagen — Sackgasse");
  assert.ok(resend < einloesung, "der neue Link wird erst NACH der Code-Einloesung verschickt — Sackgasse");

  // (2) KEIN VERZEICHNIS. Bis zum 09.09. deckte die Code-Huerde diese Luecke:
  //     ohne gueltigen Code kam niemand bis zum 409. Mit der offenen
  //     Registrierung faellt die Deckung weg — ein bestaetigtes Konto bekommt
  //     deshalb dieselbe Antwort wie eine frische Registrierung, und der
  //     Hinweis geht per Mail an die Adresse, die das Konto traegt.
  const hinweisMail = t.indexOf("kontoBestehtMail(bekannt.name || name)");
  assert.ok(hinweisMail > 0, "ein bekanntes, bestaetigtes Konto bekommt keine Hinweismail — der Athlet erfaehrt gar nichts");
  assert.match(t.slice(hinweisMail), /postfach: true/, "auf die Hinweismail folgt nicht die Einheitsantwort");

  //     Der 409 darf nur noch der Rueckfall OHNE Mailversand sein: dort waere
  //     eine Einheitsantwort ("schau ins Postfach") eine Luege, weil nie etwas
  //     ankommt. Ueberall sonst ist er ein Adressverzeichnis.
  const alle409 = [...t.matchAll(/{ status: 409 }/g)].map((m) => m.index);
  assert.equal(alle409.length, 1, "mehr als ein 409 — jeder ausserhalb des Rueckfalls verraet, welche Adressen ein Konto haben");
  const ohneMail = t.indexOf("if (!mailVersandKonfiguriert()) {");
  assert.ok(ohneMail > 0 && alle409[0] > ohneMail, "der 409 steht ausserhalb des Rueckfalls 'kein Mailversand' — Adressen waeren abfragbar");

  // (3) Ein Code, der an einer bereits registrierten Adresse scheitert, wird
  //     zurueckgegeben — sonst verbrennt ein legitimer Nutzer seine Einladung
  //     an einem Tippfehler in der Adresse.
  assert.match(t.slice(t.indexOf("if (bekannt) {"), hinweisMail), /gibEinladungZurueck/, "die Einladung wird bei bekannter Adresse nicht zurueckgegeben");
});

// ── 2) Die Abo-Seite ist findbar ──────────────────────────────────────────────
test("die Navigation fuehrt zu /abo — die AGB versprechen den Weg 'ueber die Abo-Seite in der App'", async () => {
  // Die Liste steht seit dem 13.11.2026 in lib/appMenue.ts (der Coach liest
  // sie mit, lib/appWegweiser.ts). Seit dem 02.12.2026 gibt es kein Menue
  // oben rechts mehr: vier Seiten in der Leiste (Nav.tsx zeichnet LEISTE),
  // daneben «Mehr», das eine Liste oeffnet (MehrMenue zeichnet IM_MEHR) —
  // /abo ist einer ihrer Eintraege.
  const { APP_MENUE } = await import("../lib/appMenue.ts");
  const abo = APP_MENUE.find((m) => m.href === "/abo");
  assert.ok(abo, "kein Punkt der Navigation fuehrt zu /abo");
  if (abo.ort === "leiste") {
    assert.match(lies("../components/Nav.tsx"), /LEISTE\.map\(/, "Nav.tsx zeichnet die Leiste nicht aus lib/appMenue.ts");
  } else {
    assert.equal(abo.ort, "mehr");
    assert.match(lies("../components/MehrMenue.tsx"), /\.\.\.IM_MEHR,/, "die Liste hinter «Mehr» zeichnet nicht die Liste aus lib/appMenue.ts");
    assert.match(lies("../components/Nav.tsx"), /<MehrMenue /, "die Leiste oeffnet die Liste nicht — /abo waere nur noch per getippter Adresse erreichbar");
  }
  assert.match(lies("../content/agb.md"), /Abo-Seite in der App/);
});

// ── 3) Das Dashboard rechnet die Probezeit mit demselben Anker wie die Sperren ─
test("Dashboard: Probezeit-Lage ueber probezeitFuer (Abo und Freischaltung inklusive)", () => {
  // Ohne Abo und Freischaltung im Anker haette ein ZAHLENDER Kunde nach dem
  // Scharfschalten in Rot "Probezeit abgelaufen — der Coach pausiert" gelesen.
  const t = lies("../app/page.tsx");
  assert.match(t, /await probezeitFuer\(user\.sub\)/, "das Dashboard nutzt nicht denselben Anker wie darfChatten/darfProaktiv");
});

// ── 4) Trennen von Apple Health loescht den Rohtresor ─────────────────────────
test("verbindungTrennen: apple_health raeumt Tresor UND Cronometer-Bilanzen", () => {
  const t = lies("../lib/verbindungTrennen.ts");
  const block = t.slice(t.indexOf('provider === "apple_health"'));
  assert.ok(block.length > 0, "kein apple_health-Zweig");
  // Als AUSGEFUEHRTE Zeile am Zeilenanfang, nicht als Kommentar: die erste
  // Fassung dieses Tests blieb gruen, als der Aufruf auskommentiert war
  // (Gegenprobe) — ein Waechter, der das nicht sieht, ist keiner.
  assert.match(block.slice(0, 500), /^\s*await deleteHealthkitTresor\(userId\);/m, "der Tresor wird beim Trennen nicht (mehr) geloescht");
  assert.match(block.slice(0, 500), /^\s*await deleteMealsBySource\(userId, "Cronometer"\);/m, "die Cronometer-Bilanzen bleiben beim Trennen stehen");
});

// ── 5) Sprachnachrichten bleiben in Europa ───────────────────────────────────
test("Transkription: nur google-vertex/eu — die Datenschutzerklaerung sagt 'EU-Region' ohne Einschraenkung", () => {
  const t = lies("../lib/llm/modelle.ts");
  assert.match(t, /anbieterListe: \["google-vertex\/eu"\]/, "die Gemini-Liste hat mehr als den EU-Eintrag");
  assert.ok(!/"google-ai-studio"/.test(t), "AI Studio steht noch als Ausweich — Aufnahmen koennten die EU verlassen");
  assert.match(lies("../content/datenschutz.md"), /in der EU-Region in Text umgewandelt/);
});

// ── 6) Die oeffentlichen Texte sagen, was der Code tut ───────────────────────
test("landing.md: Apple Health nur ueber die Sync-App, kein Kurzbefehl, keine Export-App", () => {
  const t = lies("../content/landing.md");
  assert.ok(!/Kurzbefehl|Export-App/.test(t), "die Startseite verspricht Wege, die am 08.09.2026 entfernt wurden");
  assert.match(t, /Sync-App/);
});

test("datenschutz.md: Kalender-Fenster, Cookies, Passwort-Quellen und Rechenanbieter stimmen mit dem Code", () => {
  const t = lies("../content/datenschutz.md");
  // 400 Tage Wettkampfsuche bei Titelfreigabe — WETTKAMPF_FENSTER_TAGE.
  assert.match(lies("../lib/engines/wettkampf.ts"), /WETTKAMPF_FENSTER_TAGE = 400/);
  assert.match(t, /400 Tage/, "der 400-Tage-Abruf mit Titeln fehlt im Text");
  assert.ok(!/genau ein Cookie/.test(t), "'genau ein Cookie' — es sind ueber ein Dutzend");
  assert.match(t, /Zwift, MyWhoosh/, "Zwift und MyWhoosh fehlen in der Quellenliste");
  // Garmin meldet den Athleten auf der eigenen Seite an, Sniixx sieht kein Passwort.
  assert.match(t, /Ausnahme Zwift und MyWhoosh: dort gibt es keinen offiziellen Weg/, "die Passwort-Ausnahme nennt andere Anbieter, als es gibt");
  assert.ok(!/über die Sniixx-Sync-App auf dem iPhone oder einen Kurzbefehl/.test(t), "Kurzbefehl-Weg steht noch im Text");
  // Jeder Anbieter aus den Ausweichlisten steht im Text — und kein "(alle USA)" ohne Beleg.
  const modelle = lies("../lib/llm/modelle.ts");
  const genannt = [...modelle.matchAll(/anbieterListe: \[([^\]]+)\]/g)]
    .flatMap((m) => m[1].split(",").map((s) => s.trim().replace(/"/g, "")))
    .filter((s) => s && !s.startsWith("google-"));
  const namen = { deepinfra: /DeepInfra/, together: /Together AI/, fireworks: /Fireworks/, cloudflare: /Cloudflare/, modal: /Modal/, parasail: /Parasail/, openinference: /OpenInference/, "sail-research": /SAIL Research/, phala: /Phala/, mistral: /Mistral AI/ };
  for (const slug of new Set(genannt)) {
    assert.ok(namen[slug], `Anbieter ${slug} steht in einer Ausweichliste, aber die Pruefung kennt ihn nicht — Text pruefen und hier ergaenzen`);
    assert.match(t, namen[slug], `Anbieter ${slug} fehlt in der Datenschutzerklaerung`);
  }
  assert.ok(!/\(alle USA\)/.test(t), "'(alle USA)' ist fuer Phala/OpenInference/SAIL nicht belegt");
});

test("agb.md: die Anrechnung der Probetage steht im Text UND wird vom Code eingeloest", () => {
  const t = lies("../content/agb.md");
  // Der alte Widerspruch UND die alte, umgekehrte Zusage sind weg. Bis zum
  // 09.09.2026 versprachen die AGB den Verfall der restlichen Probetage; seit
  // der Anrechnung waere genau dieser Satz die Unwahrheit.
  assert.ok(!/nicht verkürzt/.test(t), "der widerspruechliche Halbsatz steht noch da");
  assert.ok(!/nicht angerechnet/.test(t), "die AGB versprechen noch den Verfall der Probetage");
  assert.ok(!/wird ab diesem Tag belastet/.test(t), "die AGB behaupten noch die sofortige Belastung");
  // Die neue Zusage.
  assert.match(t, /restlichen Probetage werden angerechnet/i, "die AGB nennen die Anrechnung nicht");
  assert.match(t, /nach hinten geschoben/, "die AGB sagen nicht, WAS angerechnet heisst");
  // Und die Wirklichkeit dazu: der Checkout richtet die Testphase wirklich ein.
  // Ohne diese zwei Zeilen waere der Text ein Versprechen ohne Deckung.
  assert.match(lies("../lib/stripe.ts"), /trial_period_days: trial/, "erstelleCheckoutUrl richtet keine Testphase ein — die AGB-Zusage waere unwahr");
  assert.match(lies("../lib/aboActions.ts"), /trialTage/, "starteCheckoutAction rechnet die verbleibenden Probetage nicht aus");
});

// ── 7) Wochenalte Messwerte sind als solche markiert ─────────────────────────
test("frischeHinweis: ab zwei Tagen eine Warnung mit Datum, davor nichts", async () => {
  const { frischeHinweis } = await import("../lib/coach.ts");
  // Der Produktionsfall: neuester Wert 23.08., Morgennachricht am 08.09.
  const w = frischeHinweis("2026-08-23", "2026-09-08");
  assert.match(w, /2026-08-23/);
  assert.match(w, /16 Tage alt/);
  assert.match(w, /nie als "letzte Nacht"/);
  assert.equal(frischeHinweis("2026-09-07", "2026-09-08"), "", "gestern ist am Morgen der normale Stand");
  assert.equal(frischeHinweis("2026-09-08", "2026-09-08"), "");
  assert.equal(frischeHinweis(undefined, "2026-09-08"), "");
  assert.equal(frischeHinweis("2026-09-01", null), "");
  // Der Hinweis steht VOR den Zeilen, in beiden Zweigen.
  const t = lies("../lib/coach.ts");
  assert.match(t, /const frische = frischeHinweis\(healthDays\[0\]\?\.date, heuteIso\)/);
  assert.match(t, /const health =\s*frische \+/);
});

// ── 8) Der Rat bei stehender Sync-App nennt den Fall, den der Athlet nicht loesen kann ─
test("syncAppLage: bei 'schlecht' steht der abgelaufene Beta-Build dabei", async () => {
  const { syncAppStand, syncAppLage } = await import("../lib/syncAppStand.ts");
  const vorZweiTagen = new Date(Date.now() - 2 * 24 * 60 * 60_000).toISOString();
  const stand = syncAppStand({ syncApp: { letzterLauf: { at: vorZweiTagen, trigger: "hintergrund", samples: 12, app: "1.0" } } });
  const lage = syncAppLage(stand);
  assert.equal(lage.ton, "schlecht");
  assert.match(lage.satz, /TestFlight-Version abgelaufen/);
  assert.match(lage.satz, /90 Tage/);
});

// ── 9) Der Loeschpfad tut, was der Text zusagt — gegen die echte Datenbank ────
const ENV = readFileSync(new URL("../.env.local", import.meta.url), "utf8");
for (const zeile of ENV.split(String.fromCharCode(10))) {
  if (zeile.startsWith("DATABASE_URL=")) {
    process.env.DATABASE_URL = zeile.slice("DATABASE_URL=".length).trim().replace(/^"|"$/g, "");
  }
}
const lokal = /@(localhost|127\.0\.0\.1)/.test(process.env.DATABASE_URL ?? "");

test("deleteHealthkitTresor und deleteMealsBySource loeschen genau den Athleten und genau die Quelle", { skip: !lokal && "nur gegen eine lokale Datenbank" }, async () => {
  const { db } = await import("../db/index.ts");
  const { users, athleteProfiles, healthkitSamples, healthkitSeries, healthkitSyncState, meals } = await import("../db/schema.ts");
  const { eq, and } = await import("drizzle-orm");
  const { deleteHealthkitTresor, deleteMealsBySource } = await import("../lib/repo.ts");

  const a = randomUUID();
  const b = randomUUID();
  const jetzt = new Date();
  const zaehle = async (tabelle, id) => (await db.select().from(tabelle).where(eq(tabelle.userId, id))).length;
  try {
    for (const id of [a, b]) {
      await db.insert(users).values({ id, email: `tresor-${id}@test.invalid`, name: "Tresor-Test" });
      await db.insert(athleteProfiles).values({ userId: id, sport: "laufsport", level: "amateur" });
      await db.insert(healthkitSamples).values({ userId: id, hkUuid: randomUUID(), family: "quantity", type: "HKQuantityTypeIdentifierHeartRate", startAt: jetzt, endAt: jetzt, value: 61 });
      await db.insert(healthkitSeries).values({ userId: id, type: "HKQuantityTypeIdentifierHeartRate", hourStart: jetzt, avg: 61, count: 1 });
      await db.insert(healthkitSyncState).values({ userId: id, type: "HKQuantityTypeIdentifierHeartRate", count: 1 });
      const mahl = { userId: id, dish: "x", calories: 500, protein: 20, carbs: 60, fat: 15, verdict: "ok", tip: "-" };
      await db.insert(meals).values({ ...mahl, source: "Cronometer" });
      await db.insert(meals).values({ ...mahl, source: "Foto" });
    }

    await deleteHealthkitTresor(a);
    await deleteMealsBySource(a, "Cronometer");

    // Athlet A: Tresor leer, nur die Cronometer-Bilanz weg — das Foto bleibt.
    assert.equal(await zaehle(healthkitSamples, a), 0);
    assert.equal(await zaehle(healthkitSeries, a), 0);
    assert.equal(await zaehle(healthkitSyncState, a), 0);
    const restA = await db.select({ source: meals.source }).from(meals).where(eq(meals.userId, a));
    assert.deepEqual(restA.map((m) => m.source), ["Foto"]);

    // Athlet B: unberuehrt. Ein Loeschpfad, der den Nachbarn trifft, waere
    // schlimmer als der Fehler, den er behebt.
    assert.equal(await zaehle(healthkitSamples, b), 1);
    assert.equal(await zaehle(healthkitSeries, b), 1);
    assert.equal(await zaehle(healthkitSyncState, b), 1);
    assert.equal((await db.select().from(meals).where(and(eq(meals.userId, b), eq(meals.source, "Cronometer")))).length, 1);
  } finally {
    await db.delete(users).where(eq(users.id, a)).catch(() => {});
    await db.delete(users).where(eq(users.id, b)).catch(() => {});
  }
});
