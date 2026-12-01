// Die zwei Mails rund um das Ende des freien Zugangs.
//
// ── WARUM ES SIE BRAUCHT ───────────────────────────────────────────────────
// Das Audit vom 08.09.2026 fand: es gibt im ganzen Projekt keine einzige Mail
// zur Probezeit. Der einzige Hinweis lebte auf dem Dashboard ab Tag 23. Ein
// Athlet, der den Coach ueber Telegram benutzt — der beworbene Normalfall —
// oeffnet das Dashboard womoeglich wochenlang nicht. Fuer ihn endete die
// Probezeit ohne jede Vorwarnung: er schreibt, und statt einer Antwort kommt
// der Sperrtext. Das ist der schlechteste Moment, um von einer Zahlung zu
// erfahren, und der schlechteste Ort.
//
// ── DIE ENTSCHEIDENDE VERDRAHTUNG ──────────────────────────────────────────
// Diese Mails laufen NICHT durch `darfProaktiv`. Dort steht die
// Probezeit-Sperre an erster Stelle — die Mail "deine Probezeit ist zu Ende"
// waere also genau von der Bedingung blockiert, die sie ausloest. Dieselbe
// Falle hatte der Gesundheitsalarm schon einmal (er konnte bei aktivem
// Morgengruss strukturell nie feuern). Ein Modellaufruf faellt hier ohnehin
// nicht an: die Texte stehen fest.
//
// ── DIESELBEN ZWEI ANLAESSE IM MESSENGER (seit 27.11.2026) ─────────────────
// Der Durchgang unten schickt zu jeder faelligen Mail auch eine Nachricht
// (lib/probezeitNachricht.ts): Telegram, sonst WhatsApp, immer im Chat, mit
// dem Knopf zum Abo. Die Regel, WANN, bleibt hier (faelligeProbezeitMail) —
// beide Wege lesen sie, jeder mit eigener Reservierung.
//
// ── WAS BEWUSST FEHLT ──────────────────────────────────────────────────────
// Eine DRITTE Mail zum Ende des Sync-Nachlaufs (14 Tage nach Schluss). Zwei
// Mails sind eine Information, drei sind eine Mahnung. Das Datum steht
// stattdessen in der zweiten Mail.
//
// Die Mail bei FEHLGESCHLAGENER ZAHLUNG eines laufenden Abos ist ein anderer
// Anlass mit anderem Ausloeser (Stripe-Webhook, past_due) und lebt seit dem
// 21.09.2026 in lib/verzugMail.ts — nicht hier mit hineingedrueckt.
import { getUserMailKontakt, claimNotification, confirmNotification, releaseNotification, leseProbezeitKandidaten } from "./repo";
import { aboLink, mailVersandKonfiguriert, sendeMail } from "./mail";
import { anrede, baueMail } from "./mailLayout";
import { PREISE } from "./abo";
import { SYNC_NACHLAUF_TAGE, probezeitAktiv, probezeitLage, type ProbezeitLage } from "./probezeit";
import { sendeProbezeitNachricht } from "./probezeitNachricht";
import { shiftIsoDate, zeitzoneOderZurich, zonenTeile } from "./time";
import { gemischt, taktGrenze, type TaktGrenze } from "./taktGrenze";

/**
 * Fruehestens und spaetestens — in der ORTSZEIT des Athleten.
 *
 * Eine Mail um 03:00 sieht nach Maschine aus und weckt Leute, deren Postfach
 * auf dem Nachttisch liegt. Dringend ist hier nichts: das Ende steht seit dem
 * Abschluss der Einrichtung fest, und der Lauf feuert alle paar Minuten — die
 * Mail geht am ersten Tick nach 08:00 raus.
 */
export const MAIL_FRUEHESTENS_STUNDE = 8;
export const MAIL_SPAETESTENS_STUNDE = 21;

