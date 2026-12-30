// Stimmt, was die Antwort ueber den Athleten behauptet? EINE Stelle fuer beide Chat-Schleifen und die
// ungefragten Nachrichten (23.12.2026):
//   - eine Zahl, die ihm zugeschrieben wird, stammt von ihm (R-146, lib/engines/zitatPruefung.ts)
//   - "12 Tage in Folge" und "93 Min Longrun am Sonntag" stehen in den Aufzeichnungen
//     (R-153, lib/engines/einheitAussage.ts)
//   - was er zusagt, ist gespeichert (R-144, lib/engines/zusagePruefung.ts)
//   - was er ueber Plan und Uhr sagt, steht dort (R-145, lib/engines/planAussage.ts)
//   - ein Urteil stuetzt sich auf seine Erholung, nicht auf einen Wert der Uhr (R-142, lib/engines/geraeteUrteil.ts)
//   - in den ersten vierzehn Tagen kein Urteil ueber Form und Oekonomie (lib/engines/formUrteil.ts)
//   - und kein Satz zweifelt an, wie es sich fuer ihn angefuehlt hat (R-152, lib/engines/ton.ts)
//   - ob ein Ziel erreichbar ist, sagt die Rechnung (R-133 c, lib/engines/zielurteil.ts), sein
//     Gewicht kommt nur in Richtung seines Ziels vor (R-133 d, lib/engines/gewichtAussage.ts), und
//     "selbst festgelegt" hat er nur, was von ihm stammt (R-133 b, lib/engines/urheberAussage.ts)
//   - die Minuten einer Woche hat der Code gerechnet, nicht das Modell (lib/engines/wochenMinuten.ts)
//
// Gelesen wird aus der Datenbank nur, wenn der Text so etwas behauptet. Der Ablauf ist ueberall
// derselbe: einmal neu schreiben lassen (aussagenHinweis), und bleibt es stehen, faellt der Satz weg
// (ohneAussagen).

import { mergeDuplicateActivities } from "./analyticsShaping";
import { normalisiereBeschwerden, testSperreDerHauptsportart } from "./beschwerden";
import type { Falschaussage } from "./engines/aussagen";
import { vomAthleten } from "./engines/gedaechtnisStruktur";
import { kennzeichnungFehlt, mitKennzeichnung, pruefeGeraeteUrteile, type GeraeteStand } from "./engines/geraeteUrteil";
import { pruefeGewichtAussagen, type GewichtStand } from "./engines/gewichtAussage";
import { pruefeEinheitAussagen, type EinheitenStand } from "./engines/einheitAussage";
import { pruefePlanAussagen, type PlanStand } from "./engines/planAussage";
import { pruefeOhneSoll } from "./engines/ohneSoll";
import { pruefeFormUrteil } from "./engines/formUrteil";
import { pruefeTon } from "./engines/ton";
import type { WerkzeugErgebnis } from "./engines/speicherBehauptung";
import { pruefeUrheberAussagen, type UrheberStand } from "./engines/urheberAussage";
import { pruefeZielurteile } from "./engines/zielurteil";
import { pruefeWochenMinuten, type UmfangStand } from "./engines/wochenMinuten";
import { pruefeZitate, type ZitatStand } from "./engines/zitatPruefung";
import { pruefeTestErwaehnung, pruefeZusagen, type ZusageStand } from "./engines/zusagePruefung";
import { ladeErholung } from "./erholungLaden";
import { regelText, testSperreAusRegel } from "./festeRegeln";
import { gewichtszielAus } from "./gewichtsziel";
import { zaehleAussagen, type AussagenZahlen } from "./heartbeat";
import { ohneFormUrteil } from "./kalibrierung";
import { ladePlanSicht } from "./plan";
import { umfangKontextAus } from "./planSanity";
import { ladeAenderungen } from "./planWarum";
import { getActivities, getAthleteProfile, getCoachMessages, getHealthMetrics, getMemoryEntries, getRpeWerte, getOffeneNachrichten, getSourceOrder } from "./repo";
import { renderSkelett } from "./skeleton";
import { todayIsoIn, todayIsoZurich, zeitzoneOderZurich } from "./time";
import { grundlageZahlen, wochenZahlen } from "./wochenStand";
import { ladeZiellage } from "./ziellageLaden";

