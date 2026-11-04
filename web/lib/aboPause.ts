// Abo pausieren — die Regeln (03.11.2026).
//
// ── WAS ENTSCHIEDEN IST ─────────────────────────────────────────────────────
//
// Fynn: "man soll ein abo pausieren können. zumbeispiel über den winter oder
// so. dann geht natürlich nichts mehr, aber danach läuft halt noch das
// beständige abo weiter. synchronisiert wird es noch, aber keine ki aufrufe wo
// geld kosten würden". Aus drei Entwuerfen gewaehlt (nicht neu aufrollen):
//
//   - A „Zeit anhaengen“: die Pause beginnt heute oder an einem Wunschtag, die
//     bezahlten Tage, die dabei ungenutzt bleiben, haengen hinten an. Die
//     naechste Zahlung verschiebt sich um die Laenge der Pause — gleich fuer
//     Monats- und Jahresabo.
//   - hoechstens sechs Monate,
//   - wieder aktivieren per Knopf im Chat, mit einer Bestaetigung,
//   - eine Erinnerung drei Tage vor dem Ende und ein neuer Plan danach.
//
// ── WIE STRIPE ES TRAEGT ────────────────────────────────────────────────────
//
// Ueber trial_end mit proration_behavior "none", nicht ueber pause_collection.
// Genau diesen Weg nennt Stripe fuer "die verbleibenden Tage im vorherigen
// Zyklus, die bereits bezahlt wurden" (docs.stripe.com/billing/subscriptions/
// billing-cycle), und er setzt den Abrechnungsanker auf das neue Ende — auch
// im flexiblen Modus, in dem unsere Abos laufen ("trial_end aktualisieren.
// Dadurch wird der Anker auf das neue Ende der Testphase gesetzt",
// billing-mode/compare). pause_collection liesse die Perioden weiterlaufen:
// beim Jahresabo stuende nach drei Monaten Pause ein unbezahltes Jahr da.
// Stripes eigene Pause (POST /subscriptions/:id/pause) ist eine Vorschau
// (2026-07-29.preview) und fehlt im SDK.
//
// Die Pause selbst (von wann bis wann der Coach ruht) steht als Metadatum an
// der Subscription, geschrieben vom selben Aufruf (PAUSE_METADATEN). Damit
// bleibt Stripe die Wahrheit, und der Webhook kopiert sie wie alles andere.
//
// Rein: kein Netz, keine Datenbank. Gerechnet wird in Kalendertagen der Zone
// des Athleten — eine Pause "bis 3. Februar" endet dort um Mitternacht.

import { aboAktiv, aboEndeSatz, aboPausiert, aboPauseGeplant, datumText, PREISE, type AboZustand } from "./abo";
import { ABO_AKTIVIEREN_MARKER } from "./chatMarker";
import { ortszeitZuDate, shiftIsoDate, zonenTeile } from "./time";

/** Laengste Pause (Entscheid Fynn, 03.11.2026). */
export const PAUSE_MAX_MONATE = 6;
/** Kuerzeste Pause — darunter lohnt sich das Hin und Her mit der Zahlung nicht. */
export const PAUSE_MIN_TAGE = 7;
/** So viele Tage vor dem Ende kommt die Erinnerung (Entscheid Fynn). */
export const PAUSE_ERINNERUNG_TAGE = 3;

/** Die Schluessel an der Stripe-Subscription. Ein leerer Wert loescht sie bei Stripe. */
export const PAUSE_METADATEN = { ab: "pause_ab", bis: "pause_bis" } as const;

export type PauseAblehnung =
  | "kein-abo"
  | "gekuendigt"
  | "gekuendigt-ohne-tage"
  | "verlaengerung"
  | "schon-pausiert"
  | "keine-pause"
  | "datum"
  | "ab-vergangen"
  | "ab-zu-spaet"
  | "bis-vergangen"
  | "zu-kurz"
  | "zu-lang";

