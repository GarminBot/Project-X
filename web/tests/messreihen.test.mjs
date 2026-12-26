// Messreihen, die kein Geraet liefert (R-131): «Messreihen als Tabelle» und der Weg dorthin.
//
// Vorher stand jede Koerperanalyse als Notiz mit rund fuenfzehn Zahlen im Gedaechtnis: vor jeder
// Antwort gelesen, aber kein Verlauf daraus zu sehen. Geprueft wird, dass jede Zahl an ihren Ort
// kommt (Gewicht in den Tag, Magermasse in die Reihe), dass keine erfundene hineinkommt und dass
// sie dort ausgeblendet ist, wo es sein Gewicht auch ist (RF-12). Alle Werte hier sind erfunden.
import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";

for (const z of readFileSync(new URL("../.env.local", import.meta.url), "utf8").split("\n")) {
  if (z.startsWith("DATABASE_URL=")) process.env.DATABASE_URL = z.slice("DATABASE_URL=".length).trim().replace(/^"|"$/g, "");
}
if (!/@(localhost|127\.0\.0\.1)/.test(process.env.DATABASE_URL ?? "")) throw new Error("Dieser Test schreibt — er laeuft nur gegen eine lokale Datenbank.");
process.env.ENCRYPTION_KEY ??= "0".repeat(64);

const { and, eq } = await import("drizzle-orm");
const { db } = await import("../db/index.ts");
const { athleteProfiles, coachMessages, healthMetrics, memoryEntries, users } = await import("../db/schema.ts");
const { eingetragenText, istKoerperwert, messreihen, messreihenBlock, messreihenZurFrage, nochNichtEingetragen, reihenZeile, werteAusEingabe, werteZumLoeschen } = await import("../lib/messreihen.ts");
const { STARTWERTE } = await import("../lib/startwerte.ts");
const { KOERPERKOMPOSITION_HINWEIS } = await import("../lib/koerperkomposition.ts");
const { HEALTH_LOG_TOOL, executeHealthLogTool } = await import("../lib/healthLogTool.ts");
const { belegAus } = await import("../lib/wertBeleg.ts");
const { nurBelegteWerte } = await import("../lib/wertBelegWerkzeuge.ts");
const { dispatchCoachTool } = await import("../lib/coachTools.ts");
const { executeMemoryTool } = await import("../lib/memoryTool.ts");
const { buildAthleteContext, jetztBlock } = await import("../lib/coach.ts");
const { gesundheitText, profilText } = await import("../lib/mcp/lesen.ts");
const { ablehnungWiderspruch } = await import("../lib/engines/speicherBehauptung.ts");
const { getAthleteProfile, getMemoryEntries, getMesswerte, resetCoachKnowledge, speichereMesswerte } = await import("../lib/repo.ts");
const { todayIsoZurich, shiftIsoDate } = await import("../lib/time.ts");

const HEUTE = "2026-10-31";
const w = (groesse, wert, einheit, datum = "2026-10-25") => ({ datum, groesse, wert, einheit });
const lies = (roh, bestand = [], tag = HEUTE) => werteAusEingabe(roh, { heute: HEUTE, tag, bestand });

// ── LESEN, WAS DAS MODELL SCHICKT ───────────────────────────────────────────

test("eine Koerperanalyse: Gewicht und Koerperfett gehen in den Tag, der Rest in die Reihen", () => {
  const r = lies([
    { groesse: "Gewicht", wert: 74.2, einheit: "kg" },
    { groesse: "Körperfett", wert: 16.5, einheit: "%" },
    { groesse: "Körperfett", wert: 12.2, einheit: "kg" },
    { groesse: "Magermasse", wert: "58,9 kg", einheit: "kg" },
    { groesse: "Skelettmuskelmasse (kg)", wert: 33.1 },
    { groesse: "Viszeralfett-Index", wert: 4 },
    { groesse: "Ruhepuls", wert: 47.6 },
    { groesse: "HRV", wert: 61, einheit: "ms", date: "2026-10-30" },
  ]);
  assert.deepEqual(Object.fromEntries(r.tage), { [HEUTE]: { weightKg: 74.2, bodyFatPct: 16.5, restingHr: 48 }, "2026-10-30": { hrv: 61 } });
  assert.deepEqual(r.werte, [w("Fettmasse", 12.2, "kg", HEUTE), w("Magermasse", 58.9, "kg", HEUTE), w("Skelettmuskelmasse", 33.1, "kg", HEUTE), w("Viszeralfett-Index", 4, "", HEUTE)]);
  assert.deepEqual(r.abgelehnt, []);
});

