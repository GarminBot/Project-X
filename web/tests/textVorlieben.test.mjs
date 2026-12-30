// Was er in den Texten des Coachs nicht lesen will, haelt der Code ein (R-131, R-136, Pruefpunkt 32; 25.12.2026).
//
// «Keine Trinkmengen in Millilitern» stand als Notiz im Gedaechtnis, und jede zehnte Nachricht nannte trotzdem
// eine. Hier steht zuerst die Umschrift selbst (rein), danach jeder Weg, auf dem ein Text zu ihm kommt: Chat im
// Browser und im Messenger, nach dem Training, geplante Nachricht, Meldung, Plan, Essplan und Ernaehrungsziele.
// Das Modell und Telegram sind abgefangen, die Datenbank ist die lokale. Alle Saetze sind erfunden.
import { after, beforeEach, test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readdirSync, readFileSync } from "node:fs";
import { randomUUID } from "node:crypto";
import { fileURLToPath } from "node:url";

const lies = (p) => readFileSync(new URL(`../${p}`, import.meta.url), "utf8").replace(/\r\n/g, "\n");
for (const zeile of lies(".env.local").split("\n")) {
  if (zeile.startsWith("DATABASE_URL=")) process.env.DATABASE_URL = zeile.slice("DATABASE_URL=".length).trim().replace(/^"|"$/g, "");
}
if (!/@(localhost|127\.0\.0\.1)/.test(process.env.DATABASE_URL ?? "")) throw new Error("Dieser Test legt Konten an — nur gegen eine lokale Datenbank.");
process.env.APP_URL = "https://sniixx.com";
process.env.ENCRYPTION_KEY ??= "0".repeat(64);
process.env.SESSION_SECRET ??= "test-sitzung-geheimnis-vorlieben";
process.env.ENABLE_OPENROUTER = "1";
process.env.OPENROUTER_API_KEY = "sk-or-test-nur-fuer-den-mock";
process.env.LLM_BACKOFF_MS = "10";
process.env.TELEGRAM_BOT_TOKEN = "123:vorlieben";
process.env.NEXT_PUBLIC_SUPABASE_URL = "https://supabase.invalid";
process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY = "attrappe";

const { db } = await import("../db/index.ts");
const { activities, athleteProfiles, coachMessages, connections, memoryEntries, planAenderungen, plannedWorkouts, scheduledMessages, users } = await import("../db/schema.ts");
const { and, asc, eq } = await import("drizzle-orm");
const V = await import("../lib/textVorlieben.ts");
const { ohneTrinkmengen, ohneEmojis, ohneVorlieben, erkenneVorlieben, fragtNachMenge, normalisiereVorlieben, vorliebenZeile, betrifftVorlieben, nenntTrinkmenge } = V;
const { ausgabeStrom } = await import("../lib/ausgabeFilter.ts");
const { POST } = await import("../app/api/coach/route.ts");
const { askCoach } = await import("../lib/chatbot.ts");
const { _sicherungZuruecksetzen } = await import("../lib/llm/rueckfall.ts");
const { vorliebenFilter } = await import("../lib/gespraechsStand.ts");
const { sendPostWorkoutFeedback } = await import("../lib/sync.ts");
const { runDueProactiveWork } = await import("../lib/proactive.ts");
const { meldeAthleten } = await import("../lib/athletenMeldung.ts");
const { executeSettingsTool } = await import("../lib/settingsTool.ts");
const { executeMemoryTool } = await import("../lib/memoryTool.ts");
const { pflegeGedaechtnis, uebernimmMerkErgebnis } = await import("../lib/merkLauf.ts");
const { getAthleteProfile, replacePlannedWorkouts, saeeStandardZeilen, setPlannedWorkout, updateAthleteProfile } = await import("../lib/repo.ts");
const { ladeAktuellenEssplan, ladeEssplanFuerStart, speichereEssplan, grundlageNachVorlieben } = await import("../lib/essplanRepo.ts");
const { buildAthleteContext } = await import("../lib/coach.ts");
const { shiftIsoDate, todayIsoIn, todayIsoZurich } = await import("../lib/time.ts");

// ── Netz und Konten ────────────────────────────────────────────────────────

const echtesFetch = globalThis.fetch;
const telegram = [];
let anfragen = [];
/** Je Aufruf der naechste Schritt, der letzte bleibt: ein Text, ein Werkzeugaufruf, `{ fehler }` oder ein Strom, der nach dem Text abbricht. */
let modell = ["Alles klar."];
const json = (o, status = 200) => new Response(JSON.stringify(o), { status, headers: { "content-type": "application/json" } });
const strom = (text, model) =>
  new Response(
    [...text.match(/[\s\S]{1,9}/g).map((stueck) => ({ model, provider: "TestProvider", choices: [{ delta: { role: "assistant", content: stueck } }] })), { model, choices: [{ delta: {}, finish_reason: "stop" }], usage: { prompt_tokens: 10, completion_tokens: 20 } }]
      .map((o) => `data: ${JSON.stringify(o)}\n\n`)
      .join("") + "data: [DONE]\n\n",
    { headers: { "content-type": "text/event-stream" } },
  );
/** Der Text kommt noch an, dann reisst die Leitung (pull: mit start verwirft error() die Schlange). */
const abbruch = (text, model) => {
  let n = 0;
  const stueck = new TextEncoder().encode(`data: ${JSON.stringify({ model, provider: "TestProvider", choices: [{ delta: { role: "assistant", content: text } }] })}\n\n`);
  return new Response(new ReadableStream({ pull: (c) => (n++ === 0 ? c.enqueue(stueck) : c.error(new Error("terminated"))) }), { headers: { "content-type": "text/event-stream" } });
};
globalThis.fetch = async (url, init) => {
  const u = String(url);
  if (u.startsWith("https://api.telegram.org/")) {
    const methode = u.split("/").pop();
    if (methode === "sendMessage") telegram.push(JSON.parse(init?.body ?? "{}").text ?? "");
    return json({ ok: true, result: methode === "sendMessage" ? { message_id: 1 } : true });
  }
  if (!u.includes("openrouter.ai")) return json({ error: "im Test gesperrt" }, 503);
  const body = JSON.parse(init?.body ?? "{}");
  anfragen.push(JSON.stringify(body));
  const s = modell.length > 1 ? modell.shift() : modell[0];
  if (s.fehler) return json({ error: { message: "im Test kaputt" } }, s.fehler);
  if (s.abbruch) return abbruch(s.abbruch, body.model);
  if (typeof s === "string" && body.stream) return strom(s, body.model);
  const message = typeof s === "string" ? { role: "assistant", content: s } : { role: "assistant", content: "", tool_calls: [{ id: randomUUID(), type: "function", function: { name: s.name, arguments: JSON.stringify(s.input) } }] };
  return json({ model: body.model, provider: "TestProvider", choices: [{ message, finish_reason: typeof s === "string" ? "stop" : "tool_calls" }], usage: { prompt_tokens: 10, completion_tokens: 20 } });
};
beforeEach(() => {
  telegram.length = 0;
  anfragen = [];
  modell = ["Alles klar."];
  globalThis.__angemeldet = undefined;
  _sicherungZuruecksetzen();
});
const konten = [];
after(async () => {
  globalThis.fetch = echtesFetch;
  for (const id of konten) await db.delete(users).where(eq(users.id, id));
});

const ZONE = "Europe/Zurich";
const HEUTE = todayIsoZurich();
const CHAT_BASIS = 6_000_000_000 + Math.floor(Math.random() * 900_000_000);
async function konto(profil = {}) {
  const id = randomUUID();
  konten.push(id);
  await db.insert(users).values({ id, email: `vorlieben-${id}@test.invalid`, name: "Lea Test" });
  await db.insert(athleteProfiles).values({ userId: id, sport: "laufsport", level: "amateur", coachIntroCompleted: true, timezone: ZONE, morningBriefingEnabled: false, lastBackgroundCheckAt: new Date(), ...profil });
  await db.insert(connections).values({ userId: id, provider: "telegram", externalId: String(CHAT_BASIS + konten.length) });
  return id;
}
/** Eine feste Zone, in der es jetzt etwa 14 Uhr ist, am selben Tag wie in Zürich: der Vormittag ist dann vorbei. */
function zoneAmNachmittag() {
  const utc = new Date().getUTCHours();
  const zone = (v) => (v === 0 ? "Etc/GMT" : `Etc/GMT${v > 0 ? "-" : "+"}${Math.abs(v)}`);
  const abstand = (v) => Math.abs((((utc + v) % 24) + 24) % 24 - 14);
  return zone(Array.from({ length: 27 }, (_, i) => i - 12).filter((v) => todayIsoIn(zone(v)) === HEUTE).sort((a, b) => abstand(a) - abstand(b))[0]);
}
const vorlieben = async (id) => (await getAthleteProfile(id)).textVorlieben;
const vomCoach = async (id) =>
  (await db.select({ c: coachMessages.content }).from(coachMessages).where(and(eq(coachMessages.userId, id), eq(coachMessages.role, "assistant"))).orderBy(asc(coachMessages.createdAt))).map((m) => m.c);
