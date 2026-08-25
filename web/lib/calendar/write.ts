// Trainings in den Kalender schreiben.
//
// Der Athlet waehlt auf /verbindungen GENAU EINEN Schreibkalender. Danach
// spiegelt jede Plan-Aenderung die naechsten Tage dorthin — automatisch, ohne
// dass er etwas anstoessen muss.
//
// IDEMPOTENZ ist hier die ganze Schwierigkeit. Ein Sync, der beim zweiten Lauf
// Duplikate erzeugt, ist schlimmer als keiner: der Athlet haette nach einer
// Woche vierzehn "Longrun"-Eintraege am selben Tag. Deshalb traegt jeder
// Termin eine aus userId und Datum ABGELEITETE Kennung — derselbe Tag ergibt
// immer dieselbe Kennung, und ein zweiter Schreibvorgang ueberschreibt statt
// anzulegen. Kein Zaehler, kein Zufall, keine gespeicherte Zuordnung, die
// auseinanderlaufen koennte.
//
// GESCHRIEBEN WIRD NUR, WAS DER ATHLET SELBST GEPLANT HAT — und bewusst OHNE
// Trainingsdetails im Titel, falls der Zielkalender ein geteilter
// Firmenkalender ist. "Training: Longrun 90 Min" reicht; Puls- und Watt-Ziele
// stehen in der App, nicht im Kalender der Kollegen.

import { createHash } from "node:crypto";
import { slotLabel, slotReihenfolge } from "@/db/schema";
import { caldavLoeschen, caldavSchreiben, caldavTermine } from "./caldav";
import { caldavZugang } from "./sync";
import { getPlannedWorkouts, getWriteTargetCalendar } from "../repo";
import { shiftIsoDate, todayIsoIn, zeitzoneOderZurich } from "../time";
import { getAthleteProfile } from "../repo";

/** Wie weit im Voraus gespiegelt wird. Deckt den genauen Teil des Plans ab. */
const SCHREIB_FENSTER_TAGE = 14;

/**
 * Stabile Kennung fuer den Termin einer geplanten Einheit.
 *
 * Aus userId, Datum und Tagesabschnitt abgeleitet — nicht gespeichert. Dadurch
 * ist sie nach einem Neustart, einem Datenbank-Restore oder einem Codewechsel
 * dieselbe, und der Abgleich funktioniert auch dann noch, wenn eine
 * Zwischentabelle fehlt.
 *
 * DER SLOT GEHT NUR BEI am/pm IN DEN HASH EIN. Das ist keine Kosmetik: für
 * "ganztags" — den Normalfall und den einzigen Fall, den es vor Abschnitt 8.4
 * gab — muss exakt dieselbe Kennung herauskommen wie bisher. Sonst bekaeme
 * jeder Athlet mit gespiegeltem Kalender beim naechsten Lauf einen ZWEITEN
 * Termin pro Tag, waehrend der alte unter der alten Kennung liegen bliebe und
 * nie wieder gefunden (und damit nie wieder geloescht) werden koennte.
 */
export function terminKennung(userId: string, datum: string, slot?: string | null): string {
  const zusatz = slot === "am" || slot === "pm" ? `:${slot}` : "";
  const h = createHash("sha256").update(`aicoach:${userId}:${datum}${zusatz}`).digest("hex").slice(0, 24);
  return `aicoach-${h}`;
}

/**
 * Alle Kennungen, die an einem Tag belegt sein KOENNTEN.
 *
 * Gebraucht beim Aufraeumen: wird aus einem AM/PM-Paar wieder eine einzelne
 * Einheit (oder ein Ruhetag), muessen die Termine der nicht mehr belegten
 * Abschnitte aktiv verschwinden. Ohne diese Liste bliebe die Abendeinheit als
 * Leiche im Kalender stehen — genau der Fehler, den der Athlet bei der Uhr
 * schon einmal gemeldet hat.
 */
function alleKennungen(userId: string, datum: string): string[] {
  return [null, "am", "pm"].map((s) => terminKennung(userId, datum, s));
}

export type SchreibErgebnis = { geschrieben: number; geloescht: number; fehler: string | null };

/**
 * Plan in den gewaehlten Kalender spiegeln.
 *
 * Wirft nie — ein Kalender-Problem darf weder die Planung noch eine
 * Chat-Antwort kippen. Das Ergebnis wandert in die Sync-Spur.
 */
