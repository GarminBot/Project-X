// Abruf fuer ALLE Kalender-Anbieter. Ein Ablauf, mehrere Quellen.
//
// Haengt in lib/sync.ts SYNCERS ein — damit erben die Kalender ohne
// Zusatzcode die 4-Minuten-Drossel, alle Ausloeser (Dashboard, /coach,
// Telegram-Nachricht, GitHub-Actions-Tick, Vercel-Tagesjobs) und den
// Trennen-Ablauf. Ein eigener Cron waere auf Vercel Hobby ohnehin auf 1x/Tag
// beschraenkt; eine haeufigere Expression bricht belegt das gesamte Deployment.
//
// KEINE WEBHOOKS, bewusst: Googles Kanaele und Microsofts Subscriptions laufen
// ab und muessen erneuert werden. Google schreibt selbst, es gebe "no automatic
// way to renew a notification channel". Der einzige garantierte Takt hier waere
// ein Tagesjob — eine ausgefallene Erneuerung waere unsichtbar, und der
// Kalender veraltete still. Dieses Projekt hat sich an genau dieser
// Fehlerklasse schon dreimal verbrannt.

import { decrypt, encrypt } from "../vault";
import { fehlerText } from "../fehlerText";
import {
  getConnection,
  getReadableCalendars,
  markCalendarError,
  merkeSyncSpur,
  replaceCalendarEvents,
  upsertConnection,
  type CalendarProvider,
  getAthleteProfile,
  uebernehmeKalenderWettkaempfe,
  updateAthleteProfile,
  type KalenderZeile,
} from "../repo";
import { deferPlanRegeneration } from "../plan";
import { shiftIsoDate, todayIsoIn, zeitzoneOderZurich } from "../time";
import { erkenneWettkaempfe, WETTKAMPF_FENSTER_TAGE, type WettkampfKandidat } from "../engines/wettkampf";
import { fetchGoogleEvents, refreshGoogleToken } from "./google";
import { fetchIcsFeed, parseIcsEvents } from "./icsFeed";
import { fetchMicrosoftEvents, microsoftEigeneAdresse, refreshMicrosoftToken } from "./microsoft";
import { caldavTermine } from "./caldav";
import { normalisiereTermin, type RohTermin } from "./normalize";
import { stosseOffeneStreckensuchenAn } from "../streckenSucheAblauf";

/**
 * Wie weit nach vorn geschaut wird.
 *
 * 21 statt 7 Tage, weil lib/plan.ts 14 Tage Plan erzeugt und einer der
 * Kontext-Aufrufer ist. Mit einer Woche Kalendersicht wuerde die Haelfte des
 * Plans blind entstehen — und zwar die Haelfte, in der Reisen am ehesten schon
 * eingetragen sind (Reisen stehen Wochen vorher im Kalender, Meetings Tage).
 *
 * NICHT rueckwaerts: die Vergangenheit deckt der Soll-Ist-Vergleich ueber die
 * Aktivitaeten ab. Gespeicherter privater Kalenderverlauf waere Haftung ohne
 * Gegenwert.
 */
export const KALENDER_FENSTER_TAGE = 21;

/** Pro Kalender hoechstens alle 15 Minuten — der Sync-Takt selbst ist enger. */
const KALENDER_DROSSEL_MIN = 15;
/** Deckel je Lauf: das 50-Sekunden-Budget des Cron gehoert allen Nutzern. */
const MAX_KALENDER_PRO_LAUF = 3;

function faellig(k: KalenderZeile): boolean {
  if (!k.lastSyncedAt) return true;
  return Date.now() - k.lastSyncedAt.getTime() > KALENDER_DROSSEL_MIN * 60_000;
}

/** Gueltiges Zugriffstoken, bei Bedarf erneuert. Einmal pro Verbindung. */
async function googleToken(userId: string): Promise<string> {
  const conn = await getConnection(userId, "google_calendar");
  if (!conn?.accessTokenEnc) throw new Error("Google-Kalender ist nicht verbunden.");
  const nochGueltig = conn.expiresAt && conn.expiresAt.getTime() - Date.now() > 120_000;
  if (nochGueltig) return decrypt(conn.accessTokenEnc);
  if (!conn.refreshTokenEnc) {
    throw new Error("Google-Zugang abgelaufen und kein Erneuerungs-Token vorhanden — bitte neu verbinden.");
  }
  const neu = await refreshGoogleToken(decrypt(conn.refreshTokenEnc));
  await upsertConnection(userId, "google_calendar", {
    accessTokenEnc: encrypt(neu.access_token),
    // Google schickt bei der Erneuerung normalerweise KEIN neues
    // Refresh-Token — das alte behalten statt es zu ueberschreiben.
    ...(neu.refresh_token ? { refreshTokenEnc: encrypt(neu.refresh_token) } : {}),
    expiresAt: new Date(Date.now() + neu.expires_in * 1000),
  });
  return neu.access_token;
}

