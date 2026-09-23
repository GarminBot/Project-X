// Kalenderdaten fuer den Coach-Kontext laden.
//
// Eine Funktion, damit alle Aufrufer dieselbe Sicht bekommen — und damit die
// Freigabe-Pruefung nirgends vergessen werden kann: `getCalendarEvents` liest
// per Konstruktion nur aus freigegebenen Kalendern (Join auf readEnabled).
//
// SEIT DEN EIGENEN ZEITANGABEN (tagesbloecke) traegt dieselbe Sicht auch, was
// der Athlet dem Coach ueber seinen Tag gesagt hat. Bewusst HIER und nicht
// als eigener Parameter an jedem Aufrufer: Chat, Telegram, Morgengruss,
// Gesundheitsalarm und die Planung rufen alle diese eine Funktion — ein
// weiterer Parameter waere die naechste Stelle, an der ein Pfad vergessen
// wird (die Kalender-Luecke in der Planung aus Session 44 war genau das).

import { getAllCalendars, getCalendarEvents, getRaces, getTagesbloecke } from "../repo";
import { shiftIsoDate, todayIsoIn, zeitzoneOderZurich } from "../time";
import { KALENDER_FENSTER_TAGE } from "./sync";
import type { RenderTermin } from "./render";
import { belastbar, erkenneAbwesenheiten, type Abwesenheit, type TerminEingabe } from "../engines/travel";
import { loeseZeitraum, type TagesblockAufgeloest, type TagesblockZeile } from "../tagesbloecke";

export type KalenderKontext = {
  termine: RenderTermin[];
  heute: string;
  tage: number;
  freigegeben: number;
  gesamt: number;
  /** Nur belastbare Funde — "unsicher" wird hier nicht weitergereicht. */
  abwesenheiten: Abwesenheit[];
  /** Eigene Zeitangaben des Athleten, fuer den Zeitraum aufgeloest. */
  eigene: TagesblockAufgeloest[];
  /** Die Zeilen dahinter (Regeln mit id) — fuer manage_day_blocks im selben Zug. */
  regeln: TagesblockZeile[];
};

/**
 * Gespeicherte Termine in die Eingabe der Reise-Erkennung uebersetzen.
 *
 * Die Datenbank haelt Datum und Uhrzeit als TEXT in LOKALER Zeit (bewusst:
 * ein Ganztags-Termin hat keine Uhrzeit und keine Zone). Die Erkennung
 * rechnet mit Date-Objekten, also wird hier auf Mittag verankert statt auf
 * Mitternacht — dadurch kann keine Zeitumstellung und keine Zonen-Rundung
 * den Tag um eins verschieben.
 */
function alsTerminEingabe(t: RenderTermin): TerminEingabe {
  const anker = (datum: string, zeit: string | null) =>
    new Date(`${datum}T${zeit ?? "12:00"}:00Z`);
  return {
    title: t.title ?? "",
    startAt: anker(t.startDate, t.startTime),
    endAt: anker(t.endDate, t.endTime),
    allDay: t.allDay,
    // "busy: false" heisst frei — das ist kein Abwesenheitssignal. Ein
    // eigenes "oof"-Feld speichern wir nicht; Microsofts showAs wird beim
    // Normalisieren bereits auf busy abgebildet.
    showAs: t.busy ? "busy" : "free",
  };
}

/** Vergleichbare Form eines Titels: klein, Umlaute ausgeschrieben, nur Buchstaben und Ziffern. */
function titelKern(s: string): string {
  return s
    .toLowerCase()
    .replace(/ä/g, "ae")
    .replace(/ö/g, "oe")
    .replace(/ü/g, "ue")
    .replace(/ß/g, "ss")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9]/g, "");
}

/**
 * Ist dieser Kalendertermin ein Wettkampf, den der Athlet abgesagt hat?
 * Derselbe Tag (bzw. im Zeitraum eines Lagers) und derselbe Name — der
 * Wettkampf stammt meist aus genau diesem Kalender, die Titel sind also
 * gleich; "enthaelt" faengt Zusaetze wie "(Heimspiel)" ab. Rein, getestet in
 * tests/abgesagtHeisstAbgesagt.test.mjs.
 */