/**
 * Wie viele Tage nach dem Ende die Schluss-Mail noch rausgeht.
 *
 * ZWEI Gruende, und der zweite ist der wichtigere:
 *  1. "Seit heute pausiert der Coach" ist drei Wochen spaeter keine Nachricht
 *     mehr, sondern eine Merkwuerdigkeit.
 *  2. SCHUTZ BEIM SCHARFSCHALTEN. Legt jemand COACH_PROBEZEIT_AKTIV um,
 *     werden alle Konten, deren Anker laengst vorbei ist, im selben Moment
 *     "abgelaufen". Ohne diese Grenze ginge an sie alle gleichzeitig eine Mail
 *     raus, die einen Zustand ankuendigt, in dem sie seit Wochen sind.
 */
export const ENDE_MAIL_MAX_TAGE = 3;

export type ProbezeitMailArt = "warnung" | "ende";

export type FaelligeProbezeitMail = {
  art: ProbezeitMailArt;
  /** Letzter Tag mit freiem Zugang (ISO). Zugleich der Dedup-Schluessel. */
  letzterTag: string;
  /** Nur bei "warnung": Tage NACH heute bis zum Ende. */
  verbleibend: number;
  /** War es die Probezeit oder eine Freischaltung durch den Betreiber? */
  quelle: "probezeit" | "freischaltung";
  /**
   * Nur bei "ende": wie lange die Probezeit dieses Kontos dauerte (14, fuer den
   * Bestand 30, mit Einladung mehr — lib/probezeit.ts). Bis zum 04.11.2026
   * stand im Titel fest PROBEZEIT_TAGE, auch bei einem Konto mit 60 Tagen.
   */
  tage?: number;
};

/** Kalendertage zwischen zwei ISO-Daten — reine Datums-Arithmetik. */
function tageZwischen(vonIso: string, bisIso: string): number {
  const utc = (s: string) => {
    const [y, m, d] = s.split("-").map(Number);
    return Date.UTC(y, m - 1, d);
  };
  return Math.round((utc(bisIso) - utc(vonIso)) / 86_400_000);
}

/**
 * Welche Mail ist faellig — falls ueberhaupt eine?
 *
 * Rein und ohne Datenbank, damit die Regel ohne Netz und ohne Konto pruefbar
 * ist. Der Anrufer bringt die Lage (aus probezeitFuer, also MIT Abo und
 * Freischaltung) und `freiBis` aus dem Profil mit.
 *
 * WARUM `freiBis` zusaetzlich: bei Status "abgelaufen" traegt die Lage als
 * `endetAm` immer das Ende der PROBEZEIT — auch bei einem Athleten, dessen
 * Zugang in Wahrheit ueber eine Freischaltung bis gestern lief. Ohne diesen
 * Wert waere seine Schluss-Mail an der 3-Tage-Grenze haengengeblieben, obwohl
 * sein Zugang genau heute geendet hat.
 */
export function faelligeProbezeitMail(p: {
  lage: ProbezeitLage;
  freiBis?: Date | string | null;
  /** Die Zeitzone des Athleten — dieselbe, mit der `probezeitLage` gerechnet hat. */
  timezone?: string | null;
  heute: string;
  stunde: number;
}): FaelligeProbezeitMail | null {
  if (p.stunde < MAIL_FRUEHESTENS_STUNDE || p.stunde > MAIL_SPAETESTENS_STUNDE) return null;

  const lage = p.lage;
  // Abo aktiv, pausiert oder Einrichtung offen: es gibt nichts anzukuendigen.
  // Das Ende einer Pause meldet die eigene Erinnerung (lib/aboPauseErinnerung.ts).
  if (lage.status === "abo" || lage.status === "pausiert" || lage.status === "keine-einrichtung") return null;

  if (lage.status === "laeuft") {
    return lage.hinweis
      ? { art: "warnung", letzterTag: lage.endetAm, verbleibend: lage.verbleibend, quelle: "probezeit" }
      : null;
  }

  if (lage.status === "freigeschaltet") {
    // Dauerhaft freigeschaltet (bis === null): es endet nie, also gibt es
    // nichts zu melden. Genau das schuetzt heute die drei Bestandskonten.
    if (!lage.bis || !lage.hinweis || lage.verbleibend == null) return null;
    return { art: "warnung", letzterTag: lage.bis, verbleibend: lage.verbleibend, quelle: "freischaltung" };
  }

  // "abgelaufen": der wirklich letzte freie Tag ist der spaetere von beiden.
  const freiIso = p.freiBis ? isoAus(p.freiBis, p.timezone) : null;
  const letzterTag = freiIso && freiIso > lage.endetAm ? freiIso : lage.endetAm;
  const seit = tageZwischen(letzterTag, p.heute);
  if (seit < 1 || seit > ENDE_MAIL_MAX_TAGE) return null;
  return {
    art: "ende",
    letzterTag,
    verbleibend: 0,
    quelle: freiIso && freiIso > lage.endetAm ? "freischaltung" : "probezeit",
    tage: lage.laenge,
  };
}

