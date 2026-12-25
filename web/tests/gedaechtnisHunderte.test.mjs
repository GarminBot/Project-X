// Mehrere hundert Gedaechtnis-Eintraege (Auftrag Fynn, 26.10.2026: "ab morgen
// sollte dann alles funktionieren auch bei neuen und auch bei mehreren hundert
// gedaechtnis eintraegen").
//
// Drei Wege, auf denen eine Abmachung bei vielen Eintraegen verloren ging:
//   1. Die Auswahl garantierte je harter Kategorie nur die ZWEI neuesten — die
//      dritte Abmachung verschwand hinter zwei neueren.
//   2. Die Planung bekam ALLES ungekuerzt — bei hunderten Eintraegen ein
//      Vielfaches des Planungskontexts, die Abmachung irgendwo in der Mitte.
//   3. Chat-Notizen ueber 25 wurden geloescht, die aeltesten zuerst — auch
//      "Keine Doppeleinheiten Di bis Do".
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { randomUUID } from "node:crypto";

const ENV = readFileSync(new URL("../.env.local", import.meta.url), "utf8");
for (const zeile of ENV.split(String.fromCharCode(10))) {
  if (zeile.startsWith("DATABASE_URL=")) {
    process.env.DATABASE_URL = zeile.slice("DATABASE_URL=".length).trim().replace(/^"|"$/g, "");
  }
}
const LOKAL = /@(localhost|127\.0\.0\.1)/.test(process.env.DATABASE_URL ?? "");

const { planungsGedaechtnis, PLANUNG } = await import("../lib/engines/memory.ts");
const { gespraechsGedaechtnis } = await import("../lib/engines/gedaechtnisGespraech.ts");
const { STARTWERTE } = await import("../lib/startwerte.ts");

const TAG = 86_400_000;
const jetzt = Math.floor(Date.now() / TAG) * TAG;
const vor = (tage) => new Date(jetzt - tage * TAG + 8 * 3_600_000);
// Eigene Woerter je Notiz — sonst entdoppelt die Auswahl sie (siehe gedaechtnisVoll).
const eigen = (i, k) => `merk${String.fromCharCode(97 + (i % 26))}${String.fromCharCode(97 + (Math.floor(i / 26) % 26))}${String.fromCharCode(97 + Math.floor(i / 676))}${"xyzw"[k]}`;

// Die Abmachungen und Fakten, um die es geht — ALT, und mehr als zwei je Kategorie.
const ALT = ["doppel", "ruhe", "mittwoch", "samstag", "keinmx", "arzt", "knie"];

function konto() {
  const memory = [];
  // 360 neuere Notizen, selbst aus einer HARTEN Kategorie (Ernaehrung, je ~330
  // Zeichen): genau das Rauschen, das alte Abmachungen nach Punkten schlaegt —
  // ohne Pflichtmenge fuer alles gingen nur die zwei neuesten Termine mit.
  for (let i = 0; i < 360; i++) {
    const inhalt = `Ernaehrung ${eigen(i, 0)} ${eigen(i, 1)} ${eigen(i, 2)}: ${"Kohlenhydrate und kcal am Trainingstag beobachtet ".repeat(6)}${eigen(i, 3)}`;
    memory.push({ id: `n${i}`, source: i % 3 ? "coach-memo" : "chat", createdAt: vor(1 + (i % 40)), content: inhalt });
  }
  // Lang wie echte Abmachungen (Erichs hat ~330 Zeichen): ein kurzer Satz
  // passte am Ende in eine Budget-Luecke und kam auch ohne Pflichtmenge mit.
  const begruendung = " Das ist mit dem Athleten fest abgemacht und gilt in jeder Woche, auch in der zweiten des Plans, bis er es ausdruecklich aendert.".repeat(2);
  memory.push({ id: "doppel", source: "coach-memo", createdAt: vor(90), content: `Feste Doppeltage-Abmachung: Di und Do sind Doppeleinheiten — morgens Lauf, abends Kraft.${begruendung}` });
  memory.push({ id: "ruhe", source: "manual", createdAt: vor(95), content: `Mo und Fr Ruhetag.${begruendung}` });
  memory.push({ id: "mittwoch", source: "chat", createdAt: vor(80), content: `Abmachung: am Mittwoch hoechstens eine Einheit, Arbeit bis 19 Uhr.${begruendung}` });
  memory.push({ id: "samstag", source: "coach-memo", createdAt: vor(85), content: `Fix: Samstag ist der Longrun-Tag mit dem Verein.${begruendung}` });
  // Bewusst lang (~450 Zeichen): ein kurzer Satz rutschte sonst durch eine
  // Luecke im Budget mit — garantiert ist er nur als Daueraussage.
  memory.push({ id: "keinmx", source: "chat", createdAt: vor(70), content: `Ab 01.08.2026 kein MX mehr, nur noch Rad und Kraft. ${"Er hat Motocross nach zehn Jahren beendet und will den Fokus ganz aufs Rad legen, mit Kraft als Baustein. ".repeat(4)}` });
  memory.push({ id: "arzt", source: "arzt", createdAt: vor(120), content: "Aerztlich: keine Spruenge bis zur Kontrolle." });
  memory.push({ id: "knie", source: "coach-memo", createdAt: vor(110), content: "Knie-Operation 2019, seither Probleme bei Belastung ueber 60 Min." });
  memory.sort((a, b) => b.createdAt - a.createdAt);
  return memory;
}

