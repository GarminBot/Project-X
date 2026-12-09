// Der Hintergrund-Durchgang des Wochen-Ernaehrungsplans — aufgerufen vom
// Cron (app/api/cron/activity-check), einmal je Tick.
//
// ── ZWEI DINGE, EINE ABFRAGE ────────────────────────────────────────────────
//
// 1. Wer heute seinen Plan bekommt: Versandtag = heute, ab 8 Uhr Ortszeit,
//    noch kein Plan fuer heute. Der Plan selbst entsteht NICHT hier, sondern in
//    einer eigenen Invocation (app/api/internal/essplan, 300 s): ein
//    Modellaufruf mit sieben Tagen Ausgabe gehoert nicht in die 60 Sekunden
//    dieses Crons, die fuer den Sync aller Athleten reichen muessen.
// 2. Wer das einmalige Angebot bekommt: nie gefragt, vor dem Start
//    eingerichtet, ab dem 24.09.2026. Das ist ein fester Text ohne Modell und
//    geht deshalb direkt von hier raus.
//
// Wie bei den Probezeit-Mails laeuft das AUSSERHALB des Athleten-Laufs: dessen
// Kandidaten brauchen eine Geraeteverbindung, und ein Essplan braucht keine.

import { after } from "next/server";
import { mitSpur, spurAbschluss } from "./llm/kontext";
import { publicAppUrl } from "./appUrl";
import { internerAuthHeader, internesGeheimnis } from "./internalAuth";
import { darfProaktiv } from "./budget";
import { claimNotification, confirmNotification, getAthleteProfile, releaseNotification } from "./repo";
import { zonenTeile } from "./time";
import { angebotFaellig, essplanFaellig, hatVorlieben, istVersandtag } from "./essplan";
import { ladeEssplanFuerStart, leseEssplanKandidaten, merkeEssplanSpur, type EssplanKandidat } from "./essplanRepo";
import { ESSPLAN_LABEL, erstelleEssplan, type EssplanQuelle } from "./essplanErstellen";
import { ANGEBOT_KIND, sendeEssplanAngebot, versendeEssplan } from "./essplanVersand";
import { ESSPLAN_FRAGE_KIND, ESSPLAN_FRAGE_SCHLUESSEL, essplanFrageFaellig, essplanFrageMail, essplanFrageText } from "./essplanFrage";
import type { MeldungErgebnis } from "./athletenMeldung";

/** Reservierung eines automatischen Versuchs — je Starttag und Versuch genau ein Lauf. */
const ERSTELLEN_KIND = "essplan-erstellen";

export type EssplanAuftrag = {
  start: string;
  quelle: EssplanQuelle;
  /** Nur beim automatischen Lauf: der wievielte Versuch fuer diesen Starttag. */
  versuch?: number;
  anweisung?: string | null;
};

/**
 * Stoesst die Erstellung in einer EIGENEN Invocation an und wartet nicht.
 *
 * Die Route antwortet sofort und arbeitet in after() weiter — der Aufrufer
 * (Cron, Chat-Werkzeug) verliert hoechstens die Zeit eines kurzen Requests.
 * Ohne internes Geheimnis gibt es keinen Weg dorthin; dann sagt der
 * Rueckgabewert das, statt still nichts zu tun.
 */
export async function stosseEssplanAn(userId: string, auftrag: EssplanAuftrag): Promise<{ ok: boolean; grund?: string }> {
  if (!internesGeheimnis()) return { ok: false, grund: "INTERNAL_SECRET fehlt — keine Hintergrund-Erstellung möglich." };
  try {
    const r = await fetch(`${publicAppUrl()}/api/internal/essplan`, {
      method: "POST",
      headers: { "content-type": "application/json", ...internerAuthHeader() },
      body: JSON.stringify({ userId, ...auftrag }),
      signal: AbortSignal.timeout(8_000),
    });
    return r.ok ? { ok: true } : { ok: false, grund: `Hintergrund-Route antwortete ${r.status}.` };
  } catch (err) {
    return { ok: false, grund: err instanceof Error ? err.message : String(err) };
  }
}

/**
 * Ein Athlet, ein Plan: reservieren (nur automatisch), erstellen, schicken.
 *
 * Aufgerufen von der internen Route in after(). Wirft nie.
 */