/** Wie weit ein Zitat zurueckreichen darf. Eine Beschwerde begleitet einen Athleten ueber Wochen. */
const ZITAT_TAGE = 30;
/** Einheiten fuer die Zaehlung: bei zwei Quellen und Doppeltagen reichen sie ueber mehr als einen Monat. */
const EINHEITEN_ZEILEN = 200;
/** Eine Summe der Woche, die schon im Gespraech stand, darf der Coach wieder nennen. */
const GESPRAECH_TAGE = 3;
/** So weit zurueck sucht «das hast du selbst festgelegt» in seinen Nachrichten. */
const URHEBER_TAGE = 90;
/** Danach darf er den Abstand zu einem Ziel von sich aus nennen: es ist neu, oder der Standort ist neu. */
const ZIEL_WERKZEUGE: ReadonlySet<string> = new Set(["manage_races", "update_athlete_settings", "update_performance_settings"]);

export async function zitatStandFuer(userId: string): Promise<ZitatStand> {
  const [nachrichten, einheiten, tage, profil] = await Promise.all([
    getCoachMessages(userId, ZITAT_TAGE, 400),
    getRpeWerte(userId, ZITAT_TAGE),
    getHealthMetrics(userId, ZITAT_TAGE),
    getAthleteProfile(userId),
  ]);
  const werte: { feld: ZitatStand["werte"][number]["feld"]; wert: number }[] = [];
  // Ein RPE ohne Herkunft ist aelter als der 23.12.2026. Fast alle kamen ueber den Knopf oder die Uhr,
  // darum gilt es als seines. Nur, was eine KI-App eingetragen hat, gilt nicht.
  for (const e of einheiten) if (e.rpeSource !== "app") werte.push({ feld: "rpe", wert: e.rpe });
  // Eine Schmerzzahl ohne Urheber kann geschaetzt sein: sie belegt nichts.
  for (const b of normalisiereBeschwerden(profil.beschwerden)) {
    for (const m of b.verlauf) if (m.schmerzBelastung != null && m.urheber === "athlet") werte.push({ feld: "schmerz", wert: m.schmerzBelastung });
  }
  // Die Morgenkarte fuellt er selbst aus, auch den Stress (auf 1-10 gestreckt). Ein Stress-Wert ohne
  // Karte am selben Tag kann geschaetzt sein: das durfte der Coach bis zum 23.12.2026. Er zaehlt nur,
  // wenn die Zahl im Verlauf steht.
  for (const t of tage) {
    const c = t.morgenCheck;
    if (typeof c?.muedigkeit === "number") werte.push({ feld: "muedigkeit", wert: c.muedigkeit });
    if (typeof c?.muskelkater === "number") werte.push({ feld: "muskelkater", wert: c.muskelkater });
    if (typeof c?.motivation === "number") werte.push({ feld: "motivation", wert: c.motivation });
    if (c && typeof t.stressScore === "number") werte.push({ feld: "stress", wert: t.stressScore });
  }
  return { verlauf: nachrichten.map((m) => ({ role: m.role, content: m.content })), werte };
}

export async function einheitenStandFuer(userId: string): Promise<EinheitenStand> {
  const [roh, reihenfolge, nachrichten, profil] = await Promise.all([
    getActivities(userId, EINHEITEN_ZEILEN),
    getSourceOrder(userId),
    getCoachMessages(userId, 3, 120),
    getAthleteProfile(userId),
  ]);
  // Ohne lesbaren Plan bleibt die Pruefung, nur der kommende Wochentag laesst sich dann nicht ausschliessen.
  const plan = await ladePlanSicht(userId, profil).catch(() => null);
  return {
    // Sein Tag, nicht der von Zuerich: sonst ist "gestern" fuer einen Athleten in Uebersee der falsche.
    heute: todayIsoIn(zeitzoneOderZurich(profil.timezone)),
    // Zusammengefuehrt wie im Kontext: zwei Quellen derselben Fahrt sind eine Fahrt.
    einheiten: mergeDuplicateActivities(roh, reihenfolge),
    worte: nachrichten.filter((m) => m.role === "user").map((m) => m.content),
    geplant: plan?.tage ?? [],
  };
}