/** Microsoft-Token, bei Bedarf erneuert. Einmal pro Verbindung. */
async function microsoftToken(userId: string): Promise<string> {
  const conn = await getConnection(userId, "microsoft_calendar");
  if (!conn?.accessTokenEnc) throw new Error("Outlook ist nicht verbunden.");
  if (conn.expiresAt && conn.expiresAt.getTime() - Date.now() > 120_000) return decrypt(conn.accessTokenEnc);
  if (!conn.refreshTokenEnc) throw new Error("Outlook-Zugang abgelaufen — bitte neu verbinden.");
  const neu = await refreshMicrosoftToken(decrypt(conn.refreshTokenEnc));
  await upsertConnection(userId, "microsoft_calendar", {
    accessTokenEnc: encrypt(neu.access_token),
    // Microsoft rotiert Refresh-Tokens: kommt ein neues, ersetzt es das alte.
    ...(neu.refresh_token ? { refreshTokenEnc: encrypt(neu.refresh_token) } : {}),
    expiresAt: new Date(Date.now() + neu.expires_in * 1000),
  });
  return neu.access_token;
}

/** CalDAV-Zugangsdaten aus dem Vault. Dort liegt kein Token, sondern das Konto. */
export async function caldavZugang(
  userId: string,
  provider: "apple_calendar" | "caldav",
): Promise<{ serverUrl: string; benutzer: string; passwort: string }> {
  const conn = await getConnection(userId, provider);
  if (!conn?.accessTokenEnc) throw new Error("Kein Kalender-Zugang hinterlegt — bitte neu verbinden.");
  try {
    return JSON.parse(decrypt(conn.accessTokenEnc));
  } catch {
    throw new Error("Die hinterlegten Zugangsdaten sind unlesbar — bitte neu verbinden.");
  }
}

/**
 * Rohe Termine eines Kalenders holen.
 *
 * EXPORTIERT fuer das Live-Werkzeug (Phase 10). Es fragt ueber den
 * gespeicherten 21-Tage-Rahmen hinaus — und muss dabei denselben Weg nehmen
 * wie der Sync, sonst gaebe es einen zweiten Kalender-Leser mit eigenen
 * Eigenheiten je Anbieter.
 */
export async function holeRohTermine(
  userId: string,
  kalender: KalenderZeile,
  vonIso: string,
  bisIso: string,
  tokenCache: { google?: string; microsoft?: string; msAdresse?: string | null },
  zeitzone: string,
): Promise<RohTermin[]> {
  switch (kalender.provider as CalendarProvider) {
    case "google_calendar": {
      tokenCache.google ??= await googleToken(userId);
      return fetchGoogleEvents(tokenCache.google, kalender.externalId, vonIso, bisIso);
    }
    case "ics_feed": {
      const ics = await fetchIcsFeed(kalender.externalId);
      return parseIcsEvents(ics, vonIso, bisIso);
    }
    case "microsoft_calendar": {
      tokenCache.microsoft ??= await microsoftToken(userId);
      tokenCache.msAdresse ??= await microsoftEigeneAdresse(tokenCache.microsoft);
      return fetchMicrosoftEvents(tokenCache.microsoft, kalender.externalId, vonIso, bisIso, zeitzone, tokenCache.msAdresse);
    }
    case "apple_calendar":
    case "caldav": {
      const z = await caldavZugang(userId, kalender.provider as "apple_calendar" | "caldav");
      return caldavTermine(z, kalender.externalId, vonIso, bisIso);
    }
  }
}

