// Der Makroplan, Woche fuer Woche: Stunden, Fahrtage, wichtigste Einheit, Zahl je Art, Schwerpunkt.
//
// ── WARUM ES DAS GIBT (22.12.2026) ─────────────────────────────────────────
//
// Ein Athlet und der Coach einigten sich im Chat auf die naechsten Wochen ("KW 53: 8 h, zwei
// Fahrtage; KW 1: Entlastung, 5 h"). Der Plan stand danach nur in dieser einen Nachricht. Das
// Modell sieht vom Chat vier Tage, und daneben standen im Gedaechtnis und in den Anweisungen
// noch Vorgaben von vor zwei Monaten. Die Neuplanung hielt sich an die alten.
//
// Jetzt sind die Wochen Struktur im Wochenskelett (JSONB, `makroplan`). Eine neue Abmachung
// ueber eine Woche ERSETZT die alte derselben Woche, der Rest bleibt stehen.
//
// ── DER VORGEGEBENE PLAN (R-127) ───────────────────────────────────────────
//
// `von` sagt, wer die Woche vorgibt. Kommt sie von seinem Trainer oder von ihm selbst, ist sie
// eine ausdrueckliche Vorgabe und steht ueber der Lastbegrenzung (Rangfolge in
// lib/planAenderung.ts); ohne `von` haben die beiden sie im Gespraech abgemacht, und die Rampe aus
// dem, was er wirklich trainiert (lib/wochenumfang.ts), geht vor.
//
// Eine Woche seines Trainers ueberschreibt niemand: will der Athlet etwas anderes, steht es als
// Abweichung daneben (Soll, Ist, Tag, seine Worte). Beides bleibt sichtbar, und keine Pruefung
// dreht zurueck, was er so wollte. Die Wettkaempfe stehen in `races`, nie hier.
//
// Rein, ohne Datenbank und ohne Importe ausser der Zeit und den Woertern der Regeln:
// lib/skeleton.ts laedt diese Datei.

import type { MakroAbweichung, MakroUrheber, MakroWas, RegelEinheit, SkelettMakroWoche, SkelettWochenregel, TrainingSkeleton, Wochentag } from "@/db/schema";
import { EINHEIT_NAME, FOLGE_TAGE, REGEL_EINHEITEN, anzahlText } from "./festeRegeln";
import { shiftIsoDate, wochenMontag } from "./time";

/** Ein Jahr im Voraus genuegt, und ein Tippfehler im Datum fuellt das JSON nicht. */
export const MAKRO_WOCHEN_MAX = 52;
/** Um so viel darf eine Woche von den abgemachten Stunden abweichen, bevor es ein Befund ist. Startwert. */
export const MAKRO_TOLERANZ = 0.2;

export type Makroplan = NonNullable<TrainingSkeleton["makroplan"]>;

const TAGE: readonly Wochentag[] = ["Mo", "Di", "Mi", "Do", "Fr", "Sa", "So"];
const istTag = (v: unknown): v is string => typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(`${v}T00:00:00Z`));
const text = (v: unknown, max: number) => (typeof v === "string" && v.trim() ? v.trim().slice(0, max) : undefined);
const objekt = (v: unknown) => (v && typeof v === "object" ? (v as Record<string, unknown>) : null);
const ganz = (v: unknown, max: number) => (v != null && Number.isInteger(Number(v)) && Number(v) >= 0 && Number(v) <= max ? Number(v) : undefined);
const stundenAus = (v: unknown) => (v != null && Number.isFinite(Number(v)) && Number(v) >= 0 && Number(v) <= 40 ? Math.round(Number(v) * 10) / 10 : undefined);