export async function zusageStandFuer(userId: string): Promise<ZusageStand> {
  const [profil, gedaechtnis, geplant] = await Promise.all([getAthleteProfile(userId), getMemoryEntries(userId), getOffeneNachrichten(userId)]);
  const plan = await ladePlanSicht(userId, profil);
  const heute = todayIsoIn(zeitzoneOderZurich(profil.timezone));
  return {
    // Das Skelett traegt auch die festen Regeln (lib/skeleton.ts).
    notizen: [...renderSkelett(profil.trainingSkeleton, [], heute).split("\n"), ...gedaechtnis.map((g) => g.content), ...geplant.map((n) => `${n.anlass ?? ""} ${n.text}`)].filter((z) => z.trim()),
    testGesperrt: testSperreAusRegel(profil.trainingSkeleton?.festeRegeln, heute) != null || testSperreDerHauptsportart(profil.beschwerden, heute, profil.sport) != null,
    einheiten: plan.tage.filter((z) => z.date >= heute).map((z) => ({ date: z.date, title: z.title, pinned: z.pinned === true })),
  };
}

export async function planStandFuer(userId: string): Promise<PlanStand> {
  const profil = await getAthleteProfile(userId);
  const heute = todayIsoIn(zeitzoneOderZurich(profil.timezone));
  const [sicht, aenderungen] = await Promise.all([ladePlanSicht(userId, profil).catch(() => null), ladeAenderungen(userId)]);
  return { heute, tage: sicht?.tage ?? [], aenderungen };
}

/** Was der Code zu den Wochen ab heute gerechnet hat, dazu das Gespraech der letzten Tage (lib/wochenStand.ts). */
export async function umfangStandFuer(userId: string): Promise<UmfangStand> {
  const heute = todayIsoZurich();
  const { ladeBilanzen, umfangZeilen } = await import("./wochenvertragNetz");
  const [{ g, rows, pruef }, reihenfolge, verlauf] = await Promise.all([ladeBilanzen(userId, heute), getSourceOrder(userId), getCoachMessages(userId, GESPRAECH_TAGE, 80)]);
  const sicht = await ladePlanSicht(userId, g.profile).catch(() => null);
  const k = umfangKontextAus(pruef.kontext);
  return {
    grundlage: k ? grundlageZahlen(k) : [],
    wochen: wochenZahlen({ heute, k, zeilen: umfangZeilen(rows, heute), sicht: sicht?.tage ?? [], einheiten: mergeDuplicateActivities(g.activities, reihenfolge) }),
    verlauf: verlauf.map((m) => ({ role: m.role, content: m.content })),
  };
}

/** In welche Richtung sein Gewicht soll: seine Worte, sein Ziel, seine Eintraege (lib/gewichtsziel.ts). */
export async function gewichtStandFuer(userId: string, athletenText: string): Promise<GewichtStand> {
  const [profil, gedaechtnis, tage] = await Promise.all([getAthleteProfile(userId), getMemoryEntries(userId), getHealthMetrics(userId, 60)]);
  return { ziel: gewichtszielAus({ worte: athletenText, goal: profil.goal, eintraege: vomAthleten(gedaechtnis), gewichtKg: tage.find((t) => t.weightKg != null)?.weightKg ?? null }) };
}

/** Was von ihm stammt: seine Nachrichten, seine Eintraege, sein Ziel und seine festen Regeln. */
export async function urheberStandFuer(userId: string): Promise<UrheberStand> {
  const [profil, gedaechtnis, nachrichten] = await Promise.all([getAthleteProfile(userId), getMemoryEntries(userId), getCoachMessages(userId, URHEBER_TAGE, 1500)]);
  return {
    vonIhm: [
      ...nachrichten.filter((m) => m.role === "user").map((m) => m.content),
      ...vomAthleten(gedaechtnis),
      ...(profil.trainingSkeleton?.festeRegeln ?? []).map(regelText),
      profil.goal ?? "",
    ],
  };
}

/** Seine Erholung von heute und die Nachricht des Coachs vor der seinen. */
export async function geraeteStandFuer(userId: string): Promise<GeraeteStand> {
  const [stand, nachrichten] = await Promise.all([ladeErholung(userId), getCoachMessages(userId, 2, 12)]);
  return { ...stand, vorher: nachrichten.findLast((m) => m.role === "assistant")?.content ?? "" };
}

/** Die fertige Antwort: nennt sie auf seine Frage einen Geraetewert, steht dabei, was er ist (R-142). Wirft nie. */
export const mitGeraeteHinweis = (userId: string, text: string): Promise<string> =>
  mitKennzeichnung(text, () => geraeteStandFuer(userId)).catch((err) => {
    console.error("Kennzeichnung des Geraetewerts nicht moeglich, der Text geht so weiter:", err);
    return text;
  });

