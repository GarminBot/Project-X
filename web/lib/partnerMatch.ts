/**
 * Passt ein gemeinsames Training an diesem Tag? — die Kernlogik des
 * Trainingspartner-Features (AUFTRAG-TRAININGSPARTNER.md, Abschnitt 5).
 *
 * REIN: kein Import aus der Datenbank, kein Netz, keine Zeitzone. Eingabe je
 * Tag und Athlet sind Kategorie, geplante Dauer und Verschiebbarkeit; Ausgabe
 * ist ein Urteil plus ein Satz. Wer die Plaene laedt und die Eingaben baut,
 * steht in lib/partner.ts — dort laeuft der Vergleich serverseitig, und
 * angezeigt wird nur das Ergebnis (E1: keiner sieht den Plan des anderen).
 *
 * DER SATZ, AN DEM ALLES HAENGT: gleicher Termin, gleiche Struktur, EIGENE
 * Intensitaet. "Dasselbe Training" fuer zwei Athleten ist trainings-
 * wissenschaftlich fast immer falsch (verschiedene Schwellen, Zyklusphasen,
 * Ueberlastungslagen) — und bei unterschiedlichem Niveau landen beide in Zone
 * 3, dem Bereich, der am meisten kostet und am wenigsten bringt.
 */

import { sessionTypAusText } from "./gating";
import type { GemeinsamTyp } from "./partnerTermine";
import { wochentagIso } from "./tagesbloecke";

/** Wie ein Plantag fuer den Vergleich einzuordnen ist. */
export type Kategorie = "locker" | "hart" | "lang" | "kraft" | "ruhe" | "wettkampf" | "fix" | "kein-plan";

/**
 * Wie leicht der Athlet seine Einheit an diesem Tag verschieben koennte —
 * entscheidet, ob "nur mit Umplanung" realistisch ist.
 *
 *   leicht      lockerer Tag ohne Skelett-Rolle
 *   schwer      Schluesseltag laut Skelett, harte Einheit, vereinbarter Tag
 *   fest        fester Termin (Vereinstraining), Wettkampf
 *   geschuetzt  Ruhetag — nie als Verhandlungsmasse anbieten
 *   gesperrt    die Ueberlastungslage sagt "reduzieren" — nicht verhandelbar
 */
export type Verschiebbarkeit = "leicht" | "schwer" | "fest" | "geschuetzt" | "gesperrt";

export type TagLage = {
  kategorie: Kategorie;
  dauerMin: number | null;
  verschiebbar: Verschiebbarkeit;
};

export type Urteil = "passt" | "knapp" | "umplanen" | "offen" | "nein";

export const URTEIL_LABEL: Record<Urteil, string> = {
  passt: "passt",
  knapp: "passt knapp",
  umplanen: "nur mit Umplanung",
  offen: "möglich, ohne Abgleich",
  nein: "passt nicht",
};

export type MatchErgebnis = {
  urteil: Urteil;
  /** Ein Satz fuer die Anzeige — ohne die Einheit des anderen zu verraten. */
  satz: string;
  /** Welche Struktur die Verabredung bekommen sollte. null bei "nein". */
  typ: GemeinsamTyp | null;
};

/** Ab dieser Dauer ist eine Z1/Z2-Einheit "lang" (kein eigener Session-Typ, sondern Typ UND Dauer). */
export const LANG_AB_MIN = 90;

/** Bis zu diesem Unterschied gelten zwei lange Einheiten als "aehnlich lang". */
export const AEHNLICH_LANG_MIN = 30;

/**
 * Kategorie einer Planzeile — aus Session-Typ und Dauer, mit dem Titel als
 * Rueckfall fuer Altbestand ohne sessionTyp (dieselbe Ableitung wie das Gate).
 */
export function kategorieAus(e: {
  sessionTyp?: string | null;
  durationMin?: number | null;
  title?: string | null;
  detail?: string | null;
}): Kategorie {
  const typ = e.sessionTyp ?? sessionTypAusText(e.title ?? "", e.detail ?? null);
  switch (typ) {
    case "ruhe":
      return "ruhe";
    case "wettkampf":
      return "wettkampf";
    case "fix":
      return "fix";
    case "kraft":
      return "kraft";
    case "hit":
    case "schwelle":
      return "hart";
    default: {
      const lang =
        (e.durationMin != null && e.durationMin >= LANG_AB_MIN) ||
        /longrun|long run|langer lauf|längerer lauf|laengerer lauf|lange ausfahrt/i.test(e.title ?? "");
      return lang ? "lang" : "locker";
    }
  }
}

/**
 * Verschiebbarkeit eines Tages. Die Reihenfolge ist die Rangfolge: was
 * gesperrt ist, bleibt gesperrt, auch wenn es sonst leicht waere.
 */