export async function syncCalendarForUser(userId: string, provider: CalendarProvider): Promise<number> {
  const profil = await getAthleteProfile(userId);
  const zeitzone = zeitzoneOderZurich(profil.timezone);
  const heute = todayIsoIn(zeitzone);
  const bis = shiftIsoDate(heute, KALENDER_FENSTER_TAGE);

  // NUR freigegebene Kalender werden ueberhaupt abgerufen. Ein gesperrter
  // Kalender darf nicht einmal in unserer Datenbank landen — sonst laegen
  // Daten dort, deren Speicherung der Athlet ausdruecklich verweigert hat.
  const alle = await getReadableCalendars(userId);
  const meine = alle.filter((k) => k.provider === provider);
  if (meine.length === 0) {
    await merkeSyncSpur(userId, provider, [
      { name: "Kalender", ergebnis: "keiner freigegeben — nichts abgerufen" },
    ]);
    return 0;
  }

  const dran = meine.filter(faellig).slice(0, MAX_KALENDER_PRO_LAUF);
  if (dran.length === 0) {
    await merkeSyncSpur(userId, provider, [
      { name: "Kalender", ergebnis: `aktuell (${meine.length} freigegeben, nächster Abruf in Kürze)` },
    ]);
    return 0;
  }

  const tokenCache: { google?: string; microsoft?: string; msAdresse?: string | null } = {};
  const spur: { name: string; ergebnis: string; fehler?: boolean }[] = [];
  // Wieviel dieser Lauf gespeichert hat — Grundlage fuer meta.letzteLieferung.
  // Bewusst die Zahl der TERMINE, nicht der Kalender: ein Abruf, der drei
  // Kalender erreicht und null Termine schreibt, ist genau der Zustand, den
  // der Ausfall vom 13.-25.08. hatte.
  let gespeichert = 0;
  const kandidaten: WettkampfKandidat[] = [];
  const wettkampfSpur: string[] = [];
  let planNeu = false;

  // Parallel: Google und Graph haben grosszuegige Kontingente. Die sequenzielle
  // Abarbeitung im Rest des Projekts existiert wegen Garmins Anti-Bot-Systemen
  // — diesen Grund gibt es hier nicht.
  await Promise.all(
    dran.map(async (k) => {
      try {
        // WETTKAMPF-SUCHE: nur wenn Titel freigegeben sind, wird weiter voraus
        // geschaut. Ohne Titel ist ein Wettkampf ohnehin nicht erkennbar, und
        // ein laengeres Fenster waere dann reine Datensammlung ohne Nutzen.
        //
        // EIN Abruf, nicht zwei: der lange Zeitraum enthaelt den kurzen. Vom
        // Ergebnis wird nur das 21-Tage-Fenster gespeichert; aus dem Rest
        // bleibt ausschliesslich der Wettkampf-Treffer uebrig.
        const suchBis = k.includeTitles ? shiftIsoDate(heute, WETTKAMPF_FENSTER_TAGE) : bis;
        const roh = await holeRohTermine(userId, k, heute, suchBis, tokenCache, zeitzone);
        const alle = roh
          .map((r) => normalisiereTermin(r, zeitzone, { titelErlaubt: k.includeTitles }))
          .filter((t): t is NonNullable<typeof t> => t != null);
        const termine = alle.filter((t) => t.startDate <= bis);
        await replaceCalendarEvents(userId, k.id, heute, bis, termine.map((t) => ({ ...t, ownedByUs: false })));
        gespeichert += termine.length;

        // WETTKAMPFKALENDER: hier wird nichts erkannt, hier wird uebernommen.
        // Der Athlet hat diesen Kalender ausdruecklich als Wettkampfquelle
        // eingestuft — jeder Termin darin IST ein Wettkampf, und die A/B/C-
        // Vorgabe haengt am Kalender. Damit bleibt keine Rueckfrage offen und
        // die Termine fliessen direkt in die Planung, genau wie gefordert.
        if (k.raceSource) {
          const r = await uebernehmeKalenderWettkaempfe(
            userId,
            k.id,
            // Sportart vom Kalender, sonst die Hauptsportart. Hart profil.sport
            // zu schreiben war der Grund, warum ein Fussball-Vereinsabo 14
            // Matches als "laufsport" anlegte.
            { priority: k.racePriority, sport: k.raceSport ?? profil.sport },
            alle
              .filter((t) => t.title)
              .map((t) => ({
                externalId: t.externalId,
                name: t.title!,
                date: t.startDate,
                // Ein eintaegiger Wettkampf hat kein Enddatum (Schema-Regel);
                // ein mehrtaegiges Turnier schon.
                endDate: t.endDate > t.startDate ? t.endDate : null,
              })),
            { von: heute, bis: suchBis },
          );
          // Neue Wettkaempfe bekommen ihre Strecke gesucht (Entscheid b,
          // AUFTRAG-STRECKE-UND-HOEHENMETER.md) — welche es brauchen (A/B,
          // Strecken-Sportart), entscheidet streckensucheAngebracht. Ein
          // Fussball-Vereinsabo loest damit nichts aus.
          if (r.neu > 0) {
            await stosseOffeneStreckensuchenAn(userId).catch((err) =>
              console.warn(`Streckensuche nach Kalender-Abgleich fuer ${userId} nicht angestossen:`, err),
            );
          }
          if (r.neu + r.aktualisiert + r.entfernt + r.uebernommen + r.abgekoppelt > 0) {
            const teile = [`${r.neu} neu`, `${r.aktualisiert} aktualisiert`, `${r.entfernt} entfernt`];
            if (r.uebernommen > 0) teile.push(`${r.uebernommen} vorhandene übernommen`);
            if (r.abgekoppelt > 0) teile.push(`${r.abgekoppelt} abgekoppelt (Strecke hinterlegt)`);
            wettkampfSpur.push(`${k.name}: ${teile.join(", ")} (Prio ${k.racePriority})`);
            // ── NUR WAS DEN PLAN BETRIFFT ────────────────────────────────
            //
            // Hier stand die SUMME aller fuenf Zaehler. Drei davon aendern am
            // Plan nichts: `uebernommen` stempelt nur die Herkunft auf eine
            // Bestandszeile, `abgekoppelt` nimmt sie wieder weg, und
            // `aktualisiert` zaehlt auch eine reine Namenskorrektur mit.
            //
            // Das wiegt hier schwerer als anderswo, weil dieser Abruf mehrmals
            // taeglich laeuft — und lib/repo.ts sagt an genau dieser Stelle
            // selbst: "eine reine Namenskorrektur im Feed darf dagegen keine
            // Neuplanung ausloesen ... ein Neuaufbau kostet 0.12 $." Fuer den
            // Zeitstempel wurde das befolgt, fuer den Neuaufbau nicht.
            if (r.planWirksam > 0) planNeu = true;
          }
          // Sichtbar machen, dass Regel 3 ausgesetzt hat — sonst sieht ein
          // leerer Feed aus wie "nichts zu tun", obwohl er gerade daran
          // gehindert wurde, den ganzen Wettkampfkalender zu loeschen.
          if (r.loeschenAusgesetzt) {
            wettkampfSpur.push(`${k.name}: keine Termine im Abruf — bestehende Wettkämpfe bleiben unangetastet`);
          }
        } else if (k.includeTitles) {
          kandidaten.push(
            ...erkenneWettkaempfe(
              alle.map((t) => ({ title: t.title, startDate: t.startDate, endDate: t.endDate, allDay: t.allDay })),
            ),
          );
        }
        spur.push({
          name: k.name,
          ergebnis: `${termine.length} Termine${k.includeTitles ? ` (Wettkampf-Suche bis ${suchBis})` : ""}`,
        });
      } catch (err) {
        // fehlerText statt err.message: bei einem Datenbankfehler ist message
        // reiner SQL-Rumpf von Drizzle, und die Spur behaelt nur die ersten
        // 200 Zeichen. Genau daran ist hier zwoelf Tage lang unbemerkt ein
        // Kalender ausgefallen — die Spur war da, sie zeigte nur das SQL.
        const text = fehlerText(err);
        // In die ZEILE des Kalenders, nicht nur ins Log: ein widerrufener
        // Zugang sieht sonst aus wie "der Kalender ist eben leer".
        await markCalendarError(k.id, text);
        spur.push({ name: k.name, ergebnis: text, fehler: true });
      }
    }),
  );

  // Vorschlagsliste ersetzen, nicht ergaenzen: ein aus dem Kalender
  // geloeschter Wettkampf soll auch hier verschwinden. Nur schreiben, wenn
  // ueberhaupt ein Kalender mit Titel-Freigabe dabei war — sonst wuerde ein
  // Sync ohne Titel die Funde eines anderen Kalenders loeschen.
  // Die VORSCHLAGS-Liste (Stichwort-Erkennung) betrifft nur Kalender, die
  // NICHT als Wettkampfquelle eingestuft sind — deren Termine sind laengst
  // echte Wettkaempfe und haetten als Vorschlag nichts mehr zu suchen.
  if (dran.some((k) => k.includeTitles && !k.raceSource)) {
    await updateAthleteProfile(userId, { raceCandidates: kandidaten.length > 0 ? kandidaten : null });
  }

  if (wettkampfSpur.length > 0) spur.push({ name: "Wettkämpfe", ergebnis: wettkampfSpur.join(" · ") });
  // Ein neuer oder verschobener Wettkampf aendert Taper und Aufbau (10.2) —
  // der Plan muss das mitbekommen. EIN Anstoss nach der Schleife, nicht pro
  // Termin: der erste Abruf eines Vereinsabos bringt leicht zwanzig Spiele
  // auf einmal.
  if (planNeu) await deferPlanRegeneration(userId, "Wettkampfkalender aktualisiert");

  await merkeSyncSpur(userId, provider, spur, gespeichert);
  // Ein einzelner kaputter Kalender darf die anderen nicht mitreissen — aber
  // sichtbar bleiben muss er. Deshalb Spur schreiben UND werfen.
  const kaputt = spur.filter((s) => s.fehler);
  if (kaputt.length > 0 && kaputt.length === spur.length) {
    throw new Error(kaputt.map((s) => `${s.name}: ${s.ergebnis}`).join(" · "));
  }
  return gespeichert;
}
