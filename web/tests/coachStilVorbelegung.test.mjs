// Die Vorbelegung: der Charakter bringt eine Antwortlaenge mit.
//
// Woertliche Vorgabe des Betreibers: "unabhaengig ja, soll aber voreingestellt
// mit den charakteren kommen". Sie stand im Auftragsdokument unter
// "Entschieden" und war in allen sechs Phasen durchgefallen — gefunden von der
// Abschlusspruefung am 31.08.
//
// DIE SCHWIERIGKEIT LIEGT NICHT IM VORBELEGEN, SONDERN IM NICHT-VORBELEGEN.
// Wer die Laenge selbst gesetzt hat, darf sie beim naechsten Charakterwechsel
// nicht verlieren — und das Formular schickt bei JEDEM Speichern alle drei
// Felder mit, auch die unveraenderten. Deshalb pruefen die Tests hier mehr
// Faelle, in denen NICHTS passieren darf, als solche, in denen etwas passiert.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { randomUUID } from "node:crypto";
import { COACH_STYLES, LAENGE_ZU_STIL, REPLY_LENGTHS, laengeFuerStil } from "../lib/coachStil.ts";

// ── LOKALE DATENBANK, UND ZWAR NACHWEISLICH ────────────────────────────────
const ENV = readFileSync(new URL("../.env.local", import.meta.url), "utf8");
for (const zeile of ENV.split(String.fromCharCode(10))) {
  if (zeile.startsWith("DATABASE_URL=")) {
    process.env.DATABASE_URL = zeile.slice("DATABASE_URL=".length).trim().replace(/^"|"$/g, "");
  }
}
const ZIEL = process.env.DATABASE_URL ?? "";
if (!ZIEL.includes("@localhost") && !ZIEL.includes("@127.0.0.1")) {
  throw new Error("Dieser Test legt Zeilen an — er laeuft nur gegen eine lokale Datenbank.");
}

const { db } = await import("../db/index.ts");
const { users } = await import("../db/schema.ts");
const { eq } = await import("drizzle-orm");
const { getAthleteProfile, updateAthleteProfile } = await import("../lib/repo.ts");
const { executeSettingsTool } = await import("../lib/settingsTool.ts");

async function neuerNutzer(start) {
  const [u] = await db
    .insert(users)
    .values({ email: `vorbelegung-${randomUUID()}@test.local`, name: "Vorbelegungstest" })
    .returning();
  await getAthleteProfile(u.id);
  if (start) await updateAthleteProfile(u.id, start);
  return u.id;
}

test("die Zuordnung deckt jeden Charakter ab und liefert gueltige Laengen", () => {
  assert.equal(Object.keys(LAENGE_ZU_STIL).length, COACH_STYLES.length);
  for (const s of COACH_STYLES) {
    const l = laengeFuerStil(s);
    assert.ok(REPLY_LENGTHS.includes(l), `${s} liefert "${l}" — das ist keine gueltige Laenge`);
  }
});

test("die vom Betreiber bestaetigte Zuordnung steht so im Code", () => {
  // Am 31.08. ausdruecklich bestaetigt. Aendert das jemand, soll er diesen
  // Test anfassen muessen — dann ist die Aenderung eine Entscheidung und kein
  // Versehen.
  assert.equal(laengeFuerStil("director"), "kurz");
  assert.equal(laengeFuerStil("partner"), "mittel");
  assert.equal(laengeFuerStil("companion"), "mittel");
});

test("der Trainingsansatz wird NICHT vorbelegt", () => {
  // Zwei Gruende, beide belegt: er loest eine Neuplanung aus (ein "sei
  // direkter mit mir" kostete sonst einen Plan-Neuaufbau), und Ton an
  // Trainingshaerte zu koppeln ist genau die Vermischung, die die Pruefung am
  // 31.08. als kritischen Befund zurueckgewiesen hat.
  const quelle = readFileSync(new URL("../lib/coachStil.ts", import.meta.url), "utf8");
  const tabelle = quelle.slice(quelle.indexOf("LAENGE_ZU_STIL"), quelle.indexOf("laengeFuerStil"));
  assert.ok(!/easy|aggressiv|trainingApproach/.test(tabelle), "der Ansatz steht in der Vorbelegungs-Tabelle");

  const werkzeug = readFileSync(new URL("../lib/settingsTool.ts", import.meta.url), "utf8");
  const block = werkzeug.slice(werkzeug.indexOf("if (input.coachStyle != null)"), werkzeug.indexOf("if (input.replyLength != null)"));
  assert.ok(!block.includes("trainingApproach"), "der coachStyle-Block setzt den Trainingsansatz mit");
});

test("WERKZEUG: nur der Charakter genannt — die Laenge kommt mit", async () => {
  const userId = await neuerNutzer({ replyLength: "lang" });
  try {
    const r = await executeSettingsTool(userId, {
      reasoning: "Er hat gesagt, ich soll direkter mit ihm sein.",
      coachStyle: "director",
    });
    const p = await getAthleteProfile(userId);
    assert.equal(p.coachStyle, "director");
    assert.equal(p.replyLength, "kurz", "die Laenge wurde nicht vorbelegt");
    // Der Coach MUSS es ansagen koennen — sonst aendert er sie still.
    assert.match(r, /Antwortlaenge/, "die Umstellung steht nicht im Werkzeug-Ergebnis");
    assert.match(r, /kurz/);
  } finally {
    await db.delete(users).where(eq(users.id, userId));
  }
});