export const PAUSE_ABLEHNUNG_TEXT: Record<PauseAblehnung, string> = {
  "kein-abo": "Pausieren geht nur mit einem laufenden Abo.",
  gekuendigt: "Dein Abo ist gekündigt und endet ohnehin — pausieren geht nur bei einem Abo, das weiterläuft.",
  // Telegram zeigt den Satz in einer eigenen Nachricht, nicht im kurzen
  // Hinweis am Knopf: er sagt, was zu tun ist.
  "gekuendigt-ohne-tage":
    "Dein Abo ist gekündigt und endet mit der Pause — bezahlte Tage sind keine mehr offen. Willst du früher zurück, nimm zuerst die Kündigung zurück: auf der Abo-Seite unter „Abo verwalten“.",
  verlaengerung: "Dein Abo verlängert sich gerade. Versuch es in ein paar Minuten nochmals.",
  "schon-pausiert": "Für dein Abo ist schon eine Pause vereinbart. Ändern kannst du ihr Ende.",
  "keine-pause": "Dein Abo ist nicht pausiert.",
  datum: "Bitte gib ein gültiges Datum an.",
  "ab-vergangen": "Die Pause kann frühestens heute beginnen.",
  "ab-zu-spaet": "Die Pause muss beginnen, bevor deine bezahlte Zeit endet — sonst würde dazwischen verlängert.",
  "bis-vergangen": "Das Ende der Pause muss in der Zukunft liegen.",
  "zu-kurz": `Eine Pause dauert mindestens ${PAUSE_MIN_TAGE} Tage.`,
  "zu-lang": `Eine Pause dauert höchstens ${PAUSE_MAX_MONATE} Monate.`,
};

type Ablehnung = { ok: false; grund: PauseAblehnung };

const ISO = /^\d{4}-\d{2}-\d{2}$/;

function alsDatum(wert: Date | string | null | undefined): Date | null {
  if (wert == null) return null;
  const d = wert instanceof Date ? wert : new Date(wert);
  return Number.isFinite(d.getTime()) ? d : null;
}

/** Ein ISO-Tag, den es wirklich gibt — "2026-02-30" faellt durch. */
function istTag(iso: string): boolean {
  if (!ISO.test(iso)) return false;
  return shiftIsoDate(iso, 0) === iso;
}

/** Kalendertage zwischen zwei ISO-Tagen. */
function tageZwischen(vonIso: string, bisIso: string): number {
  const utc = (s: string) => {
    const [y, m, d] = s.split("-").map(Number);
    return Date.UTC(y, m - 1, d);
  };
  return Math.round((utc(bisIso) - utc(vonIso)) / 86_400_000);
}

/** n Monate spaeter, am selben Tag — oder am letzten des Monats (31.08. + 6 = 28.02.). */
export function plusMonate(iso: string, n: number): string {
  const [y, m, d] = iso.split("-").map(Number);
  const ziel = new Date(Date.UTC(y, m - 1 + n, 1));
  const letzter = new Date(Date.UTC(ziel.getUTCFullYear(), ziel.getUTCMonth() + 1, 0)).getUTCDate();
  ziel.setUTCDate(Math.min(d, letzter));
  return ziel.toISOString().slice(0, 10);
}

/** Mitternacht dieses Tages in der Zone des Athleten. */
export function mitternacht(iso: string, zone: string): Date {
  const d = ortszeitZuDate(`${iso}T00:00`, zone);
  if (!d) throw new Error(`Kein Zeitpunkt fuer ${iso} in ${zone}`);
  return d;
}

/**
 * Die bezahlten Tage ab `abIso` bis zum Ende der Periode. Endet die Periode
 * nicht um Mitternacht (ein Abo ohne Testphase verlaengert sich zur Uhrzeit
 * des Abschlusses), zaehlt ihr letzter Tag ganz — lieber einen halben Tag
 * schenken als einen abziehen. In Kalendertagen, damit die Zeitumstellung
 * keinen Tag dazuzaehlt oder verschluckt.
 */
function bezahlteTageAb(abIso: string, periodeEnde: Date, zone: string): number {
  const ende = zonenTeile(periodeEnde, zone);
  return Math.max(0, tageZwischen(abIso, ende.iso) + (ende.minuten > 0 ? 1 : 0));
}