export async function essplanLauf(userId: string, auftrag: EssplanAuftrag): Promise<{ status: string; grund?: string }> {
  const schluessel = `${auftrag.start}:v${auftrag.versuch ?? 1}`;
  const automatisch = auftrag.quelle === "automatisch";
  if (automatisch && !(await claimNotification(userId, ERSTELLEN_KIND, schluessel).catch(() => false))) {
    return { status: "laeuft-schon" };
  }
  // Fuer Seite und Coach-Kontext: es laeuft. Ein Plan braucht 1-3 Minuten;
  // ohne diese Zeile stuende dort "noch kein Plan", waehrend er entsteht.
  await merkeEssplanSpur(userId, { status: "laeuft", at: new Date().toISOString(), start: auftrag.start, grund: "", ...(automatisch ? { versuche: auftrag.versuch ?? 1 } : {}) }).catch(() => {});
  try {
    const r = await erstelleEssplan(userId, auftrag);
    if (!r.ok) {
      if (automatisch) {
        // Bezahlt ist bezahlt: der Versuch zaehlt (die Spur fuehrt ihn), ein
        // zweiter bekommt einen eigenen Schluessel. Unbezahlt darf der
        // naechste Tick denselben Versuch nochmals nehmen.
        if (r.bezahlt) await confirmNotification(userId, ERSTELLEN_KIND, schluessel);
        else await releaseNotification(userId, ERSTELLEN_KIND, schluessel).catch(() => {});
      }
      return { status: "fehler", grund: r.grund };
    }
    if (automatisch) await confirmNotification(userId, ERSTELLEN_KIND, schluessel);
    // Auch von der Seite angestossen geht die Nachricht raus: der Plan braucht
    // 1-3 Minuten, und wer die Seite in der Zeit verlaesst, soll erfahren, dass
    // er steht.
    const profil = await getAthleteProfile(userId);
    const m = await versendeEssplan(userId, {
      plan: r.plan,
      heute: auftrag.start,
      ohneAngaben: !hatVorlieben(profil.ernaehrungVorlieben),
      versandtag: profil.essplanVersandtag,
    });
    return { status: m.status === "fehler" ? "erstellt, Versand fehlgeschlagen" : "erstellt", grund: m.grund || undefined };
  } catch (err) {
    if (automatisch) await releaseNotification(userId, ERSTELLEN_KIND, schluessel).catch(() => {});
    const grund = err instanceof Error ? err.message : String(err);
    console.error(`Essplan-Lauf fuer ${userId} fehlgeschlagen:`, err);
    return { status: "fehler", grund };
  }
}

/**
 * Fuer die interne Route: antwortet sofort, arbeitet dahinter weiter.
 *
 * Die Spur wird IN after() geoeffnet, nicht drumherum: ein Kontext um den
 * after()-Aufruf waere geschlossen, bevor die Arbeit ueberhaupt beginnt, und
 * die Modellaufrufe liefen ohne Frist und ohne Kennung.
 */
export function essplanImHintergrund(userId: string, auftrag: EssplanAuftrag, budgetMs: number): void {
  after(() =>
    mitSpur({ quelle: "intern", userId, budgetMs }, async () => {
      try {
        const r = await essplanLauf(userId, auftrag);
        console.log(`Essplan ${userId} (${auftrag.quelle}, ab ${auftrag.start}): ${r.status}${r.grund ? ` — ${r.grund}` : ""}`);
      } finally {
        spurAbschluss();
      }
    }),
  );
}

export type EssplanRundeErgebnis = { angebote: number; angestossen: number; fehler: string[]; verschoben?: number; fragen?: number };

/**
 * Stellt die einmalige Frage vor dem naechsten Plan (lib/essplanFrage.ts) ueber
 * lib/athletenMeldung.ts. Wirft nie (meldeAthleten faengt alles ab).
 */
export async function stelleEssplanFrage(userId: string, start: string): Promise<MeldungErgebnis> {
  // Dynamisch wie im Versand: athletenMeldung zieht telegram und chatbot nach (Importkreis).
  const [{ meldeAthleten }, profil] = await Promise.all([import("./athletenMeldung"), getAthleteProfile(userId)]);
  return meldeAthleten(userId, {
    kind: ESSPLAN_FRAGE_KIND,
    dedupKey: ESSPLAN_FRAGE_SCHLUESSEL,
    text: essplanFrageText({ start, vorlieben: profil.ernaehrungVorlieben }),
    mail: (name) => essplanFrageMail(name, { start, vorlieben: profil.ernaehrungVorlieben, appUrl: publicAppUrl() }),
  });
}

