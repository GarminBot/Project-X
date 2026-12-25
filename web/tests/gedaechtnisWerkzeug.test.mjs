// manage_memory mit Art, Thema, Urheber und Ende (R-131), und das Szenario S-24 des Auftrags:
// «Athlet aendert eine Abmachung → Alter Eintrag wird ersetzt; der Coach zitiert ihn nie wieder.»
// Der Weg ist echt: Werkzeug, Datenbank, dann alles, was der Coach und die Planung zu lesen bekommen.
import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";

for (const z of readFileSync(new URL("../.env.local", import.meta.url), "utf8").split("\n")) {
  if (z.startsWith("DATABASE_URL=")) process.env.DATABASE_URL = z.slice("DATABASE_URL=".length).trim().replace(/^"|"$/g, "");
}
if (!/@(localhost|127\.0\.0\.1)/.test(process.env.DATABASE_URL ?? "")) throw new Error("Dieser Test schreibt — er laeuft nur gegen eine lokale Datenbank.");

const { eq } = await import("drizzle-orm");
const { db } = await import("../db/index.ts");
const { coachMessages, memoryEntries, users } = await import("../db/schema.ts");
const { buildAthleteContext, jetztBlock } = await import("../lib/coach.ts");
const { executeMemoryTool } = await import("../lib/memoryTool.ts");
const { dispatchCoachTool } = await import("../lib/coachTools.ts");
const { executePerformanceTool } = await import("../lib/performanceTool.ts");
const { executeSettingsTool } = await import("../lib/settingsTool.ts");
const { addMemoryEntry, getAthleteProfile, getMemoryEntries, getMemoryEntriesAlle } = await import("../lib/repo.ts");
const { todayIsoZurich, shiftIsoDate } = await import("../lib/time.ts");
const heute = todayIsoZurich();
const de = (iso) => iso.split("-").reverse().join(".");

async function konto(t) {
  const [u] = await db.insert(users).values({ email: `ged-${randomUUID()}@test.local`, name: "Gedaechtnis" }).returning({ id: users.id });
  t.after(() => db.delete(users).where(eq(users.id, u.id)));
  await getAthleteProfile(u.id);
  return u.id;
}
const sagt = (userId, content, vorStunden = 1) => db.insert(coachMessages).values({ userId, role: "user", content, createdAt: new Date(Date.now() - vorStunden * 3_600_000) });
const add = (userId, content, rest = {}, athletenText = "") => executeMemoryTool(userId, { action: "add", content, ...rest }, athletenText);
const einer = async (userId, stueck) => (await getMemoryEntriesAlle(userId)).find((e) => e.content.includes(stueck));

test("S-24: er aendert eine Abmachung, und die alte steht nirgends mehr, wo der Coach oder die Planung liest", async (t) => {
  const userId = await konto(t);
  await add(userId, "Freitag ist fester Ruhetag", { art: "abmachung", thema: "Ruhetag Freitag", urheber: "athlet" }, "Am Freitag will ich Ruhetag");
  const antwort = await add(userId, "Freitag wird neu Schwimmen, der Ruhetag wandert auf Montag", { art: "abmachung", thema: "ruhetag freitag", urheber: "athlet" }, "Freitag will ich neu schwimmen, Ruhetag am Montag");
  // Die Antwort nennt den ersetzten Satz ganz: war das Thema zu weit gefasst, kann der Coach es richten.
  assert.match(antwort, /Zum Thema «ruhetag freitag» gilt nur noch das Neue\. Ersetzt: «Freitag ist fester Ruhetag»/);

  const profile = await getAthleteProfile(userId);
  const memory = await getMemoryEntries(userId);
  const kontext = (compact) => buildAthleteContext({ profile, memory, activities: [], healthDays: [], zyklusTage: [], races: [], plan: [], compact, mahlzeitenFenster: [] });
  const frage = "Ist der Freitag nicht mein fester Ruhetag?";
  const gelesen = {
    chat: kontext(true),
    planung: kontext(false),
    frage: jetztBlock(profile, null, { memory, frage }),
    liste: await executeMemoryTool(userId, { action: "list" }),
    gesucht: await executeMemoryTool(userId, { action: "list", match: "fester Ruhetag" }),
  };
  for (const [wo, text] of Object.entries(gelesen)) assert.doesNotMatch(text, /Freitag ist fester Ruhetag/, wo);
  for (const wo of ["chat", "planung", "liste"]) assert.match(gelesen[wo], /Freitag wird neu Schwimmen/, wo);
  assert.match(gelesen.chat, /\[Abmachung, von ihm, \d{4}-\d{2}-\d{2}, ruhetag freitag\] Freitag wird neu Schwimmen/);

  // Verschwunden ist er nicht: auf /profil sieht der Athlet, was wodurch ersetzt wurde.
  const alt = await einer(userId, "fester Ruhetag");
  assert.deepEqual([alt.ersetztAm, alt.ersetztDurch], [heute, (await einer(userId, "neu Schwimmen")).id]);
});