/**
 * Ein Zeitstempel als Kalendertag — in der ZEITZONE DES ATHLETEN.
 *
 * Muss dieselbe Umrechnung sein, die `probezeitLage` fuer `freiBis` benutzt
 * (zonenTeile). Mit `toISOString()` waeren es zwei Umrechnungen desselben
 * Feldes, die uebereinstimmen MUESSEN: `probezeit_frei_bis` ist ein
 * Zeitstempel mit Zone, und die Uhrzeit darin ist die, zu der der Betreiber
 * auf /admin geklickt hat. Klickt er zwischen 23 und 24 Uhr UTC, liegt der
 * Tag in Zuerich schon einen weiter — Vorwarnung und Schluss-Mail traegen
 * dann verschiedene Schluessel und nennen dem Athleten verschiedene Daten.
 * Am 08.09.2026 stimmten sie nur zufaellig ueberein (21:53 UTC).
 */
function isoAus(wert: Date | string, timezone?: string | null): string {
  if (typeof wert === "string") return wert.slice(0, 10);
  return zonenTeile(wert, timezone).iso;
}

/** "15.09.2026" — in Mails liest sich das besser als ein ISO-Datum. */
function datumText(iso: string): string {
  const [y, m, d] = iso.split("-");
  return `${d}.${m}.${y}`;
}

// ── DIE TEXTE ──────────────────────────────────────────────────────────────
//
// Erste Person, wie auf der Startseite ("schreib mir. Ich antworte selbst.").
//
// Der Satz, der in BEIDEN steht und der wichtigste ist: es wird nichts
// abgebucht. Es liegt keine Zahlungsmethode vor (die Probezeit laeuft ohne
// Karte), und wer das nicht weiss, rechnet mit einer Abbuchung und aergert
// sich vorsorglich.
//
// DIE PREISE KOMMEN AUS `PREISE` (lib/abo.ts), nicht aus dem Text. Bis zum
// 20.09.2026 standen "39 CHF" und "399 CHF" hier woertlich, waehrend die
// Wahrheit schon damals in abo.ts stand — ein Preiswechsel haette zwei Mails
// mit dem alten Preis hinterlassen, und eine falsche Preisangabe in einer
// Mail wiegt schwerer als auf einer Seite, die man jederzeit korrigieren kann.

/** Die zwei Preise aus PREISE, als ein Satz. Keine Zahl steht hier woertlich. */
function preisSatz(): string {
  return `**${PREISE.monat.chf} CHF pro Monat** oder **${PREISE.jahr.chf} CHF pro Jahr** — jederzeit kündbar zum Ende der Periode.`;
}

/**
 * Wie der Zugang heisst — in zwei Formen.
 *
 * Eine Freischaltung ist KEINE Probezeit, und sie so zu nennen waere schlicht
 * falsch (ein Test haelt das fest). Zwei Formen, weil Deutsch am Satzanfang
 * gross und mitten im Satz klein schreibt und `toLowerCase()` aus "Probezeit"
 * ein "probezeit" machen wuerde.
 */