export type PausePlan = {
  /** Erster Pausentag (ISO, Zone des Athleten) — ab dessen Mitternacht ruht der Coach. */
  abIso: string;
  /** Der Tag, an dem der Coach zurueck ist (ISO) — die Pause endet an dessen Mitternacht. */
  bisIso: string;
  ab: Date;
  bis: Date;
  /** Bezahlte Tage, die durch die Pause ungenutzt bleiben und hinten anhaengen. */
  gutschriftTage: number;
  /** Naechste Zahlung (ISO) — zugleich das neue trial_end bei Stripe. */
  zahlungIso: string;
  zahlung: Date;
  /**
   * Das Abo ist gekuendigt: an `zahlung` endet es, statt zu zahlen. Stripe
   * bekommt dann dasselbe Datum als cancel_at (lib/stripe.ts setzeAboTestphase).
   */
  gekuendigt: boolean;
};

export type Rahmen = {
  heute: string;
  /** Spaetester erster Pausentag: der letzte Tag der bezahlten Zeit. */
  spaetestens: string;
};

/**
 * Darf dieses Abo eine neue Pause bekommen — und in welchem Rahmen?
 *
 * Nur ein laufendes, nicht gekuendigtes Abo, an dem gerade keine Pause
 * haengt. Die Pause muss beginnen, bevor die bezahlte Zeit endet: begaenne
 * sie danach, laege eine Verlaengerung dazwischen, die der Athlet mit der
 * Testphase gar nicht mehr bezahlen wuerde.
 */
export function pauseRahmen(abo: AboZustand | null | undefined, zone: string, jetzt: Date = new Date()): { ok: true; rahmen: Rahmen } | Ablehnung {
  if (!abo?.subscriptionId || !abo.status || !["active", "trialing"].includes(abo.status) || !aboAktiv(abo, jetzt)) {
    return { ok: false, grund: "kein-abo" };
  }
  if (abo.kuendigt) return { ok: false, grund: "gekuendigt" };
  if (aboPausiert(abo, jetzt) || aboPauseGeplant(abo, jetzt)) return { ok: false, grund: "schon-pausiert" };
  const ende = alsDatum(abo.bis);
  if (!ende || ende.getTime() <= jetzt.getTime()) return { ok: false, grund: "verlaengerung" };
  const heute = zonenTeile(jetzt, zone).iso;
  // Der letzte Tag, der noch voll bezahlt ist: endet die Periode um
  // Mitternacht, ist es der Vortag; der Tag des Endes selbst geht auch noch
  // (dann haengt nichts an).
  const spaetestens = zonenTeile(ende, zone).iso;
  return { ok: true, rahmen: { heute, spaetestens: spaetestens < heute ? heute : spaetestens } };
}

/** Ab wann bis wann — und wann danach die naechste Zahlung kommt. */
export function planePause(p: {
  abo: AboZustand | null | undefined;
  abIso: string;
  bisIso: string;
  zone: string;
  jetzt?: Date;
}): { ok: true; plan: PausePlan } | Ablehnung {
  const jetzt = p.jetzt ?? new Date();
  const r = pauseRahmen(p.abo, p.zone, jetzt);
  if (!r.ok) return r;
  if (!istTag(p.abIso) || !istTag(p.bisIso)) return { ok: false, grund: "datum" };
  if (p.abIso < r.rahmen.heute) return { ok: false, grund: "ab-vergangen" };
  if (p.abIso > r.rahmen.spaetestens) return { ok: false, grund: "ab-zu-spaet" };
  const fehler = laengeFehler(p.abIso, p.bisIso);
  if (fehler) return { ok: false, grund: fehler };
  const gutschriftTage = bezahlteTageAb(p.abIso, alsDatum(p.abo!.bis)!, p.zone);
  // Ein gekuendigtes Abo hat pauseRahmen schon abgelehnt.
  return { ok: true, plan: baue(p.abIso, p.bisIso, gutschriftTage, p.zone, false) };
}

function laengeFehler(abIso: string, bisIso: string): PauseAblehnung | null {
  if (tageZwischen(abIso, bisIso) < PAUSE_MIN_TAGE) return "zu-kurz";
  if (bisIso > plusMonate(abIso, PAUSE_MAX_MONATE)) return "zu-lang";
  return null;
}

function baue(abIso: string, bisIso: string, gutschriftTage: number, zone: string, gekuendigt: boolean): PausePlan {
  const zahlungIso = shiftIsoDate(bisIso, gutschriftTage);
  return {
    abIso,
    bisIso,
    ab: mitternacht(abIso, zone),
    bis: mitternacht(bisIso, zone),
    gutschriftTage,
    zahlungIso,
    zahlung: mitternacht(zahlungIso, zone),
    gekuendigt,
  };
}