test("Chat: bei 367 Eintraegen sind alle Abmachungen und Gesundheitsfakten dabei, und es bleibt unter 5'000 Zeichen", () => {
  const sel = gespraechsGedaechtnis(konto());
  for (const id of ALT) assert.ok(sel.eintraege.some((e) => e.id === id), `${id} fehlt`);
  for (const satz of ["Di und Do sind Doppeleinheiten", "Mo und Fr Ruhetag", "am Mittwoch hoechstens eine Einheit", "Samstag ist der Longrun-Tag", "kein MX mehr", "keine Spruenge", "Knie-Operation 2019"]) {
    assert.ok(sel.text.includes(satz), `«${satz}» steht nicht da`);
  }
  assert.ok(sel.ausgewaehlt < sel.gesamt, "nicht einfach alles");
  assert.ok(sel.text.length < 5_000, `${sel.text.length} Zeichen`);
});

test("Chat: hundert Abmachungen gehen ueber das Ziel hinaus, aber nicht ohne Grenze, und der Rest ist gezaehlt", () => {
  const memory = Array.from({ length: 100 }, (_, i) => ({ id: `a${i}`, source: "coach-memo", createdAt: vor(i), art: "abmachung", urheber: "athlet", content: `Abmachung ${eigen(i, 0)} ${eigen(i, 1)}: am Dienstag ${eigen(i, 2)} vor der Arbeit und nie danach.` }));
  const sel = gespraechsGedaechtnis(memory);
  const G = STARTWERTE.gedaechtnis;
  assert.ok(sel.text.length > G.grundZeichen, "Abmachungen faellt nichts wegen des Ziels weg");
  assert.ok(sel.text.length < G.garantiertZeichen + G.verzeichnisZeichen + 600, `${sel.text.length} Zeichen`);
  assert.equal(sel.ausgewaehlt + Number(/hier nur als Stichwort \((\d+);/.exec(sel.text)?.[1]), 100);
});

test("Planung: bei 367 Eintraegen ein Budget statt alles — und die Abmachungen zuerst", () => {
  const sel = planungsGedaechtnis(konto());
  for (const id of ALT) assert.ok(sel.eintraege.some((e) => e.id === id), `${id} fehlt`);
  assert.ok(sel.zeichen <= PLANUNG.budgetZeichen, `${sel.zeichen} Zeichen`);
  assert.ok(sel.ausgewaehlt < sel.gesamt);
  assert.match(sel.text, /Eintraege — die uebrigen sind Wiederholungen, ueberholt oder passten nicht mehr ins Budget/);
  assert.match(sel.text, /- \[coach-memo, \d{4}-\d{2}-\d{2}\] Feste Doppeltage-Abmachung/, "Etikett Quelle und Datum");
});

test("Planung: ein normales Konto bekommt weiter ALLES, auch Ueberholtes und Dokumente ungekuerzt", () => {
  const memory = [
    { id: "a", source: "coach-memo", createdAt: vor(2), content: "Erich trainiert lieber in der Kuehle." },
    { id: "b", source: "chat", createdAt: vor(20), content: "Erich ist vom 03.10. bis 10.10.2026 in Ferien in Bodrum." }, // ueberholt
    { id: "c", source: "pdf:plan.pdf", createdAt: vor(30), content: `plan.pdf:\n${"Woche 1: drei Laeufe, ein Longrun. ".repeat(200)}Ende des Dokuments: Taper ab Woche 12.` }, // ~7'000 Zeichen
  ];
  const sel = planungsGedaechtnis(memory);
  assert.deepEqual(sel.eintraege.map((e) => e.id).sort(), ["a", "b", "c"]);
  assert.ok(sel.text.includes("Ende des Dokuments: Taper ab Woche 12."), "das Dokument ist ungekuerzt");
});

test("Chat-Notizen: ueber 25 faellt Belangloses weg, eine Abmachung nicht", async (t) => {
  if (!LOKAL) return t.skip("nur gegen eine lokale Datenbank");
  const { db } = await import("../db/index.ts");
  const { users, memoryEntries } = await import("../db/schema.ts");
  const { eq, and } = await import("drizzle-orm");
  const { addMemoryEntry, getAthleteProfile } = await import("../lib/repo.ts");
  const [u] = await db.insert(users).values({ email: `quote-${randomUUID()}@test.local`, name: "Quote" }).returning();
  try {
    await getAthleteProfile(u.id);
    await addMemoryEntry(u.id, "Keine Doppeleinheiten Dienstag bis Donnerstag, Ausnahme gekoppelt am Dienstagnachmittag.", "chat");
    for (let i = 0; i < 30; i++) await addMemoryEntry(u.id, `Belanglose Notiz ${eigen(i, 0)} ${eigen(i, 1)} ${eigen(i, 2)}`, "chat");
    const rows = await db.select({ content: memoryEntries.content }).from(memoryEntries).where(and(eq(memoryEntries.userId, u.id), eq(memoryEntries.source, "chat")));
    assert.ok(rows.some((r) => r.content.startsWith("Keine Doppeleinheiten")), "die Abmachung steht noch");
    assert.equal(rows.filter((r) => r.content.startsWith("Belanglose")).length, 25, "das Uebrige wie bisher auf 25");
  } finally {
    await db.delete(users).where(eq(users.id, u.id));
  }
});

test("Verdrahtung: der Planungskontext (compact: false) nimmt die Auswahl mit Budget, nicht jeden Eintrag roh", () => {
  const coach = readFileSync(new URL("../lib/coach.ts", import.meta.url), "utf8");
  const i = coach.indexOf("## Gedächtnis\n${");
  assert.ok(i > 0, "der Gedaechtnis-Block ist weg");
  const block = coach.slice(i, coach.indexOf("\n}\n", i));
  assert.match(block, /gespraechsGedaechtnis\(memory\)\.text\n\s*: planungsGedaechtnis\(memory\)\.text/);
  assert.doesNotMatch(block, /memory\.map\(\(m\) => `- \[\$\{m\.source\}\] \$\{m\.content\}`\)/);
});
