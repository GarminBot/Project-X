// Wann ist der Athlet wirklich wach — und ist der Schlaf FERTIG aufgezeichnet?
//
// DER URSPRÜNGLICH GEMELDETE FEHLER: Um 05:04 Uhr ging eine Alarm-Nachricht
// raus ("nur 3 Stunden Schlaf"). Der Athlet schlief noch; Garmin hatte erst
// einen Teil der Nacht geschrieben. Die endgültige Zahl war 4.6 Stunden.
//
// DIE LOGIK IN VIER SIGNALEN (in dieser Reihenfolge geprüft):
//
//  1. UHRZEIT: Ist eine Wunschzeit gesetzt, passiert vor ihr nichts — Punkt.
//     Sie wird MINUTENGENAU ausgewertet (früher zählte nur die Stunde:
//     "07:30" wirkte wie "07:00").
//  2. GERÄTE-URTEIL: Garmin markiert eine unfertige Nacht als AUTO_TENTATIVE,
//     WHOOP als PENDING_SCORE. Solange das dransteht, wird der Wert noch
//     korrigiert (live belegt: 4.1 h vorläufig wurden 10.3 h).
//  3. WACH-DAUER: Seit sleep_end_at (Ende der Nacht laut Gerät) müssen
//     mindestens `wachMinuten` (Standard 20) vergangen sein. Das ist das
//     ehrliche "er ist wirklich aufgestanden"-Signal — wer nur kurz wach ist
//     und weiterschläft, bekommt vom Gerät später ein NEUES Nachtende.
//  4. STABILITÄT: Ohne sleep_end_at (ältere Zeilen, Apple-Health-Kurzbefehl)
//     bleibt die Näherung: der Wert muss sich zwischen zwei Beobachtungen
//     nicht mehr verändert haben (`stabilMinuten`).
//
// Signale 2-4 gelten nur für GERÄTEWERTE. Hat der Athlet seine Nacht selbst
// genannt (`schlafVonHand`), ist sie fertig und er wach — dann zählt nur noch
// die Uhrzeit (Signal 1 und das Morgenfenster). Schreibt das Geraet die Nacht
// am Stueck nach dem Aufwachen (`nachtAmStueck`, Apple Watch), entfaellt
// Signal 4: mit einem Nachtende von heute, das lange genug her ist, ist sie fertig.
//
// OHNE WUNSCHZEIT ("Uhrzeit löschen" auf /profil) gilt: Nachricht, sobald die
// Signale 2-4 stehen — frühestens ab `fruehestensStunde` (Standard 6). Für
// echte Frühaufsteher gibt es eine AUSNAHME unterhalb dieser Grenze: ab
// `nachtSchutzStunde` (Standard 4) darf gesendet werden, wenn die Nacht
// ABGESCHLOSSEN ist, mindestens `minSchlafFruehstart` Stunden (Standard 5)
// geschlafen wurde UND die Wach-Dauer erfüllt ist. Ein kurzes nächtliches
// Erwachen fällt durch alle drei Bedingungen: das Gerät hat die Nacht dann
// nicht final abgeschlossen, die Schlafdauer ist zu kurz, und vor
// `nachtSchutzStunde` geht ohnehin nie etwas raus.
//
// VOLLSTAENDIGE NACHT ODER KEIN URTEIL (R-143, 23.12.2026). Der Bericht geht erst raus, wenn die
// Nacht fertig ist, heute schon eine Aktivitaet eingetroffen ist (dann ist er wach) oder er
// gesagt hat, dass die Uhr in der Nacht daneben lag. Spaetestens geht er zu `spaetestensMin`
// (je Athlet, ohne Angabe wie bisher kurz vor Fensterende, also 11:00). `nacht` im Ergebnis sagt
// dem Aufrufer, womit gesendet wird: bei "fehlt" und "unvollstaendig" steht kein Wert der Nacht im
// Bericht, kein Urteil ueber die Erholung, und der Plan bleibt unveraendert (lib/briefing.ts).
//
// Beobachtet wird in athlete_profiles.wake_state (JSONB). Das kostet nichts:
// der Hintergrund-Lauf kommt ohnehin regelmässig vorbei.

import type { WakeState } from "@/db/schema";
import { zonenTeile } from "@/lib/time";
import { schlafGuete, teilscanVerdacht } from "./schlafGuete";
import type { NachtStand } from "@/lib/nachtLage";

export type WakeCheck = {
  /** Darf jetzt eine schlafbezogene Nachricht raus? */
  bereit: boolean;
  /** Kurzbegründung — geht in die Admin-Ansicht und ins Log. */
  grund: string;
  /** Neuer Zustand, den der Aufrufer speichern soll (null = unverändert). */
  neuerZustand: WakeState | null;
  /** Was von der Nacht auf heute zu halten ist — auch, wenn gesendet werden darf (R-143). */
  nacht: NachtStand;
  /**
   * Warnhinweis fuer die Nachricht, wenn der Wert NICHT bestaetigt final ist.
   *
   * Der Coach soll die Zahl dann gar nicht erst als Tatsache behaupten — nicht
   * als Fussnote hinterher, sondern im selben Satz. Leer heisst: die Zahl steht.
   */
  vorbehalt?: string;
  /**
   * true = das Morgenfenster ist zu, heute kommt garantiert nichts mehr.
   *
   * Der Aufrufer soll das NICHT als "wartet" anzeigen: auf /admin stand für
   * einen Athleten "briefing=wartet" neben dem Grund "Morgenfenster ist zu" —
   * "wartet" liest sich als "kommt noch", obwohl der Tag gelaufen ist.
   */
  fensterZu?: boolean;
};