/**
 * Hoechstens so viele Anstoesse (Plan oder Angebot) je Takt (Chlauslauf-Audit,
 * 01.12.2026). Die Runde laeuft im activity-check VOR dessen Zeitbudget und
 * der Reihe nach, jeder Anstoss bis zu 8 s: bei hundert Faelligen am
 * Versandtag frass sie den ganzen Takt (maxDuration 60), und die Athleten
 * darunter kamen nicht dran. Wer nicht drankam, steht im naechsten Takt vorne
 * (`essplanReihenfolge`).
 */
export const ESSPLAN_ANSTOESSE_JE_TAKT = 10;

/**
 * Rein: wer zuerst drankommt — wer heute noch keinen Versuch hatte, dann der
 * aelteste Versuch. Ein Konto, das gerade gescheitert ist, steht hinten.
 *
 * Gleichstand (etwa alle ohne Versuch) rotiert je Takt (`taktMs`, 10-Minuten-
 * Schritte): ein Konto, bei dem darfProaktiv absagt, bekommt keinen Versuch
 * gestempelt und stuende sonst in jedem Takt vorn. Mit vielen davon liefe die
 * Frist ab, bevor die Konten dahinter drankommen — sie verhungerten.
 */
export function essplanReihenfolge<K extends { spur: { at?: string | null } | null }>(kandidaten: K[], taktMs?: number): K[] {
  const zeit = (k: K) => {
    const t = k.spur?.at ? Date.parse(k.spur.at) : Number.NaN;
    return Number.isFinite(t) ? t : -Infinity;
  };
  const n = kandidaten.length;
  const versatz = taktMs == null || n === 0 ? 0 : Math.floor(taktMs / 600_000) % n;
  const rotiert = [...kandidaten.slice(versatz), ...kandidaten.slice(0, versatz)];
  return rotiert
    .map((k, i) => ({ k, i }))
    .sort((a, b) => zeit(a.k) - zeit(b.k) || a.i - b.i)
    .map((x) => x.k);
}

/**
 * Der Durchgang je Cron-Tick. Wirft nie.
 *
 * `jetzt`, `anstossen` und `kandidaten` nur fuer Tests — so laesst sich der
 * Montagmorgen pruefen, ohne auf ihn zu warten, ohne echte Route, und ohne
 * dass ein Testlauf den Entwicklungskonten der lokalen Datenbank ein Angebot
 * schickt.
 */