function wocheAus(roh: unknown): SkelettMakroWoche | null {
  const o = objekt(roh);
  const tag = o?.montag ?? o?.woche;
  if (!o || !istTag(tag)) return null;
  // Irgendein Tag der Woche genuegt: "ab Donnerstag" meint dieselbe Woche.
  const w: SkelettMakroWoche = { montag: wochenMontag(tag) };
  const stunden = stundenAus(o.stunden);
  if (stunden != null) w.stunden = stunden;
  const zahlen = objekt(o.anzahl);
  const fahrtage = ganz(o.fahrtage, 7) ?? ganz(zahlen?.mx, 7);
  if (fahrtage != null) w.fahrtage = fahrtage;
  const anker = objekt(o.anker);
  if (anker && REGEL_EINHEITEN.includes(anker.art as RegelEinheit)) {
    const minuten = ganz(anker.minuten, 900);
    const wochentag = TAGE.find((t) => t === anker.tag);
    w.anker = { art: anker.art as RegelEinheit, ...(minuten ? { minuten } : {}), ...(wochentag ? { tag: wochentag } : {}) };
  }
  const anzahl: Partial<Record<RegelEinheit, number>> = {};
  for (const e of REGEL_EINHEITEN) {
    const n = e === "mx" ? undefined : ganz(zahlen?.[e], 14);
    if (n != null) anzahl[e] = n;
  }
  if (Object.keys(anzahl).length > 0) w.anzahl = anzahl;
  const schwerpunkt = text(o.schwerpunkt, 80);
  if (schwerpunkt) w.schwerpunkt = schwerpunkt;
  const notiz = text(o.notiz, 200);
  if (notiz) w.notiz = notiz;
  // Eine Woche ohne jede Aussage ist keine Abmachung.
  if (Object.keys(w).length === 1) return null;
  if (o.von === "trainer" || o.von === "athlet") w.von = o.von;
  return w;
}

const istWas = (v: unknown): v is MakroWas =>
  typeof v === "string" && (v === "stunden" || v === "fahrtage" || v === "anker" || REGEL_EINHEITEN.includes(v.replace(/^folge-/, "") as RegelEinheit));

export function normalisiereMakroplan(roh: unknown): Makroplan | null {
  const o = objekt(roh);
  if (!o) return null;
  const je = new Map<string, SkelettMakroWoche>();
  for (const r of Array.isArray(o.wochen) ? o.wochen : []) {
    const w = wocheAus(r);
    if (w) je.set(w.montag, w);
  }
  if (je.size === 0) return null;
  const wochen = [...je.values()].sort((a, b) => a.montag.localeCompare(b.montag)).slice(-MAKRO_WOCHEN_MAX);
  const abweichungen = new Map<string, MakroAbweichung>();
  for (const r of Array.isArray(o.abweichungen) ? o.abweichungen : []) {
    const a = objekt(r);
    const soll = Number(a?.soll);
    const ist = Number(a?.ist);
    if (!a || !istWas(a.was) || !istTag(a.am) || !Number.isFinite(soll) || !Number.isFinite(ist) || soll === ist) continue;
    if (!wochen.some((w) => w.montag === a.montag)) continue;
    const wortlaut = text(a.wortlaut, 200);
    abweichungen.set(`${a.montag}|${a.was}`, { montag: a.montag as string, was: a.was, soll, ist, am: a.am, ...(wortlaut ? { wortlaut } : {}) });
  }
  return { am: istTag(o.am) ? o.am : wochen[0].montag, wochen, ...(abweichungen.size > 0 ? { abweichungen: [...abweichungen.values()] } : {}) };
}

/** Der Anker als eine Zahl, damit er sich vergleichen laesst: seine Minuten, ohne Dauer 1. */
export const ankerSoll = (a: NonNullable<SkelettMakroWoche["anker"]>) => a.minuten ?? 1;