export function verschiebbarkeit(e: {
  kategorie: Kategorie;
  /** Skelett-Rolle des Wochentags (R-35), wenn es ein Skelett gibt. */
  skelettRolle?: string | null;
  /** Im Gespraech vereinbart (pinned). */
  vereinbart?: boolean | null;
  /** Ueberlastungslage "reduzieren" bzw. Gate "reduzieren" fuer diesen Tag. */
  reduzieren?: boolean;
}): Verschiebbarkeit {
  if (e.kategorie === "fix" || e.kategorie === "wettkampf") return "fest";
  if (e.kategorie === "ruhe") return "geschuetzt";
  if (e.reduzieren) return "gesperrt";
  if (e.skelettRolle === "schluessel" || e.kategorie === "hart" || e.vereinbart) return "schwer";
  return "leicht";
}

/** Wer keinen Plan hat (E10), ist fuer den Vergleich "offen" — der Termin funktioniert trotzdem. */
export function ohnePlan(): TagLage {
  return { kategorie: "kein-plan", dauerMin: null, verschiebbar: "leicht" };
}

function belegt(k: Kategorie): boolean {
  return k === "ruhe" || k === "wettkampf" || k === "fix";
}

function darfUmplanen(v: Verschiebbarkeit): boolean {
  return v === "leicht" || v === "schwer";
}

/**
 * Die Matrix aus Abschnitt 5 — symmetrisch, beide Richtungen ergeben dasselbe.
 *
 *   Du \ Er   locker     hart       lang                 Kraft
 *   locker    passt      umplanen   knapp                nein
 *   hart      umplanen   passt      nein                 nein
 *   lang      knapp      nein       passt bei aehnl. D.  nein
 *   Kraft     nein       nein       nein                 passt
 *   Ruhetag / Wettkampf / fester Termin: nein (geschuetzt bzw. belegt)
 *
 * Die SAETZE verraten die Einheit des anderen nicht (E1): "einer locker, einer
 * hart" wuerde bei bekannter eigener Einheit die fremde offenlegen. Gezeigt
 * wird, was fuer das Paar gilt.
 */
export function vergleiche(ich: TagLage, er: TagLage): MatchErgebnis {
  // Ruhetag, Wettkampf, fester Termin: belegt oder geschuetzt — auf beiden
  // Seiten, auch wenn die andere keinen Plan hat.
  if (belegt(ich.kategorie)) {
    return {
      urteil: "nein",
      satz:
        ich.kategorie === "ruhe"
          ? "Dein Plan sieht einen Ruhetag vor — der ist geschützt."
          : "An diesem Tag hast du schon einen festen Termin oder Wettkampf.",
      typ: null,
    };
  }
  if (belegt(er.kategorie)) {
    return { urteil: "nein", satz: "Bei deinem Freund ist der Tag belegt.", typ: null };
  }

  // E10: kein Plan auf einer Seite — der Termin funktioniert, der Abgleich nicht.
  if (ich.kategorie === "kein-plan" || er.kategorie === "kein-plan") {
    const wer =
      ich.kategorie === "kein-plan" && er.kategorie === "kein-plan"
        ? "Ihr habt beide"
        : ich.kategorie === "kein-plan"
          ? "Du hast"
          : "Dein Freund hat";
    return {
      urteil: "offen",
      satz: `${wer} für diesen Tag noch keinen Plan — möglich, aber ohne Abgleich.`,
      typ: "locker",
    };
  }

  const a = ich.kategorie;
  const b = er.kategorie;
  const paar = new Set([a, b]);

  if (a === b) {
    if (a === "locker") return { urteil: "passt", satz: "Passt gut — Tempo ist verhandelbar, ihr könnt zusammen laufen.", typ: "locker" };
    if (a === "hart") {
      return {
        urteil: "passt",
        satz: "Passt — gleiche Struktur, jeder in seinen eigenen Zonen, an der Pause wieder treffen.",
        typ: "hart",
      };
    }
    if (a === "kraft") return { urteil: "passt", satz: "Passt — beide Kraft, gemeinsam im Gym.", typ: "kraft" };
    // lang / lang: bei aehnlicher Dauer passt es, sonst knapp.
    const aehnlich =
      ich.dauerMin == null || er.dauerMin == null || Math.abs(ich.dauerMin - er.dauerMin) <= AEHNLICH_LANG_MIN;
    return aehnlich
      ? { urteil: "passt", satz: "Passt — beide lang und ähnlich lang unterwegs.", typ: "lang" }
      : { urteil: "knapp", satz: "Passt knapp — beide lang, aber unterschiedlich lang; der Kürzere steigt früher aus.", typ: "lang" };
  }

  if (paar.has("kraft")) {
    return { urteil: "nein", satz: "Kraft und Ausdauer am selben Tag — keine gemeinsame Aktivität.", typ: null };
  }
  if (paar.has("locker") && paar.has("lang")) {
    return {
      urteil: "knapp",
      satz: "Passt knapp — die Dauer unterscheidet sich; der gemeinsame Teil klappt, danach trennt ihr euch.",
      typ: "locker",
    };
  }
  if (paar.has("hart") && paar.has("lang")) {
    return { urteil: "nein", satz: "Hart und lang passen nicht zusammen.", typ: null };
  }
  // locker / hart: nur mit Umplanung — und nur, wenn einer verschieben kann.
  if (darfUmplanen(ich.verschiebbar) || darfUmplanen(er.verschiebbar)) {
    return {
      urteil: "umplanen",
      satz: "Nur mit Umplanung — die Einheiten passen an diesem Tag nicht zusammen, einer von euch müsste umstellen.",
      typ: "locker",
    };
  }
  return { urteil: "nein", satz: "Die Einheiten passen an diesem Tag nicht zusammen, und keiner kann verschieben.", typ: null };
}