export async function pruefeEssplaene(
  opts: {
    jetzt?: Date;
    anstossen?: (userId: string, auftrag: EssplanAuftrag) => Promise<{ ok: boolean; grund?: string }>;
    /** Die Frage vor dem naechsten Plan stellen (Vorgabe stelleEssplanFrage). */
    fragen?: (userId: string, start: string) => Promise<{ status: string; grund: string }>;
    kandidaten?: EssplanKandidat[];
    /** Hoechstens so viele Anstoesse in diesem Takt (Vorgabe ESSPLAN_ANSTOESSE_JE_TAKT). */
    hoechstens?: number;
    /** Danach kein neuer Anstoss mehr (Date.now()-Zeit) — der Rest kommt im naechsten Takt. */
    bisMs?: number;
    uhr?: () => number;
  } = {},
): Promise<EssplanRundeErgebnis> {
  const jetzt = opts.jetzt ?? new Date();
  const anstossen = opts.anstossen ?? stosseEssplanAn;
  const fragen = opts.fragen ?? stelleEssplanFrage;
  const hoechstens = opts.hoechstens ?? ESSPLAN_ANSTOESSE_JE_TAKT;
  const uhr = opts.uhr ?? Date.now;
  const ergebnis: EssplanRundeErgebnis = { angebote: 0, angestossen: 0, fehler: [], verschoben: 0, fragen: 0 };
  let anstoesse = 0;
  // Ist noch Platz (Deckel) und Zeit (Frist)? Gefragt VOR jeder Abfrage eines
  // Kontos: ist beides aus, endet die Runde, statt fuer jedes uebrige Konto noch
  // ladeEssplanFuerStart und darfProaktiv zu fragen (bei hundert Faelligen
  // 10–15 s, Pruefer-Befund 01.12.2026). Eine Absage von darfProaktiv belegt
  // keinen Platz — sie zaehlt erst, wenn wirklich angestossen wird.
  const voll = () => anstoesse >= hoechstens || (opts.bisMs != null && uhr() >= opts.bisMs);

  let kandidaten: EssplanKandidat[];
  try {
    kandidaten = opts.kandidaten ?? (await leseEssplanKandidaten());
  } catch (err) {
    ergebnis.fehler.push(`Kandidaten nicht lesbar: ${err instanceof Error ? err.message : String(err)}`);
    return ergebnis;
  }

  const reihe = essplanReihenfolge(kandidaten, jetzt.getTime());
  for (let i = 0; i < reihe.length; i++) {
    if (voll()) {
      // Nicht angesehen: im naechsten Takt wieder dabei.
      ergebnis.verschoben = (ergebnis.verschoben ?? 0) + (reihe.length - i);
      break;
    }
    const k = reihe[i];
    try {
      const { iso: heute, hour: stunde } = zonenTeile(jetzt, k.timezone);

      if (k.versandtag == null) {
        const a = angebotFaellig({ ...k, heute, stunde });
        if (!a.faellig) continue;
        // Wer den Coach gerade nicht erreichen kann (Probezeit, Notbremse),
        // dem ein Angebot zu machen, auf das niemand antworten kann, waere
        // schlechter als keins.
        if (!(await darfProaktiv(k.userId, ANGEBOT_KIND)).erlaubt) continue;
        anstoesse += 1;
        const r = await sendeEssplanAngebot(k.userId);
        if (r.status === "fehler") {
          ergebnis.fehler.push(`${k.userId}: Angebot — ${r.grund}`);
          continue;
        }
        await merkeEssplanSpur(k.userId, { angebotAm: heute });
        if (r.status !== "schon-gesendet") ergebnis.angebote++;
        continue;
      }

      if (!istVersandtag(k.versandtag)) continue;

      // Die einmalige Frage vor dem naechsten Plan (lib/essplanFrage.ts): am
      // Vortag des Versandtags, also nie im selben Takt wie der Plan. Reine
      // Rechnung zuerst — gestellt ist sie nur einmal je Konto.
      const frage = essplanFrageFaellig({
        versandtag: k.versandtag,
        coachIntroCompleted: k.coachIntroCompleted,
        setupCompletedAt: k.setupCompletedAt,
        heute,
        stunde,
        spur: k.spur,
      });
      if (frage.faellig) {
        // Wie beim Angebot: wer den Coach gerade nicht erreichen kann, bekommt
        // keine Frage, auf die niemand antworten kann. Die Frage bleibt offen
        // und kommt vor dem naechsten Plan.
        if (!(await darfProaktiv(k.userId, ESSPLAN_FRAGE_KIND)).erlaubt) continue;
        anstoesse += 1;
        const r = await fragen(k.userId, frage.start);
        if (r.status === "fehler") {
          ergebnis.fehler.push(`${k.userId}: Frage — ${r.grund}`);
          continue;
        }
        await merkeEssplanSpur(k.userId, { frageAm: heute, frageStart: frage.start });
        if (r.status !== "schon-gesendet") ergebnis.fragen = (ergebnis.fragen ?? 0) + 1;
        continue;
      }

      // Erst die reine Rechnung, dann die Datenbank: an sechs von sieben Tagen
      // und vor 8 Uhr endet es hier ohne Abfrage.
      const basis = { versandtag: k.versandtag, coachIntroCompleted: k.coachIntroCompleted, heute, stunde, jetztMs: jetzt.getTime(), spur: k.spur };
      if (!essplanFaellig({ ...basis, planVorhanden: false }).faellig) continue;
      const vorhanden = await ladeEssplanFuerStart(k.userId, heute);
      const f = essplanFaellig({ ...basis, planVorhanden: vorhanden != null });
      if (!f.faellig) continue;
      // Wie beim Angebot oben: ohne Probezeit (oder bei einer Notbremse) gar
      // nicht erst anstossen. Sonst lehnt erst die Erstellung ab — mit
      // "fehler" in der Spur und einem neuen Versuch bei jedem Tick (27.10.2026).
      if (!(await darfProaktiv(k.userId, ESSPLAN_LABEL)).erlaubt) continue;
      anstoesse += 1;
      const r = await anstossen(k.userId, { start: heute, quelle: "automatisch", versuch: f.versuch });
      if (r.ok) ergebnis.angestossen++;
      else ergebnis.fehler.push(`${k.userId}: Plan — ${r.grund}`);
    } catch (err) {
      ergebnis.fehler.push(`${k.userId}: ${err instanceof Error ? err.message : String(err)}`);
    }
  }
  return ergebnis;
}