export async function schreibePlanInKalender(userId: string): Promise<SchreibErgebnis> {
  const ziel = await getWriteTargetCalendar(userId);
  if (!ziel) return { geschrieben: 0, geloescht: 0, fehler: null };

  // Schreiben koennen derzeit nur die CalDAV-Anbieter. Bei Google und
  // Microsoft ist der Lese-Scope bewusst der kleinstmoegliche; ein
  // Schreibrecht dort zu verlangen wuerde den Zustimmungsbildschirm fuer ALLE
  // Athleten aufblaehen, auch fuer die, die gar nicht schreiben lassen wollen.
  if (ziel.provider !== "apple_calendar" && ziel.provider !== "caldav") {
    return {
      geschrieben: 0,
      geloescht: 0,
      fehler: `In ${ziel.name} kann noch nicht geschrieben werden — derzeit geht das über Apple/iCloud und CalDAV.`,
    };
  }

  try {
    const profil = await getAthleteProfile(userId);
    const zeitzone = zeitzoneOderZurich(profil.timezone);
    const heute = todayIsoIn(zeitzone);
    const bis = shiftIsoDate(heute, SCHREIB_FENSTER_TAGE);
    const z = await caldavZugang(userId, ziel.provider);
    // getPlannedWorkouts liefert den ganzen hinterlegten Plan; hier wird auf
    // das Schreibfenster gefiltert.
    const alle = await getPlannedWorkouts(userId);
    const geplant = alle.filter((g) => g.date >= heute && g.date <= bis);

    let geschrieben = 0;
    let geloescht = 0;
    // Sequenziell: ein CalDAV-Server ist kein Google-Rechenzentrum, und 14
    // parallele PUTs auf iCloud sind ein unnoetiges Risiko.
    for (let i = 0; i <= SCHREIB_FENSTER_TAGE; i++) {
      const tag = shiftIsoDate(heute, i);
      // ALLE Einheiten des Tages, nicht die erste (Abschnitt 8.4). Ein
      // AM/PM-Paar sind zwei eigenstaendige Termine mit eigener Kennung —
      // vorher waere die zweite lautlos verschwunden.
      const einheiten = geplant
        .filter((g) => g.date === tag && !/ruhetag|frei/i.test(g.title))
        .sort((a, b) => slotReihenfolge(a.slot) - slotReihenfolge(b.slot));

      // Zuerst aufraeumen: jeder Abschnitt, der HEUTE nicht belegt ist, wird
      // geloescht — auch wenn er es gestern noch war. Das deckt beide
      // Richtungen ab: aus zwei Einheiten wird eine, und aus einer wird ein
      // Ruhetag.
      const belegt = new Set(einheiten.map((e) => terminKennung(userId, tag, e.slot)));
      for (const uid of alleKennungen(userId, tag)) {
        if (belegt.has(uid)) continue;
        await caldavLoeschen(z, ziel.externalId, uid);
        geloescht++;
      }

      for (const einheit of einheiten) {
        await caldavSchreiben(z, ziel.externalId, {
          uid: terminKennung(userId, tag, einheit.slot),
          // Ganztaegig statt zu einer erfundenen Uhrzeit: WANN der Athlet
          // trainiert, weiss die App nicht — eine geratene Zeit wuerde seinen
          // Kalender blockieren und waere schlimmer als keine Angabe. Auch bei
          // AM/PM bleibt es dabei: "morgens" ist keine Uhrzeit, und zwei
          // ganztaegige Termine nebeneinander sind ehrlicher als zwei erfundene
          // Zeitfenster.
          startDate: tag,
          startTime: null,
          // Ganztags-Ende ist EXKLUSIV (RFC 5545) — deshalb der Folgetag.
          endDate: shiftIsoDate(tag, 1),
          endTime: null,
          titel: `Training${slotLabel(einheit.slot) ? ` (${slotLabel(einheit.slot)})` : ""}: ${einheit.title}`,
          beschreibung: einheit.detail ?? undefined,
        });
        geschrieben++;
      }
    }
    return { geschrieben, geloescht, fehler: null };
  } catch (err) {
    return { geschrieben: 0, geloescht: 0, fehler: err instanceof Error ? err.message : "Schreiben fehlgeschlagen." };
  }
}

/** Beim Trennen oder Abwaehlen: alle von uns geschriebenen Termine entfernen. */
export async function entferneGeschriebeneTermine(userId: string): Promise<void> {
  const ziel = await getWriteTargetCalendar(userId);
  if (!ziel || (ziel.provider !== "apple_calendar" && ziel.provider !== "caldav")) return;
  try {
    const profil = await getAthleteProfile(userId);
    const heute = todayIsoIn(zeitzoneOderZurich(profil.timezone));
    const z = await caldavZugang(userId, ziel.provider);
    // Grosszuegiges Fenster: auch was vor einer Planaenderung geschrieben
    // wurde, soll verschwinden.
    for (let i = -7; i <= SCHREIB_FENSTER_TAGE + 7; i++) {
      // ALLE drei moeglichen Kennungen pro Tag: sonst bliebe bei einem
      // Athleten mit AM/PM-Tagen nach dem Trennen die Haelfte seiner Termine
      // im Kalender stehen — und zwar unauffindbar, weil er den Kalender ja
      // gerade getrennt hat.
      for (const uid of alleKennungen(userId, shiftIsoDate(heute, i))) {
        await caldavLoeschen(z, ziel.externalId, uid);
      }
    }
  } catch (err) {
    // Best effort — beim Trennen ist das Token gleich ohnehin weg.
    console.error(`Kalender-Aufräumen für ${userId} fehlgeschlagen:`, err);
  }
}