function bezeichnung(quelle: "probezeit" | "freischaltung"): { gross: string; klein: string } {
  return quelle === "probezeit"
    ? { gross: "Deine Probezeit", klein: "deine Probezeit" }
    : { gross: "Dein freier Zugang", klein: "dein freier Zugang" };
}

export function probezeitWarnungMail(p: {
  name: string | null;
  letzterTag: string;
  verbleibend: number;
  quelle: "probezeit" | "freischaltung";
}): { betreff: string; text: string; html: string } {
  const was = bezeichnung(p.quelle);
  const datum = datumText(p.letzterTag);
  const eins = p.verbleibend === 1;
  return {
    betreff: `${was.gross} endet am ${datum}`,
    ...baueMail({
      titel: eins ? "Nur noch ein Tag" : `Noch ${p.verbleibend} Tage`,
      vorschau: `${was.gross} läuft bis zum ${datum}. Danach pausiert der Coach — abgebucht wird nichts.`,
      bloecke: [
        {
          art: "text",
          inhalt: `${anrede(p.name)} — ${was.klein} bei Sniixx läuft noch bis zum **${datum}**. Das ${eins ? "ist nur noch ein Tag" : `sind noch ${p.verbleibend} Tage`}.`,
        },
        { art: "text", inhalt: "Was danach passiert:" },
        {
          art: "punkte",
          punkte: [
            "**Der Coach pausiert.** Dein Plan, deine Trainings und alle Auswertungen bleiben lesbar.",
            `**Deine Geräte werden noch ${SYNC_NACHLAUF_TAGE} Tage weiter ausgelesen**, damit nichts fehlt, falls du später weitermachst.`,
          ],
        },
        { art: "kasten", inhalt: preisSatz() },
        { art: "knopf", text: "Weitermachen", href: aboLink() },
        {
          art: "klein",
          inhalt:
            "Wenn nicht, musst du nichts tun. Es liegt keine Zahlungsmethode bei uns, es wird nichts abgebucht.",
        },
        { art: "klein", inhalt: "— Fynn von Sniixx" },
      ],
      fussnote: `Du bekommst diese Mail einmalig, weil ${was.klein} zu Ende geht.`,
    }),
  };
}

export function probezeitEndeMail(p: {
  name: string | null;
  letzterTag: string;
  quelle: "probezeit" | "freischaltung";
  /**
   * Die ganze Probezeit dieses Kontos (Lage `laenge`) — steht im Titel.
   * Fehlt sie, steht dort keine Zahl statt einer falschen.
   */
  tage?: number | null;
}): { betreff: string; text: string; html: string } {
  const was = bezeichnung(p.quelle);
  const syncBis = shiftIsoDate(p.letzterTag, SYNC_NACHLAUF_TAGE);
  return {
    betreff: `${was.gross} ist zu Ende`,
    ...baueMail({
      titel:
        p.quelle === "probezeit"
          ? p.tage
            ? `Deine ${p.tage} Tage sind vorbei`
            : "Deine Probezeit ist vorbei"
          : "Dein freier Zugang ist abgelaufen",
      vorschau: `Seit dem ${datumText(p.letzterTag)} pausiert der Coach. Deine Daten bleiben.`,
      bloecke: [
        {
          art: "text",
          inhalt: `${anrede(p.name)} — seit dem **${datumText(p.letzterTag)}** pausiert der Coach.`,
        },
        {
          art: "punkte",
          punkte: [
            "**Was bleibt:** dein Plan, deine Trainings, deine Gesundheitsdaten und alle Auswertungen. Die kannst du weiter ansehen.",
            `**Was noch läuft:** deine Geräte werden bis zum ${datumText(syncBis)} weiter ausgelesen. Danach kommen keine neuen Werte mehr dazu.`,
          ],
        },
        {
          art: "text",
          inhalt:
            "Sobald ein Abo läuft, geht alles weiter, wo es aufgehört hat — mit deiner ganzen Historie.",
        },
        { art: "kasten", inhalt: preisSatz() },
        { art: "knopf", text: "Abo starten", href: aboLink() },
        {
          art: "klein",
          inhalt:
            "Wenn du nicht weitermachst, ist das auch in Ordnung. Es wird nichts abgebucht, und dein Konto bleibt, bis du es selbst löschst.",
        },
        { art: "klein", inhalt: "— Fynn von Sniixx" },
      ],
      fussnote: `Letzte Mail zu ${was.klein === "deine Probezeit" ? "deiner Probezeit" : "deinem freien Zugang"}. Danach meldet sich Sniixx nur noch, wenn du es selbst anstösst.`,
    }),
  };
}

