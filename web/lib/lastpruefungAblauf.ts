// Die Lastpruefung am gespeicherten Plan, einmal am Tag und ohne Modell (R-128, 25.12.2026).
//
// Zwei Fragen, in dieser Reihenfolge:
//   1. Traegt eine Woche in einer Sportart mit Stossbelastung mehr, als sie darf (lib/lastJeSportart.ts)?
//      Der Neuaufbau haelt die Grenze selbst; hier geht es um das, was seither dazukam: ein langer
//      ungeplanter Lauf, eine Aenderung im Chat.
//   2. Schlaegt die Ueberlastungs-Pruefung an (lib/overload.ts)? Dann nimmt sie EINMAL fuer sieben Tage
//      Last heraus: Umfang, dann Dichte, zuletzt Intensitaet (lib/lastKuerzung.ts).
//
// Bis dahin baute eine anschlagende Pruefung den ganzen Plan neu, mit Modell und jeden Tag wieder,
// solange die Werte auffaellig waren. Neu gebaut wird nur noch, wenn sie die dritte Woche in Folge
// anschlaegt: eine volle Entlastungswoche ist Planung (planRefreshNeed).
//
// Geaendert werden nur Tage ab morgen, die genau geplant sind. Was danach kommt, plant die
// Wochenplanung am Sonntagabend, und ihr Netz kuerzt nach derselben Rechnung (lib/wochenvertragNetz.ts).
// Am Sonntag selbst bleibt der Plan deshalb, wie er ist.
//
// Jede Aenderung steht im Protokoll und erreicht den Athleten als EINE Nachricht (lib/planMeldung.ts):
// der Grund mit der Zahl aus der App, was sich aendert, was bleibt.

import type { LastMassnahme } from "@/db/schema";
import { fragtVorKuerzen } from "./festeRegelnPruefung";
import { grenzeInWorten, kuerzeAufGrenze, minutenDerSportart, sportLastVerstoesse } from "./lastJeSportart";
import { eineWenigerIn, kuerzeUmfang, spaeterVersuche, type KuerzRahmen, type KuerzZeile } from "./lastKuerzung";
import { umfangVorgegeben } from "./makroplan";
import { laufendeMassnahme, letzterMassnahmeTag, nurGefragt } from "./massnahmeHorizont";
import { nachtTraegt } from "./nachtLage";
import type { OverloadVerdict } from "./overload";
import { aktiveTerminTage } from "./partnerTermine";
import type { PlanOperation } from "./planAenderung";
import { genauBisAm } from "./planFenster";
import { umfangKontextAus } from "./planSanity";
import { mitPlanProtokoll } from "./planProtokoll";
import { tauscheImPlan } from "./planTauschAblauf";
import { claimNotification, confirmNotification, getPlannedWorkoutsByDate, releaseNotification, setPlannedWorkout, updateAthleteProfile, type AthleteProfile } from "./repo";
import { STARTWERTE } from "./startwerte";
import { shiftIsoDate, weekdayShortZurich, wochenMontag, zonenTeile } from "./time";
import { imAufbau } from "./wochenumfang";
import { ladeBilanzen } from "./wochenvertragNetz";

const L = STARTWERTE.lastpruefung;
export const LASTPRUEFUNG_KIND = "lastpruefung";

type Zeile = Awaited<ReturnType<typeof getPlannedWorkoutsByDate>>[number];
type PlanZeileMitId = KuerzZeile & { id: string; startTime: string | null };

const kurz = (iso: string) => `${weekdayShortZurich(iso)} ${iso.slice(8, 10)}.${iso.slice(5, 7)}.`;

const alsKuerzZeile = (w: Zeile): PlanZeileMitId => ({
  id: w.id,
  date: w.date,
  title: w.title,
  detail: w.detail ?? "",
  sessionTyp: w.sessionTyp,
  durationMin: w.durationMin,
  arbeitMin: w.arbeitMin,
  slot: w.slot,
  startTime: w.startTime,
  pinned: w.pinned,
  outcome: w.outcome,
  herkunft: w.herkunft,
});