/** Die vereinbarte Pause, wie sie am Abo haengt — mit den Tagen, die hinten anhaengen. */
function bestehendePause(abo: AboZustand, zone: string): { abIso: string; bisIso: string; gutschriftTage: number } | null {
  const ab = alsDatum(abo.pauseAb);
  const bis = alsDatum(abo.pauseBis);
  const ende = alsDatum(abo.bis);
  if (!ab || !bis || !ende) return null;
  const abIso = zonenTeile(ab, zone).iso;
  const bisIso = zonenTeile(bis, zone).iso;
  // Was zwischen dem Ende der Pause und der naechsten Zahlung liegt, sind die
  // angehaengten Tage. Aus Stripes trial_end gelesen, nicht gespeichert: haengt
  // jemand im Dashboard Tage an, gilt das hier mit.
  return { abIso, bisIso, gutschriftTage: bezahlteTageAb(bisIso, ende, zone) };
}

/** Das Ende einer vereinbarten oder laufenden Pause verschieben (laenger oder kuerzer). */
export function planePauseEnde(p: {
  abo: AboZustand | null | undefined;
  bisIso: string;
  zone: string;
  jetzt?: Date;
}): { ok: true; plan: PausePlan } | Ablehnung {
  const jetzt = p.jetzt ?? new Date();
  if (!p.abo || !(aboPausiert(p.abo, jetzt) || aboPauseGeplant(p.abo, jetzt))) return { ok: false, grund: "keine-pause" };
  if (!istTag(p.bisIso)) return { ok: false, grund: "datum" };
  const alt = bestehendePause(p.abo, p.zone);
  if (!alt) return { ok: false, grund: "keine-pause" };
  const heute = zonenTeile(jetzt, p.zone).iso;
  if (p.bisIso <= heute) return { ok: false, grund: "bis-vergangen" };
  const fehler = laengeFehler(alt.abIso, p.bisIso);
  if (fehler) return { ok: false, grund: fehler };
  // Gekuendigt waehrend der Pause: das Ende wandert mit, und das Abo endet
  // nach den angehaengten Tagen — wie vorher, nur spaeter oder frueher.
  return { ok: true, plan: baue(alt.abIso, p.bisIso, alt.gutschriftTage, p.zone, p.abo.kuendigt) };
}

export type ReaktivierungsPlan = {
  /** "zuruecknehmen": die Pause hat noch nicht begonnen. "frueher": sie laeuft, der Athlet kommt frueher zurueck. */
  art: "zuruecknehmen" | "frueher";
  gutschriftTage: number;
  /** Naechste Zahlung (ISO). Bei `sofort` ist es heute. */
  zahlungIso: string;
  /** Neues trial_end — oder "jetzt": Stripe beendet die Testphase und bucht sofort ab. */
  zahlung: Date | "jetzt";
  sofort: boolean;
  /** Gekuendigt: an `zahlung` endet das Abo, statt zu zahlen (wie PausePlan.gekuendigt). */
  gekuendigt: boolean;
};

/**
 * Was „Abo wieder aktivieren“ bedeutet.
 *
 * Vor dem Beginn: die Pause faellt weg, die naechste Zahlung ist wieder die
 * alte. Waehrend der Pause: der Coach ist sofort zurueck, und die angehaengten
 * Tage zaehlen ab heute — erst danach wird gezahlt. Hingen keine Tage an (die
 * Pause begann am Ende der bezahlten Zeit), wird heute gezahlt.
 *
 * Gekuendigt: dasselbe, nur endet das Abo dort, wo sonst gezahlt wuerde. Ohne
 * angehaengte Tage gaebe es dann nichts mehr zu nutzen, ohne neu zu zahlen —
 * und die Zahlung hat der Athlet mit der Kuendigung abbestellt. Dann zuerst
 * die Kuendigung zuruecknehmen.
 */
