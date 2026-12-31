// Ein Anstoss zum Neuaufbau geht nie verloren (30.11.2026).
//
// ── DER ANLASS ──────────────────────────────────────────────────────────────
// Konto 9bb8c1ed, 30.11.2026, 17:35-17:47: zehn Aenderungen der Sportarten auf /profil. Die
// erste stiess einen Neuaufbau an, die naechsten innert 90 Sekunden verwarf die Sperre in
// deferPlanRegeneration («vor 1s bereits angestossen»). Der laufende Neuaufbau hatte seine
// Eingaben aber schon VOR diesen Klicks gelesen: um 17:37 sah er nur Radsport und baute einen
// reinen Velo-Plan, um 17:46 nur Laufsport und baute einen reinen Laufplan. Das Wieder-
// Ankreuzen Sekunden spaeter ging verloren, bis die Planpflege um 18:01 nachholte. Dieselbe
// Sperre verschluckte um 17:47 den Auftrag aus dem Chat, obwohl der Coach dem Athleten schon
// «der Plan wird jetzt neu erstellt» geschrieben hatte.
//
// ── DIE REGEL ───────────────────────────────────────────────────────────────
// Ein Anstoss traegt seinen Zeitpunkt (`angestossenUm`, NACH dem Schreiben des Ausloesers).
// Er gilt als erledigt, sobald ein Neuaufbau seine Eingaben DANACH gelesen hat:
//   - ein fertiger Lauf mit Anker (plan_last_regenerated_at, der Stand beim Lesen) danach, oder
//   - ein laufender Lauf, der die Sperre (plan_regen_claimed_at) danach genommen hat — auf ihn
//     wird gewartet; scheitert er (ein Fehler steht seit seinem Beginn), plant dieser Anstoss
//     nicht noch einmal (sonst vervielfachte ein Ausfall des Modells die Versuche), die
//     Planpflege holt nach wie bisher. Gibt er die Sperre ohne neuen Anker und ohne Fehler frei,
//     war er kein Neuaufbau (die Saat des Standardplans, eine Wochenplanung, die nicht mehr dran
//     ist) — dann plant der Anstoss selbst. Sonst ginge ausgerechnet der erste Plan nach der
//     Einrichtung verloren: das Dashboard saet den Standardplan unter derselben Sperre (Review
//     30.11.2026).
// Sonst wartet er, bis kein Lauf mehr die Sperre haelt, und plant selbst. Mehrere Anstoesse
// waehrend eines Laufs ergeben danach GENAU einen Nachlauf: wer die Sperre zuerst bekommt,
// plant, die anderen sehen ihn und sind erledigt.
//
// ── DIE RUHE ────────────────────────────────────────────────────────────────
// Solange auf /profil geklickt wird, ist jeder gelesene Stand ein Zwischenstand. Ein Anstoss
// plant deshalb erst, wenn die planungsrelevanten Einstellungen (settings_changed_at) seit
// RUHE_MS still sind. Zehn Klicks ergeben so einen Neuaufbau mit dem letzten Stand.
//
// Rein, ohne Import: die Entscheidung je Blick auf die Datenbank. Die Schleife mit Datenbank,
// Warten und Neuaufbau steht in lib/plan.ts (planeNachAnstoss).

/** So lange gilt ein vermerkter Versuch ohne Ergebnis als laufend. Der laengste gemessene brauchte fuenfeinhalb Minuten. */
export const NEUAUFBAU_LAEUFT_MS = 10 * 60_000;
/** So lange muessen die Einstellungen still sein, bevor ein Anstoss plant. */
export const ANSTOSS_RUHE_MS = 20_000;
/** So oft schaut ein wartender Anstoss nach. */
export const ANSTOSS_TAKT_MS = 3_000;
/**
 * Laenger wartet ein Anstoss nicht (ein Neuaufbau braucht 30-70 Sekunden, mit langsamem
 * Anbieter selten mehr). Danach bleibt es der Planpflege — sie sieht geaenderte Einstellungen
 * an settings_changed_at (lib/plan.ts planRefreshNeed).
 */
export const ANSTOSS_WARTEN_MAX_MS = 5 * 60_000;

export type AnstossLage = {
  /** plan_regen_claimed_at: ein Lauf haelt die Sperre seit dann. */
  sperreSeit: Date | null;
  /** plan_last_regenerated_at: der Stand, den der letzte ERFOLGREICHE Lauf gelesen hat. */
  anker: Date | null;
  /**
   * plan_umgeplant_am: der Stand der letzten Umplanung EINER Woche (lib/umplanungAblauf.ts). Sie erledigt nur
   * einen Anstoss, der selbst klein ist — ein grosser wartet auf den Neuaufbau, sonst ginge er verloren.
   */
  umgeplantAm?: Date | null;
  /** settings_changed_at: die letzte planungsrelevante Aenderung der Einstellungen. */
  einstellungenAm: Date | null;
  /**
   * plan_last_attempt_at, wenn daneben ein Fehler steht (plan_last_regeneration_error): wann der
   * letzte Neuaufbau gescheitert ist. null ohne Fehler. Fehlt der Wert, gilt null.
   */
  fehlerAm?: Date | null;
  /** plan_last_attempt_at: der letzte vermerkte Versuch, auch einer, der noch laeuft. */
  versuchAm?: Date | null;
};

/**
 * Wird der Plan gerade neu gemacht, oder gleich? Dann haelt ein Lauf die Sperre, oder ein Versuch ist juenger als
 * der letzte fertige Stand und hat noch kein Ergebnis.
 */