export type ProbezeitMailStatus = "gesendet" | "nicht-faellig" | "schon-gesendet" | "kein-versand" | "fehler";

/**
 * Prueft und verschickt — die eine Stelle, die den proaktiven Lauf anfasst.
 *
 * Reihenfolge wie ueberall in diesem Projekt: erst pruefen, ob der Kanal
 * ueberhaupt kann (sonst verbrennt die Reservierung einen Anlass, der nie
 * wiederkommt), dann reservieren, dann senden, dann bestaetigen. Scheitert
 * der Versand, wird die Reservierung zurueckgegeben — der naechste Lauf
 * versucht es erneut, solange das Fenster offen ist.
 */
export async function pruefeProbezeitMail(p: {
  userId: string;
  lage: ProbezeitLage | null;
  freiBis?: Date | string | null;
  timezone?: string | null;
  heute: string;
  stunde: number;
  env?: NodeJS.ProcessEnv;
}): Promise<{ status: ProbezeitMailStatus; grund: string }> {
  // Ohne Schalter gibt es keine Probezeit — und dann darf auch niemand eine
  // Mail bekommen, die eine ankuendigt.
  if (!probezeitAktiv(p.env ?? process.env)) return { status: "nicht-faellig", grund: "Probezeit ist nicht scharf." };
  if (!p.lage) return { status: "nicht-faellig", grund: "Keine Probezeit-Lage." };

  const faellig = faelligeProbezeitMail({ lage: p.lage, freiBis: p.freiBis, timezone: p.timezone, heute: p.heute, stunde: p.stunde });
  if (!faellig) return { status: "nicht-faellig", grund: "" };

  if (!mailVersandKonfiguriert()) {
    return { status: "kein-versand", grund: "Mailversand ist nicht eingerichtet (RESEND_API_KEY fehlt)." };
  }

  const kind = faellig.art === "warnung" ? "probezeit-warnung" : "probezeit-ende";
  let kontakt: { email: string; name: string | null } | null = null;
  try {
    kontakt = await getUserMailKontakt(p.userId);
  } catch (err) {
    console.error("[Probezeit-Mail] Kontakt nicht lesbar:", err);
    return { status: "fehler", grund: "Adresse nicht lesbar." };
  }
  if (!kontakt?.email) return { status: "fehler", grund: "Keine E-Mail-Adresse am Konto." };

  // Der Schluessel ist das Ende-Datum: einmal je Zeitraum. Verlaengert der
  // Betreiber eine Freischaltung, entsteht ein neuer Schluessel — und damit
  // zu Recht eine neue Vorwarnung.
  if (!(await claimNotification(p.userId, kind, faellig.letzterTag))) {
    return { status: "schon-gesendet", grund: `${kind} für ${faellig.letzterTag} lief bereits.` };
  }

  // Den VOLLEN Namen durchreichen: den Vornamen schneidet anrede() in
  // lib/mailLayout.ts — die eine Stelle, an der die Anrede entsteht.
  const name = kontakt.name;
  const inhalt =
    faellig.art === "warnung"
      ? probezeitWarnungMail({ name, letzterTag: faellig.letzterTag, verbleibend: faellig.verbleibend, quelle: faellig.quelle })
      : probezeitEndeMail({ name, letzterTag: faellig.letzterTag, quelle: faellig.quelle, tage: faellig.tage });

  const versand = await sendeMail({
    an: kontakt.email,
    ...inhalt,
    // Derselbe Anlass meint wirklich dieselbe Mail: haengt die Bestaetigung
    // unten an einem DB-Aussetzer, darf Resend sie nicht ein zweites Mal
    // zustellen.
    idempotenzSchluessel: `${kind}:${p.userId}:${faellig.letzterTag}`,
  });
  if (!versand.ok) {
    await releaseNotification(p.userId, kind, faellig.letzterTag).catch(() => {});
    console.error(`[Probezeit-Mail] ${kind} an ${p.userId.slice(0, 8)} nicht zugestellt:`, versand.fehler);
    return { status: "fehler", grund: versand.fehler };
  }
  await confirmNotification(p.userId, kind, faellig.letzterTag);
  return { status: "gesendet", grund: `${kind} für ${faellig.letzterTag} verschickt.` };
}