export function planeReaktivierung(p: { abo: AboZustand | null | undefined; zone: string; jetzt?: Date }): { ok: true; plan: ReaktivierungsPlan } | Ablehnung {
  const jetzt = p.jetzt ?? new Date();
  if (!p.abo) return { ok: false, grund: "keine-pause" };
  const laeuft = aboPausiert(p.abo, jetzt);
  if (!laeuft && !aboPauseGeplant(p.abo, jetzt)) return { ok: false, grund: "keine-pause" };
  const alt = bestehendePause(p.abo, p.zone);
  if (!alt) return { ok: false, grund: "keine-pause" };
  const gekuendigt = p.abo.kuendigt;
  if (!laeuft) {
    const zahlungIso = shiftIsoDate(alt.abIso, alt.gutschriftTage);
    return {
      ok: true,
      plan: { art: "zuruecknehmen", gutschriftTage: alt.gutschriftTage, zahlungIso, zahlung: mitternacht(zahlungIso, p.zone), sofort: false, gekuendigt },
    };
  }
  const heute = zonenTeile(jetzt, p.zone).iso;
  if (alt.gutschriftTage < 1) {
    if (gekuendigt) return { ok: false, grund: "gekuendigt-ohne-tage" };
    return { ok: true, plan: { art: "frueher", gutschriftTage: 0, zahlungIso: heute, zahlung: "jetzt", sofort: true, gekuendigt } };
  }
  const zahlungIso = shiftIsoDate(heute, alt.gutschriftTage);
  return {
    ok: true,
    plan: { art: "frueher", gutschriftTage: alt.gutschriftTage, zahlungIso, zahlung: mitternacht(zahlungIso, p.zone), sofort: false, gekuendigt },
  };
}

// ── TEXTE ──────────────────────────────────────────────────────────────────
//
// Alle mit dem Betrag des eigenen Plans und echten Daten — ein Satz, der eine
// Zahlung ankuendigt, nennt immer Tag und Betrag. Ein gekuendigtes Abo
// kuendigt keine Zahlung an, sondern sein Ende: "Nächste Zahlung am …" waere
// dort eine falsche Drohung.

function betrag(abo: Pick<AboZustand, "plan"> | null | undefined): string {
  return abo?.plan ? `${PREISE[abo.plan].chf} CHF` : "der Abo-Betrag";
}

function tage(n: number): string {
  return `${n} ${n === 1 ? "bezahlter Tag hängt" : "bezahlte Tage hängen"}`;
}

/** Die Zusammenfassung vor dem Bestaetigen und danach. */
export function pauseZusammenfassung(plan: PausePlan, abo: Pick<AboZustand, "plan"> | null | undefined): string {
  const anhang = plan.gutschriftTage > 0 ? ` ${tage(plan.gutschriftTage)} hinten an.` : "";
  const pause = `Pause vom ${datumText(plan.abIso)} bis ${datumText(plan.bisIso)}: der Coach ruht, deine Trainings werden weiter synchronisiert`;
  if (plan.gekuendigt) return `${pause}.${anhang} ${aboEndeSatz(plan.zahlungIso)}`;
  return `${pause}, und es wird nichts belastet.${anhang} Nächste Zahlung am ${datumText(plan.zahlungIso)} (${betrag(abo)}).`;
}

/** Was „Abo wieder aktivieren“ kostet — der Satz ueber dem Bestaetigungsknopf. */
export function reaktivierungsText(plan: ReaktivierungsPlan, abo: Pick<AboZustand, "plan"> | null | undefined): string {
  if (plan.gekuendigt) {
    return `${plan.art === "zuruecknehmen" ? "Die Pause fällt weg." : "Ab sofort läuft dein Abo wieder."} ${aboEndeSatz(plan.zahlungIso)}`;
  }
  if (plan.art === "zuruecknehmen") {
    return `Die Pause fällt weg, dein Abo läuft normal weiter. Nächste Zahlung am ${datumText(plan.zahlungIso)} (${betrag(abo)}).`;
  }
  if (plan.sofort) return `Ab sofort läuft dein Abo wieder. Heute werden ${betrag(abo)} belastet.`;
  return `Ab sofort läuft dein Abo wieder. Nächste Zahlung: ${datumText(plan.zahlungIso)}, ${betrag(abo)}.`;
}