export function istAbgesagterWettkampf(
  termin: { startDate: string; title: string | null },
  abgesagte: { date: string; endDate?: string | null; name: string }[],
): boolean {
  const t = titelKern(termin.title ?? "");
  if (t.length < 4) return false;
  return abgesagte.some((r) => {
    const imZeitraum = termin.startDate >= r.date && termin.startDate <= (r.endDate ?? r.date);
    if (!imZeitraum) return false;
    const n = titelKern(r.name);
    if (n.length < 4) return false;
    if (t === n) return true;
    // Einer enthaelt den anderen ("… (Heimspiel)") — nur, wenn der kuerzere
    // mindestens 12 Zeichen hat und 60 % des laengeren ausmacht. Sonst
    // schluckte ein abgesagter "Fussball Cup Final" am selben Tag einen
    // Termin, der nur "Fussball" heisst.
    const [kurz, lang] = t.length <= n.length ? [t, n] : [n, t];
    return kurz.length >= 12 && kurz.length >= lang.length * 0.6 && lang.includes(kurz);
  });
}

/**
 * Gibt `null` zurueck, wenn der Athlet weder einen Kalender verbunden noch
 * eigene Zeitangaben hat — dann entsteht auch kein Block und es kostet keine
 * Tokens.
 */
export async function ladeKalenderFuerKontext(
  userId: string,
  zeitzone?: string | null,
): Promise<KalenderKontext | null> {
  const [alle, zeilen] = await Promise.all([getAllCalendars(userId), getTagesbloecke(userId)]);
  if (alle.length === 0 && zeilen.length === 0) return null;

  const tz = zeitzoneOderZurich(zeitzone);
  const heute = todayIsoIn(tz);
  const bis = shiftIsoDate(heute, KALENDER_FENSTER_TAGE);
  const [roh, abgesagte] = await Promise.all([
    alle.length > 0 ? getCalendarEvents(userId, heute, bis) : Promise.resolve([]),
    // Nur die ABGESAGTEN — sie sollen den Kalender nicht wieder beleben.
    getRaces(userId, { mitAbgesagten: true })
      .then((r) => r.filter((x) => x.cancelledAt != null))
      .catch((err) => {
        console.error(`Kalender-Kontext ${userId}: abgesagte Wettkaempfe nicht ladbar:`, err);
        return [];
      }),
  ]);
  // ── ABGESAGT HEISST ABGESAGT ─────────────────────────────────────────────
  //
  // Der Athlet sagte das Spiel am 03.10. ab (Wettkampfliste, 19.09.2026). Im
  // Kalender stand es weiter, und die Planung las es von DORT: der Neuaufbau
  // plante einen "MATCHTAG" und legte die Schwelle auf den Vortag. getRaces
  // filtert Abgesagtes schon heraus — der Kalender war die Hintertuer.
  const termine = roh.filter((t) => !istAbgesagterWettkampf(t, abgesagte));

  const renderTermine: RenderTermin[] = termine.map((t) => ({
    startDate: t.startDate,
    startTime: t.startTime,
    endDate: t.endDate,
    endTime: t.endTime,
    allDay: t.allDay,
    busy: t.busy,
    title: t.title,
  }));

  return {
    termine: renderTermine,
    heute,
    tage: KALENDER_FENSTER_TAGE,
    freigegeben: alle.filter((k) => k.readEnabled).length,
    gesamt: alle.length,
    // Regelbasiert, kein Modellaufruf. "unsicher" wird hier weggefiltert:
    // eine falsche Reise-Erinnerung ist teurer als eine ausgebliebene — sie
    // untergraebt das Vertrauen in alle folgenden.
    abwesenheiten: belastbar(erkenneAbwesenheiten(renderTermine.map(alsTerminEingabe), { zeitzone: tz })),
    eigene: loeseZeitraum(zeilen, heute, bis),
    regeln: zeilen,
  };
}