/**
 * Der Durchgang: einmal pro Cron-Tick ueber ALLE Athleten.
 *
 * ── WARUM NICHT IM ATHLETEN-LAUF (lib/proactive.ts) ────────────────────────
 * Dessen Kandidatenliste verlangt eine GERAETEVERBINDUNG
 * (repo.getUserIdsForBackgroundWork). Ein Athlet, der nichts verbunden hat,
 * taucht dort nie auf — und genau er ist der, den man per Mail erreichen muss,
 * weil ihn sonst nichts erreicht. Ausserdem haengt dort alles an
 * `darfProaktiv`, und die Probezeit-Sperre steht darin an erster Stelle.
 *
 * ── EINE ABFRAGE, NICHT EINE JE ATHLET ────────────────────────────────────
 * `leseProbezeitKandidaten` bringt alles mit, was die Entscheidung braucht.
 * Der Rest ist reine Rechnung — kein Netz, keine weitere Abfrage, solange
 * nichts faellig ist. Bei niemandem faellig zu haben ist der Normalfall.
 *
 * Wirft nie: eine Mail-Diagnose darf den Hintergrund-Takt nicht aufhalten.
 *
 * `jetzt` nur fuer Tests (wie in lib/aboPauseErinnerung.ts): ein Test legt
 * seine Konten in ein spaeteres Jahr und laeuft dort. So sieht ein Durchgang,
 * den eine andere Testdatei gleichzeitig mit der echten Uhr startet, sie als
 * Tag 1 — und reserviert ihnen nichts weg.
 */