async function frag(id, content, anhang = {}) {
  globalThis.__angemeldet = { sub: id, email: `vorlieben-${id}@test.invalid` };
  const antwort = await POST(new Request("https://sniixx.com/api/coach", { method: "POST", body: JSON.stringify({ messages: [{ role: "user", content, ...anhang }] }) }));
  const gelesen = await antwort.text();
  return { gelesen, gespeichert: (await vomCoach(id)).at(-1) ?? "" };
}
const zeilen = (id, date) => db.select().from(plannedWorkouts).where(and(eq(plannedWorkouts.userId, id), eq(plannedWorkouts.date, date)));

// ── Trinkmengen, rein ──────────────────────────────────────────────────────

/** Das Modell schreibt manchmal «gefaehrlich» statt «gefährlich»: jeder Satz hier gilt in beiden Schreibweisen. */
const umschrift = (t) => t.replace(/[äöüÄÖÜ]/g, (u) => ({ ä: "ae", ö: "oe", ü: "ue", Ä: "Ae", Ö: "Oe", Ü: "Ue" })[u]);
function wird(vorher, nachher) {
  assert.equal(ohneTrinkmengen(vorher), nachher, vorher);
  assert.equal(ohneTrinkmengen(umschrift(vorher)), umschrift(nachher), umschrift(vorher));
}

test("eine Trinkmenge wird zu «etwas» oder «genug», und der Rat bleibt stehen", () => {
  for (const [vorher, nachher] of [
    ["Trink vor dem Start noch 300 bis 500 ml.", "Trink vor dem Start noch etwas."],
    ["Trink heute 2.5 Liter.", "Trink heute genug."],
    ["Nimm 750 ml Wasser mit und iss danach ein Brot.", "Nimm etwas Wasser mit und iss danach ein Brot."],
    ["Danach Kohlenhydrate und Protein, dazu rund 500–750 ml Wasser.", "Danach Kohlenhydrate und Protein, dazu etwas Wasser."],
    ["**Trinken:** 500 ml pro Stunde.", "**Trinken:** etwas."],
    ["Nimm zwei Flaschen à 500 ml mit.", "Nimm zwei Flaschen mit."],
    ["Trink einen halben Liter vor der Einheit.", "Trink etwas vor der Einheit."],
    ["Trink fünf Liter über den Tag.", "Trink genug über den Tag."],
    // Eine Spanne mit «zwischen … und …», und ein Mehrfaches zaehlt als Ganzes.
    ["Trink zwischen 500 und 800 ml vor dem Start.", "Trink etwas vor dem Start."],
    ["Trink zwischen 2 und 3 Litern über den Tag.", "Trink genug über den Tag."],
    ["Dein Bedarf liegt zwischen 2 und 3 Litern, trink regelmässig.", "Trink regelmässig."],
    ["Trink 2×500 ml während der Fahrt.", "Trink genug während der Fahrt."],
    ["Trink 1 x 500 ml vor dem Start.", "Trink etwas vor dem Start."],
    ["Mach 3×10 Kniebeugen und trink danach 500 ml.", "Mach 3×10 Kniebeugen und trink danach etwas."],
    ["Trink morgens 500 ml und abends 1 Liter.", "Trink morgens etwas und abends genug."],
    ["Trink ungefähr 500 ml vor dem Start.", "Trink etwas vor dem Start."],
    ["Trink heute bewusst mehr, grob 2,5-3 l über den Tag.", "Trink heute bewusst mehr, genug über den Tag."],
    ["Trink nicht weniger als 2 Liter am Tag.", "Trink genug am Tag."],
    ["Trink heute nicht unter 2 Liter.", "Trink heute genug."],
    ["Trink bis zum Schlaf noch die letzten 300 ml.", "Trink bis zum Schlaf noch etwas."],
    ["Trink die ersten 300 ml gleich nach dem Lauf.", "Trink etwas gleich nach dem Lauf."],
    ["Nimm eine kleine 500-ml-Flasche mit.", "Nimm eine kleine Flasche mit."],
    ["Nimm eine **kleine 750ml-Flasche** Wasser mit.", "Nimm eine **kleine Flasche** Wasser mit."],
    ["Trink 500-ml vor dem Start.", "Trink etwas vor dem Start."],
  ])
    wird(vorher, nachher);
});

test("jede Regel an einem Satz: Verhaeltnis, Nachtrag, Klammer, Sterne, Nebensatz, Aufzaehlung", () => {
  for (const [vorher, nachher] of [
    // Ein Stand oder ein Bedarf ist kein Rat, und «auf die 3 Liter zu» heisst ohne die Zahl nichts.
    ["Gestern waren es 2 Liter, heute zählt der Schlaf.", "Heute zählt der Schlaf."],
    ["Früh ins Bett. Als Ziel 3 Liter über den Tag.", "Früh ins Bett."],
    ["Trink nach dem Ziel 500 ml.", "Trink nach dem Ziel etwas."],
    ["Nimm im Ziel 500 ml Wasser und etwas Salziges.", "Nimm im Ziel etwas Wasser und etwas Salziges."],
    ["Getrunken bisher: 0 von 3000 ml. Morgen ist Ruhetag.", "Morgen ist Ruhetag."],
    ["Trink dich auf die 3 Liter zu und iss etwas Salziges.", "Iss etwas Salziges."],
    // Verhaeltnis, Zusatz, verteilen, und das Hauptwort steht schon da.
    ["Nimm pro 500 ml eine Prise Salz.", "Nimm eine Prise Salz."],
    ["Trink 1 Liter zusätzlich.", "Trink etwas zusätzlich."],
    ["Danach 1 Liter nachfüllen.", "Danach etwas nachfüllen."],
    ["Trink 2 Liter gleichmässig verteilt.", "Trink genug."],
    ["Flüssigkeit: 2 Liter über den Tag.", "Flüssigkeit: genug über den Tag."],
    ["Trink danach 300 ml gesüssten Tee.", "Trink danach etwas gesüssten Tee."],
    ["Nimm zwei Gläser à 300 ml zum Essen.", "Nimm zwei Gläser zum Essen."],
    ["Versuch über den Tag 2 Liter zu trinken.", "Versuch über den Tag genug zu trinken."],
    ["Nimm vor dem Start 300 ml zu dir.", "Nimm vor dem Start etwas zu trinken zu dir."],
    ["Verteil die 3 Liter über den Tag.", "Verteil das Trinken über den Tag."],
    ["Denk heute ans Trinken 2–3 l über den Tag.", "Denk heute ans Trinken über den Tag."],
    ["Früh starten, mit Trinken die 3–4 l im Blick behalten.", "Früh starten, das Trinken im Blick behalten."],
    ["Viel trinken, bis zu 3 Liter über den Tag.", "Viel trinken über den Tag."],
    ["Trinken heute: vor dem Start 300 ml, danach Ruhe.", "Trinken heute: vor dem Start etwas, danach Ruhe."],
    ["Trinken heute 2–3 Liter.", "Heute genug trinken."],
    ["Gönn dir danach 500 ml.", "Gönn dir danach etwas zu trinken."],
    ["Trink 1–2 Liter, gern Richtung obere Grenze.", "Trink genug."],
    // Sterne gelten der Zahl, und in der Klammer faellt nur, was ohne sie nichts sagt.
    ["Trink **300–500 ml** vor dem Start.", "Trink etwas vor dem Start."],
    ["Trink genug (ca. 500 ml) und iss etwas.", "Trink genug und iss etwas."],
    ["Iss etwas Salziges (Brot, 500 ml Wasser) nach dem Lauf.", "Iss etwas Salziges (Brot) nach dem Lauf."],
    ["Danach Pause (ca. 500 ml trinken).", "Danach Pause (etwas trinken)."],
    // Was neben dem Gestrichenen fuer sich steht, bleibt, auf beiden Seiten von Komma und Strich.
    ["Vor der Einheit etwas trinken, dein Bedarf liegt bei 3 Litern.", "Vor der Einheit etwas trinken."],
    ["Dein Bedarf liegt bei 3 Litern, vor der Einheit etwas trinken.", "Vor der Einheit etwas trinken."],
    ["Dein Bedarf liegt bei 3 Litern — vor der Einheit etwas trinken.", "Vor der Einheit etwas trinken."],
    ["Vor der Einheit etwas trinken — dein Bedarf liegt bei 3 Litern.", "Vor der Einheit etwas trinken."],
    ["730 kcal sind zu wenig, dein Bedarf liegt bei 3 Litern.", "730 kcal sind zu wenig."],
    ["Dein Bedarf liegt bei 3 Litern — nach der Einheit eine grosse Portion Reis.", "Nach der Einheit eine grosse Portion Reis."],
    ["Bei der Hitze verlierst du viel Salz, dein Bedarf liegt bei 3 Litern.", "Bei der Hitze verlierst du viel Salz."],
    // Was daran haengt, faellt mit: ein Verweis zurueck, ein Nebensatz ohne Hauptsatz, eine leere Ankuendigung.
    ["Früh ins Bett. Dein Bedarf liegt bei 3 Litern, das ist mehr als sonst.", "Früh ins Bett."],
    ["Früh ins Bett. Da es heute kühl und bedeckt ist, reichen 2 Liter.", "Früh ins Bett."],
    ["Schlaf gut; weil du heute lange fährst, sind 3 Liter dein Ziel.", "Schlaf gut."],
    ["Früh ins Bett. Für heute bleibt der wichtigere Punkt: 0 von 3000 ml getrunken.", "Früh ins Bett."],
    ["Früh ins Bett. 2 Liter genügen heute.", "Früh ins Bett."],
    ["Bisher nur 2 Liter im Log, heute Abend noch 500 ml nachlegen.", "Heute Abend noch etwas nachlegen."],
    ["Dein Bedarf liegt bei 3 Litern, gleich etwas nachtrinken.", "Gleich etwas nachtrinken."],
    ["Früh ins Bett. Komm heute auf 2 Liter.", "Früh ins Bett."],
    ["Früh ins Bett. Du verlierst um die 1.2 Liter pro Stunde.", "Früh ins Bett."],
    // Ein Verhaeltniswort braucht die Zahl, ein Gefaess braucht sie nicht.
    ...["Rechne mit 500 ml pro Stunde.", "Ab 500 ml pro Stunde wird es besser.", "Halte dich an 500 ml pro Stunde.", "Erhöhe die Menge um 500 ml.", "Plane für 2 Liter Platz ein.", "Das geht gegen 3 Liter.", "Nach 500 ml machst du eine Pause.", "Lös das Pulver in 500 ml auf.", "Durch 2 Liter am Tag bleibst du frisch.", "Trink so viel wie 2 Liter.", "Rechne das als 500 ml."].map((satz) => [`Früh ins Bett. ${satz}`, "Früh ins Bett."]),
    ["Lös das Pulver in 500 ml Wasser auf.", "Lös das Pulver in etwas Wasser auf."],
    ["Ohne 500 ml pro Stunde wird es bei der Hitze zäh.", "Ohne Trinken wird es bei der Hitze zäh."],
    ["Nimm zwei Bidons mit je 750 ml mit.", "Nimm zwei Bidons mit."],
    ["Nimm einen Rucksack mit 1.5 Litern mit.", "Nimm einen Rucksack mit."],
    ["Nimm eine Flasche mit 500 ml Wasser mit.", "Nimm eine Flasche Wasser mit."],
    // Das «trink» steht im Satzteil davor, und hinter «lieber … als» ist die Menge zu gross.
    ["Trink vor dem Start 500 ml, dann 200 ml alle 20 Minuten.", "Trink vor dem Start etwas, dann etwas alle 20 Minuten."],
    ["Trink nicht alles auf einmal, sondern 200 ml alle 20 Minuten.", "Trink nicht alles auf einmal, sondern etwas alle 20 Minuten."],
    ["Trink die 2 Liter nicht auf einmal.", "Trink nicht alles auf einmal."],
    ["Trink die 2 Liter nicht erst am Abend.", "Trink nicht alles erst am Abend."],
    ["Besser 200 ml alle 20 Minuten als 1 Liter auf einmal.", "Besser etwas trinken alle 20 Minuten als viel auf einmal."],
  ])
    wird(vorher, nachher);
});