/** Der Plan ab heute und was daran feststeht. */
async function ladeStand(userId: string, heute: string) {
  const { g, rows, pruef, termine } = await ladeBilanzen(userId, heute);
  const terminTage = new Set(aktiveTerminTage(termine));
  const umfang = umfangKontextAus(pruef.kontext);
  const skelett = g.profile.trainingSkeleton;
  const vorgegeben = (z: { date: string }) => umfangVorgegeben(skelett?.makroplan, z.date);
  const bestaetigt = (z: { date: string }) => umfang?.bestaetigt?.(wochenMontag(z.date)) != null;
  return {
    genauBis: genauBisAm(heute, g.profile.planLastRegeneratedAt),
    umfang,
    zeilen: rows.filter((w) => w.date >= heute && w.herkunft !== "standard").map(alsKuerzZeile),
    // Heute bleibt: die Einheit ist vielleicht schon begonnen. Und was sein Trainer oder er selbst an
    // Umfang vorgibt oder nach der Rueckfrage bestaetigt, geht der Last vor (Stufe 2 vor 4): dort fragt der Coach.
    istFest: (z: KuerzZeile) => z.date <= heute || z.pinned === true || terminTage.has(z.date) || vorgegeben(z) || bestaetigt(z),
    vorgegeben,
    bestaetigt,
    /** «Kuerz nichts, ohne mich zu fragen» (feste Regel "rueckfrage"). */
    fragtZuerst: fragtVorKuerzen(skelett?.festeRegeln, heute),
  };
}
type Stand = Awaited<ReturnType<typeof ladeStand>>;

const alsSet = (z: KuerzZeile): PlanOperation => ({
  action: "set",
  date: z.date,
  slot: z.slot ?? "ganztags",
  title: z.title,
  detail: z.detail,
  sessionTyp: z.sessionTyp ?? undefined,
  durationMin: z.durationMin ?? undefined,
  arbeitMin: z.arbeitMin ?? undefined,
  vereinbart: false,
});

/** Was diese Operationen neu braechen, dynamisch geladen wie im Netz (die Datei rechnet mit ladeBilanzen von dort). */
async function bricht(userId: string, ops: readonly PlanOperation[], heute: string) {
  return (await import("./planAenderungNetz")).neuGebrochen(userId, ops, heute);
}

/** Schreibt die geaenderten Zeilen, wenn sie noch so dastehen. Der Uhr-Eintrag geht vorher weg, die Schritte entstehen beim naechsten Senden neu. */
async function schreibe(userId: string, paare: readonly { alt: PlanZeileMitId; neu: PlanZeileMitId }[], grund: string, note: string): Promise<PlanZeileMitId[]> {
  const { bestEffortRemoveFromWatch } = await import("./planEditTool");
  const geschrieben: PlanZeileMitId[] = [];
  await mitPlanProtokoll(userId, { quelle: "lastpruefung", grund, melden: true }, async () => {
    for (const { alt, neu } of paare) {
      const jetzt = (await getPlannedWorkoutsByDate(userId, alt.date)).find((w) => w.id === alt.id && !w.pinned && w.title === alt.title && w.durationMin === alt.durationMin);
      if (!jetzt) continue;
      await bestEffortRemoveFromWatch(userId, jetzt);
      await setPlannedWorkout(userId, alt.date, {
        day: weekdayShortZurich(alt.date),
        title: neu.title,
        detail: neu.detail,
        slot: jetzt.slot ?? "ganztags",
        watchPlan: jetzt.watchPlan ? { sport: jetzt.watchPlan.sport, steps: [] } : null,
        sessionTyp: jetzt.sessionTyp,
        durationMin: neu.durationMin ?? null,
        arbeitMin: neu.arbeitMin ?? null,
        vereinbart: false,
        note,
      });
      geschrieben.push(neu);
    }
  });
  return geschrieben;
}

const paareAus = (vorher: readonly PlanZeileMitId[], nachher: readonly PlanZeileMitId[]) =>
  vorher.flatMap((alt, i) => (nachher[i] !== alt ? [{ alt, neu: nachher[i] }] : []));