/** Was der Athlet an einer Woche seines Trainers anders will: die Woche bleibt, die Zahlen stehen daneben. */
function danebenGestellt(trainer: SkelettMakroWoche, neu: SkelettMakroWoche, am: string, wortlaut?: string) {
  const basis: SkelettMakroWoche = { ...trainer };
  const genannt = new Set<MakroWas>();
  const abweichungen: MakroAbweichung[] = [];
  const halte = (was: MakroWas, soll: number, ist: number) => {
    genannt.add(was);
    if (soll !== ist) abweichungen.push({ montag: trainer.montag, was, soll, ist, am, ...(wortlaut ? { wortlaut } : {}) });
  };
  for (const was of ["stunden", "fahrtage"] as const) {
    const ist = neu[was];
    if (ist == null) continue;
    if (trainer[was] == null) basis[was] = ist;
    else halte(was, trainer[was], ist);
  }
  for (const [e, ist] of Object.entries(neu.anzahl ?? {}) as [RegelEinheit, number][]) {
    const soll = trainer.anzahl?.[e];
    if (soll == null) basis.anzahl = { ...basis.anzahl, [e]: ist };
    else halte(e, soll, ist);
  }
  if (neu.anker && !trainer.anker) basis.anker = neu.anker;
  else if (neu.anker && trainer.anker) halte("anker", ankerSoll(trainer.anker), neu.anker.art === trainer.anker.art ? (neu.anker.minuten ?? ankerSoll(trainer.anker)) : 0);
  if (neu.schwerpunkt && !trainer.schwerpunkt) basis.schwerpunkt = neu.schwerpunkt;
  if (neu.notiz && neu.notiz !== trainer.notiz) basis.notiz = [trainer.notiz, neu.notiz].filter(Boolean).join("; ");
  return { basis, genannt, abweichungen };
}

/**
 * Neue Wochen in den Bestand: jede genannte Woche ersetzt die alte ganz, die uebrigen bleiben. Nur
 * eine Woche seines Trainers bleibt stehen, solange nicht der Trainer sie aendert.
 * Vergangene Wochen fallen dabei weg (vier bleiben als Verlauf), sonst waechst die Liste ewig.
 */
export function mergeMakroplan(alt: Makroplan | null | undefined, neu: readonly unknown[], entfernen: readonly string[], heute: string, wortlaut?: string): Makroplan | null {
  const weg = new Set(entfernen.filter(istTag).map((t) => wochenMontag(t)));
  const abWann = shiftIsoDate(wochenMontag(heute), -28);
  const wochen = new Map((alt?.wochen ?? []).filter((w) => !weg.has(w.montag) && w.montag >= abWann).map((w) => [w.montag, w]));
  let abweichungen = alt?.abweichungen ?? [];
  for (const roh of neu) {
    const w = wocheAus(roh);
    if (!w) continue;
    const bestand = wochen.get(w.montag);
    if (bestand?.von === "trainer" && w.von !== "trainer") {
      const d = danebenGestellt(bestand, w, heute, wortlaut);
      wochen.set(w.montag, d.basis);
      abweichungen = [...abweichungen.filter((a) => a.montag !== w.montag || !d.genannt.has(a.was)), ...d.abweichungen];
    } else {
      wochen.set(w.montag, w);
      abweichungen = abweichungen.filter((a) => a.montag !== w.montag);
    }
  }
  return normalisiereMakroplan({ am: heute, wochen: [...wochen.values()], abweichungen: abweichungen.filter((a) => wochen.has(a.montag)) });
}

/** Weitere Abweichungen, die er ausdruecklich so wollte (aus einer Planaenderung im Chat). */
export const mitAbweichungen = (plan: Makroplan, neu: readonly MakroAbweichung[]): Makroplan => normalisiereMakroplan({ ...plan, abweichungen: [...(plan.abweichungen ?? []), ...neu] }) ?? plan;

/** Die Woche des Makroplans, in der dieser Tag liegt — oder null. */
export const makroWocheAm = (plan: Makroplan | null | undefined, datum: string): SkelettMakroWoche | null =>
  plan?.wochen.find((w) => w.montag === wochenMontag(datum)) ?? null;

/** Was in dieser Woche gilt: das Soll und, wenn er davon abweichen wollte, auch alles bis dorthin. */
export function sollBereich(plan: Makroplan | null | undefined, montag: string, was: MakroWas, soll: number): { von: number; bis: number } {
  const a = plan?.abweichungen?.find((x) => x.montag === montag && x.was === was);
  return { von: Math.min(soll, a?.ist ?? soll), bis: Math.max(soll, a?.ist ?? soll) };
}