test("ein Nebensatz ueber die Menge faellt mit ihr weg, einer ueber etwas anderes bleibt", () => {
  for (const [vorher, nachher] of [
    ["Früh ins Bett. Das sind 2 Liter, die du über den Tag trinken solltest.", "Früh ins Bett."],
    ["Früh ins Bett. Dir fehlen rund 1.5 Liter, die der Körper für die Erholung braucht.", "Früh ins Bett."],
    ["Trink jetzt nach — bei 25 Grad waren das locker 600-1000 ml Flüssigkeit, die du auffüllen solltest, bevor es ins Training geht.", "Trink jetzt nach."],
    ["Trink 1.2 Liter nach, die du verloren hast, dann ab ins Bett.", "Trink etwas nach, dann ab ins Bett."],
    ["Früh ins Bett. Du hast 1.2 Liter verloren, die du jetzt auffüllen solltest.", "Früh ins Bett."],
    ["Nimm die 750 ml mit, die du im Kühlschrank hast.", "Nimm etwas zu trinken mit."],
    ["Trink einen Liter, den du über die Fahrt verteilst.", "Trink genug."],
    ["Früh ins Bett. Das sind **2 Liter**, die du über den Tag trinken solltest.", "Früh ins Bett."],
    ["Trink **500 ml**, die du dabei hast, in der ersten Stunde.", "Trink etwas in der ersten Stunde."],
    ...["er", "es", "man", "dir", "dich", "dein Körper", "deine Muskeln"].map((wer) => [`Trink 1 Liter, die ${wer} heute noch vertragen.`, "Trink genug."]),
    // Dahinter geht der Hauptsatz weiter, dann ohne Komma, oder es beginnt etwas Neues.
    ["Früh ins Bett. Die 2 Liter, die du brauchst, sind bis zum Abend schnell getrunken.", "Früh ins Bett."],
    ["Früh ins Bett. Die 2 Liter, die du brauchst, hast du bis zum Abend schnell getrunken.", "Früh ins Bett."],
    ["Früh ins Bett. Die 2 Liter, die du trinkst, brauchst du bis zum Abend auch wirklich.", "Früh ins Bett."],
    ...["in", "im", "am", "bis", "über", "vor", "während", "solltest", "kannst", "schaffst", "holst", "trinkst"].map((wort) => [`Trink die 500 ml, die du dabei hast, ${wort} heute.`, `Trink etwas ${wort} heute.`]),
    ["Trink 500 ml, die du dabei hast, und iss etwas Salziges.", "Trink etwas, und iss etwas Salziges."],
    // Kein Nebensatz ueber die Menge: Training und Riegel bleiben.
    ["Trink 2 Liter, die im Plan stehende Einheit bleibt.", "Trink genug, die im Plan stehende Einheit bleibt."],
    ["Trink 500 ml, die noch offene Krafteinheit machst du morgen.", "Trink etwas, die noch offene Krafteinheit machst du morgen."],
    ["Trink 500 ml, den Rest nimmst du mit.", "Trink etwas, den Rest nimmst du mit."],
    ["Nimm 500 ml und die Riegel mit, die du letztes Mal hattest.", "Nimm etwas zu trinken und die Riegel mit, die du letztes Mal hattest."],
  ])
    wird(vorher, nachher);
});

test("was er verloren hat, ist ein Stand und kein Rat, «trink … gegen den Schweissverlust» bleibt einer", () => {
  for (const satz of [
    "Bei der Hitze gingen 1.2 Liter verloren.",
    "1.2 Liter verloren.",
    "Dabei ging gut 1 Liter weg.",
    "Der Lauf kostete dich rund 1.2 Liter.",
    "So ein Lauf kostet rund 1.2 Liter.",
    "Solche Läufe kosten rund 1.2 Liter.",
    "60 Min mit Hitze im Raum können gut 1 Liter Schweiss sein.",
    "Dabei wurde rund 1 Liter geschwitzt.",
    "Dein Schweissverlust: rund 1.2 Liter.",
    "**Geschätzter Schweissverlust heute:** 1.2 Liter.",
  ])
    wird(`Früh ins Bett. ${satz}`, "Früh ins Bett.");
  wird("Trink 500 ml gegen den Schweissverlust.", "Trink etwas gegen den Schweissverlust.");
  wird("Bitte früh ins Bett. Trinke 500 ml gegen den Schweissverlust.", "Bitte früh ins Bett. Trinke etwas gegen den Schweissverlust.");
  wird("Trink zwischen **500 und 800 ml** vor dem Start.", "Trink etwas vor dem Start.");
});

