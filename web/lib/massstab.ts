// Woran die Nachricht nach dem Training misst: genau an der Groesse, die fuer diese Einheit
// fuehrt (R-145 und R-149, 24.12.2026).
//
// ── WARUM ES DAS GIBT ──────────────────────────────────────────────────────
//
// Eine Einheit gab ein Tempo UND eine Pulsgrenze vor. Der Athlet hielt das Tempo, der Puls lag
// darueber, und der Coach schrieb «zu hart». Der Fehler lag in der Vorgabe: beides zugleich ging
// nicht. Und wer sagt «lockere Laeufe nur noch nach Puls», wurde weiter am Tempo gemessen.
//
// Der CODE sagt deshalb, was fuehrt, ob es eingehalten ist und was nur Kontrolle war. Das Modell
// formuliert. Ohne Zahl im Plan sagt diese Datei nichts: dort fuehrt das Gefuehl.
//
// Rein, ohne Datenbank.

import type { VorgabeGroesse, WatchPlan } from "@/db/schema";
import { formatPace } from "./analyticsShaping";
import { zuHuegeligFuerTempo } from "./execution";
import { GROESSE_NAME, fuehrung, type ZielAngabe } from "./fuehrendeVorgabe";
import type { SessionTyp } from "./gating";
import { betrifftKadenz } from "./kadenz";
import { STARTWERTE } from "./startwerte";
import { istLeistungstest } from "./testOhneZiel";

export type Gemessen = {
  durationMin: number;
  distanceKm: number;
  avgHr?: number | null;
  avgPaceMinPerKm?: number | null;
  avgWatts?: number | null;
  /** Tritt- oder Schrittfrequenz, wie aufgezeichnet. */
  kadenz?: number | null;
  hoehenmeter?: number | null;
};

export type MassstabZeile = {
  title: string;
  detail?: string | null;
  sessionTyp?: SessionTyp | string | null;
  watchPlan?: Pick<WatchPlan, "steps"> | null;
};

type Stand = "eingehalten" | "haerter" | "ruhiger";
type Zahlgroesse = ZielAngabe["groesse"];

const wertVon = (g: Gemessen, groesse: Zahlgroesse): number | null => {
  if (groesse === "puls") return g.avgHr && g.avgHr > 0 ? g.avgHr : null;
  if (groesse === "watt") return g.avgWatts && g.avgWatts > 0 ? g.avgWatts : null;
  const pace = g.avgPaceMinPerKm ?? (g.distanceKm > 0 && g.durationMin > 0 ? g.durationMin / g.distanceKm : null);
  return pace ? pace * 60 : null;
};
const zeige = (groesse: Zahlgroesse, wert: number): string =>
  groesse === "tempo" ? formatPace(wert / 60) : groesse === "puls" ? `${Math.round(wert)} bpm` : `${Math.round(wert)} W`;

/** Alle Zielwerte einer Groesse als EIN Bereich: bei einem Negative Split die ganze Spanne. */
function bereich(ziele: readonly ZielAngabe[]): { von: number | null; bis: number | null } {
  const von = ziele.every((z) => z.von != null) ? Math.min(...ziele.map((z) => z.von!)) : null;
  const bis = ziele.every((z) => z.bis != null) ? Math.max(...ziele.map((z) => z.bis!)) : null;
  // Ein einzelner Wert («Puls um 130») ist ein Richtpunkt, kein Bereich der Breite null.
  if (von != null && von === bis) return { von: von * 0.95, bis: von * 1.05 };
  return { von, bis };
}

function standVon(groesse: Zahlgroesse, ziele: readonly ZielAngabe[], wert: number): Stand {
  const { von, bis } = bereich(ziele);
  const t = STARTWERTE.massstab.toleranzProzent[groesse] / 100;
  // Beim Tempo ist die kleinere Zahl die haertere.
  if (groesse === "tempo") return von != null && wert < von * (1 - t) ? "haerter" : bis != null && wert > bis * (1 + t) ? "ruhiger" : "eingehalten";
  return bis != null && wert > bis * (1 + t) ? "haerter" : von != null && wert < von * (1 - t) ? "ruhiger" : "eingehalten";
}