/** Rangfolge fuer die Anzeige: die besten Tage zuerst. */
export const URTEIL_RANG: Record<Urteil, number> = { passt: 0, knapp: 1, offen: 2, umplanen: 3, nein: 4 };

// ── VERFUEGBARKEIT: WANN BEIDE KOENNEN ──────────────────────────────────────

export type Fenster = {
  /** ISO-Wochentage 1 = Mo … 7 = So. */
  weekdays: number[];
  /** "HH:MM"; beide null = den ganzen Tag. */
  startTime: string | null;
  endTime: string | null;
};

export type Zeitspanne = { von: string; bis: string };

function minuten(v: string): number {
  const [h, m] = v.split(":").map(Number);
  return h * 60 + m;
}

function uhr(min: number): string {
  return `${String(Math.floor(min / 60)).padStart(2, "0")}:${String(min % 60).padStart(2, "0")}`;
}

function spanne(f: Fenster): { von: number; bis: number } {
  return {
    von: f.startTime ? minuten(f.startTime) : 0,
    bis: f.endTime ? minuten(f.endTime) : 24 * 60,
  };
}

/** Mindestens so lang muss die Ueberschneidung sein, damit der Tag zaehlt. */
export const MINDEST_FENSTER_MIN = 30;

/**
 * Die groesste Ueberschneidung zweier Verfuegbarkeiten an einem Wochentag —
 * null, wenn nicht BEIDE den Tag anbieten oder das Fenster kuerzer als 30 Min
 * ist. Das ist die Datenschutzgrenze (E4): verglichen wird nur, was beide
 * angeboten haben.
 */
export function schnittFenster(meine: Fenster[], seine: Fenster[], wochentag: number): Zeitspanne | null {
  let bestes: { von: number; bis: number } | null = null;
  for (const m of meine) {
    if (!m.weekdays.includes(wochentag)) continue;
    const a = spanne(m);
    for (const s of seine) {
      if (!s.weekdays.includes(wochentag)) continue;
      const b = spanne(s);
      const von = Math.max(a.von, b.von);
      const bis = Math.min(a.bis, b.bis);
      if (bis - von < MINDEST_FENSTER_MIN) continue;
      if (!bestes || bis - von > bestes.bis - bestes.von) bestes = { von, bis };
    }
  }
  return bestes ? { von: uhr(bestes.von), bis: uhr(bestes.bis) } : null;
}

/** Die Tage im Zeitraum, an denen beide koennen — mit dem gemeinsamen Fenster. */
export function gemeinsameTage(opts: {
  von: string;
  tage: number;
  meine: Fenster[];
  seine: Fenster[];
}): { datum: string; fenster: Zeitspanne }[] {
  const heraus: { datum: string; fenster: Zeitspanne }[] = [];
  const [j, m, t] = opts.von.split("-").map(Number);
  for (let i = 0; i < Math.min(opts.tage, 60); i++) {
    const datum = new Date(Date.UTC(j, m - 1, t + i)).toISOString().slice(0, 10);
    const fenster = schnittFenster(opts.meine, opts.seine, wochentagIso(datum));
    if (fenster) heraus.push({ datum, fenster });
  }
  return heraus;
}

/** Vorschlag fuer die Startzeit einer Verabredung: der Anfang des Fensters, auf Viertelstunde gerundet. */
export function startVorschlag(f: Zeitspanne): string {
  const von = minuten(f.von);
  const gerundet = Math.ceil(von / 15) * 15;
  return uhr(Math.min(gerundet, minuten(f.bis) - MINDEST_FENSTER_MIN));
}