test("dieselbe Groesse anders geschrieben bleibt eine Reihe, zwei Einheiten werden nie eine", () => {
  const bestand = [w("Bauchumfang", 84, "cm"), w("Muskelmasse", 33, "kg")];
  const r = lies(
    [
      { groesse: "bauch-umfang (cm)", wert: 83.5 },
      { groesse: "Muskelmasse", wert: 44.6, einheit: "Prozent" },
      { groesse: "muskelmasse", wert: 33.4 },
      { groesse: "Muskelmasse Beine", wert: 18, einheit: "kg" },
    ],
    bestand,
  );
  assert.deepEqual(
    r.werte.map(({ groesse, einheit, wert }) => [groesse, einheit, wert]),
    [["Bauchumfang", "cm", 83.5], ["Muskelmasse (%)", "%", 44.6], ["Muskelmasse", "kg", 33.4], ["Muskelmasse Beine", "kg", 18]],
  );
});

test("was nicht passt, kommt einzeln und mit Grund zurueck, der Rest steht", () => {
  const r = lies([
    { groesse: "Magermasse", wert: 60, einheit: "kg" },
    { groesse: "Magermasse", wert: 61, einheit: "kg" },
    { groesse: "Laktat", wert: "zwischen 2 und 4", einheit: "mmol" },
    { groesse: "Laktat", wert: 3.1, einheit: "mmol", date: "2026-02-30" },
    { groesse: "Laktat", wert: 3.2, einheit: "mmol", date: "2026-11-01" },
    { groesse: "Schlaf", wert: 7.5, einheit: "h" },
    { groesse: "Gewicht", wert: 160, einheit: "lbs" },
    { groesse: "Gewicht", wert: 7.4, einheit: "kg" },
    { wert: 12 },
    "Magermasse 60",
  ]);
  assert.deepEqual(r.werte, [w("Magermasse", 60, "kg", HEUTE)]);
  assert.equal(r.tage.size, 0);
  const gruende = r.abgelehnt;
  for (const [i, muster] of [
    /Magermasse 61 .*steht zweimal da, 60 genommen/,
    /Laktat zwischen 2 und 4 .*keine Zahl/,
    /Laktat 3\.1 \(2026-02-30\): kein gültiges Datum/,
    /Laktat 3\.2 \(2026-11-01\): liegt in der Zukunft/,
    /Schlaf 7\.5 .*gehört ins Feld sleepHours/,
    /Gewicht 160 .*Gewicht nur in kg/,
    /Gewicht 7\.4 .*unplausibel \(erwartet .*kg/,
    /ein Wert ohne groesse/,
  ].entries()) assert.match(gruende[i], muster);
  // Eine nackte Zeichenkette ist ein Name ohne Zahl.
  assert.match(gruende[8], /Magermasse 60 ohne Wert .*keine Zahl/);
  assert.equal(gruende.length, 9);
});

test("die Liste als JSON-Text wird gelesen, keine Liste und zu viele Werte sind ein Fehler", () => {
  assert.deepEqual(lies(JSON.stringify([{ groesse: "Laktat", wert: 2.1, einheit: "mmol/L" }])).werte, [w("Laktat", 2.1, "mmol/l", HEUTE)]);
  assert.match(lies({ groesse: "Laktat", wert: 2 }).fehler, /muss eine Liste sein/);
  assert.match(lies("Magermasse 60").fehler, /muss eine Liste sein/);
  assert.match(lies(Array.from({ length: 201 }, () => ({ groesse: "Laktat", wert: 2 }))).fehler, /höchstens 200 Werte/);
});

test("loeschen: nur, was eindeutig ist; sonst kommt zurueck, was dasteht", () => {
  const bestand = [w("Magermasse", 58, "kg", "2026-10-18"), w("Magermasse", 59, "kg"), w("Laktat", 2.4, "mmol/l", "2026-09-01"), w("Bauchumfang", 84, "cm", "2025-10-01")];
  const weg = (roh, tag = null, koerperAus = false) => werteZumLoeschen(roh, { heute: HEUTE, tag, bestand, koerperAus });
  assert.deepEqual(weg([{ groesse: "magermasse", wert: 58, date: "2026-10-18" }]), { weg: [bestand[0]], offen: [] });
  assert.deepEqual(weg([{ groesse: "Laktat", wert: 2.4 }]), { weg: [bestand[2]], offen: [] });
  assert.deepEqual(weg([{ groesse: "Magermasse", wert: 59 }], "2026-10-25").weg, [bestand[1]]);
  assert.deepEqual(weg([{ groesse: "Magermasse", wert: 59 }]), { weg: [], offen: ["Welcher Wert? Magermasse (kg): 58 (18.10.) → 59 (25.10.)"] });
  assert.deepEqual(weg([{ groesse: "Bauchumfang", wert: 84, date: "2026-10-25" }]).offen, ["Am 2026-10-25 steht kein Wert, da ist Bauchumfang (cm): 84 (01.10.2025)"]);
  assert.match(weg([{ groesse: "Gewicht", wert: 74 }]).offen[0], /steht beim Tag, lösch ihn mit delete und date, ohne werte/);
  assert.deepEqual(weg([{ groesse: "Wadenumfang", wert: 38 }]).offen, ["Wadenumfang: dazu ist nichts gespeichert"]);
  // Ausgeblendet: welcher Tag, aber keine Zahl.
  assert.deepEqual(weg([{ groesse: "Magermasse", wert: 1 }], null, true).offen, ["Welcher Wert? Magermasse vom 18.10., 25.10."]);
});

// ── WAS DER COACH ZU LESEN BEKOMMT ──────────────────────────────────────────

test("je Groesse eine Zeile in zeitlicher Folge, die zuletzt gemessene zuerst; lange Reihen gekuerzt", () => {
  const viele = [5, 1, 4, 2, 3, 6].map((m) => w("Laktat", m + 0.123, "mmol/l", `2026-0${m}-10`));
  const reihen = messreihen([...viele, w("Magermasse", 58, "kg", "2025-10-18"), w("Magermasse", 59, "kg"), w("Bauchumfang", 84, "cm")]);
  assert.deepEqual(reihen.map((r) => r.groesse), ["Magermasse", "Bauchumfang", "Laktat"]);
  assert.equal(reihenZeile(reihen[0], HEUTE, 4), "Magermasse (kg): 58 (18.10.2025) → 59 (25.10.)");
  assert.equal(reihenZeile(reihen[2], HEUTE, 3), "Laktat (mmol/l): 1.12 (10.01.) … 5.12 (10.05.) → 6.12 (10.06.)");
  assert.equal(reihenZeile(messreihen([w("Muskelmasse (%)", 44, "%")])[0], HEUTE, 4), "Muskelmasse (%): 44 (25.10.)");
});

const analyse = (datum, versatz = 0) =>
  ["Magermasse", "Fettmasse", "Skelettmuskelmasse", "Körperwasser", "Mineralmasse", "Knochenmasse", "Muskelmasse Torso", "Muskelmasse Bein links", "Muskelmasse Bein rechts", "Muskelmasse Arm links", "Muskelmasse Arm rechts", "Fettmasse Torso", "Fettmasse Beine", "Fettmasse Arme", "Zellmasse"].map((g, i) =>
    w(g, 20 + i + versatz, "kg", datum),
  );

test("der Block bleibt unter seiner Grenze und nennt beim Namen, was keinen Platz hat; auf die Frage kommt es ganz", () => {
  const werte = ["2026-08-02", "2026-08-30", "2026-09-13", "2026-09-27", "2026-10-11", "2026-10-25"].flatMap((d, i) => analyse(d, i / 10));
  const block = messreihenBlock(werte, { heute: HEUTE });
  assert.match(block, /^## Messreihen \(von ihm, nicht vom Geraet; Neues mit log_health_metric werte\)\n- /);
  assert.ok(block.length < STARTWERTE.messreihen.zeichen + 450, `${block.length} Zeichen`);
  for (const { groesse } of analyse("2026-10-25")) assert.ok(block.includes(groesse), `${groesse} fehlt ganz`);
  const dazu = /- Dazu gemessen: (.+)\. Die Zahlen/.exec(block)[1].split(", ");
  assert.ok(dazu.length > 0 && dazu.length < 15);
  // Gezeigt sind der erste und die letzten Werte: nach der Reihe gefragt, kommen alle sechs.
  const einzeln = messreihenZurFrage(werte, `Wie hat sich ${dazu[0]} entwickelt?`, { heute: HEUTE });
  assert.equal((einzeln.split("\n").find((z) => z.startsWith(`- ${dazu[0]} (kg)`)).match(/→/g) ?? []).length, 5);
  const alles = messreihenZurFrage(werte, "Was sagt meine letzte Körperanalyse?", { heute: HEUTE }).split("\n");
  assert.equal(alles.length, 15);
});

test("zur Frage kommt nur dazu, was oben fehlt oder gekuerzt ist, und nur, wonach er fragt", () => {
  const werte = [w("Fettmasse", 12, "kg", "2026-10-18"), w("Fettmasse", 11.8, "kg"), ...[1, 2, 3, 4, 5, 6].map((m) => w("Laktat", m, "mmol/l", `2026-0${m}-10`))];
  const zur = (frage) => messreihenZurFrage(werte, frage, { heute: HEUTE });
  assert.match(zur("Wie war mein Laktat im Frühling?"), /^- Laktat \(mmol\/l\): 1 \(10\.01\.\) → 2 .* → 6 \(10\.06\.\)$/);
  // Steht die Reihe schon ganz im Block, kommt sie nicht ein zweites Mal.
  assert.equal(zur("Und mein Fett?"), "");
  assert.equal(zur("Wie wird das Wetter morgen?"), "");
  assert.equal(zur(""), "");
  assert.equal(messreihenZurFrage([], "Laktat?", { heute: HEUTE }), "");
  assert.equal(messreihenBlock([], { heute: HEUTE }), "");
});

test("RF-12: ausgeblendet sind die Koerperwerte, Laktat bleibt", () => {
  const werte = [w("Magermasse", 51, "kg"), w("Bauchumfang", 70, "cm"), w("Laktat", 2.2, "mmol/l")];
  const block = messreihenBlock(werte, { heute: HEUTE, koerperAus: true });
  assert.match(block, /Laktat \(mmol\/l\): 2\.2/);
  assert.doesNotMatch(block, /Magermasse|Bauchumfang|51|70/);
  assert.equal(messreihenZurFrage(werte, "Zeig mir alle Messwerte", { heute: HEUTE, koerperAus: true }), "");
  for (const g of ["Wadenumfang", "Hüfte", "Körperwasser", "Viszeralfett-Index", "Muskelmasse (%)", "BMI"]) assert.ok(istKoerperwert(g), g);
  for (const g of ["Laktat", "Sprunghöhe", "Griffkraft", "Blutzucker", "Ferritin"]) assert.ok(!istKoerperwert(g), g);
  // Beim Eintragen nennt die Antwort den frueheren Wert, ausser er ist ausgeblendet.
  const neu = [w("Magermasse", 52, "kg", HEUTE)];
  assert.equal(eingetragenText(neu, werte, { heute: HEUTE, koerperAus: false }), "Magermasse 52 kg (25.10.: 51)");
  assert.equal(eingetragenText(neu, werte, { heute: HEUTE, koerperAus: true }), "Magermasse 52 kg");
});

// ── NUR, WAS ER GENANNT HAT ─────────────────────────────────────────────────

const pruefe = (input, aktuell, verlauf = [], anhang = false) => nurBelegteWerte("log_health_metric", input, belegAus(aktuell, verlauf, anhang));
const user = (content) => ({ role: "user", content });
const coach = (content) => ({ role: "assistant", content });

test("eine Zahl, die er nicht genannt hat, wird nicht gespeichert, die uebrigen schon", () => {
  const werte = [{ groesse: "Magermasse", wert: 58.9 }, { groesse: "Fettmasse", wert: 12.2 }, { groesse: "Laktat", wert: "unbekannt" }];
  const r = pruefe({ action: "add", werte }, "Magermasse heute 58,9 kg");
  // Was keine Zahl ist, beurteilt das Werkzeug.
  assert.deepEqual(r.input.werte, [werte[0], werte[2]]);
  assert.equal(r.leer, false);
  assert.match(r.abgelehnt.join(" "), /NICHT gespeichert, weil er diese Zahlen nicht genannt hat: Fettmasse 12\.2\. Frag ihn danach/);
  const nichts = pruefe({ action: "add", werte: JSON.stringify([werte[1]]) }, "Ich war heute auf der Waage");
  assert.deepEqual([nichts.leer, "werte" in nichts.input], [true, false]);
});

test("frueher genannt, vom Coach vorgelesen und bejaht, oder im Bild: das zaehlt", () => {
  const input = { action: "add", werte: [{ groesse: "Fettmasse", wert: 12.2 }] };
  const steht = (r) => r.abgelehnt.length === 0 && r.input.werte?.length === 1;
  assert.ok(steht(pruefe(input, "Trag das bitte ein", [user("Fettmasse 12.2, Rest wie immer"), coach("Danke!")])));
  assert.ok(steht(pruefe(input, "Ja genau", [user("Schau mal"), coach("Lese ich richtig: Fettmasse 12.2 kg?")])));
  assert.ok(!steht(pruefe(input, "Wie war mein Lauf?", [user("Schau mal"), coach("Lese ich richtig: Fettmasse 12.2 kg?")])));
  assert.ok(steht(pruefe(input, "Hier die Analyse", [], true)));
  // Loeschen braucht keine genannte Zahl.
  assert.deepEqual(pruefe({ ...input, action: "delete" }, "Lösch das wieder").input.werte, input.werte);
});

// ── DER GANZE WEG ───────────────────────────────────────────────────────────

const heute = todayIsoZurich();
const vor = (n) => shiftIsoDate(heute, -n);

async function konto(t, profil = {}) {
  const [u] = await db.insert(users).values({ email: `mess-${randomUUID()}@test.local`, name: "Testkonto" }).returning({ id: users.id });
  t.after(() => db.delete(users).where(eq(users.id, u.id)));
  await getAthleteProfile(u.id);
  if (Object.keys(profil).length > 0) await db.update(athleteProfiles).set(profil).where(eq(athleteProfiles.userId, u.id));
  return u.id;
}
const tag = async (userId, date) => (await db.select().from(healthMetrics).where(and(eq(healthMetrics.userId, userId), eq(healthMetrics.date, date))))[0];
const stand = async (userId) => (await getMesswerte(userId)).map((x) => `${x.datum} ${x.groesse} ${x.wert} ${x.einheit}`.trim());

test("eintragen, berichtigen, loeschen: die Reihe steht in der Tabelle, Gewicht und Koerperfett beim Tag", async (t) => {
  const userId = await konto(t);
  const erste = await executeHealthLogTool(userId, { action: "add", date: vor(7), werte: [{ groesse: "Magermasse", wert: 58.4, einheit: "kg" }] });
  assert.equal(erste, `Für ${vor(7)} eingetragen: Magermasse 58.4 kg.`);
  const zweite = await executeHealthLogTool(userId, {
    action: "add",
    werte: [
      { groesse: "Gewicht", wert: 74.2, einheit: "kg" },
      { groesse: "Körperfett", wert: 16.5, einheit: "%" },
      { groesse: "Magermasse", wert: 58.9, einheit: "kg" },
      { groesse: "Magermasse", wert: 58.6, einheit: "kg", date: "2099-01-01" },
    ],
  });
  assert.match(zweite, new RegExp(`^Für ${heute} eingetragen: Magermasse 58\\.9 kg \\(\\d\\d\\.\\d\\d\\.(?:\\d{4})?: 58\\.4\\), Gewicht 74\\.2 kg, Körperfett 16\\.5 %\\. Nicht eingetragen: .*Zukunft\\. Frag bei diesen nach\\.$`));
  const z = await tag(userId, heute);
  assert.deepEqual([z.weightKg, z.bodyFatPct, z.source], [74.2, 16.5, "Manuell"]);

  // Derselbe Tag nochmals: eine Berichtigung, kein zweiter Wert.
  await executeHealthLogTool(userId, { action: "add", werte: [{ groesse: "magermasse (kg)", wert: 58.8 }] });
  assert.deepEqual(await stand(userId), [`${vor(7)} Magermasse 58.4 kg`, `${heute} Magermasse 58.8 kg`]);

  // «Lösch das Gewicht von heute» nimmt die Reihe nicht mit, sagt aber, dass sie noch dasteht.
  assert.match(await executeHealthLogTool(userId, { action: "delete" }), /entfernt\..*Vom selben Tag stehen noch da: Magermasse\. Sollen sie auch weg, nenn sie in werte\./);
  assert.match(await executeHealthLogTool(userId, { action: "delete", werte: [{ groesse: "Magermasse", wert: 58.8 }] }), /^Nichts gelöscht\. Welcher Wert\? Magermasse \(kg\): 58\.4 .* → 58\.8 \(\d\d\.\d\d\.\)\.$/);
  assert.equal(await executeHealthLogTool(userId, { action: "delete", date: heute, werte: [{ groesse: "Magermasse", wert: 58.8 }] }), `Gelöscht: Magermasse vom ${heute}.`);
  assert.deepEqual(await stand(userId), [`${vor(7)} Magermasse 58.4 kg`]);
});

test("neben den Messwerten geht nichts verloren, und eine leere Liste behauptet nichts", async (t) => {
  const userId = await konto(t);
  const antwort = await executeHealthLogTool(userId, { action: "add", weightKg: 73.9, reihe: null, symptomfrei: false, symptome: {}, werte: [{ groesse: "Bauchumfang", wert: 84, einheit: "cm" }] });
  assert.match(antwort, /^Für \S+ eingetragen: Bauchumfang 84 cm\.\nFür \S+ eingetragen: 73\.9 kg\./);
  assert.equal((await tag(userId, heute)).weightKg, 73.9);
  // Manche Modelle fuellen jedes Feld: leere machen aus dem Aufruf keinen zweiten.
  const nur = await executeHealthLogTool(userId, { action: "add", symptomfrei: false, symptome: {}, reihe: [], werte: [{ groesse: "Laktat", wert: 2.2, einheit: "mmol" }] });
  assert.equal(nur, `Für ${heute} eingetragen: Laktat 2.2 mmol/l.`);
  assert.equal(await executeHealthLogTool(userId, { action: "add", werte: [] }), "Nichts eingetragen. Die Liste war leer.");
  assert.match(await executeHealthLogTool(userId, { action: "add", werte: "84" }), /^Nichts eingetragen: werte muss eine Liste sein/);
});

test("ueber den Chat zaehlt nur, was er genannt hat, und der Vollzug ohne Eintrag faellt auf", async (t) => {
  const userId = await konto(t);
  const ruf = (text, werte) => dispatchCoachTool(userId, { type: "tool_use", id: "t", name: "log_health_metric", input: { action: "add", werte } }, text, false);
  await db.insert(coachMessages).values({ userId, role: "user", content: "Magermasse 58,9 und Bauch 84 cm" });
  const gut = await ruf("Magermasse 58,9 und Bauch 84 cm", [{ groesse: "Magermasse", wert: 58.9, einheit: "kg" }, { groesse: "Bauchumfang", wert: 84, einheit: "cm" }, { groesse: "Fettmasse", wert: 11.1, einheit: "kg" }]);
  assert.deepEqual((await stand(userId)).sort(), [`${heute} Bauchumfang 84 cm`, `${heute} Magermasse 58.9 kg`]);
  assert.match(JSON.stringify(gut), /nicht genannt hat: Fettmasse 11\.1/);
  assert.doesNotMatch(JSON.stringify(gut), /In seiner Nachricht/);

  // Zwei Messungen in einer Nachricht: was der Coach auslaesst, sagt ihm das Werkzeug, bis alles steht.
  const zwei = "Heute 62,4 kg, Körperfett 23,1 % und Magermasse 48,0 kg. Am 1. November waren es 63,1 kg, 24,0 % und 47,6 kg, Ziel bleibt 60 kg.";
  await db.insert(coachMessages).values({ userId, role: "user", content: zwei });
  const analyse = (date, kg, fett, mager) => [["Gewicht", kg, "kg"], ["Körperfett", fett, "%"], ["Magermasse", mager, "kg"]].map(([groesse, wert, einheit]) => ({ groesse, wert, einheit, date }));
  assert.match(JSON.stringify(await ruf(zwei, analyse(heute, 62.4, 23.1, 48))), /In seiner Nachricht stehen dazu noch: 63,1 kg, 24,0 %, 47,6 kg, 60 kg\. Gehört das zu einer weiteren Messung, trag es jetzt mit deren date ein/);
  assert.match(JSON.stringify(await ruf(zwei, analyse(vor(40), 63.1, 24, 47.6))), /stehen dazu noch: 60 kg\./);
  assert.match(JSON.stringify(await ruf(zwei, [{ groesse: "Zielgewicht", wert: 60, einheit: "kg" }])), /eingetragen: Zielgewicht 60 kg\.["\\]/);
  // Manche Modelle schicken die Liste als Text: was darin steht, ist eingetragen und fehlt nicht.
  assert.equal(await executeHealthLogTool(userId, { action: "add", werte: '[{"groesse":"Taille","wert":71,"einheit":"cm"}]' }, "Taille 71 cm"), `Für ${heute} eingetragen: Taille 71 cm.`);
  assert.deepEqual(nochNichtEingetragen("Taille 71 cm, 23,1 % Fett, der Hügel hat eine 8 %ige Steigung.", [71]), ["23,1 %"]);

  // Daneben ist etwas gelungen: dann muss der Satz vom Messwert handeln, um zu gelten.
  const nein = [{ name: "log_health_metric", text: await executeHealthLogTool(userId, { action: "add", werte: "58,9" }) }, { name: "log_training", text: "RPE 6 gespeichert." }];
  assert.equal(ablehnungWiderspruch("Deine Körperanalyse habe ich eingetragen.", nein).length, 1);
  assert.equal(ablehnungWiderspruch("Den Wochenumfang habe ich angepasst.", nein).length, 0);
});

test("eine Koerperanalyse kommt nicht mehr als Notiz ins Gedaechtnis", async (t) => {
  const userId = await konto(t);
  const add = (content, rest = {}) => executeMemoryTool(userId, { action: "add", content, ...rest }, "");
  assert.match(await add("Körperanalyse vom 12.10.: Gewicht 74.2 kg, KFA 16.5 %, Magermasse 58.9 kg, Muskelmasse 33 kg", { art: "angabe" }), /NICHT gespeichert: das sind Messwerte.*log_health_metric unter werte/);
  assert.match(await add("Gewicht heute 70 kg", { art: "messwert" }), /NICHT gespeichert/);
  assert.equal((await getMemoryEntries(userId)).length, 0);
  // Eine Angabe ueber seine Waage ist keine Messung.
  assert.doesNotMatch(await add("Misst sein Körperfett mit der Waage im Gym, nicht mit der Uhr", { art: "angabe" }), /NICHT gespeichert/);
  assert.equal((await getMemoryEntries(userId)).length, 1);
});

const kontext = (profile, messwerte, compact = true) => buildAthleteContext({ profile, memory: [], messwerte, activities: [], healthDays: [], zyklusTage: [], krankheitsVorher: [], races: [], plan: [], compact, mahlzeitenFenster: [] });

test("im Gespraech steht die Reihe da, nach ihr gefragt ganz; ausgeblendet bleibt sie ueberall", async (t) => {
  const userId = await konto(t);
  const reihe = [60, 50, 40, 30, 20, 10, 0].map((n, i) => ({ datum: vor(n), groesse: "Magermasse", wert: 58 + i / 10, einheit: "kg" }));
  await speichereMesswerte(userId, reihe);
  const messwerte = await getMesswerte(userId);
  const profile = await getAthleteProfile(userId);
  const text = kontext(profile, messwerte);
  assert.match(text, /\n\n## Messreihen \(von ihm.*\n- Magermasse \(kg\): 58 \(.*\) … 58\.4 /);
  // Ohne Messreihen bleibt der Kontext Zeichen fuer Zeichen, wie er war.
  assert.equal(kontext(profile, []), kontext(profile, undefined));
  assert.doesNotMatch(kontext(profile, []), /Messreihen/);
  const frage = "Wie entwickelt sich meine Magermasse?";
  const zur = (p) => jetztBlock(p, null, { memory: [], messwerte, frage });
  assert.match(zur(profile), /\n\n## Dazu gemessen\n- Magermasse \(kg\): 58 \(.*→ 58\.6 /);

  const aus = { ...profile, sex: "w", redsVerdachtSeit: new Date(), koerperkompositionGeklaertAm: null };
  for (const [wo, s] of [["Kontext", kontext(aus, messwerte)], ["Frage", zur(aus)]]) assert.doesNotMatch(s, /Magermasse \(kg\)/, wo);
});

// Der Chat baut seinen Kontext an drei Stellen (Messenger, Web, Messroute): fehlt eine, fehlen die Werte dort still.
test("Messenger, Web und Messroute geben die Messreihen an Kontext und Frageteil", () => {
  for (const datei of ["../lib/chatbot.ts", "../app/api/coach/route.ts", "../app/api/internal/measure/route.ts"]) {
    const code = readFileSync(new URL(datei, import.meta.url), "utf8");
    assert.match(code, /getMesswerte\(/, datei);
    assert.match(code, /buildAthleteContext\(\{[^}]*\bmemory, messwerte\b/, datei);
    assert.match(code, /jetztBlock\(profile, [^{]*\{ memory, messwerte, frage\b/, datei);
  }
});

test("eine fremde KI-App liest die Reihen im Zeitraum, und nichts, was die App ausblendet", async (t) => {
  const userId = await konto(t, { sex: "w" });
  await executeHealthLogTool(userId, { action: "add", weightKg: 61.3, werte: [{ groesse: "Körperfett", wert: 22.5, einheit: "%" }, { groesse: "Magermasse", wert: 47.5, einheit: "kg" }, { groesse: "Laktat", wert: 2.2, einheit: "mmol/l" }] });
  await speichereMesswerte(userId, [{ datum: vor(100), groesse: "Laktat", wert: 3.3, einheit: "mmol/l" }]);
  const offen = await gesundheitText(userId, {});
  for (const s of [/Gewicht 61\.3 kg/, /Körperfett 22\.5 %/, /Vom Athleten genannt, kein Gerät:/, /Magermasse \(kg\): 47\.5/, /Laktat \(mmol\/l\): 2\.2/]) assert.match(offen, s);
  assert.doesNotMatch(offen, /3\.3/);
  assert.match(await profilText(userId), /61\.3 kg/);
  // Nur eine Reihe im Zeitraum, kein Tag mit Geraetewerten.
  assert.match(await gesundheitText(userId, { von: vor(101), bis: vor(99) }), /Laktat \(mmol\/l\): 3\.3/);

  await db.update(athleteProfiles).set({ redsVerdachtSeit: new Date() }).where(eq(athleteProfiles.userId, userId));
  const aus = await gesundheitText(userId, {});
  assert.doesNotMatch(aus, /61\.3|22\.5|47\.5/);
  assert.match(aus, /Laktat \(mmol\/l\): 2\.2/);
  assert.ok(aus.includes(KOERPERKOMPOSITION_HINWEIS));
  assert.doesNotMatch(await profilText(userId), /61\.3/);
});

test("«Neu anfangen» loescht das Gedaechtnis, aber keine Messwerte", async (t) => {
  const userId = await konto(t);
  await speichereMesswerte(userId, [{ datum: heute, groesse: "Laktat", wert: 2.2, einheit: "mmol/l" }]);
  await db.insert(memoryEntries).values({ userId, content: "Mag keine Intervalle", source: "coach-memo" });
  await resetCoachKnowledge(userId);
  assert.deepEqual([(await getMemoryEntries(userId)).length, (await getMesswerte(userId)).length], [0, 1]);
});

test("auf /profil: jede Reihe zum Loeschen, ausgeblendet mit Hinweis, ohne Messwerte nichts", () => {
  const { voll, aus, leer } = JSON.parse(execFileSync(process.execPath, ["--import", "tsx", "tests/messreihenProfilRender.mjs"], { cwd: new URL("..", import.meta.url), encoding: "utf8" }));
  assert.match(voll, /2 Messreihen/);
  assert.match(voll, /Magermasse \(kg\): 58 \(18\.10\.\) → 59 \(25\.10\.\)/);
  assert.equal((voll.match(/>Löschen</g) ?? []).length, 2);
  assert.doesNotMatch(aus, /Magermasse/);
  assert.match(aus, /Laktat/);
  assert.ok(aus.includes(KOERPERKOMPOSITION_HINWEIS));
  assert.ok(!voll.includes(KOERPERKOMPOSITION_HINWEIS));
  assert.equal(leer, "");
});

test("das Schema verlangt Groesse und Zahl, und der Text sagt, wohin eine Koerperanalyse gehoert", () => {
  const { items, description } = HEALTH_LOG_TOOL.input_schema.properties.werte;
  assert.deepEqual(items.required, ["groesse", "wert"]);
  assert.equal(items.additionalProperties, false);
  assert.match(description, /Koerperanalyse gehoert GANZ hierher.*nie als Text ins Gedaechtnis/);
});