/** So viele Tage in Folge wollte er in dieser Woche ausdruecklich, trotz seiner Folge-Regel (lib/festeRegelnPruefung.ts). */
export const folgeErlaubtAus = (plan: Makroplan | null | undefined) => (regelId: string, datum: string): number | null =>
  plan?.abweichungen?.find((a) => a.was === regelId && a.montag === wochenMontag(datum))?.ist ?? null;

/** Geben sein Trainer oder er selbst vor, wie viel diese Woche traegt (Stunden, Dauer der wichtigsten Einheit)? Dort kuerzt der Code nichts still. */
export function umfangVorgegeben(plan: Makroplan | null | undefined, datum: string): boolean {
  const w = makroWocheAm(plan, datum);
  return w?.von != null && (w.stunden != null || w.anker?.minuten != null);
}

const SPORT_DER_EINHEIT: Partial<Record<RegelEinheit, string>> = { lauf: "laufsport", rad: "radsport", schwimmen: "schwimmen", fussball: "fussball" };

/**
 * Die Zahl je Art als Wochenregeln dieser einen Woche, fuer den Wochenvertrag (lib/wochenvertrag.ts
 * wendeRegelnAn): sonst traegt das Kraft-Netz zwei Krafteinheiten ein, wo der Plan eine vorsieht.
 */
export function wochenregelnAusMakroplan(plan: Makroplan | null | undefined, montag: string): SkelettWochenregel[] {
  const w = makroWocheAm(plan, montag);
  if (!w?.anzahl) return [];
  const rahmen = { ab: w.montag, bis: shiftIsoDate(w.montag, 6), grund: w.von === "trainer" ? "Plan seines Trainers" : "Makroplan" };
  return (Object.entries(w.anzahl) as [RegelEinheit, number][]).flatMap(([e, n]): SkelettWochenregel[] => {
    const gilt = sollBereich(plan, w.montag, e, n);
    if (e === "kraft") return [{ typ: "kraft", min: gilt.von, ...rahmen }];
    // Ein Fahrtag ist fuer den Vertrag selbst ein Reiz: er kommt zu den harten Einheiten dazu.
    if (e === "hart") return [{ typ: "qualitaet", min: gilt.von, max: gilt.bis + (w.fahrtage == null ? 0 : sollBereich(plan, w.montag, "fahrtage", w.fahrtage).bis), ...rahmen }];
    const sport = SPORT_DER_EINHEIT[e];
    return sport && gilt.von > 0 ? [{ typ: "sport", sport, min: gilt.von, ...rahmen }] : [];
  });
}

/** Die Minuten einer VORGEGEBENEN Woche (Trainer oder Athlet): sie gehen der Lastbegrenzung vor. Sonst null. */
export function vorgabeMinuten(plan: Makroplan | null | undefined, datum: string): number | null {
  const w = makroWocheAm(plan, datum);
  return w?.von && w.stunden != null ? Math.round(sollBereich(plan, w.montag, "stunden", w.stunden).bis * 60) : null;
}

const tagMonat = (iso: string) => `${iso.slice(8, 10)}.${iso.slice(5, 7)}.`;
/** Die wichtigste Einheit in Worten: "lange Einheit, 150 min am Sa". */
export const ankerText = (a: NonNullable<SkelettMakroWoche["anker"]>): string =>
  `${EINHEIT_NAME[a.art].replace(/^eine /, "")}${a.minuten ? `, ${a.minuten} min` : ""}${a.tag ? ` am ${a.tag}` : ""}`;

/**
 * Der Inhalt einer Woche in Worten: "8 h, 2 Fahrtage, Grundlage". Auch der Athlet liest ihn (/plan):
 * eine Abweichung steht mit beiden Zahlen da ("4 Fahrtage statt 2, gewünscht am 24.12.").
 */