export function laeuftNeuaufbau(lage: AnstossLage, jetzt: number, sperreGiltMs: number): boolean {
  const seit = lage.sperreSeit?.getTime();
  if (seit != null && jetzt - seit < sperreGiltMs) return true;
  const versuch = lage.versuchAm?.getTime();
  if (versuch == null || lage.fehlerAm != null || jetzt - versuch >= NEUAUFBAU_LAEUFT_MS) return false;
  return versuch > Math.max(lage.anker?.getTime() ?? 0, lage.umgeplantAm?.getTime() ?? 0);
}

export type AnstossSchritt =
  /** Ein Lauf hat die Eingaben nach dem Anstoss gelesen und ist fertig. */
  | { art: "erledigt" }
  /** Der Neuaufbau nach dem Anstoss ist gescheitert (ein Fehler steht seit seinem Beginn). */
  | { art: "verpasst" }
  /**
   * Warten: ein Lauf haelt die Sperre (`nachDemAnstoss`: er hat sie nach dem Anstoss genommen,
   * `sperreSeit` ist sein Beginn) oder es ist noch keine Ruhe.
   */
  | { art: "warten"; ms: number; grund: "lauf"; nachDemAnstoss: boolean; sperreSeit: number }
  | { art: "warten"; ms: number; grund: "ruhe"; nachDemAnstoss: false }
  /** Selbst planen. */
  | { art: "planen" };

/**
 * Was ein Anstoss jetzt tut — je Blick auf die Datenbank.
 *
 * `laufNachAnstossSeit`: der Beginn des letzten Laufs, den der Aufrufer die Sperre nach dem
 * Anstoss halten sah (null: keinen). Ist die Sperre frei, der Anker nicht weiter und steht ein
 * Fehler seit diesem Beginn, ist der Neuaufbau gescheitert — kein zweiter Versuch von hier.
 * Ohne Fehler war es keiner (Standardplan, Wochenplanung ohne Arbeit): weiter wie sonst.
 */
export function naechsterAnstossSchritt(
  lage: AnstossLage,
  angestossenUm: number,
  o: { jetzt: number; sperreGiltMs: number; laufNachAnstossSeit: number | null; ruheMs?: number; taktMs?: number; klein?: boolean },
): AnstossSchritt {
  const ruheMs = o.ruheMs ?? ANSTOSS_RUHE_MS;
  const taktMs = o.taktMs ?? ANSTOSS_TAKT_MS;
  const anker = lage.anker?.getTime() ?? null;
  // Strikt danach: ein Lauf, der in derselben Millisekunde las, gilt nicht — lieber einmal
  // zu viel geplant als eine Aenderung verloren.
  if (anker != null && anker > angestossenUm) return { art: "erledigt" };
  if (o.klein && lage.umgeplantAm && lage.umgeplantAm.getTime() > angestossenUm) return { art: "erledigt" };
  const sperre = lage.sperreSeit?.getTime() ?? null;
  const sperreAktiv = sperre != null && o.jetzt - sperre < o.sperreGiltMs;
  if (sperreAktiv) return { art: "warten", ms: taktMs, grund: "lauf", nachDemAnstoss: sperre! > angestossenUm, sperreSeit: sperre! };
  const fehler = lage.fehlerAm?.getTime() ?? null;
  if (o.laufNachAnstossSeit != null && fehler != null && fehler >= o.laufNachAnstossSeit) return { art: "verpasst" };
  const einst = lage.einstellungenAm?.getTime() ?? null;
  if (einst != null && o.jetzt - einst < ruheMs) {
    return { art: "warten", ms: Math.max(250, ruheMs - (o.jetzt - einst)), grund: "ruhe", nachDemAnstoss: false };
  }
  return { art: "planen" };
}

/**
 * Ein Anstoss, der noch nicht abgeschickt ist — weitere im selben Prozess fahren mit. Jeder
 * Anstoss registriert sein eigenes after() (lib/plan.ts deferPlanRegeneration): das erste, das
 * laeuft, schickt alles Offene ab, die anderen finden nichts mehr und schweigen. So wartet keiner
 * auf das Ende einer fremden Anfrage (einer langen Chat-Antwort), und keiner geht verloren, wenn
 * ein after() nie laeuft.
 */
export type OffenerAnstoss = {
  quellen: string[];
  forcePush: boolean;
  direktErzwingen: boolean;
  /** Die Umplanung der Woche reicht (lib/plan.ts deferUmplanung): nur, solange ALLE zusammengefassten klein sind. */
  klein: boolean;
  /** Der SPAETESTE Zeitpunkt der zusammengefassten Anstoesse: erst ein Lauf danach erledigt alle. */
  angestossenUm: number;
  /** Aus dem Gespraech: warum neu geplant wird, je Anstoss ein Satz fuer ihn. Dann sagt ihm danach eine Nachricht, was sich geaendert hat. */
  gruende?: string[];
};

/** Einen weiteren Anstoss in einen offenen aufnehmen — Freigabe fuer die Uhr und Direktweg zaehlen, wenn einer sie verlangt. */
export function nimmAnstossAuf(
  offen: OffenerAnstoss,
  neu: { quelle: string; forcePush: boolean; direktErzwingen: boolean; klein: boolean; angestossenUm: number; grund?: string | null },
): OffenerAnstoss {
  const gruende = [...new Set([...(offen.gruende ?? []), ...(neu.grund ? [neu.grund] : [])])];
  return {
    quellen: offen.quellen.includes(neu.quelle) ? offen.quellen : [...offen.quellen, neu.quelle],
    forcePush: offen.forcePush || neu.forcePush,
    direktErzwingen: offen.direktErzwingen || neu.direktErzwingen,
    klein: offen.klein && neu.klein,
    angestossenUm: Math.max(offen.angestossenUm, neu.angestossenUm),
    ...(gruende.length > 0 ? { gruende } : {}),
  };
}