/** Frage 1: die Grenze je Sportart, nur in den genau geplanten Tagen. */
async function haltGrenze(userId: string, heute: string, s: Stand): Promise<string[]> {
  const last = s.umfang?.jeSportart;
  if (!last) return [];
  // Solange er krank ist, haelt die Sperre den Plan; mit seiner Freigabe entsteht er neu, in den Stufen
  // des Aufbaus (lib/krankheitAblauf.ts). Bis dahin waere die Grenze jeden Tag eine andere.
  const krank = (s.umfang?.rueckkehr ?? []).filter((r) => r.ab > heute);
  const bleibt = (z: KuerzZeile) => s.istFest(z) || z.date > s.genauBis || imAufbau(wochenMontag(z.date), krank).length > 0;
  const paare = paareAus(s.zeilen, kuerzeAufGrenze(s.zeilen, last, heute, bleibt).zeilen);
  if (paare.length === 0) return [];
  // Der Befund steht im Kontext des Coachs: er nennt die Zahl und fragt.
  if (s.fragtZuerst) return ["Grenze je Sportart ausgesetzt — er will gefragt werden, bevor etwas kuerzer wird."];
  const [konflikt] = (await bricht(userId, paare.map((p) => alsSet(p.neu)), heute)).filter((b) => b.stufe <= 2);
  if (konflikt) return [`Grenze je Sportart ausgesetzt — das braeche eine Vorgabe: ${konflikt.text}`];
  const fertig: PlanZeileMitId[] = [];
  // Je Woche und Sportart ihr eigener Satz: die Zahl darin ist die dieser Woche.
  for (const v of sportLastVerstoesse(s.zeilen.map((z) => (bleibt(z) ? { ...z, fest: true } : z)), last, heute)) {
    const seine = paare.filter((p) => wochenMontag(p.alt.date) === v.montag && minutenDerSportart(p.alt, v.sport, last.hauptsport) > 0);
    if (v.hart && seine.length > 0) fertig.push(...(await schreibe(userId, seine, grenzeInWorten(v, heute), "Angepasst: Last je Sportart")));
  }
  return fertig.map((z) => `${z.date}: "${z.title}" auf ${z.durationMin} Min gekuerzt — Grenze je Sportart.`);
}

/**
 * Frage 2. `merke` haelt die Massnahme am Profil fest, mit dem, was am Plan geschah: gleich nach dem
 * ersten Eingriff, damit ein Abbruch danach nicht morgen dieselbe Last noch einmal herausnimmt.
 */