export function makroInhalt(w: SkelettMakroWoche, abweichungen: readonly MakroAbweichung[] = []): string {
  const hier = abweichungen.filter((a) => a.montag === w.montag);
  const mit = (was: MakroWas, soll: number, wort: (n: number) => string) => {
    const a = hier.find((x) => x.was === was);
    return a ? `${wort(a.ist)} statt ${soll}, gewünscht am ${tagMonat(a.am)}` : wort(soll);
  };
  const anker = w.anker ? hier.find((a) => a.was === "anker") : undefined;
  return [
    w.stunden != null ? mit("stunden", w.stunden, (n) => `${n} h`) : null,
    w.fahrtage != null ? mit("fahrtage", w.fahrtage, (n) => anzahlText(n, "mx")) : null,
    w.anker
      ? `wichtigste Einheit: ${ankerText(w.anker)}${anker ? ` (${anker.ist > 1 ? `${anker.ist} min` : "fällt aus"}, gewünscht am ${tagMonat(anker.am)})` : ""}`
      : null,
    ...(Object.entries(w.anzahl ?? {}) as [RegelEinheit, number][]).map(([e, soll]) => mit(e, soll, (n) => anzahlText(n, e))),
    ...hier.filter((a) => a.was.startsWith("folge-")).map((a) => `${a.ist} ${FOLGE_TAGE[a.was.slice(6) as RegelEinheit]} hintereinander statt höchstens ${a.soll}, gewünscht am ${tagMonat(a.am)}`),
    w.schwerpunkt ?? null,
    w.notiz ?? null,
  ]
    .filter(Boolean)
    .join(", ");
}

/** Eine Woche mit Datum: "Woche ab 2026-12-28: 8 h, 2 Fahrtage, Grundlage". */
export const makroWocheText = (w: SkelettMakroWoche, abweichungen?: readonly MakroAbweichung[]): string => `Woche ab ${w.montag}: ${makroInhalt(w, abweichungen)}`;

const URHEBER: Record<MakroUrheber, string> = { trainer: " [Vorgabe seines Trainers]", athlet: " [von ihm vorgegeben]" };
const zeilen = (plan: Makroplan, wochen: readonly SkelettMakroWoche[]) => wochen.map((w) => `- ${makroWocheText(w, plan.abweichungen)}${w.von ? URHEBER[w.von] : ""}`).join("\n");

/** Der Block fuer den Kontext des Coachs: ab der laufenden Woche. */
export function makroplanBlock(plan: Makroplan | null | undefined, heute?: string): string {
  const wochen = (plan?.wochen ?? []).filter((w) => !heute || w.montag >= wochenMontag(heute));
  if (!plan || wochen.length === 0) return "";
  return (
    `Makroplan (abgemacht am ${plan.am}, gilt vor jeder aelteren Vorgabe zu Wochenstunden oder Fahrtagen in Gedaechtnis und Anweisungen):\n` +
    zeilen(plan, wochen) +
    (wochen.some((w) => w.von === "trainer")
      ? "\nWill er von einer Woche seines Trainers abweichen, frag EINMAL «Ist das mit dem Trainer abgesprochen?». Danach fuehrst du es aus; das Werkzeug vermerkt die Abweichung."
      : "")
  );
}

/** Der Auftrag an den Neuaufbau: die Wochen dieses Plans. */
export function makroplanAuftrag(plan: Makroplan | null | undefined, von: string, bis: string): string {
  const wochen = (plan?.wochen ?? []).filter((w) => w.montag <= bis && shiftIsoDate(w.montag, 6) >= von);
  if (!plan || wochen.length === 0) return "";
  const vorgegeben = wochen.some((w) => w.von);
  return (
    `\n\n## Makroplan (mit dem Athleten abgemacht am ${plan.am})\n` +
    zeilen(plan, wochen) +
    `\nHalte dich an Stunden, Zahl der Fahrtage${wochen.some((w) => w.anker) ? ", wichtigste Einheit" : ""}${wochen.some((w) => w.anzahl) ? ", Zahl der Einheiten je Art" : ""} und Schwerpunkt je Woche. ` +
    `Er gilt vor jeder aelteren Vorgabe dazu in Gedaechtnis, Anweisungen und Wortlaut. ` +
    (vorgegeben ? "Eine Woche mit dem Vermerk «Vorgabe seines Trainers» oder «von ihm vorgegeben» geht auch dem Wochenumfang oben vor. " : "") +
    `${vorgegeben ? "Sonst gilt: erlaubt" : "Erlaubt"} der Wochenumfang oben weniger Minuten, gilt der Wochenumfang.`
  );
}