test("wird hinter der Menge getrennt, bleibt ein ganzer Satz stehen und kein halber", () => {
  wird(
    "Beim Trinken heute: du bist bei 0 von 3000 ml, bei 30°C und der Krafteinheit über den Tag wird das schon noch was.",
    "Beim Trinken heute: bei 30°C und der Krafteinheit über den Tag wird das schon noch was.",
  );
  wird(
    "Heute zählt mehr als an den Ruhetagen — für die Arbeit bist du bei rund **3–3,5 Liter**, und weil es nass und kühler wird, reicht normales Wasser; Salz aufs Mittagessen genügt.",
    "Heute zählt mehr als an den Ruhetagen — weil es nass und kühler wird, reicht normales Wasser; Salz aufs Mittagessen genügt.",
  );
  for (const wort of ["da", "weil", "wenn", "falls", "sobald", "solange", "nachdem", "bevor", "obwohl"])
    wird(`Früh ins Bett. Du hast 1.5 Liter verloren, und ${wort} es zwickt, leg dich hin.`, `Früh ins Bett. ${wort[0].toUpperCase()}${wort.slice(1)} es zwickt, leg dich hin.`);
  wird("Früh ins Bett. Du hast 1.5 Liter verloren, und weil es heiss, schwül und windig ist, reicht Tee.", "Früh ins Bett. Weil es heiss, schwül und windig ist, reicht Tee.");
  for (const verb of ["genügt", "ist", "sind", "bist", "hast", "hat", "brauchst", "braucht", "kannst", "musst", "solltest", "sollst", "darfst", "geht", "gehst", "nimm", "iss", "lauf", "fahr", "mach", "bleib", "bleibt", "wird", "leg", "pack", "gilt", "zählt", "hilft", "trink", "dann reicht", "so reicht"])
    wird(`Früh ins Bett. Du hast 1.5 Liter verloren, und weil es nass und kühler wird, ${verb} Salz.`, `Früh ins Bett. Weil es nass und kühler wird, ${verb} Salz.`);
  // Ohne seinen Hauptsatz sagt der Nebensatz nichts.
  for (const verb of ["war", "waren", "ist", "sind", "wird", "werden"])
    wird(`Früh ins Bett. Du hast 1.5 Liter verloren, weil es heiss, schwül und windig ${verb}.`, "Früh ins Bett.");
  wird("Früh ins Bett. Dein Bedarf liegt bei 3 Litern, schau also, dass die Flasche immer voll ist.", "Früh ins Bett. Schau also, dass die Flasche immer voll ist.");
});

test("ein Satzteil ueber das Training bleibt, auch wenn er «an der unteren Grenze» sagt", () => {
  for (const was of ["dem Puls", "der Herzfrequenz", "der HF", "145 bpm", "den Watt", "180 W", "der Pace", "Zone 2", "RPE 3", "der Kadenz", "dem Tempo", "der Schrittfrequenz", "der Leistung", "der Schwelle"])
    wird(`Trink danach 500 ml und bleib mit ${was} an der unteren Grenze.`, `Trink danach etwas und bleib mit ${was} an der unteren Grenze.`);
  // Ohne Training ist es das Ende der Trinkspanne und sagt ohne sie nichts.
  for (const rand of ["eher die Obergrenze", "eher die Untergrenze", "gern am oberen Ende", "lieber der untere Rand der Spanne"])
    wird(`Trink über den Tag 2–3 Liter, bei der Hitze ${rand}.`, "Trink über den Tag genug.");
});

test("eine Obergrenze behaelt ihre Zahl: aus «höchstens 1 Liter» wird nie «genug», aus «nie 5 Liter» nie «nie genug»", () => {
  for (const satz of [
    "Trink höchstens 1 Liter pro Stunde.",
    "Trink maximal rund 800 ml pro Stunde.",
    "Trinken: max. 800 ml pro Stunde.",
    "Trink nie 5 Liter Wasser auf einmal.",
    "Trink nicht 2 Liter auf einmal.",
    "Trink nicht mehr als 800 ml pro Stunde.",
    "Trink niemals über 1 Liter pro Stunde.",
    "Trink nicht gleich 2 Liter nach dem Ziel.",
    "Trink auf keinen Fall 3 Liter direkt vor dem Start.",
    "Trink keinesfalls 3 Liter direkt vor dem Start.",
    "Trink keine 3 Liter direkt vor dem Start.",
    "Vermeide es, 2 Liter auf einmal zu trinken.",
    "Statt 1 Liter auf einmal lieber alle 15 Minuten ein paar Schlucke.",
    "Mehr als 1 Liter pro Stunde ist zu viel.",
    // Die Verneinung steht erst hinter der Zahl, oder das Wort selbst zieht die Grenze.
    "Mehr als 1 Liter pro Stunde solltest du nicht trinken.",
    "Mehr als 800 ml pro Stunde bringt nichts.",
    "Über 1 Liter pro Stunde verträgt dein Magen kaum.",
    "Mehr als 800 ml pro Stunde hilft nie.",
    "Mehr als 800 ml pro Stunde schafft kein Magen.",
    "Trink weniger als 1 Liter pro Stunde.",
    "Bleib unter 1 Liter pro Stunde.",
    "Trink < 1 l pro Stunde.",
    "Begrenze dich heute auf 800 ml pro Stunde.",
    "Beschränk das Trinken auf 800 ml pro Stunde.",
    "Die Obergrenze liegt bei 1 Liter pro Stunde.",
    "800 ml pro Stunde sind die Grenze für deinen Magen.",
    "Das Maximum sind 800 ml pro Stunde.",
    "Dein Limit sind 800 ml pro Stunde.",
    "Die Höchstmenge sind 800 ml pro Stunde.",
    "Deine Grenze liegt bei 800 ml pro Stunde.",
    "2 Liter auf einmal sind keine gute Idee.",
    "Trink höchstens **1 Liter** pro Stunde.",
    "2 Liter direkt vor dem Start wären für dich zu viel.",
  ])
    wird(satz, satz);
  // Keine Grenze: ein Rat mit «nicht», ein Bedarf, ein Vergleich mit vorhin.
  for (const [vorher, nachher] of [
    ["Vergiss nicht 500 ml zu trinken.", "Vergiss nicht etwas zu trinken."],
    ["Vergiss heute bitte nicht 500 ml zu trinken.", "Vergiss heute bitte nicht etwas zu trinken."],
    ["Trink mehr als 2 Liter über den Tag.", "Trink genug über den Tag."],
    ["Trink heute etwas mehr als 2 Liter.", "Trink heute genug."],
    ["Trink über 2 Liter am Tag.", "Trink genug am Tag."],
    ["Trink nie weniger als 2 Liter am Tag.", "Trink genug am Tag."],
    ["Früh ins Bett. Weniger als 2 Liter sind heute zu wenig.", "Früh ins Bett."],
    ["Früh ins Bett. Mehr als 2 Liter brauchst du heute nicht.", "Früh ins Bett."],
    ["Nicht vergessen: 500 ml trinken.", "Nicht vergessen: etwas trinken."],
    ["Früh ins Bett. Dein Bedarf liegt bei höchstens 3 Litern.", "Früh ins Bett."],
    ["Trink über den Tag 2 Liter, nicht die 3 Liter von vorhin.", "Trink über den Tag genug."],
    ["Trink noch ordentlich nach, 2 Liter über den Abend sind nicht zu viel.", "Trink noch ordentlich nach."],
  ])
    wird(vorher, nachher);
});

test("sagt der Satzteil ohne die Zahl nichts mehr, faellt er weg, der Rest bleibt byte-gleich", () => {
  assert.equal(ohneTrinkmengen("Stark gelaufen. Dein Bedarf liegt heute bei 2500–3000 ml.\n\nMorgen ist Ruhetag."), "Stark gelaufen.\n\nMorgen ist Ruhetag.");
  assert.equal(ohneTrinkmengen("- Pasta mit Gemüse\n- Dein Bedarf liegt bei 3 Litern\n- Früh ins Bett"), "- Pasta mit Gemüse\n- Früh ins Bett", "die Zeile geht samt ihrem Umbruch");
  const ohneMenge = "Lauf  locker, 8 km.\n\n\n- Punkt eins \n- Punkt zwei";
  assert.equal(ohneTrinkmengen(ohneMenge), ohneMenge, "ohne Menge wird nichts angefasst, auch kein Leerzeichen");
});

test("was keine Trinkmenge ist, bleibt: VO2max, Blutwerte, Verbrauch, Rezepte, und ein Warnhinweis samt Zahl", () => {
  for (const satz of [
    "Dein VO2max liegt bei 52 ml/kg/min.",
    "Ferritin unter 35 Mikrogramm pro Liter ist tief.",
    "Laktat 2 mmol/l an der Schwelle.",
    "Das Auto braucht 7 l/100 km.",
    "Koch die Suppe mit 1.5 l Bouillon und 200 ml Rahm.",
    "Koch die Linsen mit 1 l Gemüsebrühe und 1 dl Öl.",
    "120 g Pasta, 250 ml passierte Tomaten, 150 g Rotkabis.",
    "Haferflocken mit Milch (300 ml) und Beeren.",
    "Einkaufen: Halbrahm 200 ml, Mehl 500 g.",
    "Wie viel war es?\n[[antworten: 500 ml | 1 Liter]]",
    "Trink nie 5 Liter Wasser auf einmal, das ist gefährlich.",
    "Bei Schwindel trink sofort 500 ml und geh zum Arzt.",
    "Trink jetzt 500 ml und ruf die Ärztin an.",
    "Ein Glas Wasser vor dem Schlafen reicht.",
    "500 ml",
  ])
    for (const s of [satz, umschrift(satz)]) assert.equal(ohneVorlieben(s, ["trinkmengen"]), s, s);
});

test("zweimal gefiltert ist einmal gefiltert, und danach steht keine Menge mehr da", () => {
  const text = "Trink vor dem Start 300 ml. Unterwegs 500 ml/h, das deckt den Schweissverlust.\n- **Trinken:** 1 bis gut 2 Liter über den Tag\n- Zum Znacht Reis (dazu 300 ml Wasser)\nHeute fehlen dir noch 900 ml.";
  const einmal = ohneTrinkmengen(text);
  assert.equal(ohneTrinkmengen(einmal), einmal);
  assert.equal(nenntTrinkmenge(einmal), false, einmal);
  assert.match(einmal, /Zum Znacht Reis/);
});