export async function pruefeProbezeitMails(
  env: NodeJS.ProcessEnv = process.env,
  jetzt: Date = new Date(),
  /**
   * Hoechstens TAKT_HOECHSTENS Meldungen und TAKT_FRIST_MS je Takt (lib/taktGrenze.ts,
   * Pruefer-Befund 01.12.2026): 14 bzw. 30 Tage nach dem Chlauslauf werden die
   * Meldungen fuer alle Neuen am selben Tag faellig, und die Runde laeuft vor dem
   * Zeitbudget des Athleten-Laufs. Wer nicht drankam, kommt in einem der naechsten
   * Takte dran — Reihenfolge zufaellig (gemischt), die Reservierungen halten den
   * Fortschritt. Eine Meldung, die so spaeter kommt, rechnet ihren Inhalt beim
   * Versand neu (lage, faelligeProbezeitMail mit Fenster 8–21 Uhr): sie stimmt dann
   * oder entfaellt, sie ist nie falsch.
   */
  takt: { grenze?: TaktGrenze; mische?: <T>(liste: readonly T[]) => T[] } = {},
): Promise<{
  geprueft: number;
  /** Verschickte Mails. */
  gesendet: number;
  /** Zugestellte Nachrichten im Messenger oder, ohne Messenger, im Chat (lib/probezeitNachricht.ts). */
  nachrichten: number;
  fehler: number;
  meldungen: string[];
}> {
  const summe = { geprueft: 0, gesendet: 0, nachrichten: 0, fehler: 0, meldungen: [] as string[] };
  if (!probezeitAktiv(env)) return summe;

  let kandidaten: Awaited<ReturnType<typeof leseProbezeitKandidaten>>;
  try {
    kandidaten = await leseProbezeitKandidaten();
  } catch (err) {
    console.error("[Probezeit-Mail] Kandidaten nicht lesbar:", err);
    return { ...summe, fehler: 1, meldungen: ["Kandidaten nicht lesbar"] };
  }

  const grenze = takt.grenze ?? taktGrenze();
  for (const k of (takt.mische ?? gemischt)(kandidaten)) {
    if (grenze.voll()) break;
    summe.geprueft++;
    const zone = zeitzoneOderZurich(k.timezone);
    const { iso: heute, hour } = zonenTeile(jetzt, zone);
    const lage = probezeitLage({
      setupCompletedAt: k.setupCompletedAt,
      registriertAm: k.registriertAm,
      timezone: k.timezone,
      freiBis: k.freiBis,
      freiDauerhaft: k.freiDauerhaft,
      bonusTage: k.bonusTage,
      abo: k.abo,
      heute,
      jetzt,
    });
    // Erst die reine Regel — sie kostet nichts. Nur wenn wirklich etwas
    // faellig ist, folgt die Reservierung und der Versand.
    const faellig = faelligeProbezeitMail({ lage, freiBis: k.freiBis, timezone: k.timezone, heute, stunde: hour });
    if (!faellig) continue;

    let gearbeitet = false;
    try {
      const r = await pruefeProbezeitMail({ userId: k.userId, lage, freiBis: k.freiBis, timezone: k.timezone, heute, stunde: hour, env });
      if (r.status !== "schon-gesendet" && r.status !== "nicht-faellig") gearbeitet = true;
      if (r.status === "gesendet") summe.gesendet++;
      else if (r.status === "fehler" || r.status === "kein-versand") summe.fehler++;
      // Kurz-ID statt Adresse: diese Zeile landet im Vercel-Log (Befund 31.10.2026).
      if (r.status !== "nicht-faellig") summe.meldungen.push(`${k.userId.slice(0, 8)}: ${r.status}${r.grund ? ` — ${r.grund}` : ""}`);
    } catch (err) {
      summe.fehler++;
      console.error(`[Probezeit-Mail] Lauf für ${k.userId.slice(0, 8)} fehlgeschlagen:`, err);
    }

    // Derselbe Anlass im Messenger (lib/probezeitNachricht.ts, 27.11.2026):
    // eigene Reservierung, also unabhaengig davon, ob die Mail eben durchging
    // oder ob es ueberhaupt einen Mailversand gibt. Wirft nie.
    const n = await sendeProbezeitNachricht(k.userId, faellig);
    if (n.status !== "schon-gesendet") gearbeitet = true;
    // Nur was wirklich hinausging (oder scheiterte), belegt einen Platz — eine
    // schon erledigte Meldung kostet nur die Frist.
    if (gearbeitet) grenze.gezaehlt();
    if (n.status === "gesendet" || n.status === "nur-chat") summe.nachrichten++;
    else if (n.status === "fehler") summe.fehler++;
    if (n.status !== "schon-gesendet") {
      summe.meldungen.push(`${k.userId.slice(0, 8)}: Nachricht ${n.status}${n.kanal ? ` (${n.kanal})` : ""}${n.grund ? ` — ${n.grund}` : ""}`);
    }
  }
  if (summe.gesendet > 0 || summe.nachrichten > 0 || summe.fehler > 0) {
    console.log(`[Probezeit-Mail] ${summe.gesendet} Mails, ${summe.nachrichten} Nachrichten, ${summe.fehler} Fehler: ${summe.meldungen.join(" | ")}`);
  }
  return summe;
}