// ── DIE PRUEFUNG (Validator 27) ──────────────────────────────────────────────

/** Was in einer Woche steht. Der Aufrufer zaehlt (lib/planSanity.ts makroBefundeFuer). */
export type MakroIst = {
  montag: string;
  /** Hat jeder Tag ab heute eine Zeile? Nur dann fehlt etwas; zu viel ist es auch vorher. */
  vollstaendig: boolean;
  fahrtage: number;
  /** Davon ab heute. Fehlt = nicht gezaehlt. */
  fahrtageOffen?: number;
  minuten: number | null;
  /** Die Grenze der Woche (lib/wochenumfang.ts): zu wenige Stunden zaehlen nicht, wenn sie sie verlangt. */
  grenzeMin?: number | null;
  /** In einer Krankheitswoche ist weniger immer richtig. */
  krank?: boolean;
  /** Einheiten je Art aus `anzahl`; `offen`: davon ab heute, also noch zu aendern. */
  anzahl?: Partial<Record<RegelEinheit, { ist: number; offen: number }>>;
  /** Die laengste Einheit von der Art des Ankers (am verlangten Wochentag), null = keine. */
  anker?: { minuten: number | null } | null;
};

export type MakroBefund = {
  montag: string;
  art: "fahrtage" | "stunden" | "anzahl" | "anker";
  was: MakroWas;
  soll: number;
  ist: number;
  zuViel: boolean;
  von?: MakroUrheber;
  text: string;
  athletenText: string;
};

/**
 * Weicht eine Woche vom Makroplan ab? Fahrtage und Einheiten je Art zaehlen genau, die Stunden auf
 * ein Fuenftel, und die wichtigste Einheit steht im Plan. Was er ausdruecklich anders wollte
 * (`abweichungen`), ist kein Befund mehr.
 */