type WakeParameter = {
  /** Aktueller Schlafwert für heute, oder null wenn noch keiner da ist. */
  sleepHours: number | null;
  /**
   * Urteil des Geräts, ob die Nacht fertig ausgewertet ist (Garmin
   * "AUTO_TENTATIVE" / WHOOP "PENDING_SCORE" = wird noch korrigiert).
   */
  sleepStatus?: string | null;
  /** Ende der Nacht laut Gerät — Basis der Wach-Dauer. */
  sleepEndAt?: Date | string | null;
  /**
   * Der heutige Schlafwert kam VON HAND: der Athlet hat ihn genannt, im Chat
   * (der Coach traegt ihn ein) oder auf /profil.
   *
   * Dann ist die Zahl fertig — es gibt kein Geraet, das sie spaeter noch
   * korrigiert — und er ist wach, sonst haette er sie nicht nennen koennen.
   * Bis zum 01.10.2026 sah diese Pruefung nur "kein Status, kein Nachtende"
   * und wartete auf ein Nachtende, das von Hand nie kommt: ein Apple-Watch-
   * Athlet schrieb um 07:58 "6 h 45 geschlafen", der Coach trug es ein, und
   * die Morgennachricht wartete bis zur Notbremse um 11:00 (so auch am 24.09.
   * und 13.09.).
   */
  schlafVonHand?: boolean;
  /**
   * Die Quelle schreibt die Nacht AM STUECK, erst nach dem Aufwachen — die
   * Apple Watch ueber Apple Health (Apple DTS: Schlafanalyse ist "not available
   * in real time"). Dann waechst der Wert nicht mehr, sobald er da ist: mit
   * einem Nachtende von heute, das mindestens `wachMinuten` zurueckliegt, ist
   * die Nacht fertig, ohne Stabilitaets-Wartezeit. Die kostete beim
   * Apple-Watch-Athleten 20-30 Minuten an jedem Morgen (Nacht 09:17 da,
   * Nachricht 09:41; 08:32 -> 09:01; 07:58 -> 08:20).
   */
  nachtAmStueck?: boolean;
  /** Bisher beobachteter Zustand aus dem Profil. */
  vorher: WakeState | null | undefined;
  todayIso: string;
  aktuelleStunde: number;
  /** Minute innerhalb der Stunde (0-59) — für minutengenaue Wunschzeiten. */
  aktuelleMinute?: number;
  /** Wunschzeit aus der Profileinstellung (null = keine gesetzt). */
  wunschStunde: number | null;
  wunschMinute?: number;
  /** Liefert das Gerät überhaupt jemals Schlafdaten? */
  schlafSignalMoeglich: boolean;
  jetzt?: Date;
  geduldStunden?: number;
  stabilMinuten?: number;
  fruehestensStunde?: number;
  /** Ab wann er als "aufgestanden" gilt: Minuten seit Nachtende. */
  wachMinuten?: number;
  /** Absolute Untergrenze — vor dieser Stunde nie eine Nachricht. */
  nachtSchutzStunde?: number;
  /** Frühstarter-Ausnahme nur, wenn mindestens so viele Stunden geschlafen. */
  minSchlafFruehstart?: number;
  /** Wie lange das Morgenfenster ab dem frühestmöglichen Zeitpunkt offen bleibt. */
  fensterStunden?: number;
  /**
   * Bis zu dieser Ortszeit ist eine Morgennachricht IMMER noch erlaubt — auch
   * wenn die Schlafdaten erst spät final wurden. Danach nur noch, wenn der
   * Athlet entsprechend spät aufgestanden ist.
   */
  morgenEndeStunde?: number;
  /**
   * Wie kurz vor Fensterende die Notbremse greifen darf (Nachricht ohne
   * vollständige Schlafdaten). Grösser = eher, kleiner = mehr Zeit für das
   * Gerät, die Nacht noch final zu schreiben.
   */
  letzteChanceMinuten?: number;
  /** Zeitzone des Athleten — für die Umrechnung des Nachtendes. */
  zeitzone?: string | null;
  /**
   * Median der bisherigen Nächte, oder null bei zu wenig Historie.
   *
   * Nur für die Teil-Scan-Erkennung: vier Stunden bei einem Athleten, der im
   * Schnitt acht schläft, sind zusammen mit einem nicht bestätigten Status ein
   * starkes Signal. Ohne Norm greift nur die absolute Schwelle.
   */
  schlafNormStunden?: number | null;
  /**
   * Wie lange der letzte erfolgreiche Sync her ist, in Minuten.
   *
   * Deckt NICHT den Teil-Scan ab (siehe lib/engines/schlafGuete.ts — unser Sync
   * fragt Garmins Cloud, nicht die Uhr, und läuft auch bei getrennter Uhr
   * erfolgreich durch). Deckt den anderen Fall ab: steht UNSER Sync still, sagt
   * "der Wert bewegt sich nicht mehr" ebenfalls nichts aus.
   */
  syncAlterMinuten?: number | null;
  /** Spaetester Zeitpunkt des Athleten in Minuten seit Mitternacht (null = Vorgabe, kurz vor Fensterende). */
  spaetestensMin?: number | null;
  /** Heute ist schon eine Aktivitaet eingetroffen: er ist wach, auf die Nacht wird nicht gewartet. */
  aktivitaetHeute?: boolean;
  /** Er hat gesagt, die Uhr lag in der Nacht daneben (lib/nachtMeldung.ts): es kommt keine Nacht mehr. */
  ohneUhr?: boolean;
};