// ── Emojis, rein ───────────────────────────────────────────────────────────

test("Emojis fallen samt ihrem Leerzeichen weg, auch zusammengesetzte, und sonst nichts", () => {
  for (const [vorher, nachher] of [
    ["Stark! 💪", "Stark!"],
    ["💪 Stark gelaufen", "Stark gelaufen"],
    ["Los 🏃‍♀️ geht's", "Los geht's"],
    ["Gut 👍🏽👍🏽.", "Gut."],
    ["⚠️ Achtung: Glatteis", "Achtung: Glatteis"],
    ["🇨🇭 Hopp", "Hopp"],
    ["1️⃣ Einlaufen\n2️⃣ Hauptteil", "1 Einlaufen\n2 Hauptteil"],
    ["Mo → Di, 3 × 8 Min, ✓ erledigt, 20 °C", "Mo → Di, 3 × 8 Min, ✓ erledigt, 20 °C"],
  ])
    assert.equal(ohneEmojis(vorher), nachher, vorher);
  const knoepfe = "Passt das? 🙂\n[[antworten: 👍 Ja | 👎 Nein]]";
  assert.equal(ohneEmojis(knoepfe), "Passt das?\n[[antworten: 👍 Ja | 👎 Nein]]", "ein leerer Knopf waere kaputt");
});

// ── Das Feld ───────────────────────────────────────────────────────────────

test("ohne Vorliebe aendert sich nichts, und eine Nachricht wird nie leer", () => {
  const text = "Trink 500 ml. 💪";
  for (const v of [[], null, undefined]) assert.equal(ohneVorlieben(text, v), text);
  assert.equal(ohneVorlieben(text, ["trinkmengen"]), "Trink etwas. 💪");
  assert.equal(ohneVorlieben(text, ["emojis"]), "Trink 500 ml.");
  assert.equal(ohneVorlieben(text, ["trinkmengen", "emojis"]), "Trink etwas.");
  assert.equal(ohneVorlieben("👍", ["emojis"]), "Okay.");
  assert.equal(ohneVorlieben("Dein Bedarf liegt bei 3 Litern.", ["trinkmengen"]), "Dein Bedarf liegt bei 3 Litern.", "lieber die Zahl als eine leere Nachricht");
});

test("fragt er selbst nach der Menge, bekommt er eine Zahl, und eine bestellte Serie behaelt ihre", () => {
  const antwort = "Trink vor dem Start 500 ml.";
  for (const frage of ["Wie viel soll ich trinken?", "wieviel wasser nehme ich mit", "Reichen 2 Liter?", "Welche Trinkmenge brauche ich morgen?", "Wie gross ist mein Flüssigkeitsbedarf?"]) {
    assert.equal(fragtNachMenge(frage), true, frage);
    assert.equal(ohneVorlieben(antwort, ["trinkmengen"], { aktuell: frage }), antwort, frage);
  }
  for (const frage of ["Was habe ich morgen?", "Wie viel soll ich laufen?", "Ich habe 500 ml getrunken.", "Bitte keine Trinkmengen mehr nennen", undefined]) {
    assert.equal(fragtNachMenge(frage), false, String(frage));
    assert.equal(ohneVorlieben(antwort, ["trinkmengen"], { aktuell: frage }), "Trink vor dem Start etwas.", String(frage));
  }
  assert.equal(ohneVorlieben("💧 Trink 500 ml.", ["trinkmengen", "emojis"], { bestellt: true }), "Trink 500 ml.", "die Menge hat er bestellt, das Emoji nicht");
});

test("gespeichert wird nur Bekanntes, einmal und in derselben Reihenfolge", () => {
  assert.deepEqual(normalisiereVorlieben(["emojis", "wort", "trinkmengen", "emojis"]), ["trinkmengen", "emojis"]);
  for (const kaputt of [null, undefined, "emojis", { 0: "emojis" }, 3]) assert.deepEqual(normalisiereVorlieben(kaputt), []);
  assert.equal(vorliebenZeile([]), "");
  assert.match(vorliebenZeile(["emojis"]), /nicht lesen will.*keine Emojis\.$/);
  assert.match(vorliebenZeile(["trinkmengen"]), /keine Trinkmengen in ml, dl oder Litern \(.*nur, wenn er selbst nach der Menge fragt\)\.$/);
});

test("die Abfrage spart sich, wer nichts Betroffenes schreibt", () => {
  for (const t of ["Trink 500 ml", "Stark 💪", "zwei Liter"]) assert.equal(betrifftVorlieben(t), true, t);
  for (const t of ["8 km locker, Puls bis 145", "Mo → Di ✓", "52 ml/kg/min", ""]) assert.equal(betrifftVorlieben(t), false, t);
});

test("im Strom kommt nur Fertiges, und zusammen steht da, was gespeichert wird", () => {
  const text = "Morgen 60 Minuten locker. 💪\n\n- **Trinken:** Bei 21 °C reichen 500 ml pro Stunde.\n- **Essen:** eine Banane\n\nTrink am Abend noch 2 Liter, dann passt das. Bis morgen! 🙂";
  const v = ["trinkmengen", "emojis"];
  const ganz = ohneVorlieben(text, v);
  assert.equal(nenntTrinkmenge(ganz), false);
  for (const breite of [1, 2, 3, 7, 40, 1000]) {
    const s = ausgabeStrom((t, laufend) => ohneVorlieben(t, v, { laufend }));
    let aus = "";
    for (let i = 0; i < text.length; i += breite) {
      aus += s.schreib(text.slice(i, i + breite));
      assert.ok(ganz.startsWith(aus.trimEnd()), `Breite ${breite}: «${aus}» gehoert nicht zum Schluss`);
    }
    // Nach der ersten ersetzten Menge laeuft er weiter, statt bis zum Schluss zu schweigen.
    if (breite < 40) assert.match(aus, /eine Banane/, `Breite ${breite}`);
    aus += s.ende();
    assert.equal(aus.trim(), ganz, `Breite ${breite}`);
  }
});

// ── Der Wunsch in Worten ───────────────────────────────────────────────────

test("der Wunsch wird erkannt, eine Frage, ein Bericht oder ein einzelner Tag nicht", () => {
  for (const [satz, soll] of [
    ["Bitte keine Trinkmengen in Millilitern mehr.", ["trinkmengen"]],
    ["hör auf mit den ml-Angaben", ["trinkmengen"]],
    ["Die Milliliter kannst du weglassen", ["trinkmengen"]],
    ["Will in Nachrichten keine Trinkmengen in Millilitern", ["trinkmengen"]],
    ["Trinkmengen bitte nicht mehr.", ["trinkmengen"]],
    ["Emojis brauche ich wirklich nicht.", ["emojis"]],
    ["ab heute keine Emojis mehr bitte", ["emojis"]],
    ["Lass die Emojis weg!", ["emojis"]],
    ["Schreib ohne Emojis und ohne Mengenangaben beim Trinken.", ["trinkmengen", "emojis"]],
    ["Welche Trinkmenge brauche ich?", []],
    ["Welche Trinkmenge brauche ich nicht zu überschreiten?", []],
    ["Keine Ahnung, welche Trinkmenge gut ist", []],
    ["Ich habe heute keine Milliliter gezählt", []],
    ["Die Trinkmenge wird nicht angezeigt", []],
    ["Lass heute die Emojis weg", []],
    ["Ich mag deine Emojis", []],
    ["500 ml getrunken", []],
  ])
    assert.deepEqual(erkenneVorlieben(satz), soll, satz);
});

// ── Im Gespraech ───────────────────────────────────────────────────────────

test("im Browser: der Wunsch gilt schon fuer diese Antwort, gelesen und gespeichert ist dasselbe", async () => {
  const id = await konto();
  modell = ["Klar, ab jetzt ohne Mengen. Trink vor dem Lauf morgen 500 ml und iss eine Banane. 💪"];
  const a = await frag(id, "Bitte keine Milliliter mehr");
  assert.deepEqual(await vorlieben(id), ["trinkmengen"]);
  assert.equal(a.gelesen, "Klar, ab jetzt ohne Mengen. Trink vor dem Lauf morgen etwas und iss eine Banane. 💪");
  assert.equal(a.gespeichert, a.gelesen);
  assert.match(anfragen[0], /Was er in deinen Texten nicht lesen will/, "der Coach weiss es schon in diesem Zug");

  modell = ["Nimm rund 500 ml mit."];
  assert.equal((await frag(id, "Wie viel soll ich morgen trinken?")).gelesen, "Nimm rund 500 ml mit.", "auf seine Frage eine Zahl");

  // Ein zweiter Wunsch kommt dazu, statt den ersten zu ersetzen.
  modell = ["Gut, ohne Emojis. Trink vor dem Lauf 500 ml. 💪"];
  assert.equal((await frag(id, "Und lass bitte die Emojis weg")).gelesen, "Gut, ohne Emojis. Trink vor dem Lauf etwas.");
  assert.deepEqual(await vorlieben(id), ["trinkmengen", "emojis"]);
});