// ── EIGENE TERMINE DES COACHS (Phase 9.2) ──────────────────────────────────
//
// Der Spiegel oben schreibt AUSSCHLIESSLICH Trainings und leitet seine
// Kennung aus dem Datum ab. Ein Termin, den der Coach im Gespraech anlegt
// ("Physio am Donnerstag um 17 Uhr"), braucht deshalb einen eigenen
// Namensraum — sonst loescht ihn der naechste Spiegellauf, weil an dem Tag
// kein Training steht.
//
// `aicoach-t-` kann mit terminKennung nie kollidieren: die erzeugt
// `aicoach-` gefolgt von HEX, und Hex enthaelt kein "t".
export const COACH_TERMIN_PRAEFIX = "aicoach-t-";

/** Ist das ein Termin, den wir angelegt haben — und duerfen wir ihn anfassen? */
export function istCoachTermin(uid: string): boolean {
  return uid.startsWith(COACH_TERMIN_PRAEFIX);
}

export type KalenderZiel = {
  zugang: Awaited<ReturnType<typeof caldavZugang>>;
  kalenderUrl: string;
  name: string;
};

/**
 * Das Schreibziel aufloesen — oder sagen, warum es keins gibt.
 *
 * Drei Grenzen stecken hier drin, und keine davon ist verhandelbar: es gibt
 * hoechstens EIN Schreibziel, der Athlet setzt es selbst, und schreiben
 * koennen nur die CalDAV-Anbieter. Ein Kalender ist oft geteilt — ein Bot,
 * der in einen Firmenkalender schreibt, ist ein Risiko, das bewusst
 * freigeschaltet gehoert.
 */
export async function schreibZiel(userId: string): Promise<KalenderZiel | { fehler: string }> {
  const ziel = await getWriteTargetCalendar(userId);
  if (!ziel) {
    return {
      fehler:
        "Es ist kein Schreibkalender gesetzt. Der Athlet waehlt ihn selbst auf /verbindungen aus — ohne diese Freigabe schreibe ich in keinen Kalender.",
    };
  }
  if (ziel.provider !== "apple_calendar" && ziel.provider !== "caldav") {
    return {
      fehler: `In ${ziel.name} kann ich nicht schreiben — das geht derzeit ueber Apple/iCloud und CalDAV. Bei Google und Microsoft haben wir bewusst nur Leserecht.`,
    };
  }
  return { zugang: await caldavZugang(userId, ziel.provider), kalenderUrl: ziel.externalId, name: ziel.name };
}

/** Unsere eigenen Termine in einem Zeitraum — die einzigen, die wir anfassen. */
export async function coachTermine(
  ziel: KalenderZiel,
  vonIso: string,
  bisIso: string,
): Promise<{ uid: string; titel: string; start: string }[]> {
  const roh = await caldavTermine(ziel.zugang, ziel.kalenderUrl, vonIso, bisIso);
  return roh
    .filter((t) => istCoachTermin(t.externalId))
    .map((t) => ({
      uid: t.externalId,
      titel: t.title ?? "(ohne Titel)",
      start: "date" in t.start ? t.start.date : t.start.dateTime,
    }));
}

/**
 * Alle vom Coach angelegten Termine entfernen.
 *
 * Beim Trennen oder Abwaehlen des Schreibkalenders: die Trainings raeumt
 * entferneGeschriebeneTermine ueber ihre abgeleiteten Kennungen ab, aber die
 * frei angelegten Termine haben keine berechenbare Kennung — sie muessen
 * gelesen werden. Ohne das bliebe nach dem Trennen ein Rest im Kalender
 * stehen, den niemand mehr zuordnen kann.
 */
export async function entferneCoachTermine(userId: string): Promise<void> {
  const ziel = await schreibZiel(userId);
  if ("fehler" in ziel) return;
  try {
    const profil = await getAthleteProfile(userId);
    const heute = todayIsoIn(zeitzoneOderZurich(profil.timezone));
    const meine = await coachTermine(ziel, shiftIsoDate(heute, -365), shiftIsoDate(heute, 365));
    for (const t of meine) await caldavLoeschen(ziel.zugang, ziel.kalenderUrl, t.uid);
  } catch (err) {
    console.error(`Coach-Termine aufräumen für ${userId} fehlgeschlagen:`, err);
  }
}