export function pruefeAufwachen(params: WakeParameter): WakeCheck {
  const nacht = nachtFuerBericht(params);
  return { ...pruefeZeitpunkt(params, nacht), nacht };
}

/**
 * Der Stand der Nacht fuer den Bericht. Strenger als nachtStandAus (lib/nachtLage.ts), das nur die
 * Tageszeilen kennt: hier zaehlt auch, ob das Nachtende zu heute gehoert und ob der Wert noch waechst.
 */
function nachtFuerBericht(p: WakeParameter): NachtStand {
  const { sleepHours } = p;
  if (sleepHours == null) return p.schlafSignalMoeglich || p.ohneUhr ? "fehlt" : "ohne-tracking";
  if (p.schlafVonHand) return "fertig";
  const guete = schlafGuete(p.sleepStatus);
  if (guete === "vorlaeufig") return "unvollstaendig";
  if (teilscanVerdacht({ stunden: sleepHours, status: p.sleepStatus, norm: p.schlafNormStunden ?? null }).verdacht) return "unvollstaendig";
  const jetzt = p.jetzt ?? new Date();
  const ende = p.sleepEndAt == null ? NaN : new Date(p.sleepEndAt).getTime();
  // Ein Nachtende von einem anderen Tag gehoert nicht zu dieser Nacht.
  if (Number.isFinite(ende)) return zonenTeile(ende, p.zeitzone).iso === p.todayIso && ende <= jetzt.getTime() ? "fertig" : "unvollstaendig";
  if (guete === "final") return "fertig";
  // Ohne Nachtende und ohne Bestaetigung bleibt die Naeherung: der Wert bewegt sich nicht mehr.
  const seit = p.vorher?.date === p.todayIso && p.vorher.sleepHours === sleepHours ? (jetzt.getTime() - Date.parse(p.vorher.seenAt)) / 60_000 : 0;
  return seit >= (p.stabilMinuten ?? 12) ? "fertig" : "unvollstaendig";
}