export function makroBefunde(plan: Makroplan | null | undefined, wochen: readonly MakroIst[]): MakroBefund[] {
  const out: MakroBefund[] = [];
  for (const w of wochen) {
    const soll = makroWocheAm(plan, w.montag);
    if (!soll) continue;
    const trainer = soll.von === "trainer";
    const ab = tagMonat(w.montag);
    const abgemacht = (n: string | number) => (trainer ? `im Plan seines Trainers sind es ${n}` : `abgemacht sind ${n} (Makroplan)`);
    const dirAbgemacht = (n: number, wort = String(n)) => (trainer ? `im Plan deines Trainers ${n === 1 ? "ist es" : "sind es"} ${wort}` : `abgemacht ${n === 1 ? "ist" : "sind"} ${wort}`);
    const melde = (b: Omit<MakroBefund, "montag" | "von">) => out.push({ montag: w.montag, ...(soll.von ? { von: soll.von } : {}), ...b });
    /** Zu viel oder zu wenig gegenueber dem, was gilt? `offen` 0: es ist geschehen, daran aendert kein Plan etwas. */
    const zaehle = (was: MakroWas, n: number, ist: number, offen: number | undefined): "viel" | "wenig" | null => {
      const gilt = sollBereich(plan, w.montag, was, n);
      if (ist > gilt.bis && offen !== 0) return "viel";
      return ist < gilt.von && w.vollstaendig && !w.krank ? "wenig" : null;
    };

    if (soll.fahrtage != null) {
      const lage = zaehle("fahrtage", soll.fahrtage, w.fahrtage, w.fahrtageOffen);
      if (lage) {
        melde({
          art: "fahrtage",
          was: "fahrtage",
          soll: soll.fahrtage,
          ist: w.fahrtage,
          zuViel: lage === "viel",
          text: `Woche ab ${w.montag}: ${w.fahrtage} Fahrtage geplant, ${abgemacht(soll.fahrtage)}. Plane genau die abgemachte Zahl; erfinde keinen Fahrtag, den er nicht genannt hat.`,
          athletenText: `In der Woche ab ${ab} ${w.fahrtage === 1 ? "steht 1 Fahrtag" : `stehen ${w.fahrtage} Fahrtage`} im Plan, ${dirAbgemacht(soll.fahrtage)}.`,
        });
      }
    }
    for (const [e, n] of Object.entries(soll.anzahl ?? {}) as [RegelEinheit, number][]) {
      const z = w.anzahl?.[e];
      const lage = z ? zaehle(e, n, z.ist, z.offen) : null;
      if (!z || !lage) continue;
      melde({
        art: "anzahl",
        was: e,
        soll: n,
        ist: z.ist,
        zuViel: lage === "viel",
        text: `Woche ab ${w.montag}: ${anzahlText(z.ist, e)} geplant, ${abgemacht(n)}. ${lage === "viel" ? "Nimm heraus, was darueber liegt." : "Trag ein, was fehlt."}`,
        athletenText: `In der Woche ab ${ab} ${z.ist > 1 ? "stehen" : "steht"} ${anzahlText(z.ist, e)} im Plan, ${dirAbgemacht(n)}.`,
      });
    }
    if (soll.anker && w.vollstaendig && !w.krank) {
      const ziel = ankerSoll(soll.anker);
      const gilt = sollBereich(plan, w.montag, "anker", ziel).von;
      const da = w.anker?.minuten ?? null;
      const zuKurz = da != null && da < gilt * (1 - MAKRO_TOLERANZ) && gilt - da > 15;
      if (gilt > 0 && (!w.anker || zuKurz)) {
        const was = ankerText(soll.anker);
        melde({
          art: "anker",
          was: "anker",
          soll: ziel,
          ist: w.anker ? (da ?? 0) : 0,
          zuViel: false,
          text: `Woche ab ${w.montag}: die wichtigste Einheit ${zuKurz ? `ist nur ${da} min lang` : "fehlt"} (${was}, ${trainer ? "Plan seines Trainers" : "Makroplan"}). Sie geht jeder anderen vor: trag sie so ein und nimm den Platz aus den lockeren.`,
          athletenText: `In der Woche ab ${ab} ${zuKurz ? `ist die wichtigste Einheit nur ${da} Minuten lang` : "fehlt die wichtigste Einheit"}${trainer ? " aus dem Plan deines Trainers" : ""} (${was}).`,
        });
      }
    }
    if (soll.stunden != null && w.minuten != null) {
      const gilt = sollBereich(plan, w.montag, "stunden", soll.stunden);
      const oben = gilt.bis * 60;
      const unten = w.grenzeMin != null ? Math.min(gilt.von * 60, w.grenzeMin) : gilt.von * 60;
      const zuViel = w.minuten > oben * (1 + MAKRO_TOLERANZ) && w.minuten - oben > 30;
      const zuWenig = w.vollstaendig && !w.krank && w.minuten < unten * (1 - MAKRO_TOLERANZ) && unten - w.minuten > 30;
      if (zuViel || zuWenig) {
        const ist = Math.round((w.minuten / 60) * 10) / 10;
        melde({
          art: "stunden",
          was: "stunden",
          soll: soll.stunden,
          ist,
          zuViel,
          text: `Woche ab ${w.montag}: ${ist} h geplant, ${abgemacht(`${soll.stunden} h`)}. ${zuViel ? "Kuerze lockere Einheiten." : "Fuell mit lockerer Grundlage auf."}`,
          athletenText: `Die Woche ab ${ab} hat ${ist} Stunden statt der ${trainer ? `${soll.stunden} im Plan deines Trainers` : `abgemachten ${soll.stunden}`}.`,
        });
      }
    }
  }
  return out;
}