async function nimmLastHeraus(userId: string, heute: string, s: Stand, grund: string, merke: (was: string, geaendert: boolean) => Promise<void>): Promise<string[]> {
  const letzter = letzterMassnahmeTag(heute);
  const rahmen: KuerzRahmen<PlanZeileMitId> = {
    von: shiftIsoDate(heute, 1),
    bis: letzter < s.genauBis ? letzter : s.genauBis,
    gemachtProTag: s.umfang?.vergangenProTag ?? new Map(),
    istFest: s.istFest,
    ausgenommenAm: s.umfang?.ausgenommenAm,
  };
  const danach = letzter > s.genauBis && !s.fragtZuerst ? "; die Tage danach plant die Wochenplanung mit weniger lockerem Umfang" : "";
  const nichts = async (warum: string) => {
    await merke(`nichts geaendert, ${warum}${danach}`, false);
    return [`Lastpruefung: nichts geaendert, ${warum}.`];
  };
  /** Seine Vorgabe geht vor der Last (Stufe 2 vor 4): keine stille Kuerzung, der Coach nennt die Zahl und fragt. */
  const fragen = async (warum: string) => {
    await merke(`nichts geaendert, denn ${warum}. Nenn ihm die Zahl und frag ihn einmal, ob er trotzdem kuerzen will${danach}`, false);
    return [`Lastpruefung ausgesetzt, der Coach fragt: ${warum}.`];
  };
  if (rahmen.von > rahmen.bis) return nichts("weil die naechsten Tage erst noch geplant werden");

  // 1. UMFANG
  const u = kuerzeUmfang(s.zeilen, rahmen);
  if (u.lage === "leer") return nichts("weil in den naechsten Tagen keine Einheit steht, die sich aendern liesse");
  if (u.lage === "schonWeniger") return nichts(`weil bis ${kurz(rahmen.bis)} schon deutlich weniger geplant ist als in den gleichen Tagen davor`);
  if (s.fragtZuerst) return fragen("er will gefragt werden, bevor etwas gekuerzt oder gestrichen wird");
  const teile: string[] = [];
  const hinweise: string[] = [];
  const halteFest = () => merke(`${teile.join("; ")}; alles andere bleibt${danach}`, true);
  const paare = paareAus(s.zeilen, u.zeilen);
  if (paare.length > 0) {
    const [konflikt] = (await bricht(userId, paare.map((p) => alsSet(p.neu)), heute)).filter((b) => b.stufe <= 2);
    if (konflikt) return fragen(`weniger Umfang braeche eine Vorgabe (${konflikt.text})`);
    // Jede Kuerzung sagt, was erhalten bleibt (Auftrag 22.12.2026, Abschnitt 9). Reicht der Umfang nicht, aendert sich gleich auch die harte Einheit.
    const bleibt = u.lage === "reicht" ? " Die harten Einheiten bleiben." : " Keine Einheit fällt weg.";
    const fertig = await schreibe(userId, paare, `${grund} Darum nehme ich bis ${kurz(rahmen.bis)} rund ${u.minuten} Minuten lockeren Umfang heraus.${bleibt}`, "Angepasst: weniger Umfang");
    if (fertig.length > 0) {
      teile.push(`kuerzer sind ${fertig.map((z) => `${kurz(z.date)} "${z.title}" (${z.durationMin} Min)`).join(", ")}`);
      hinweise.push(...fertig.map((z) => `${z.date}: "${z.title}" auf ${z.durationMin} Min gekuerzt — Lastpruefung.`));
      await halteFest();
    }
  }

  // 2. DICHTE und 3. INTENSITAET, nur wenn der Umfang nicht reicht
  if (u.lage === "zuWenig") {
    const spaeter = await legeSpaeter(userId, heute, u.zeilen, rahmen, grund);
    const weniger = spaeter ? null : eineWenigerIn(u.zeilen, rahmen);
    if (spaeter) {
      teile.push(`"${spaeter.titel}" liegt neu am ${kurz(spaeter.auf)} statt am ${kurz(spaeter.von)}`);
      hinweise.push(`${spaeter.von}: "${spaeter.titel}" auf ${spaeter.auf} verschoben — Lastpruefung.`);
    } else if (weniger && (await bricht(userId, [alsSet(weniger.neu)], heute)).length === 0) {
      const [neu] = await schreibe(userId, [{ alt: weniger.zeile, neu: weniger.neu }], `${grund} Darum hat die nächste harte Einheit eine Wiederholung weniger. Das Tempo bleibt.`, "Angepasst: eine Wiederholung weniger");
      if (neu) {
        teile.push(`${kurz(neu.date)} "${neu.title}" hat eine Wiederholung weniger`);
        hinweise.push(`${neu.date}: eine Wiederholung weniger ("${neu.title}") — Lastpruefung.`);
      }
    }
  }
  if (teile.length === 0) {
    const imRahmen = s.zeilen.filter((z) => z.date >= rahmen.von && z.date <= rahmen.bis);
    if (imRahmen.some(s.vorgegeben)) return fragen("der Umfang dieser Tage ist so vorgegeben (Makroplan)");
    if (imRahmen.some(s.bestaetigt)) return fragen("er hat den Umfang dieser Woche nach deiner Rueckfrage so bestaetigt");
    return nichts("weil alles, was sich kuerzen liesse, vereinbart oder schon kurz ist");
  }
  await halteFest();
  return hinweise;
}

/** Schritt 2: der erste Tausch, der auf dem ganzen Plan nichts bricht. */
async function legeSpaeter(userId: string, heute: string, zeilen: readonly PlanZeileMitId[], rahmen: KuerzRahmen<PlanZeileMitId>, grund: string): Promise<{ titel: string; von: string; auf: string } | null> {
  for (const { zeile, op } of spaeterVersuche(zeilen, rahmen)) {
    if ((await bricht(userId, [op], heute)).length > 0) continue;
    const [von, auf] = [op.date!, op.toDate!];
    const vorgang = { quelle: "lastpruefung" as const, grund: `${grund} Darum kommt die nächste harte Einheit später, dazwischen liegt mehr Erholung. Sie selbst bleibt gleich.`, melden: true };
    return (await tauscheImPlan(userId, { ...op, date: von, toDate: auf }, zeile, vorgang)) ? { titel: zeile.title, von, auf } : null;
  }
  return null;
}