function pruefeZeitpunkt(params: WakeParameter, nacht: NachtStand): Omit<WakeCheck, "nacht"> {
  const { sleepHours, sleepStatus, vorher, todayIso, aktuelleStunde, wunschStunde, schlafSignalMoeglich } = params;
  const GEDULD_STUNDEN = params.geduldStunden ?? 3;
  const STABIL_AB_MINUTEN = params.stabilMinuten ?? 12;
  const FRUEHESTENS_STUNDE = params.fruehestensStunde ?? 6;
  const WACH_MINUTEN = params.wachMinuten ?? 20;
  const NACHT_SCHUTZ_STUNDE = params.nachtSchutzStunde ?? 4;
  const MIN_SCHLAF_FRUEHSTART = params.minSchlafFruehstart ?? 5;
  const FENSTER_STUNDEN = params.fensterStunden ?? 4;
  const MORGEN_ENDE_STUNDE = params.morgenEndeStunde ?? 12;
  const LETZTE_CHANCE_MIN = params.letzteChanceMinuten ?? 60;
  const jetzt = params.jetzt ?? new Date();
  const jetztMin = aktuelleStunde * 60 + (params.aktuelleMinute ?? 0);

  // Beobachtung fortschreiben — unabhängig davon, ob wir senden dürfen.
  const gleicherTag = vorher?.date === todayIso;
  const wertGeaendert = !gleicherTag || vorher?.sleepHours !== sleepHours;
  // Am selben Tag wird ERGAENZT, nicht ersetzt: der Zustand traegt seit dem
  // 18.08. auch `gemeldetStunden` (der Wert, mit dem die Morgennachricht
  // rausging) und `korrekturGesendet`. Ein vollstaendiges Ueberschreiben
  // wuerde beide bei jedem Lauf loeschen — und damit ausgerechnet die
  // Grundlage der Korrektur, die dieser Umbau erst moeglich macht.
  //
  // An einem NEUEN Tag ist der Neuanfang richtig: die Felder gehoeren zum Tag.
  const uebernehmen = (felder: Partial<WakeState>): WakeState => ({
    ...(gleicherTag && vorher ? vorher : {}),
    date: todayIso,
    seenAt: jetzt.toISOString(),
    ...felder,
  }) as WakeState;
  const neuerZustand: WakeState | null =
    sleepHours == null
      ? gleicherTag
        ? null
        : uebernehmen({ sleepHours: null })
      : wertGeaendert
        ? uebernehmen({ sleepHours, sleepStatus })
        : null;

  // ── Signale VOR der Entscheidung berechnen ───────────────────────────────
  // Wach-Dauer: nur belastbar, wenn das Nachtende zu HEUTE gehört — ein
  // sleepEndAt von gestern (heutige Zeile noch ohne Schlaf) wäre sonst eine
  // stundenlange "Wach-Dauer" für eine Nacht, die noch gar nicht vorbei ist.
  const endeMs =
    params.sleepEndAt != null
      ? typeof params.sleepEndAt === "string"
        ? Date.parse(params.sleepEndAt)
        : params.sleepEndAt.getTime()
      : NaN;
  // Das Nachtende muss zu HEUTE gehoeren: eines von gestern ist die Nacht davor (R-143, «Vortagswerte»).
  const endeVonHeute = Number.isFinite(endeMs) && zonenTeile(endeMs, params.zeitzone).iso === todayIso;
  const wachSeitMin = endeVonHeute && sleepHours != null ? Math.max(0, (jetzt.getTime() - endeMs) / 60_000) : null;

  // Von Hand genannt: fertig und wach (siehe Parameter). Nur mit Wert — ein
  // Morgen-Check ohne Schlafzahl sagt nichts ueber die Nacht.
  const vonHand = params.schlafVonHand === true && sleepHours != null;
  // Am Stueck geschrieben und das Nachtende ist HEUTE und lange genug her: die
  // Nacht ist fertig. Ein Nachtende von gestern zaehlt nicht — dann gehoert der
  // Wert nicht zu dieser Nacht.
  const amStueckFertig = params.nachtAmStueck === true && wachSeitMin != null && wachSeitMin >= WACH_MINUTEN;

  const guete = schlafGuete(sleepStatus);
  const geraetSagtVorlaeufig = guete === "vorlaeufig";
  // Teil-Scan-Verdacht: kurzer Wert PLUS nicht bestaetigter Status. Genau der
  // Zustand einer Uhr, die die Verbindung verloren hat — der Wert ist maximal
  // stabil, weil nichts mehr nachkommt, und die Naeherung liest ihn als fertig.
  // Ein von Hand genannter Wert ist kein Scan: kurz ist dann eine kurze Nacht.
  const verdacht = vonHand
    ? { verdacht: false, grund: "Von Hand genannt." }
    : teilscanVerdacht({ stunden: sleepHours, status: sleepStatus, norm: params.schlafNormStunden ?? null });
  // Steht UNSER Sync still, sagt "der Wert bewegt sich nicht" ebenfalls nichts
  // aus. Deckt den Teil-Scan NICHT ab (siehe schlafGuete.ts), aber den Ausfall
  // des eigenen Takts.
  const syncVeraltet = params.syncAlterMinuten != null && params.syncAlterMinuten > (params.stabilMinuten ?? 12) * 3;
  // Das Gerät sagt AUSDRÜCKLICH, dass die Nacht fertig gewertet ist
  // (Garmin "enhanced_confirmed_final", WHOOP "SCORED"). Das ist eine echte
  // Aussage — und sie ist verlässlicher als jede Stabilitäts-Schätzung von uns.
  //
  // "CONFIRMED" DARF HIER NICHT STEHEN, und das ist an Produktionsdaten belegt:
  // Garmin kennt BEIDE Werte, `enhanced_confirmed` UND `enhanced_confirmed_final`,
  // und nur der zweite bedeutet fertig. Das frühere Muster fing mit `CONFIRMED`
  // auch den ersten — mit genau der Folge, gegen die dieses Modul gebaut wurde:
  //
  //   08.08. `enhanced_confirmed_final`, Nachtende 10:21 -> Nachricht 11:31  ✓
  //   09.08. `enhanced_confirmed`,       Nachtende 06:11 -> Nachricht 06:01  ✗
  //   10.08. `enhanced_confirmed`,       Nachtende 09:59 -> Nachricht 06:01  ✗
  //
  // Am 10.08. ging die Morgennachricht also vier Stunden vor dem Ende der Nacht
  // raus, mit einem Schlafwert, den Garmin danach noch auf 12.6 h korrigierte.
  //
  // Ohne Treffer greift die Stabilitäts-Näherung (Wert bewegt sich nicht mehr).
  // Das ist die richtige Richtung zu irren: lieber ein paar Minuten warten als
  // eine Zahl verschicken, die sich noch ändert.
  const geraetSagtFinal = Boolean(sleepStatus && /FINAL|SCORED|COMPLETE/i.test(sleepStatus));
  const stabilSeit = vorher?.seenAt && !wertGeaendert ? (jetzt.getTime() - Date.parse(vorher.seenAt)) / 60_000 : 0;
  // "Nacht abgeschlossen" — zwei Wege dorthin:
  //
  //  1. Das Gerät sagt es selbst (geraetSagtFinal). Dann ist keine
  //     Beobachtungszeit nötig.
  //  2. Sonst die Näherung: der Wert bewegt sich seit STABIL_AB_MINUTEN nicht.
  //
  // Warum Weg 1 dazukam: die Stabilitätsprüfung allein konnte beim ERSTEN Lauf
  // eines Tages NIE erfüllt sein (`wertGeaendert` ist dann zwangsläufig wahr,
  // `stabilSeit` also 0). Es brauchte drei Durchläufe — erster Lauf beobachtet,
  // zweiter wartet auf die 12 Minuten, erst der dritte darf senden. Bei einem
  // 10-Minuten-Takt sind das 20-30 Minuten Verzug, jeden Tag, obwohl Garmin die
  // Nacht längst als final gemeldet hat. Genau das erklärt die beobachteten
  // Sendezeiten um 09:01 statt kurz nach dem Aufwachen.
  const nachtFertig =
    sleepHours != null &&
    !geraetSagtVorlaeufig &&
    !verdacht.verdacht &&
    (geraetSagtFinal || vonHand || amStueckFertig || (!wertGeaendert && stabilSeit >= STABIL_AB_MINUTEN && !syncVeraltet));
  const langGenugWach = vonHand || (wachSeitMin != null ? wachSeitMin >= WACH_MINUTEN : stabilSeit >= WACH_MINUTEN);

  // ── Regel 1: nie vor der Wunschzeit / Untergrenze ────────────────────────
  const untergrenzeMin = wunschStunde != null ? wunschStunde * 60 + (params.wunschMinute ?? 0) : FRUEHESTENS_STUNDE * 60;
  if (jetztMin < untergrenzeMin) {
    if (wunschStunde != null) {
      const hh = String(wunschStunde).padStart(2, "0");
      const mm = String(params.wunschMinute ?? 0).padStart(2, "0");
      return { bereit: false, grund: `Noch vor der eingestellten Zeit (${hh}:${mm}).`, neuerZustand };
    }
    // Keine Wunschzeit: Frühstarter-Ausnahme. Alle drei Bedingungen zusammen
    // schliessen das nächtliche Kurz-Aufwachen aus — und vor der absoluten
    // Nachtschutz-Grenze geht nie etwas raus.
    if (
      schlafSignalMoeglich &&
      aktuelleStunde >= NACHT_SCHUTZ_STUNDE &&
      nachtFertig &&
      (sleepHours ?? 0) >= MIN_SCHLAF_FRUEHSTART &&
      langGenugWach
    ) {
      return {
        bereit: true,
        grund: vonHand
          ? `Früh auf den Beinen: Nacht von Hand genannt (${sleepHours} h).`
          : `Früh auf den Beinen: Nacht abgeschlossen (${sleepHours} h), seit ${
              wachSeitMin != null ? Math.round(wachSeitMin) : Math.round(stabilSeit)
            } Min wach.`,
        neuerZustand,
      };
    }
    return {
      bereit: false,
      grund:
        aktuelleStunde < NACHT_SCHUTZ_STUNDE
          ? `Mitten in der Nacht (vor ${NACHT_SCHUTZ_STUNDE} Uhr) — keine Nachricht, egal was die Uhr sagt.`
          : `Noch vor ${FRUEHESTENS_STUNDE} Uhr und die Nacht ist nicht eindeutig abgeschlossen (Frühstart braucht: Nacht final, mind. ${MIN_SCHLAF_FRUEHSTART} h Schlaf, ${WACH_MINUTEN} Min wach).`,
      neuerZustand,
    };
  }

  // ── Regel 1b: das Morgenfenster schliesst auch wieder ────────────────────
  //
  // Bis hierher war die Zeitpruefung NUR eine Untergrenze — war sie einmal
  // ueberschritten, galt sie den ganzen Tag. In Produktion belegt: eine
  // "Morgennachricht" um 22:07 Uhr bei eingestellten 07:00, eine weitere um
  // 12:54. Das ist kein Randfall, sondern die zwangslaeufige Folge davon, dass
  // ein frueher Versuch scheitert und ein spaeterer dann durchgeht.
  //
  // Der Fensterstart ist der spaetere von Untergrenze und Nachtende: wer bis
  // 10:40 schlaeft, soll seine Nachricht danach noch bekommen, nicht "zu spaet"
  // hoeren, weil die Untergrenze um 07:00 lag.
  //
  // ZWEI in Produktion belegte Fehler in der urspruenglichen Fassung:
  //
  //  1. ZEITZONE. `new Date(ms).getHours()` liest die Stunde in der Zeitzone
  //     des SERVERS (auf Vercel: UTC), verglichen wurde aber gegen `jetztMin`
  //     in der Zeitzone des ATHLETEN. Am 08.08. endete eine Nacht um 04:56 UTC
  //     = 06:56 Zuerich; gerechnet wurde mit 04:56, das Fenster schloss
  //     dadurch um 10:00 statt 10:56.
  //
  //  2. EIN GLEITENDES ENDE BESTRAFT SPAETE DATEN MIT SCHWEIGEN. Garmin
  //     schreibt die Nacht teils erst Stunden spaeter final; bis dahin DARF
  //     nicht gesendet werden (sonst steht eine falsche Schlafzahl drin).
  //     War das Fenster in dieser Wartezeit abgelaufen, kam ueberhaupt nichts
  //     mehr — genau das gemeldete "teils keine Morgennachricht". Am 08.08.
  //     traf das zwei von drei Athleten.
  //
  // Deshalb jetzt: das Fenster reicht MINDESTENS bis `morgenEndeStunde`
  // (Standard 12 Uhr Ortszeit), unabhaengig davon, wann die Daten eintrafen.
  // Ein echter Langschlaefer bekommt darueber hinaus weiterhin sein volles
  // Fenster ab dem Aufstehen. Nach oben bleibt die Grenze wirksam: die 22:07-
  // Nachricht faellt in beiden Varianten durch.
  const endeZone = Number.isFinite(endeMs) ? zonenTeile(endeMs, params.zeitzone) : null;
  const endeMinHeute = endeZone && endeZone.iso === todayIso ? endeZone.minuten : null;
  const fensterStart = Math.max(untergrenzeMin, endeMinHeute ?? 0);
  // Hat er selbst einen spaetesten Zeitpunkt gewaehlt, bleibt das Fenster danach noch offen: der
  // Takt kommt alle zehn Minuten, und ein Fenster, das genau dann schliesst, verpasst den Bericht.
  const spaetestensMin = params.spaetestensMin ?? null;
  const fensterEnde = Math.max(
    MORGEN_ENDE_STUNDE * 60,
    fensterStart + FENSTER_STUNDEN * 60,
    spaetestensMin != null ? spaetestensMin + LETZTE_CHANCE_MIN : 0,
  );
  if (jetztMin > fensterEnde) {
    const hh = String(Math.floor(fensterEnde / 60) % 24).padStart(2, "0");
    const mm = String(fensterEnde % 60).padStart(2, "0");
    return {
      bereit: false,
      grund: `Morgenfenster ist zu (seit ${hh}:${mm}) — heute keine Morgennachricht mehr. Eine solche am Nachmittag oder Abend plant einen Tag, der vorbei ist.`,
      neuerZustand,
      fensterZu: true,
    };
  }

  // Geräte ohne Schlafaufzeichnung: die Uhrzeit ist das einzige Kriterium.
  if (!schlafSignalMoeglich) {
    return { bereit: true, grund: "Kein schlaffähiges Gerät — Uhrzeit entscheidet.", neuerZustand };
  }

  // ── Geduld: die Notbremse, nicht der Normalfall ──────────────────────────
  //
  // Ab hier wird notfalls OHNE vollstaendige Schlafdaten gesendet — lieber eine
  // Nachricht ohne Zahlen als gar keine. Bis hierher reichte dafuer "3 Stunden
  // nach der Untergrenze". Ein Replay mit den echten Werten der drei Konten
  // zeigte, was das anrichtet: bei Untergrenze 06:00 feuert die Notbremse um
  // 09:00, obwohl das Fenster bis 12:00 offen ist. Schreibt Garmin die Nacht
  // erst um 10:00 final — nicht selten —, bekommt der Athlet SYSTEMATISCH die
  // schlechtere Nachricht, eine Stunde bevor die vollstaendige moeglich war.
  // Und weil danach das Tagesdatum steht, kommt keine zweite mehr.
  //
  // Deshalb zusaetzlich: die Notbremse greift erst, wenn das Fenster fast zu
  // ist. Beide Bedingungen zusammen heissen "wir haben lange genug gewartet
  // UND gleich ist die Chance vorbei". Die Nachricht ist damit garantiert —
  // nur eben so spaet wie noetig statt so frueh wie moeglich.
  //
  // VOLLSTAENDIG VOR PUENKTLICH (Fynn, 25.11.2026). Vom 17.11. bis 25.11. galt
  // das Gegenteil: hoechstens eine Stunde nach der Wunschzeit warten, nach fuenf
  // spaeten Naechten in sieben Tagen gar nicht mehr. Die Folge: der Gruss kam,
  // waehrend er noch schlief, und ohne Schlaf. Fynn: "später die nachricht
  // bekommen dafür mit allen infos. So wie es vorher war." Nicht wieder kuerzen
  // ohne seinen Entscheid (REGELN.md, "Morgengruss: vollstaendig vor puenktlich").
  //
  // SEIN SPAETESTER ZEITPUNKT GEHT VOR (R-143): hat er einen gewaehlt, gilt genau der, nie vor
  // seiner Wunschzeit. Ohne Angabe bleibt die Rechnung darueber, das ist 11:00.
  const geduldAbgelaufen =
    spaetestensMin != null
      ? jetztMin >= Math.max(untergrenzeMin, spaetestensMin)
      : jetztMin >= untergrenzeMin + GEDULD_STUNDEN * 60 && jetztMin >= fensterEnde - LETZTE_CHANCE_MIN;

  // ── Er ist nachweislich wach, und auf die Nacht zu warten bringt nichts ──
  //
  // Eine Aktivitaet von heute ist eingetroffen, oder er hat gesagt, dass die Uhr daneben lag. Mit
  // fertiger Nacht ist das ein normaler Bericht, sonst einer ohne Nachtwerte (siehe `nacht`).
  if (params.aktivitaetHeute) {
    return { bereit: true, grund: `Heute ist schon eine Aktivitaet da — ${nacht === "fertig" ? "die Nacht ist fertig" : "Bericht ohne die Nacht"}.`, neuerZustand };
  }
  if (params.ohneUhr && sleepHours == null) {
    return { bereit: true, grund: "Er hat gesagt, dass die Uhr in der Nacht daneben lag — Bericht ohne die Nacht.", neuerZustand };
  }

  // ── Regel 2: Schlafwert muss da und fertig sein ──────────────────────────
  if (sleepHours == null) {
    return geduldAbgelaufen
      ? { bereit: true, grund: "Kein Schlafwert, aber Wartezeit abgelaufen — Nachricht ohne Schlafzahlen.", neuerZustand }
      : { bereit: false, grund: "Noch kein Schlafwert für heute — der Athlet schläft vermutlich noch.", neuerZustand };
  }

  // ── Von Hand genannt: fertig, und er ist wach ────────────────────────────
  //
  // Alles ab hier fragt, ob ein GERAET die Nacht fertig geschrieben hat und ob
  // der Athlet schon aufgestanden ist. Bei einer Zahl, die er selbst genannt
  // hat, ist beides beantwortet: kein Geraet korrigiert sie noch, und schlafend
  // nennt man keine. Die Sperre "kein Status, kein Nachtende" weiter unten
  // wartete hier auf ein Nachtende, das von Hand nie kommt — bis zur Notbremse.
  // Und kein Vorbehalt: es ist seine eigene Angabe, keine Messung, die der
  // Coach relativieren muesste.
  if (vonHand) {
    return { bereit: true, grund: `Schlaf ${sleepHours} h vom Athleten selbst genannt — fertig, und er ist wach.`, neuerZustand };
  }

  if (geraetSagtVorlaeufig) {
    return geduldAbgelaufen
      ? {
          bereit: true,
          grund: `Das Gerät meldet den Schlafwert noch als vorläufig (${sleepStatus}), Wartezeit aber abgelaufen.`,
          neuerZustand,
          vorbehalt: `Das Geraet meldet den Schlafwert (${sleepHours} h) ausdruecklich als VORLAEUFIG. Nenne ihn nicht als Tatsache und stuetze keine Empfehlung darauf.`,
        }
      : {
          bereit: false,
          grund: `Das Gerät markiert die Nacht noch als vorläufig (${sleepStatus}) — der Wert wird sich noch ändern.`,
          neuerZustand,
        };
  }

  // ── Teil-Scan: der Fall mit der getrennten Uhr ───────────────────────────
  //
  // Bis hierher konnte die Naeherung ihn nicht erkennen: 4.1 h mit Status
  // `enhanced_confirmed` und einem Nachtende um 04:24 erfuellt jede Bedingung
  // — Wert stabil (weil nichts mehr synchronisiert), Nachtende vorhanden, lang
  // genug wach. Die Nachricht ging mit 4 h raus; tatsaechlich waren es 10.
  //
  // Wird gewartet, nicht abgebrochen: kommt der korrigierte Wert, geht die
  // Nachricht normal raus. Kommt er nie, greift die Notbremse kurz vor
  // Fensterende — dann aber mit ausdruecklichem Vorbehalt im Text.
  if (verdacht.verdacht) {
    return geduldAbgelaufen
      ? {
          bereit: true,
          grund: `${verdacht.grund} Wartezeit abgelaufen — Nachricht geht mit Vorbehalt raus.`,
          neuerZustand,
          vorbehalt: `Der Schlafwert (${sleepHours} h) ist NICHT bestaetigt und wirkt zu kurz — sehr wahrscheinlich ein Teil-Scan, weil die Uhr nicht synchronisiert hat. Nenne die Zahl NICHT als Tatsache; sag in einem Halbsatz, dass sie sich noch korrigieren kann, und stuetze deine Empfehlung nicht darauf.`,
        }
      : { bereit: false, grund: verdacht.grund, neuerZustand };
  }

  // `wertGeaendert` ist beim ERSTEN Lauf eines Tages zwangsläufig wahr — der
  // Wert hat sich nicht bewegt, wir haben ihn nur zum ersten Mal gesehen. Sagt
  // das Gerät die Nacht als final, ist das kein Grund zu warten.
  // Am Stueck geschrieben (Apple Watch): der Wert waechst nicht weiter.
  if (wertGeaendert && !geraetSagtFinal && !amStueckFertig) {
    return geduldAbgelaufen
      ? { bereit: true, grund: "Schlafwert noch in Bewegung, aber Wartezeit abgelaufen.", neuerZustand }
      : {
          bereit: false,
          grund: `Schlafwert steht erst bei ${sleepHours} h und wächst noch — das Gerät schreibt die Nacht gerade weiter.`,
          neuerZustand,
        };
  }

  // Die Stabilitätsdauer ist nur eine NÄHERUNG für "die Nacht ist fertig
  // gewertet". Sagt das Gerät das selbst, braucht es die Näherung nicht —
  // sonst wartet der erste Lauf eines Tages zwangsläufig (stabilSeit = 0).
  if (!geraetSagtFinal && !amStueckFertig && stabilSeit < STABIL_AB_MINUTEN && !geduldAbgelaufen) {
    return {
      bereit: false,
      grund: `Schlafwert ${sleepHours} h ist erst seit ${Math.round(stabilSeit)} Min unverändert (nötig: ${STABIL_AB_MINUTEN}).`,
      neuerZustand,
    };
  }

  // ── Regel 3: wirklich aufgestanden? ──────────────────────────────────────
  // Mit bekanntem Nachtende ist das eine Messung, keine Heuristik.
  if (wachSeitMin != null && wachSeitMin < WACH_MINUTEN && !geduldAbgelaufen) {
    return {
      bereit: false,
      grund: `Nacht ist abgeschlossen, aber er ist erst seit ${Math.round(wachSeitMin)} Min wach (nötig: ${WACH_MINUTEN}).`,
      neuerZustand,
    };
  }

  // STABILITÄT IST KEIN BEWEIS FÜR "WACH". Der schwerste offene Fall.
  //
  // Sagt das Gerät die Nacht nicht ausdrücklich als final UND liegt kein
  // Nachtende vor, bleibt als einziges Signal übrig, dass unser Sync zweimal
  // denselben Wert gesehen hat. Genau das ist aber der Normalzustand eines
  // SCHLAFENDEN Athleten: Garmin veröffentlicht früh einen Teilwert und rührt
  // ihn stundenlang nicht an. Die Näherung ist damit trivial erfüllt, während
  // er noch im Bett liegt.
  //
  // An Produktionsdaten belegt (fynn, Status `enhanced_confirmed`, Wunschzeit
  // leer, Untergrenze 06:00):
  //   09.08. Nachtende 06:11, endgültig  7.5 h -> Nachricht 06:01 über "3.4 h"
  //   10.08. Nachtende 09:59, endgültig 12.6 h -> Nachricht 06:01 über "3.2 h"
  //
  // Die Nachricht am 10.08. ging also VIER STUNDEN vor dem Aufstehen raus und
  // sagte ihm, er habe 3.2 statt 12.6 Stunden geschlafen — alarmierend
  // formuliert, und schlicht falsch. Das erklärt "ich habe noch nie eine gute
  // Morgen-Nachricht bekommen" vollständig.
  //
  // Das Entfernen von `CONFIRMED` aus `geraetSagtFinal` allein reichte dagegen
  // NICHT: es schaltet nur den einen Weg ab, dieser hier bleibt offen.
  //
  // Deshalb: ohne Final-Meldung und ohne Nachtende wird gewartet. Kommt beides
  // nie, greift die Notbremse (`geduldAbgelaufen`) kurz vor Fensterende — die
  // Nachricht ist also weiterhin garantiert, nur eben mit einem Wert, der
  // stimmt.
  if (!geraetSagtFinal && wachSeitMin == null && !geduldAbgelaufen) {
    return {
      bereit: false,
      grund: `Gerät meldet die Nacht nicht als final (${sleepStatus ?? "kein Status"}) und es gibt noch kein Nachtende — ${sleepHours} h können ein Teilwert sein.`,
      neuerZustand,
    };
  }

  return {
    bereit: true,
    grund:
      wachSeitMin != null
        ? `Schlaf ${sleepHours} h abgeschlossen, seit ${Math.round(wachSeitMin)} Min wach.`
        : `Schlaf ${sleepHours} h ist seit ${Math.round(stabilSeit)} Min stabil — Nacht abgeschlossen.`,
    neuerZustand,
    // Nur wenn das Geraet die Nacht NICHT ausdruecklich bestaetigt hat. In der
    // Produktionshistorie sind das 6 von 90 Naechten — sie sind meistens
    // richtig, aber Garmin behaelt sich eine Korrektur vor, und dann soll der
    // Coach die Zahl nicht als Tatsache behauptet haben.
    ...(guete === "final" ? {} : { vorbehalt: vorbehaltstext(sleepHours, guete) }),
  };
}

/** Ein Satz fuer den Prompt — der Coach soll die Zahl nicht festnageln. */
function vorbehaltstext(stunden: number | null, guete: string): string {
  return guete === "unbekannt"
    ? `Die Quelle liefert keinen Status zum Schlafwert (${stunden} h) — behandle ihn als Richtwert, nicht als Messung.`
    : `Das Geraet hat die Nacht gewertet, aber NICHT bestaetigt (${stunden} h). Nenne die Zahl mit einem Halbsatz Vorbehalt, sie kann sich noch aendern.`;
}