test("im Browser gilt es auch, wenn etwas schiefgeht: Dateimeldung, gescheitertes Nachfassen, abgerissener Strom", async () => {
  const id = await konto({ textVorlieben: ["trinkmengen", "emojis"] });
  modell = ["Danke, das schaue ich mir an."];
  const pdf = await frag(id, "Hier ist meine Auswertung", { attachments: [{ name: "werte.pdf", mediaType: "application/pdf", dataBase64: Buffer.from("kein PDF").toString("base64") }] });
  assert.match(pdf.gelesen, /^\*\*werte\.pdf\*\* gelesen/);
  assert.equal(pdf.gespeichert, pdf.gelesen);

  // Zwei Fragen auf einmal: es wird nachgefasst, und die zweite Runde scheitert. Dann gilt die erste Antwort.
  modell = ["Trink vor dem Lauf 500 ml. Wie stark ist der Schmerz beim Laufen, von 0 bis 10? Und ist Gehen im Alltag schmerzfrei? 💪", { fehler: 400 }];
  const nach = await frag(id, "Mein Knie zwickt seit gestern");
  assert.match(nach.gelesen, /^Trink vor dem Lauf etwas\. Wie stark ist der Schmerz/);
  assert.doesNotMatch(nach.gelesen, /500 ml|💪/);
  assert.equal(nach.gespeichert, nach.gelesen);

  // Die Werkzeugrunde scheitert, und auch der Rueckfall reisst ab: gespeichert wird, was da ist, ohne die Menge.
  modell = [{ fehler: 400 }, { abbruch: "Morgen locker laufen. Trink vor dem Lauf 500 ml. Danach " }];
  const halb = await frag(id, "Was steht morgen an?");
  assert.doesNotMatch(halb.gelesen, /500 ml/);
  assert.match(halb.gespeichert, /Morgen locker laufen\. Trink vor dem Lauf etwas\./);
});

test("im Browser direkt gestreamt: keine Menge steht je auf dem Bildschirm, auch die Wartezeile ist ohne Emoji", async () => {
  const id = await konto({ textVorlieben: ["trinkmengen", "emojis"] });
  const nachsehen = { name: "manage_memory", input: { action: "list" } };
  modell = [nachsehen, nachsehen, nachsehen, "Morgen locker laufen. 💪\n\n- **Bedarf:** Bei 21 °C reichen 500 ml pro Stunde.\n- **Trinken:** 500 ml pro Stunde.\n- **Essen:** eine Banane."];
  const a = await frag(id, "Was empfiehlst du mir für den Lauf?");
  assert.equal(a.gelesen, "Einen Moment …\n\nMorgen locker laufen.\n\n- **Trinken:** etwas.\n- **Essen:** eine Banane.");
  assert.equal(a.gespeichert, a.gelesen.replace("Einen Moment …\n\n", ""));

  // Derselbe Filter am Konto: von einem Satz, der mit seiner Menge faellt, war nie ein Anfang zu sehen.
  const s = ausgabeStrom(await vorliebenFilter(id));
  let aus = "";
  for (const zeichen of "Locker bleiben.\n- **Bedarf:** Bei 21 °C reichen 500 ml pro Stunde.\n- Früh ins Bett.") {
    aus += s.schreib(zeichen);
    assert.doesNotMatch(aus, /Bedarf|Bei 21/);
  }
  assert.equal(aus + s.ende(), "Locker bleiben.\n- Früh ins Bett.");
});

test("im Messenger: der Wunsch gilt ab dieser Antwort, und «👍» wird ein Wort", async () => {
  const id = await konto();
  modell = ["Alles klar, ohne Emojis. 🙂"];
  assert.equal(await askCoach(id, "Lass die Emojis weg"), "Alles klar, ohne Emojis.");
  assert.deepEqual(await vorlieben(id), ["emojis"]);
  modell = ["👍"];
  assert.equal(await askCoach(id, "Danke dir"), "Okay.");
  assert.deepEqual(await vomCoach(id), ["Alles klar, ohne Emojis.", "Okay."]);

  // Fragt er selbst nach der Menge, steht auch hier eine Zahl. Die Sofort-Antwort ohne Modell haelt sich ebenso daran.
  const zwei = await konto({ textVorlieben: ["trinkmengen", "emojis"] });
  modell = ["Nimm rund 500 ml mit."];
  assert.equal(await askCoach(zwei, "Wie viel soll ich morgen trinken?"), "Nimm rund 500 ml mit.");
  await db.insert(plannedWorkouts).values({ userId: zwei, date: HEUTE, day: "Mo", title: "Lockerer Lauf", detail: "60 Min. locker. Unterwegs 500 ml pro Stunde trinken.", sessionTyp: "z1z2", durationMin: 60, herkunft: "coach" });
  anfragen = [];
  const heute = await askCoach(zwei, "/heute");
  assert.equal(anfragen.length, 0, "ohne Modell");
  assert.match(heute, /Lockerer Lauf/);
  assert.doesNotMatch(heute, /500 ml/);
});

const REHYDRATION = /Rehydration fuer diese Einheit: \d+-\d+ ml/;
test("nach dem Training: der Schreiber bekommt keine Trinkmenge vorgerechnet und schreibt keine", async () => {
  const einheit = async (profil) => {
    // Eben zurueck, und er will Essen und Trinken angesprochen haben, «wenn es zählt»: dann rechnet der Code die Menge vor.
    const zone = zoneAmNachmittag();
    const id = await konto({ timezone: zone, essenHinweise: "zaehlt", ...profil });
    const los = new Date(Date.now() - 150 * 60_000).toLocaleTimeString("de-CH", { timeZone: zone, hour: "2-digit", minute: "2-digit" });
    // Mit Aufzeichnung: ohne sie wartet die Rueckmeldung (wartetAufAufzeichnung, lib/sync.ts).
    await db.insert(activities).values({ userId: id, source: "Garmin", externalId: `g-${randomUUID()}`, type: "Lauf", title: "Langer Lauf", date: HEUTE, startedAt: `${HEUTE}T${los}:00`, distanceKm: 20, durationMin: 120, avgHr: 148, garminDetailAt: new Date() });
    anfragen = [];
    telegram.length = 0;
    modell = ["Starker langer Lauf, 20 km ruhig durchgezogen. Trink jetzt 600–900 ml und iss etwas Salziges."];
    await sendPostWorkoutFeedback(id);
    return { id, auftrag: anfragen.join("\n"), text: telegram[0] };
  };
  const ohne = await einheit({});
  assert.match(ohne.text, /600–900 ml/, "ohne die Vorliebe bleibt die Zahl");
  const mit = await einheit({ textVorlieben: ["trinkmengen"] });
  const SOLL = "Starker langer Lauf, 20 km ruhig durchgezogen. Trink jetzt etwas und iss etwas Salziges.";
  assert.equal(mit.text.split("\n")[0], SOLL, "danach kommt die Frage nach der Anstrengung");
  assert.equal((await vomCoach(mit.id)).filter((m) => m.startsWith(SOLL)).length, 1);
  assert.match(ohne.auftrag, REHYDRATION, "Gegenprobe: sonst steht sie im Auftrag");
  assert.doesNotMatch(mit.auftrag, REHYDRATION);
});

test("geplante Nachrichten: die einmalige ohne Menge, die bestellte Serie mit, beide ohne Emoji", async () => {
  const id = await konto({ textVorlieben: ["trinkmengen", "emojis"] });
  const geplant = (text, teil = {}) => db.insert(scheduledMessages).values({ userId: id, sendAt: new Date(Date.now() - 60_000), text, createdAt: new Date(Date.now() - 14_400_000), ...teil });
  await geplant("💧 Trink vor dem Lauf noch 500 ml.");
  await runDueProactiveWork(id);
  assert.deepEqual(telegram, ["Trink vor dem Lauf noch etwas."]);
  telegram.length = 0;
  await geplant("💧 Trink jetzt 500 ml.", { wiederholung: { tage: ["Mo", "Di", "Mi", "Do", "Fr", "Sa", "So"], kette: randomUUID() } });
  await runDueProactiveWork(id);
  assert.deepEqual(telegram, ["Trink jetzt 500 ml."]);
});

test("jede Meldung (Plan, Essplan, Alarm): Telegram und Verlauf sagen dasselbe, ohne das, was er nicht lesen will", async () => {
  const id = await konto({ textVorlieben: ["trinkmengen", "emojis"] });
  const r = await meldeAthleten(id, { kind: "test-vorlieben", dedupKey: "1", text: "⚠️ Morgen wird es heiss. Trink heute Abend noch 750 ml.", mail: () => ({ betreff: "x", text: "x", html: "x" }) });
  assert.equal(r.status, "gesendet", r.grund);
  assert.deepEqual(telegram, ["Morgen wird es heiss. Trink heute Abend noch etwas."]);
  assert.deepEqual(await vomCoach(id), telegram);
});