test("was im festen Teil fehlt, bekommt der Coach zur Frage dazu, hinter dem Zwischenspeicher", async (t) => {
  const userId = await konto(t);
  await addMemoryEntry(userId, "Kein Hallenbad wegen der Schulter", "coach-memo", new Date(Date.now() - 40 * 86_400_000), { gueltigBis: shiftIsoDate(heute, -5) });
  const profile = await getAthleteProfile(userId);
  const memory = await getMemoryEntries(userId);
  const block = (frage) => jetztBlock(profile, null, { memory, frage });
  assert.match(block("Was war nochmals mit dem Hallenbad?"), /## Dazu passend aus dem Gedaechtnis\n- \[.*Kein Hallenbad wegen der Schulter.*UEBERHOLT/);
  assert.doesNotMatch(block("Wie wird das Wetter?"), /Dazu passend/);
});

test("verschiedene Themen stehen nebeneinander, ein zu weites Thema ersetzt nichts", async (t) => {
  const userId = await konto(t);
  await add(userId, "Freitag ist Ruhetag", { thema: "Ruhetag Freitag" });
  await add(userId, "Montag ist Ruhetag", { thema: "Ruhetag Montag" });
  await add(userId, "Kraft am liebsten morgens", { thema: "Kraft" });
  await add(userId, "Kraft ohne Maschinen", { thema: "Kraft" });
  assert.equal((await getMemoryEntries(userId)).length, 4);
});

test("ein Eintrag von Hand bleibt stehen, auch bei gleichem Thema", async (t) => {
  const userId = await konto(t);
  const hand = await addMemoryEntry(userId, "Freitag ist Ruhetag", "manual", undefined, { thema: "Ruhetag Freitag" });
  const antwort = await add(userId, "Freitag neu Training", { thema: "Ruhetag Freitag" });
  assert.doesNotMatch(antwort, /gilt nur noch das Neue/);
  assert.ok((await getMemoryEntries(userId)).some((e) => e.id === hand));
});

test("«er hat es gesagt» nur, wenn er es gesagt hat; sonst steht der Coach als Urheber da und erfaehrt es", async (t) => {
  const userId = await konto(t);
  const urheber = async (stueck) => (await einer(userId, stueck)).urheber;

  // In dieser Nachricht: ein gemeinsames Wort genuegt.
  assert.doesNotMatch(await add(userId, "Schwimmen nur im Freibad", { urheber: "athlet" }, "im Freibad ist es mir lieber"), /Als Urheber steht/);
  assert.equal(await urheber("Freibad"), "athlet");

  // Er hat nur «ja» gesagt: ein Vorschlag, dem er zugestimmt hat, bleibt der Vorschlag des Coachs.
  const ja = await add(userId, "Longrun auf Samstag, Kraft auf Mittwoch", { urheber: "athlet" }, "ja passt");
  assert.match(ja, /Als Urheber steht «coach»: in seinen Nachrichten steht davon nichts\. Sag also nie, er habe es so festgelegt\./);
  assert.equal(await urheber("Longrun auf Samstag"), "coach");

  // Vor zwei Tagen gesagt: dann braucht es zwei gemeinsame Worte.
  await sagt(userId, "Die Rolle im Keller quietscht, darum Radfahren lieber draussen", 48);
  assert.doesNotMatch(await add(userId, "Rolle im Keller quietscht", { urheber: "athlet" }, "merk dir das"), /Als Urheber steht/);
  assert.match(await add(userId, "Radfahren bei Regen kein Problem, auch lange Touren", { urheber: "athlet" }, "ok"), /Als Urheber steht «coach»/);

  // Der Trainer nur, wenn im Gespraech einer vorkommt.
  assert.match(await add(userId, "Umfang hoechstens acht Stunden", { urheber: "trainer" }, "ok"), /Sag also nie, sein Trainer habe es so vorgegeben/);
  assert.doesNotMatch(await add(userId, "Intervalle nur auf der Bahn", { urheber: "trainer" }, "Mein Trainer sagt, Intervalle nur auf der Bahn"), /Als Urheber steht/);
  assert.equal(await urheber("auf der Bahn"), "trainer");

  // Ohne Angabe entscheidet der Satz, und niemand muss belehrt werden.
  assert.doesNotMatch(await add(userId, "Er möchte Volkslieder zum Dehnen"), /Als Urheber steht/);
  assert.equal(await urheber("Volkslieder"), "coach");
});

test("das Ende steht im Feld und im Satz; ein vergangenes oder unlesbares wird nicht gesetzt, und der Coach erfaehrt es", async (t) => {
  const userId = await konto(t);
  const bis = shiftIsoDate(heute, 20);
  await add(userId, "Kein Schwimmen, Hallenbad geschlossen.", { gueltigBis: bis });
  const e = await einer(userId, "Hallenbad");
  assert.equal(e.gueltigBis, bis);
  assert.equal(e.content, `Kein Schwimmen, Hallenbad geschlossen. Gilt bis ${de(bis)}.`);
  assert.equal((await einer(userId, "Hallenbad")).content.match(/Gilt bis/g).length, 1);

  // Um den Jahreswechsel traegt das Modell gern das alte Jahr ein.
  const vorbei = await add(userId, "Prüfungen, wenig Zeit", { gueltigBis: shiftIsoDate(heute, -300) });
  assert.match(vorbei, /ist schon vorbei, der Eintrag steht deshalb ohne Ende da/);
  const p = await einer(userId, "Prüfungen");
  assert.deepEqual([p.gueltigBis, p.content], [null, "Prüfungen, wenig Zeit"]);
  assert.match(vorbei, new RegExp(p.id));
  // Der Weg, den die Antwort nennt, fuehrt zu genau einem gueltigen Eintrag mit dem richtigen Ende.
  await add(userId, "Prüfungen, wenig Zeit", { gueltigBis: bis, ersetzt: [p.id] });
  const gueltig = (await getMemoryEntries(userId)).filter((x) => x.content.startsWith("Prüfungen"));
  assert.deepEqual(gueltig.map((x) => x.gueltigBis), [bis]);
  assert.match(await add(userId, "Bergtraining erst nach der Schneeschmelze", { gueltigBis: "Frühling" }), /konnte ich nicht lesen \(YYYY-MM-DD\)/);

  // Dieselbe Sache nochmals, diesmal ohne Ende: sie gilt wieder unbefristet.
  await addMemoryEntry(userId, "Rolle verliehen", "coach-memo", undefined, { gueltigBis: bis });
  await addMemoryEntry(userId, "Rolle verliehen", "coach-memo");
  assert.deepEqual((await getMemoryEntries(userId)).filter((x) => x.content === "Rolle verliehen").map((x) => x.gueltigBis), [null]);

  // Nur im Satz genannt: das Feld fuellt sich von selbst.
  await add(userId, `Laufbahn gesperrt. Gilt bis ${de(bis)}.`);
  assert.equal((await einer(userId, "Laufbahn")).gueltigBis, bis);
});

test("die Art: Erfundenes wird nicht gespeichert, ein dauerhafter «Verlauf» wird eine Abmachung", async (t) => {
  const userId = await konto(t);
  await add(userId, "Kniebeugen ab jetzt immer mit Pause unten", { art: "verlauf" });
  await add(userId, "Arbeitet im Schichtdienst", { art: "lebensumstand" });
  await add(userId, "Hat zu Hause eine Rolle", { art: "ausruestung" });
  const art = async (s) => (await einer(userId, s)).art;
  assert.deepEqual([await art("Kniebeugen"), await art("Schichtdienst"), await art("Rolle")], ["abmachung", null, "ausruestung"]);
});

test("was die App bei einer Umstellung mitschreibt, ist ein Protokoll des Coachs, keine Abmachung", async (t) => {
  const userId = await konto(t);
  await executeSettingsTool(userId, { replyLength: "kurz", reasoning: "Er will kürzere Antworten, das ist so abgemacht" });
  await executePerformanceTool(userId, { ftpWatts: 240, reasoning: "Rampentest auf der Rolle" });
  for (const stueck of ["Einstellungsänderung:", "Leistungsschwellen"]) {
    const { art, urheber } = await einer(userId, stueck);
    assert.deepEqual([art, urheber], ["verlauf", "coach"], stueck);
  }
});

test("ein mitkopiertes Etikett wird nie Teil des Satzes, sein eigener Text bleibt woertlich", async (t) => {
  const userId = await konto(t);
  const mit = "[Abmachung, von ihm, 2027-03-10] Montag ist Ruhetag";
  for (const quelle of ["chat", "aus-chat", "coach-memo"]) {
    await addMemoryEntry(userId, mit, quelle);
    assert.equal((await getMemoryEntriesAlle(userId)).find((e) => e.source === quelle).content, "Montag ist Ruhetag", quelle);
  }
  await addMemoryEntry(userId, mit, "manual");
  assert.equal((await getMemoryEntriesAlle(userId)).find((e) => e.source === "manual").content, mit);
});

test("list zeigt ganze Texte mit id, findet ohne Umlaut und Gross/Klein, und sagt, wenn es nur vom selben handelt", async (t) => {
  const userId = await konto(t);
  const lang = `Hügelläufe auf der Waldrunde. ${"Dazu ein weiterer Satz mit Einzelheiten. ".repeat(12)}Treffpunkt ist der Brunnen.`;
  await add(userId, lang, { thema: "Huegelrunde" });
  await add(userId, "Freitag ist Ruhetag");
  const treffer = await executeMemoryTool(userId, { action: "list", match: "HUEGELLAEUFE" });
  assert.match(treffer, /^1 Gedächtnis-Eintrag/);
  assert.match(treffer, /- \[id [0-9a-f-]{36} · .* · Huegelrunde\] Hügelläufe[\s\S]*Treffpunkt ist der Brunnen\./);
  assert.match(await executeMemoryTool(userId, { action: "list", match: "huegelrunde" }), /Treffpunkt ist der Brunnen/, "auch am Thema");
  const nah = await executeMemoryTool(userId, { action: "list", match: "Ruhetag am Freitag" });
  assert.match(nah, /^Wörtlich steht "Ruhetag am Freitag" nirgends\. Vom selben Thema:\n.*Freitag ist Ruhetag/);
  assert.match(await executeMemoryTool(userId, { action: "list", match: "Zeppelin" }), /Kein Gedächtnis-Eintrag enthält "Zeppelin"\. Insgesamt sind 2/);
});

test("list bleibt auch bei vielen langen Eintraegen lesbar: jeder kommt vor, die kurzen ganz", async (t) => {
  const userId = await konto(t);
  await db.insert(memoryEntries).values(Array.from({ length: 60 }, (_, i) => ({ userId, source: "coach-memo", content: i % 2 ? `Kurz ${i}.` : `Lang ${i} ${"wort ".repeat(300)}Ende${i}` })));
  const liste = await executeMemoryTool(userId, { action: "list" });
  assert.equal((liste.match(/^- \[id /gm) ?? []).length, 60);
  assert.ok(liste.includes("Kurz 59."));
  assert.ok(liste.length < 20_000, `${liste.length} Zeichen`);
});

test("delete nennt, was der geloeschte Eintrag ersetzt hatte, und trifft zuerst, was gilt", async (t) => {
  const userId = await konto(t);
  await add(userId, "Longrun am Samstag", { thema: "Longrun-Tag" });
  await add(userId, "Longrun am Sonntag", { thema: "Longrun-Tag" });
  // «Longrun» steht in beiden: gemeint ist der gueltige, ohne Rueckfrage.
  const weg = await executeMemoryTool(userId, { action: "delete", match: "Longrun am" });
  assert.match(weg, /^Eintrag gelöscht: "Longrun am Sonntag"\nEr hatte ersetzt: «Longrun am Samstag»\. Soll das wieder gelten, merk es mit 'add' neu\./);
  assert.equal((await getMemoryEntries(userId)).length, 0, "der ersetzte gilt nicht von selbst wieder");
  // Auch ein ersetzter laesst sich ganz loeschen.
  assert.match(await executeMemoryTool(userId, { action: "delete", match: "Samstag" }), /^Eintrag gelöscht: "Longrun am Samstag"$/);
  assert.equal((await getMemoryEntriesAlle(userId)).length, 0);
});

test("im Chat kommt der Text des Athleten beim Werkzeug an", async (t) => {
  const userId = await konto(t);
  const block = { type: "tool_use", id: "t1", name: "manage_memory", input: { action: "add", content: "Schwimmen nur im Freibad", urheber: "athlet" } };
  await dispatchCoachTool(userId, block, "im Freibad ist es mir lieber", false);
  assert.equal((await einer(userId, "Freibad")).urheber, "athlet");
});

// ── /profil ─────────────────────────────────────────────────────────────────

test("/profil: oben, was gilt und von wem, zugeklappt darunter, was nicht mehr zaehlt", () => {
  const bild = JSON.parse(execFileSync(process.execPath, ["--import", "tsx", "tests/gedaechtnisProfilRender.mjs"], { cwd: new URL("..", import.meta.url), encoding: "utf8", maxBuffer: 16 * 1024 * 1024 }));
  const [oben, unten] = bild.beides.split("<details");
  assert.match(oben, /aus dem Chat gemerkt · 10\.3\.2027 · von dir gesagt · Ruhetag<\/p><p[^>]*>Montag ist Ruhetag/);
  assert.match(oben, /vom Coach gemerkt · 10\.3\.2027<\/p>/, "ohne gespeicherten Urheber wird keiner behauptet");
  assert.doesNotMatch(oben, /Freitag ist Ruhetag|Hallenbad|FTP 250/);
  assert.match(unten, /3 frühere Notizen/);
  assert.doesNotMatch(unten.slice(0, 40), /open/, "zugeklappt");
  assert.match(unten, /am 05\.03\.2027 durch einen neueren Eintrag ersetzt<\/p><p[^>]*>Freitag ist Ruhetag/, "der Vermerk steht nicht nochmals im Text");
  assert.match(unten, /galt nur bis 01\.03\.2027/);
  assert.match(unten, /Protokoll einer Umstellung/, "eine Umstellung ist nicht ueberholt, sie steht im Profil");
  assert.equal((bild.beides.match(/Löschen/g) ?? []).length, 5, "loeschen laesst sich jeder");
  // Saetze an den Athleten: mit Umlauten, ohne die Worte aus dem Prompt.
  assert.doesNotMatch(bild.beides, /UEBERHOLT|gueltig|fuer|ueber/);
  assert.match(bild.leer, /Noch nichts hinterlegt/);
  assert.doesNotMatch(bild.leer, /<details/);
});
