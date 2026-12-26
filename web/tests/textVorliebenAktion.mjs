// Der Helfer fuer tests/textVorlieben.test.mjs — KEIN Test (kein .test.mjs).
// Ruft patchProfil als angemeldeter Athlet auf: node … <userId> <JSON-Liste [feld, wert]>, das Feld «text» ist
// der eingefuegte Text auf /profil. Nach jedem Schritt der Stand der Vorlieben, und am Schluss die Einstellungen
// von /coach mit dem gespeicherten Profil. Ersetzt sind die Anmeldung, das Neuzeichnen der
// Seiten und der Neuaufbau des Plans; ins Netz geht nichts.
import { readFileSync } from "node:fs";
import Module from "node:module";

const [, , userId, schritte] = process.argv;
globalThis.fetch = async () => new Response("{}", { status: 503 });
const echtLaden = Module._load;
Module._load = function (anfrage, ...rest) {
  if (anfrage === "garmin-connect-sdk") return new Proxy({}, { get: (_, name) => (name === "__esModule" ? false : class {}) });
  if (anfrage === "server-only") return {};
  if (anfrage === "next/cache") return { ...echtLaden.call(this, anfrage, ...rest), revalidatePath: () => {} };
  if (anfrage === "./auth") return { ...echtLaden.call(this, anfrage, ...rest), requireUser: async () => ({ sub: userId }) };
  if (anfrage === "./plan") return new Proxy(echtLaden.call(this, anfrage, ...rest), { get: (m, name) => (name === "deferPlanRegeneration" ? () => {} : m[name]) });
  return echtLaden.call(this, anfrage, ...rest);
};
for (const z of readFileSync(new URL("../.env.local", import.meta.url), "utf8").split("\n")) {
  if (z.startsWith("DATABASE_URL=")) process.env.DATABASE_URL = z.slice("DATABASE_URL=".length).trim().replace(/^"|"$/g, "");
}
if (!/@(localhost|127\.0\.0\.1)/.test(process.env.DATABASE_URL ?? "")) throw new Error("nur gegen die lokale Datenbank");

const { patchProfil, submitAthleteKnowledgeAction } = await import("../lib/actions.ts");
const { getAthleteProfile } = await import("../lib/repo.ts");
const { db } = await import("../db/index.ts");
const { athleteProfiles } = await import("../db/schema.ts");
const { eq } = await import("drizzle-orm");
const antworten = [];
// So, wie es in der Datenbank steht: das Laden des Profils raeumt schon auf.
const stand = [];
for (const [feld, wert] of JSON.parse(schritte)) {
  if (feld === "text") {
    const f = new FormData();
    f.set("trainingHistoryText", wert);
    // Am Schluss leitet die Aktion weiter, und das wirft.
    await submitAthleteKnowledgeAction(f).catch((e) => {
      if (!String(e?.digest ?? e).includes("NEXT_REDIRECT")) throw e;
    });
    antworten.push({ ok: true });
  } else antworten.push(await patchProfil(feld, wert));
  stand.push((await db.select({ v: athleteProfiles.textVorlieben }).from(athleteProfiles).where(eq(athleteProfiles.userId, userId)))[0].v);
}

const { createElement } = await import("react");
const { renderToStaticMarkup } = await import("react-dom/server");
const { default: CoachEinstellungen } = await import("../components/coach/CoachEinstellungen.tsx");
const p = await getAthleteProfile(userId);
const html = renderToStaticMarkup(
  createElement(CoachEinstellungen, {
    coachName: "Ruben",
    telegram: { seit: null, konfiguriert: true },
    whatsapp: { seit: null, konfiguriert: false },
    coachStyle: p.coachStyle,
    replyLength: p.replyLength,
    essenHinweise: p.essenHinweise,
    textVorlieben: p.textVorlieben,
    methodologyPreference: p.methodologyPreference ?? "",
    morgenAktiv: false,
    morgenZeit: "",
    morgenSpaetestens: "",
    morgenLage: { text: "aus", ton: "ruhig" },
    anweisungBeispiel: "kurz",
  }),
);
process.stdout.write(`\n@@${JSON.stringify({ antworten, stand, html })}`);
process.exit(0);