/** Dasselbe fuer einen Text, der schon auf dem Bildschirm steht: nur der Satz, der noch fehlt. Wirft nie. */
export const geraeteNachsatz = (userId: string, text: string): Promise<string | null> =>
  kennzeichnungFehlt(text, () => geraeteStandFuer(userId)).catch(() => null);

/**
 * Kann eine Pruefung ihren Stand nicht lesen, sagt sie nichts: eine Stoerung der Datenbank darf ihm
 * nicht die ganze Antwort kosten, und eine automatische Nachricht waere ein zweites Mal bezahlt.
 */
const still = (was: string, pruefung: Promise<Falschaussage[] | null>, ungeprueft: () => void = () => {}): Promise<Falschaussage[] | null> =>
  pruefung.catch((err) => {
    console.error(`Aussagen-Pruefung (${was}) nicht moeglich, der Text geht ungeprueft weiter:`, err);
    ungeprueft();
    return null;
  });

/**
 * `werkzeuge`: was in diesem Zug lief. null in einer Nachricht von sich aus, dort laesst sich nichts speichern.
 * `bild`: er hat ein Bild mitgeschickt, darauf kann der Wert seiner Uhr stehen.
 * `gerechnet`: was die Werkzeuge einer Nachricht von sich aus geantwortet haben, fuer die Minuten der Woche. Wirft nie.
 */
export async function pruefeAussagen(
  userId: string,
  text: string,
  athletenText: string,
  werkzeuge: readonly WerkzeugErgebnis[] | null = null,
  { bild = false, gerechnet = [] }: { bild?: boolean; gerechnet?: readonly string[] } = {},
): Promise<Falschaussage[] | null> {
  const zahlen: AussagenZahlen = {};
  const angelegt = werkzeuge?.some((w) => ZIEL_WERKZEUGE.has(w.name)) ?? false;
  const [zitate, einheiten, zusagen, plan, geraet, tests, ziele, gewicht, urheber, form, umfang] = await Promise.all([
    still("Zitate", pruefeZitate(text, athletenText, () => zitatStandFuer(userId))),
    still("Einheiten", pruefeEinheitAussagen(text, athletenText, () => einheitenStandFuer(userId))),
    still("Zusagen", pruefeZusagen(text, athletenText, werkzeuge, () => zusageStandFuer(userId)), () => (zahlen.zusageUngeprueft = 1)),
    still("Plan und Uhr", pruefePlanAussagen(text, werkzeuge, () => planStandFuer(userId)), () => (zahlen.planUngeprueft = 1)),
    still("Erholung", pruefeGeraeteUrteile(text, athletenText, bild, () => geraeteStandFuer(userId))),
    still(
      "Test",
      pruefeTestErwaehnung(text, athletenText, async () => {
        const p = await getAthleteProfile(userId);
        return testSperreAusRegel(p.trainingSkeleton?.festeRegeln, todayIsoIn(zeitzoneOderZurich(p.timezone)));
      }),
    ),
    still("Ziel", pruefeZielurteile(text, athletenText, { automatisch: werkzeuge == null, angelegt }, () => ladeZiellage(userId))),
    still("Gewicht", pruefeGewichtAussagen(text, athletenText, () => gewichtStandFuer(userId, athletenText))),
    still("Urheber", pruefeUrheberAussagen(text, athletenText, () => urheberStandFuer(userId))),
    still("Form", pruefeFormUrteil(text, async () => ohneFormUrteil(await getAthleteProfile(userId), todayIsoZurich()))),
    still("Wochenminuten", pruefeWochenMinuten(text, athletenText, werkzeuge?.map((w) => w.text) ?? gerechnet, werkzeuge != null, () => umfangStandFuer(userId))),
  ]);
  const gelesen = [zitate, einheiten, zusagen, plan, geraet, tests, ziele, gewicht, urheber, form, umfang].flatMap((x) => x ?? []);
  const alle = [...gelesen, ...(pruefeTon(text) ?? []), ...(pruefeOhneSoll(text) ?? [])];
  for (const art of ["zusage", "plan"] as const) {
    const n = alle.filter((x) => x.art === art).length;
    if (n > 0) zahlen[art] = n;
  }
  if (Object.keys(zahlen).length > 0) await zaehleAussagen(zahlen);
  return alle.length > 0 ? alle : null;
}