/** Der Satz mit der Zahl aus dem Urteil: derselbe wie auf dem Dashboard. */
const grundSatz = (u: OverloadVerdict) => u.grund ?? "Deine Werte zeigen mehr Last, als du gerade wegsteckst.";

type Lauf = {
  heute: string;
  profil: Pick<AthleteProfile, "planPhaseLabel" | "lastMassnahme">;
  urteil: OverloadVerdict;
  /** Dasselbe Urteil fuer einen Tag davor, mit den Daten von heute. */
  urteilAm: (tag: string) => Promise<OverloadVerdict>;
  darf: () => Promise<boolean>;
  stunde?: number;
};

/** Eine Massnahme, die nur gefragt hat, geht mit ihrem Grund (nurGefragt). Bei jedem Durchgang, denn weg nimmt das nichts. */
async function raeumeHinfaellige(userId: string, p: Lauf): Promise<string | null> {
  try {
    const m = nurGefragt(p.profil.lastMassnahme, p.heute);
    if (!m || (m.am === p.heute ? p.urteil : await p.urteilAm(m.am)).level === "reduzieren") return null;
    await updateAthleteProfile(userId, { lastMassnahme: null });
    return `Lastpruefung: die Massnahme vom ${m.am} gilt nicht mehr, sie hat nichts geaendert und ihr Grund ist weg`;
  } catch (err) {
    console.error(`Lastpruefung ${userId}: Massnahme nicht nachgeprueft:`, err);
    return null;
  }
}

/**
 * Der Lauf dieses Tages, aus dem Planlauf (app/api/cron/plan-review). Gibt Zeilen fuers Log zurueck und
 * wirft nie: scheitert er, versucht es der naechste Durchgang wieder.
 *
 * `urteil.nacht`: ohne die Nacht wartet er bis zum Abend, denn geprueft wird einmal auf vollstaendigen
 * Daten. `darf`: Probezeit, Abo-Pause, Notbremse (lib/budget.ts), wie fuer jeden Eingriff von sich aus.
 */
export async function laufLastpruefung(userId: string, p: Lauf): Promise<string[]> {
  const hinfaellig = await raeumeHinfaellige(userId, p);
  if (!hinfaellig) return pruefeHeute(userId, p);
  return [hinfaellig, ...(await pruefeHeute(userId, { ...p, profil: { planPhaseLabel: p.profil.planPhaseLabel, lastMassnahme: null } }))];
}

async function pruefeHeute(userId: string, p: Lauf): Promise<string[]> {
  const stunde = p.stunde ?? zonenTeile(Date.now(), "Europe/Zurich").hour;
  if (!p.profil.planPhaseLabel || stunde < L.abStunde) return [];
  if (p.urteil.nacht != null && !nachtTraegt(p.urteil.nacht) && stunde < L.ohneNachtAbStunde) return [];
  try {
    if (!(await p.darf()) || !(await claimNotification(userId, LASTPRUEFUNG_KIND, p.heute))) return [];
  } catch (err) {
    console.error(`Lastpruefung ${userId}: nicht begonnen:`, err);
    return [];
  }
  try {
    const hinweise = await haltGrenze(userId, p.heute, await ladeStand(userId, p.heute));
    if (p.urteil.level === "reduzieren" && !p.urteil.nfor && !laufendeMassnahme(p.profil.lastMassnahme, p.heute)) {
      // Neu laden: die Grenze je Sportart kann eben schon gekuerzt haben, und das zaehlt mit.
      const grund = grundSatz(p.urteil);
      const merke = async (was: string, geaendert: boolean) => {
        const lastMassnahme: LastMassnahme = { am: p.heute, bis: letzterMassnahmeTag(p.heute), grund, was, geaendert };
        await updateAthleteProfile(userId, { lastMassnahme });
      };
      hinweise.push(...(await nimmLastHeraus(userId, p.heute, await ladeStand(userId, p.heute), grund, merke)));
    }
    await confirmNotification(userId, LASTPRUEFUNG_KIND, p.heute);
    return hinweise;
  } catch (err) {
    await releaseNotification(userId, LASTPRUEFUNG_KIND, p.heute).catch(() => {});
    console.error(`Lastpruefung ${userId} gescheitert:`, err);
    return ["Lastpruefung gescheitert — der naechste Lauf versucht es wieder"];
  }
}