test("WERKZEUG: beides genannt — die eigene Angabe gewinnt UND wird richtig gemeldet", async () => {
  // Wer in einem Zug "sei direkter, aber erklaer mir weiter alles" sagt, meint
  // beides. Eine Vorbelegung waere hier eine Ueberschreibung.
  //
  // DIE ZWEITE HAELFTE DIESES TESTS KAM AUS EINER GEGENPROBE. Nimmt man die
  // Bedingung `input.replyLength == null` heraus, bleibt der GESPEICHERTE Wert
  // trotzdem richtig — der explizite Block laeuft danach und ueberschreibt.
  // Der Test war damit blind fuer genau den Fehler, den er verhindern soll.
  //
  // Was die Bedingung wirklich schuetzt, ist die MELDUNG: ohne sie stuende
  // "Antwortlaenge -> kurz" im Werkzeug-Ergebnis, waehrend "lang" gespeichert
  // wird. Der Coach saegt dem Athleten dann etwas Falsches — und das ist die
  // einzige Stelle, an der der Athlet von der Umstellung ueberhaupt erfaehrt.
  const userId = await neuerNutzer();
  try {
    const r = await executeSettingsTool(userId, {
      reasoning: "Er will direkter angesprochen werden, aber weiterhin ausfuehrlich.",
      coachStyle: "director",
      replyLength: "lang",
    });
    const p = await getAthleteProfile(userId);
    assert.equal(p.coachStyle, "director");
    assert.equal(p.replyLength, "lang", "die ausdrueckliche Angabe wurde von der Vorbelegung ueberschrieben");
    assert.ok(
      !/kommt mit dem Auftreten/.test(r),
      `das Ergebnis meldet eine Vorbelegung, die gar nicht stattfand: ${r.slice(0, 200)}`,
    );
    assert.ok(!/Antwortlaenge → kurz/.test(r), "das Ergebnis nennt eine Laenge, die nicht gespeichert wurde");
  } finally {
    await db.delete(users).where(eq(users.id, userId));
  }
});

test("WERKZEUG: nur die Laenge genannt — der Charakter bleibt", async () => {
  const userId = await neuerNutzer({ coachStyle: "companion" });
  try {
    await executeSettingsTool(userId, { reasoning: "Er will kuerzere Antworten.", replyLength: "kurz" });
    const p = await getAthleteProfile(userId);
    assert.equal(p.coachStyle, "companion", "der Charakter wurde mitgeaendert");
    assert.equal(p.replyLength, "kurz");
  } finally {
    await db.delete(users).where(eq(users.id, userId));
  }
});

test("WERKZEUG: ein unbekannter Charakter belegt gar nichts vor", async () => {
  // Der Wert wird abgelehnt — dann darf auch die Laenge nicht wandern, sonst
  // aendert ein Tippfehler des Modells still eine Einstellung.
  const userId = await neuerNutzer({ replyLength: "lang" });
  try {
    await executeSettingsTool(userId, { reasoning: "Test", coachStyle: "streng" });
    const p = await getAthleteProfile(userId);
    assert.equal(p.replyLength, "lang", "ein abgelehnter Charakter hat die Laenge veraendert");
  } finally {
    await db.delete(users).where(eq(users.id, userId));
  }
});

test("FORMULAR: die Bedingung vergleicht mit dem Bestand", () => {
  // Das Formular schickt IMMER alle drei Felder mit. Ohne Vergleich wuerde
  // eine bewusst gesetzte Laenge bei jedem Speichern ueberschrieben — die
  // Bedingung "nur wenn der Stil wechselt UND die Laenge gleich bleibt" ist
  // deshalb der eigentliche Schutz, nicht die Vorbelegung selbst.
  const a = readFileSync(new URL("../lib/actions.ts", import.meta.url), "utf8");
  const block = a.slice(a.indexOf("export async function updateProfile"), a.indexOf("revalidatePath(\"/\")"));
  assert.match(block, /getAthleteProfile\(user\.sub\)/, "das alte Profil wird nicht geladen");
  assert.match(block, /alt\.coachStyle !== neuerStil/, "es wird nicht auf einen Stilwechsel geprueft");
  assert.match(block, /alt\.replyLength === gewaehlteLaenge/, "es wird nicht geprueft, ob die Laenge unberuehrt ist");
  assert.match(block, /stilGewechselt && laengeUnberuehrt/, "die beiden Bedingungen sind nicht verknuepft");
  // Und der Rueckfall: ohne lesbares Profil wird NICHT vorbelegt.
  assert.match(block, /alt != null/, "ohne Profil koennte blind vorbelegt werden");
});

// Die drei Tests zum Chat-Kennenlernen (Charakterfrage vor dem Abschluss,
// keine extra Laengen-Anweisung, das Netz fuer die uebersprungene Frage) sind
// mit AUFTRAG-ONBOARDING weggefallen: die Charakterwahl ist Schritt 7 der
// Einrichtung auf /einrichten und damit per Ablauf garantiert, nicht per
// Prompt — siehe tests/einrichten.test.mjs.

test("der Wiederholungsversuch des Morgengrusses rettet die Morgenzahlen", () => {
  // Die feste "Hoechstens 5 kurze Saetze" ueberstimmt dort bewusst die
  // eingestellte Laenge — sie laeuft nur nach einer ABGESCHNITTENEN Antwort,
  // und dann ist eine vollstaendige kurze Nachricht besser als ein zweiter
  // halber Satz. Was NICHT wegfallen darf, sind die Pflichtzahlen aus R-50.
  const b = readFileSync(new URL("../lib/briefing.ts", import.meta.url), "utf8");
  const zeile = b.match(/WICHTIG: Hoechstens 5 kurze Saetze[^"]*/);
  assert.ok(zeile, "der Wiederholungs-Zusatz wurde nicht gefunden");
  assert.match(zeile[0], /Morgenzahlen/, "der zweite Versuch darf die Pflichtzahlen wegkuerzen");
});