test("kein Schreiber vergisst das Tor: wer als Coach in den Verlauf schreibt, geht hindurch oder steht hier mit Grund", () => {
  // Reine Saetze aus dem Code. Unten geprueft: in keiner dieser Dateien steht ein Emoji oder eine Trinkmenge.
  const NUR_CODE = new Set([
    "lib/aboPauseErinnerung.ts", "lib/bewertungAntwort.ts", "lib/bewertungFrage.ts", "lib/essplanFrageAntwort.ts", "lib/fahrtagAntwort.ts", "lib/fundamentPflege.ts", "lib/partner.ts", "lib/radAntwort.ts", "lib/syncAnstossLauf.ts",
    // Ihr Text kommt aus proaktiveWerkzeugRunde (lib/proaktivRunde.ts), die hindurchgeht.
    "lib/briefing.ts", "lib/healthAlert.ts", "lib/sync.ts",
  ]);
  const dateien = ["lib", "app"].flatMap((o) => readdirSync(new URL(`../${o}`, import.meta.url), { recursive: true }).map((d) => `${o}/${String(d).replace(/\\/g, "/")}`)).filter((d) => /\.tsx?$/.test(d));
  const schreiber = dateien.filter((d) => /(?<!function )addCoachMessage\([^)]*"assistant"/.test(lies(d)));
  assert.ok(schreiber.length >= 18, `nur ${schreiber.length} gefunden`);
  for (const d of schreiber) {
    if (NUR_CODE.has(d)) continue;
    assert.match(lies(d), /durchsVorliebenTor\(/, `${d} schreibt als Coach, ohne seine Vorlieben zu beachten`);
  }
  assert.match(lies("lib/proaktivRunde.ts"), /durchsVorliebenTor\(p\.userId, fertig\.text\)/);
  for (const d of NUR_CODE) {
    assert.ok(schreiber.includes(d), `${d} schreibt nicht mehr, streich es aus der Liste`);
    const auffaellig = lies(d).split("\n").filter((z) => ohneEmojis(z) !== z || nenntTrinkmenge(z));
    assert.deepEqual(auffaellig, [], `${d}: dieser Satz muss durchs Tor`);
  }
});

// ── Werkzeug, Notiz und Merk-Lauf ──────────────────────────────────────────

test("das Werkzeug setzt dazu, nimmt weg, und sagt, was es nicht kennt", async () => {
  const id = await konto();
  assert.match(await executeSettingsTool(id, { textVorlieben: ["emojis"] }), /Nicht mehr in deinen Texten: Emojis(?! \()/);
  assert.match(await executeSettingsTool(id, { textVorlieben: "trinkmengen" }), /Trinkmengen in ml oder Litern/, "auch ein einzelner Wert statt einer Liste");
  assert.deepEqual(await vorlieben(id), ["trinkmengen", "emojis"], "kommt dazu, ersetzt nicht");
  assert.match(await executeSettingsTool(id, { textVorlieben: ["emojis"] }), /Emojis \(galt schon\)/);
  const falsch = await executeSettingsTool(id, { textVorlieben: ["ausrufezeichen"] });
  assert.match(falsch, /"ausrufezeichen" kenne ich nicht — NICHT gespeichert\. Moeglich: trinkmengen, emojis\. .*manage_memory/);
  assert.deepEqual(await vorlieben(id), ["trinkmengen", "emojis"]);
  assert.match(await executeSettingsTool(id, { textVorliebenAufheben: ["emojis"] }), /Wieder erlaubt in deinen Texten: Emojis/);
  assert.deepEqual(await vorlieben(id), ["trinkmengen"]);
});

test("eine Notiz mit so einem Wunsch wird auch zur Einstellung, eine befristete nicht", async () => {
  const id = await konto();
  const a = await executeMemoryTool(id, { action: "add", content: "Will in Nachrichten keine Trinkmengen in Millilitern", thema: "Texte", art: "abmachung" });
  assert.match(a, /Dazu als feste Einstellung gesetzt: Trinkmengen in ml oder Litern/);
  assert.deepEqual(await vorlieben(id), ["trinkmengen"]);
  const nochmals = await executeMemoryTool(id, { action: "add", content: "Keine Milliliter in den Texten", thema: "Texte", art: "abmachung" });
  assert.doesNotMatch(nochmals, /feste Einstellung gesetzt/, "gilt schon, also nichts zu melden");
  await executeMemoryTool(id, { action: "add", content: "Keine Emojis während der Prüfungszeit", gueltigBis: shiftIsoDate(HEUTE, 20) });
  assert.deepEqual(await vorlieben(id), ["trinkmengen"], "befristet ist keine Einstellung");
});

test("auch der Merk-Lauf der Nacht setzt sie", async () => {
  const id = await konto();
  const neu = (text, teil = {}) => ({ text, gesagtAm: new Date(Date.now() - 3_600_000), ueberholt: [], art: "abmachung", urheber: "athlet", thema: "Texte", gueltigBis: null, ...teil });
  await uebernimmMerkErgebnis(id, { neu: [neu("Möchte keine Emojis in den Nachrichten")], ueberholt: [], dokumente: [], gemeldet: [], verworfen: [] }, HEUTE);
  assert.deepEqual(await vorlieben(id), ["emojis"]);
  await uebernimmMerkErgebnis(id, { neu: [neu("Keine Trinkmengen in ml", { gueltigBis: shiftIsoDate(HEUTE, 9) })], ueberholt: [], dokumente: [], gemeldet: [], verworfen: [] }, HEUTE);
  assert.deepEqual(await vorlieben(id), ["emojis"]);
  assert.equal((await db.select().from(memoryEntries).where(eq(memoryEntries.userId, id))).length, 2, "die Notizen stehen daneben");

  // Und er weiss, was schon gilt: dann merkt er es nicht noch einmal.
  await db.insert(coachMessages).values({ userId: id, role: "user", content: "Schreib mir weiter ohne Smileys", createdAt: new Date(Date.now() - 3_600_000) });
  let gesehen = "";
  await pflegeGedaechtnis(id, { profil: await getAthleteProfile(id), heute: HEUTE, frage: async (_id, k) => ((gesehen = k.einstellungen), { durchgang: [], eintraege: [], nur_ueberholt: [], dokumente: [] }) });
  assert.ok(gesehen.includes(vorliebenZeile(["emojis"])), gesehen);
});

test("auf /coach: angekreuzt wird gespeichert, Unbekanntes faellt weg, und die Auswahl steht beim Auftreten", async () => {
  const id = await konto();
  const setze = (wert) =>
    JSON.parse(execFileSync(process.execPath, ["--import", "tsx", "tests/textVorliebenAktion.mjs", id, JSON.stringify(wert)], { cwd: fileURLToPath(new URL("..", import.meta.url)), encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).split("@@")[1]);
  const a = setze([
    ["textVorlieben", ["emojis", "wort"]],
    ["methodologyPreference", "Bitte keine Milliliter in den Texten."],
    ["textVorlieben", []],
    ["preferences", "Keine Trinkmengen in ml."],
    ["text", "Ich mag keine Emojis in den Nachrichten."],
  ]);
  assert.deepEqual(a.antworten, Array(5).fill({ ok: true }));
  assert.deepEqual(a.stand, [["emojis"], ["emojis", "trinkmengen"], [], ["trinkmengen"], ["trinkmengen", "emojis"]], "auch ein Satz in den Anweisungen, den Vorlieben oder im eingefuegten Text zaehlt");
  assert.deepEqual(await vorlieben(id), ["trinkmengen", "emojis"]);
  assert.match(a.html, /Was Ruben nicht schreiben soll/);
  assert.match(lies("app/coach/page.tsx"), /textVorlieben=\{profile\.textVorlieben\}/, "die Seite zeigt den gespeicherten Stand");
  assert.match(a.html, /Trinkmengen in ml oder Litern/);
  assert.match(a.html, /<input[^>]*type="checkbox"[^>]*checked=""[^>]*\/>\s*Emojis/);
});

// ── Plan, Essplan, Ziele, Kontext ──────────────────────────────────────────

const einheit = (date, detail, teil = {}) => ({ date, day: "Mo", title: "Lockerer Lauf 💪", detail, sessionTyp: "z1z2", durationMin: 60, ...teil });

test("im Plan steht an allen drei Schreibwegen, was er lesen will", async () => {
  const id = await konto({ textVorlieben: ["trinkmengen", "emojis"] });
  const TEXT = "60 Min. locker. Unterwegs 500 ml pro Stunde trinken.";
  await setPlannedWorkout(id, shiftIsoDate(HEUTE, 2), einheit(shiftIsoDate(HEUTE, 2), TEXT));
  await saeeStandardZeilen(id, [einheit(shiftIsoDate(HEUTE, 3), TEXT)]);
  const zwei = [(await zeilen(id, shiftIsoDate(HEUTE, 2)))[0], (await zeilen(id, shiftIsoDate(HEUTE, 3)))[0]];
  await replacePlannedWorkouts(id, [einheit(shiftIsoDate(HEUTE, 4), TEXT)], HEUTE);
  for (const z of [...zwei, (await zeilen(id, shiftIsoDate(HEUTE, 4)))[0]]) {
    assert.equal(z.title, "Lockerer Lauf", z.date);
    assert.doesNotMatch(z.detail, /500|ml/, z.detail);
    assert.match(z.detail, /60 Min\. locker\..*trinken/);
  }
});

test("wer die Vorliebe setzt, hat sie auch in dem, was schon geplant ist: ab heute, im Protokoll, ohne Meldung", async () => {
  const id = await konto();
  const gestern = shiftIsoDate(HEUTE, -1);
  const TEXT = "60 Min. locker. Unterwegs 500 ml pro Stunde trinken.";
  await db.insert(plannedWorkouts).values([gestern, HEUTE, shiftIsoDate(HEUTE, 5)].map((date) => ({ userId: id, ...einheit(date, TEXT, { herkunft: "coach" }) })));
  await db.insert(plannedWorkouts).values({ userId: id, ...einheit(shiftIsoDate(HEUTE, 6), "45 Min. locker.", { herkunft: "coach", title: "Lauf" }) });
  await updateAthleteProfile(id, { textVorlieben: ["trinkmengen"] });
  assert.match((await zeilen(id, gestern))[0].detail, /500 ml/, "was vorbei ist, bleibt");
  for (const date of [HEUTE, shiftIsoDate(HEUTE, 5)]) {
    const [z] = await zeilen(id, date);
    assert.equal(z.detail, "60 Min. locker. Unterwegs etwas trinken.");
    assert.equal(z.title, "Lockerer Lauf 💪", "Emojis hat er nicht abgewählt");
  }
  const protokoll = await db.select().from(planAenderungen).where(eq(planAenderungen.userId, id));
  assert.deepEqual(protokoll.map((p) => [p.quelle, p.art, p.gemeldetAm != null]), [["athlet", "geaendert", true], ["athlet", "geaendert", true]]);

  await updateAthleteProfile(id, { textVorlieben: ["trinkmengen", "emojis"] });
  assert.equal((await zeilen(id, HEUTE))[0].title, "Lockerer Lauf", "auch der Titel");
  assert.equal((await zeilen(id, gestern))[0].title, "Lockerer Lauf 💪");
});

test("der Essplan: beim Lesen ohne Trinkmengen, gespeichert bleibt alles, Rezept und Einkauf behalten ihre Mengen", async () => {
  const id = await konto();
  const mahlzeit = (art, gericht, portion, teil = {}) => ({ art, gericht, portion, proteinG: 20, zeitpunkt: null, ...teil });
  const inhalt = {
    tage: Array.from({ length: 7 }, (_, i) => ({
      datum: shiftIsoDate(HEUTE, i),
      fokus: "Langer Lauf: trink über den Tag 2.5 bis 3 Liter. 💪",
      vorkochen: "1.5 l Eistee ansetzen",
      mahlzeiten: [
        mahlzeit("mittag", "Tomatensuppe", "500 ml"),
        mahlzeit("fruehstueck", "Porridge mit 250 ml Haferwasser", "1 Schale", { zeitpunkt: "2 Std. vor dem Lauf, dazu 500 ml trinken" }),
        mahlzeit("snack", "Banane", "1 Banane, 500 ml Wasser", { fuerAlle: "2 Bananen, 1 l Wasser" }),
        mahlzeit("abend", "Eintopf", "Reste vom Eintopf 450 ml, dazu ca. 400 ml verdünnte Brühe, 250 ml Milch"),
        mahlzeit("snack", "Wasser mit Salz im Training", "750 ml, bei Hitze mehr"),
      ],
    })),
    einkaufsliste: [{ kategorie: "Getränke", artikel: [{ name: "Mineral in 1.5-l-Flaschen, 9 l Wasser", menge: "6" }, { name: "Haferdrink", menge: "2.2 l" }, { name: "Mineralwasser", menge: "6 l" }, { name: "Rahm fürs Gratin", menge: "150 ml" }] }],
    tipps: ["Stell dir 1 Liter Wasser auf den Tisch.", "Koch am Sonntag vor."],
  };
  const grundlage = { proteinZielG: 130, proteinHerkunft: "Test", tage: inhalt.tage.map((t) => ({ datum: t.datum, training: "Langer Lauf", kcal: 2500, trinkenMinMl: 2500, trinkenMaxMl: 3000 })), fehlend: [] };
  const frisch = await speichereEssplan(id, { start: HEUTE, inhalt, grundlage, quelle: "seite" });
  assert.deepEqual(frisch.inhalt, inhalt, "ohne Vorliebe unveraendert");

  await updateAthleteProfile(id, { textVorlieben: ["trinkmengen", "emojis"] });
  for (const plan of [await ladeAktuellenEssplan(id, HEUTE), await ladeEssplanFuerStart(id, HEUTE), await speichereEssplan(id, { start: HEUTE, inhalt, grundlage, quelle: "seite" })]) {
    const [tag] = plan.inhalt.tage;
    assert.equal(tag.fokus, "Langer Lauf: trink über den Tag genug.");
    assert.equal(tag.vorkochen, "1.5 l Eistee ansetzen");
    assert.deepEqual([tag.mahlzeiten[1].gericht, tag.mahlzeiten[1].zeitpunkt], ["Porridge mit 250 ml Haferwasser", "2 Std. vor dem Lauf, dazu etwas trinken"]);
    assert.deepEqual(tag.mahlzeiten.map((m) => m.portion), ["500 ml", "1 Schale", "1 Banane, etwas Wasser", "Reste vom Eintopf 450 ml, dazu ca. 400 ml verdünnte Brühe, 250 ml Milch", "nach Durst, bei Hitze mehr"]);
    assert.equal(tag.mahlzeiten[2].fuerAlle, "2 Bananen, 1 l Wasser");
    assert.deepEqual(plan.inhalt.einkaufsliste, inhalt.einkaufsliste);
    assert.deepEqual(plan.inhalt.tipps, ["Stell dir genug Wasser auf den Tisch.", "Koch am Sonntag vor."]);
    assert.deepEqual([plan.grundlage.tage[0].trinkenMinMl, plan.grundlage.tage[0].trinkenMaxMl, plan.grundlage.tage[0].kcal], [null, null, 2500]);
  }
  const sofort = await askCoach(id, "/essplan");
  assert.match(sofort, /9 l Wasser \(6\)\n- Haferdrink \(2\.2 l\)\n- Mineralwasser \(6 l\)\n- Rahm fürs Gratin \(150 ml\)/, "auch in der Sofort-Antwort: eingekauft wird nach Mengen");
  assert.match(sofort, /1 Banane, etwas Wasser/);
  assert.doesNotMatch(sofort, /💪|2\.5.{1,8}3 (?:l|Liter)/);
  assert.equal(grundlageNachVorlieben(grundlage, ["emojis"]), grundlage);
  assert.match(lies("lib/essplanErstellen.ts"), /grundlage: grundlageNachVorlieben\(grundlage, profile\.textVorlieben\)/, "auch der Schreiber des Plans bekommt keine Menge");

  await updateAthleteProfile(id, { textVorlieben: [] });
  assert.deepEqual((await ladeAktuellenEssplan(id, HEUTE)).inhalt, inhalt, "zurueckgenommen ist alles wieder da");
});

test("die Begruendung der Ernaehrungsziele und der Kontext halten sich auch daran", async () => {
  const id = await konto({ nutritionTargets: { calories: 2600, protein: 120, carbs: 330, fat: 80, rationale: "Nach langen Läufen 750 ml trinken.", day: { date: HEUTE, calories: 3000, protein: 125, carbs: 400, fat: 80, rationale: "Heute lang: unterwegs 500 ml pro Stunde trinken.", trainingSummary: "Langer Lauf" } } });
  const vorher = await getAthleteProfile(id);
  assert.match(vorher.nutritionTargets.rationale, /750 ml/);
  const kontext = (profile) => buildAthleteContext({ profile, memory: [], messwerte: [], activities: [], healthDays: [], zyklusTage: [], krankheitsVorher: [], races: [], plan: [], compact: true, mahlzeitenFenster: [] });
  assert.doesNotMatch(kontext(vorher), /nicht lesen will/);

  await updateAthleteProfile(id, { textVorlieben: ["trinkmengen"] });
  const p = await getAthleteProfile(id);
  assert.equal(p.nutritionTargets.rationale, "Nach langen Läufen etwas trinken.");
  assert.equal(p.nutritionTargets.day.rationale, "Heute lang: unterwegs etwas trinken.");
  assert.equal(p.nutritionTargets.day.trainingSummary, "Langer Lauf");
  const k = kontext(p);
  assert.ok(k.includes(vorliebenZeile(["trinkmengen"])));
  assert.doesNotMatch(k, /750 ml|500 ml/);
});