/** Die Bestaetigung danach. */
export function reaktiviertText(plan: ReaktivierungsPlan, abo: Pick<AboZustand, "plan"> | null | undefined): string {
  if (plan.art === "zuruecknehmen") {
    const danach = plan.gekuendigt ? aboEndeSatz(plan.zahlungIso) : `Nächste Zahlung am ${datumText(plan.zahlungIso)} (${betrag(abo)}).`;
    return `Erledigt — die Pause ist gestrichen. ${danach}`;
  }
  const zahlung = plan.gekuendigt
    ? aboEndeSatz(plan.zahlungIso)
    : plan.sofort
      ? `${betrag(abo)} sind belastet.`
      : `Nächste Zahlung: ${datumText(plan.zahlungIso)}, ${betrag(abo)}.`;
  return `Dein Abo läuft wieder — schön, dass du zurück bist. ${zahlung} Ich stelle dir gleich einen neuen Plan zusammen.`;
}

/**
 * Die automatische Antwort, wenn der Athlet waehrend der Pause schreibt —
 * ohne Modell. Der Marker wird je Kanal zum Knopf (lib/chatMarker.ts).
 */
export function pauseAntwort(bisIso: string): string {
  return `Dein Abo ist bis ${datumText(bisIso)} pausiert, deshalb antworte ich gerade nicht. Deine Trainings werden weiter synchronisiert.\n\n${ABO_AKTIVIEREN_MARKER}`;
}

/** Derselbe Satz ohne Knopf — wo es keinen Chat gibt (Aufnahme im Browser, Essensfoto, Fehlermeldung). */
export function pauseHinweis(bisIso: string): string {
  return `Dein Abo ist bis ${datumText(bisIso)} pausiert — bis dahin ruht der Coach. Wieder aktivieren kannst du es auf der Abo-Seite.`;
}

/**
 * Die Erinnerung vor dem Ende — ohne Modell. `rest` ist der Abstand zum Ende
 * in Tagen: verpasst der Takt den dritten Tag, sagt sie am zweiten "in 2 Tagen".
 */
export function pauseErinnerungText(p: {
  bisIso: string;
  zahlungIso: string;
  rest: number;
  abo: Pick<AboZustand, "plan"> | null | undefined;
  /** Waehrend der Pause gekuendigt: am Zahltag endet das Abo. */
  gekuendigt?: boolean;
}): string {
  const wann = p.rest === 1 ? "Morgen" : `In ${p.rest} Tagen`;
  const link = "\n\n[[link: Abo öffnen | /abo#pause]]";
  if (p.gekuendigt && p.zahlungIso <= p.bisIso) {
    // Keine Tage angehaengt: mit der Pause endet das Abo, der Coach kommt nicht zurueck.
    return `${wann}, am ${datumText(p.bisIso)}, endet deine Pause — und mit ihr dein gekündigtes Abo. Belastet wird nichts mehr. Willst du weitermachen, nimm die Kündigung auf der Abo-Seite unter „Abo verwalten“ zurück.${link}`;
  }
  const danach = p.gekuendigt ? aboEndeSatz(p.zahlungIso) : `Nächste Zahlung am ${datumText(p.zahlungIso)} (${betrag(p.abo)}).`;
  return `${wann}, am ${datumText(p.bisIso)}, ist deine Pause vorbei. Dann bin ich wieder da und stelle dir einen neuen Plan zusammen. ${danach} Länger pausieren oder früher zurück geht auf der Abo-Seite.${link}`;
}

/** Ist die Erinnerung faellig? Ab drei Tage vor dem Ende, bis zum Vortag. */
export function erinnerungFaellig(p: {
  abo: AboZustand | null | undefined;
  zone: string;
  jetzt?: Date;
}): { bisIso: string; zahlungIso: string; rest: number; gekuendigt: boolean } | null {
  const jetzt = p.jetzt ?? new Date();
  if (!p.abo || !aboPausiert(p.abo, jetzt)) return null;
  const bis = alsDatum(p.abo.pauseBis);
  const ende = alsDatum(p.abo.bis);
  if (!bis || !ende) return null;
  const heute = zonenTeile(jetzt, p.zone).iso;
  const bisIso = zonenTeile(bis, p.zone).iso;
  const rest = tageZwischen(heute, bisIso);
  if (rest < 1 || rest > PAUSE_ERINNERUNG_TAGE) return null;
  return { bisIso, zahlungIso: zonenTeile(ende, p.zone).iso, rest, gekuendigt: p.abo.kuendigt };
}