export type Massstab = {
  /** Die Zeilen fuer den Faktenblock. */
  fakten: string[];
  /** Warum ein «zu hart» oder «zu schnell» hier falsch waere, als Satz fuer das Modell. null: ein sachliches Urteil ist erlaubt. */
  keinTadel: string | null;
  /** Keine Tritt- oder Schrittfrequenz aufgezeichnet: kein Urteil dazu, weder Lob noch Kritik. */
  kadenzFehlt: boolean;
};

/**
 * Woran die Einheit gemessen wird. `festgelegt`: die feste Regel des Athleten fuer diese Einheit
 * (lib/festeRegelnPruefung.ts vorgabeRegelFuer). `zweifel`: warum die Schwelle hinter der Vorgabe
 * nicht sicher ist (lib/messbar.ts) — dann ist kein Lauf «zu hart». `pulsZweifel`: warum der Puls
 * dieser Einheit nicht geprueft ist (lib/pulsPruefung.ts, R-130) — dann gibt es keinen Verstoss
 * gegen eine Pulsgrenze.
 *
 * `keinTadel` und `kadenzFehlt` prueft lib/engines/tadel.ts am fertigen Text.
 */
export function massstab(
  plan: MassstabZeile | null | undefined,
  g: Gemessen,
  o: { festgelegt?: VorgabeGroesse | null; zweifel?: string | null; pulsZweifel?: string | null } = {},
): Massstab {
  const out: string[] = [];
  const kadenzFehlt = !(g.kadenz && g.kadenz > 0);
  const fertig = (keinTadel: string | null): Massstab => ({ fakten: out, keinTadel: o.zweifel ? "die Schwelle dahinter ist nicht gesichert." : keinTadel, kadenzFehlt });
  const typ = plan?.sessionTyp;
  if (plan && (istLeistungstest({ title: plan.title, sessionTyp: typ }) || typ === "ruhe" || typ === "kraft" || typ === "fix" || typ === "wettkampf")) return { fakten: out, keinTadel: null, kadenzFehlt };
  // Eine Vorgabe ohne Daten dazu ist keine Grundlage fuer ein Urteil (R-150).
  if (betrifftKadenz(plan?.detail ?? "") && kadenzFehlt) out.push("Kadenz: vorgegeben, aber nicht aufgezeichnet. Kein Urteil dazu und keine Aussage, ob er sie gehalten hat.");
  // Gilt auch fuer eine Einheit, die nicht im Plan stand.
  if (o.zweifel) out.push(`Die Schwelle hinter ${plan ? "der Vorgabe" : "seinen Zonen"} ist nicht gesichert (${o.zweifel}): nenn die Einheit nicht zu hart, zu schnell oder zu intensiv.`);
  if (!plan) return fertig(null);

  const f = fuehrung(plan, o.festgelegt);
  if (f.groesse === "gefuehl") {
    if (o.festgelegt) out.push("Massstab dieser Einheit ist sein Gefühl, so hat er es festgelegt. Kein Urteil an Puls, Tempo oder Watt.");
    return fertig(o.festgelegt ? "Massstab dieser Einheit ist sein Gefühl, so hat er es festgelegt." : null);
  }
  const groesse = f.groesse;
  const name = GROESSE_NAME[groesse];
  if (o.festgelegt) out.push(`Er steuert solche Einheiten nur nach ${name}, so hat er es festgelegt. Miss nur daran. Steht im Plan noch eine andere Zahl, gilt sie nicht.`);
  if (!f.ziel) return fertig(null);

  const ziele = f.alle;
  const vorgabe = ziele.map((z) => z.roh).join(" und ");
  const wert = wertVon(g, groesse);
  if (wert == null) {
    out.push(`Vorgabe war ${name} (${vorgabe}), aufgezeichnet ist davon nichts. Kein Urteil, ob er sie gehalten hat.`);
    return fertig(`vorgegeben war ${name}, und davon ist nichts aufgezeichnet.`);
  }
  const kontrolle = f.kontrolle.length > 0 ? ` ${[...new Set(f.kontrolle.map((k) => GROESSE_NAME[k.groesse]))].join(" und ")} (${f.kontrolle.map((k) => k.roh).join(", ")}) ist nur Kontrolle, nie ein Tadel.` : "";
  const ungeprueft = groesse === "puls" && o.pulsZweifel ? `Der Puls dieser Einheit ist nicht geprüft: ${o.pulsZweifel}. Kein Urteil, ob er zu hoch war; frag, wie es sich angefühlt hat.` : null;
  const PULS_OFFEN = "der Puls dieser Einheit ist nicht geprüft.";
  // Bei Intervallen stecken Einlaufen und Pausen im Schnitt.
  if (typ === "hit" || typ === "schwelle") {
    out.push(`Es führt ${name}: ${vorgabe}. ${ungeprueft ?? "Miss nur daran, an den Runden der Belastung, nicht am Schnitt."}${kontrolle}`);
    return fertig(ungeprueft ? PULS_OFFEN : null);
  }
  if (groesse === "tempo" && zuHuegeligFuerTempo(g.hoehenmeter, g.distanceKm)) {
    out.push(`Es führt Tempo: ${vorgabe}. Die Strecke war hügelig, das Tempo ist nicht vergleichbar: kein Urteil dazu.${kontrolle}`);
    return fertig("die Strecke war hügelig, das Tempo ist nicht vergleichbar.");
  }
  const s = standVon(groesse, ziele, wert);
  const gemessen = `Schnitt ${zeige(groesse, wert)}`;
  if (s === "haerter" && ungeprueft) {
    out.push(`Es führt ${name}: ${vorgabe}. ${gemessen}: darüber. ${ungeprueft}${kontrolle}`);
    return fertig(PULS_OFFEN);
  }
  out.push(
    s === "eingehalten"
      ? `Es führt ${name}: ${vorgabe}. ${gemessen}: EINGEHALTEN. Er hat alles richtig gemacht, kein Tadel wegen einer anderen Zahl.${kontrolle}`
      : s === "ruhiger"
        ? `Es führt ${name}: ${vorgabe}. ${gemessen}: ruhiger als vorgegeben. Bei einer lockeren Einheit ist das in Ordnung.${kontrolle}`
        : `Es führt ${name}: ${vorgabe}. ${gemessen}: ${o.zweifel ? "darüber, aber ohne Urteil (siehe oben)" : "härter als vorgegeben. Sag es ihm sachlich, als Beobachtung"}.${kontrolle}`,
  );
  if (s !== "haerter") {
    // Passten beide Zahlen nicht zusammen, war die Vorgabe falsch, nicht der Athlet.
    for (const k of [...new Set(f.kontrolle.map((x) => x.groesse))]) {
      const w = wertVon(g, k);
      const seine = f.kontrolle.filter((x) => x.groesse === k);
      if (w == null || (k === "puls" && o.pulsZweifel) || (k === "tempo" && zuHuegeligFuerTempo(g.hoehenmeter, g.distanceKm)) || standVon(k, seine, w) !== "haerter") continue;
      out.push(`${GROESSE_NAME[k]} lag mit ${zeige(k, w)} über dem Kontrollwert (${seine.map((x) => x.roh).join(", ")}). Vorgabe und Kontrollwert passten nicht zusammen, das lag am Plan: sag das in einem Satz und kündige an, dass die Vorgabe angepasst gehört.`);
    }
  }
  return fertig(s === "haerter" ? null : `er hat die Vorgabe (${name} ${vorgabe}) eingehalten.`);
}

export const massstabFakten = (...a: Parameters<typeof massstab>): string[] => massstab(...a).fakten;
