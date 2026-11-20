// Die Zahlen der Marketing-Zentrale — rein, ohne Datenbank, ohne Modell.
//
// ── DER CODE RECHNET, DAS MODELL DEUTET ────────────────────────────────────
//
// Dieselbe Grenze wie beim Coach: keine Rolle rechnet einen CAC oder einen
// ROAS selbst aus. Sie bekommt die Ergebnisse dieser Datei (mit Spannbreite
// und einem Wort zur Sicherheit) und darf sie deuten. Eine Zahl, die eine
// Rolle nennt und die hier nicht steht, ist erfunden.
//
// ── ROHERTRAG STATT UMSATZ ─────────────────────────────────────────────────
//
// Ein Abo bringt nicht seinen Preis, sondern den Preis minus Stripe-Gebuehr
// minus das, was der Coach fuer diesen Athleten an Modellkosten verursacht.
// Jeder ROAS hier rechnet auf diesem Rohertrag — ein ROAS auf Umsatz sieht
// besser aus und liesse das Team Geld verlieren, waehrend die Zahl gruen ist.
//
// ── KLEINE ZAHLEN ──────────────────────────────────────────────────────────
//
// Bei drei Abos ist jede Quote Zufall. Deshalb traegt jede Quote ein
// Wilson-Intervall (95 %), und jede Kanalzeile ein Wort zur Sicherheit. Die
// Leitplanken (lib/marketing/leitplanken.ts) erhoehen kein Budget auf
// „zu wenig“ hin.

import { BEZAHLTE_KANAELE, type Kanal } from "./herkunft";

const TAG_MS = 86_400_000;

/** Stripe Schweiz, Karten: 2.9 % + 30 Rappen (Stand Oktober 2026). TWINT ist guenstiger — so wird eher zu wenig Rohertrag gerechnet als zu viel. */
export const STRIPE_PROZENT = 0.029;
export const STRIPE_FIX_RAPPEN = 30;

export function stripeGebuehrRappen(betragRappen: number): number {
  return betragRappen > 0 ? Math.round(betragRappen * STRIPE_PROZENT) + STRIPE_FIX_RAPPEN : 0;
}

/** Wie viele Monate Coach eine Zahlung bezahlt — so viele Monate Modellkosten gehen davon ab. */
export function bezahlteMonate(plan: string | null, art: string): number {
  if (art === "erstattung") return 0;
  return plan === "jahr" ? 12 : 1;
}

export type ZahlZeile = {
  userId: string | null;
  kanal: string;
  kampagne: string | null;
  art: string;
  plan: string | null;
  betragRappen: number;
  bezahltAm: Date;
  registriertAm: Date | null;
};

export type RegZeile = {
  userId: string;
  kanal: string;
  kampagne: string | null;
  registriertAm: Date;
  eingerichtetAm: Date | null;
};

export type KostenZeile = {
  /** YYYY-MM-DD */
  datum: string;
  plattform: string;
  kampagneId: string;
  kampagneName: string | null;
  kostenRappen: number;
  klicks: number;
  impressionen: number;
};

/** Rohertrag einer Zahlung: Betrag − Stripe − Modellkosten der bezahlten Monate. Eine Erstattung zaehlt voll negativ. */
export function rohertragRappen(z: Pick<ZahlZeile, "betragRappen" | "plan" | "art">, modellRappenJeMonat: number): number {
  if (z.betragRappen <= 0) return z.betragRappen;
  return z.betragRappen - stripeGebuehrRappen(z.betragRappen) - bezahlteMonate(z.plan, z.art) * modellRappenJeMonat;
}

/** Welcher Kanal zu welcher Werbeplattform gehoert — die Bruecke zwischen Kosten und Registrierungen. */
export const PLATTFORM_KANAL: Record<string, Kanal> = {
  google: "google-ads",
  meta: "meta-ads",
  tiktok: "tiktok-ads",
  manuell: "andere-anzeige",
};

export function istBezahlt(kanal: string): boolean {
  return (BEZAHLTE_KANAELE as readonly string[]).includes(kanal);
}

export type Intervall = { anteil: number; unten: number; oben: number };

/** Wilson-Intervall (95 %) fuer eine Quote — null ohne Grundgesamtheit. */
export function wilson(erfolge: number, n: number, z = 1.96): Intervall | null {
  if (n <= 0) return null;
  const p = erfolge / n;
  const z2 = z * z;
  const mitte = (p + z2 / (2 * n)) / (1 + z2 / n);
  const breite = (z * Math.sqrt((p * (1 - p)) / n + z2 / (4 * n * n))) / (1 + z2 / n);
  return { anteil: p, unten: Math.max(0, mitte - breite), oben: Math.min(1, mitte + breite) };
}

export type Sicherheit = "keine-daten" | "zu-wenig" | "vorsichtig" | "belastbar";

/** Wie belastbar eine Aussage ueber einen Kanal ist — gemessen an den zahlenden Kunden, nicht an Klicks. */
export function sicherheit(registrierungen: number, abos: number): Sicherheit {
  if (registrierungen === 0) return "keine-daten";
  if (abos < 5) return "zu-wenig";
  if (abos < 20) return "vorsichtig";
  return "belastbar";
}

export const SICHERHEIT_TEXT: Record<Sicherheit, string> = {
  "keine-daten": "keine Daten",
  "zu-wenig": "zu wenig für einen Schluss (unter 5 Abos)",
  vorsichtig: "vorsichtig deuten (5–19 Abos)",
  belastbar: "belastbar (20+ Abos)",
};

const imFenster = (d: Date, von: Date, bis: Date) => d.getTime() >= von.getTime() && d.getTime() < bis.getTime();
const tagAus = (iso: string) => new Date(`${iso}T12:00:00Z`);

export type KanalZeile = {
  kanal: string;
  bezahlt: boolean;
  registrierungen: number;
  einrichtungen: number;
  /** Konten aus dem Zeitraum, die (irgendwann) zum ersten Mal bezahlt haben. */
  zahlende: number;
  /** Erste Zahlungen IM Zeitraum (fuer den CAC — Kosten und Abschluesse aus demselben Fenster). */
  neueAbos: number;
  umsatzRappen: number;
  rohertragRappen: number;
  kostenRappen: number;
  klicks: number;
  impressionen: number;
  /** Kosten je neuem zahlendem Kunden — null ohne Kosten oder ohne Abo. */
  cacRappen: number | null;
  /** Rohertrag im Zeitraum / Kosten im Zeitraum — null ohne Kosten. */
  roas: number | null;
  einrichtungsQuote: Intervall | null;
  aboQuote: Intervall | null;
  sicherheit: Sicherheit;
};

export type Eingaben = {
  regs: RegZeile[];
  zahlungen: ZahlZeile[];
  kosten: KostenZeile[];
  modellRappenJeMonat: number;
};

/** Eine Zeile je Kanal fuer den Zeitraum [von, bis). Kanaele ohne jede Bewegung fallen weg. */
export function kanalTabelle(e: Eingaben & { von: Date; bis: Date }): KanalZeile[] {
  const zeilen = new Map<string, KanalZeile>();
  const zeile = (kanal: string): KanalZeile => {
    let z = zeilen.get(kanal);
    if (!z) {
      z = {
        kanal,
        bezahlt: istBezahlt(kanal),
        registrierungen: 0,
        einrichtungen: 0,
        zahlende: 0,
        neueAbos: 0,
        umsatzRappen: 0,
        rohertragRappen: 0,
        kostenRappen: 0,
        klicks: 0,
        impressionen: 0,
        cacRappen: null,
        roas: null,
        einrichtungsQuote: null,
        aboQuote: null,
        sicherheit: "keine-daten",
      };
      zeilen.set(kanal, z);
    }
    return z;
  };
  const zahler = new Set(e.zahlungen.filter((z) => z.art === "erst" && z.betragRappen > 0 && z.userId).map((z) => z.userId as string));
  for (const r of e.regs) {
    if (!imFenster(r.registriertAm, e.von, e.bis)) continue;
    const z = zeile(r.kanal);
    z.registrierungen++;
    if (r.eingerichtetAm) z.einrichtungen++;
    if (zahler.has(r.userId)) z.zahlende++;
  }
  for (const p of e.zahlungen) {
    if (!imFenster(p.bezahltAm, e.von, e.bis)) continue;
    const z = zeile(p.kanal);
    z.umsatzRappen += p.betragRappen;
    z.rohertragRappen += rohertragRappen(p, e.modellRappenJeMonat);
    if (p.art === "erst" && p.betragRappen > 0) z.neueAbos++;
  }
  for (const k of e.kosten) {
    if (!imFenster(tagAus(k.datum), e.von, e.bis)) continue;
    const z = zeile(PLATTFORM_KANAL[k.plattform] ?? "andere-anzeige");
    z.kostenRappen += k.kostenRappen;
    z.klicks += k.klicks;
    z.impressionen += k.impressionen;
  }
  for (const z of zeilen.values()) {
    z.cacRappen = z.kostenRappen > 0 && z.neueAbos > 0 ? Math.round(z.kostenRappen / z.neueAbos) : null;
    z.roas = z.kostenRappen > 0 ? z.rohertragRappen / z.kostenRappen : null;
    z.einrichtungsQuote = wilson(z.einrichtungen, z.registrierungen);
    z.aboQuote = wilson(z.zahlende, z.registrierungen);
    z.sicherheit = sicherheit(z.registrierungen, z.zahlende);
  }
  return [...zeilen.values()].sort((a, b) => Number(b.bezahlt) - Number(a.bezahlt) || b.registrierungen - a.registrierungen || a.kanal.localeCompare(b.kanal));
}

export type Kohorte = {
  /** YYYY-MM — Monat der Registrierung (bzw. der Ausgaben). */
  monat: string;
  kanal: string;
  registrierungen: number;
  kostenRappen: number;
  rohertrag7: number;
  rohertrag30: number;
  rohertrag90: number;
  rohertragBisher: number;
  roas7: number | null;
  roas30: number | null;
  roas90: number | null;
  /** Tage ab Monatsanfang, bis der Rohertrag die Kosten gedeckt hat — null, wenn (noch) nicht. */
  rueckzahlTage: number | null;
  /** Sind seit Monatsende 90 Tage vergangen? Erst dann ist roas90 endgueltig. */
  reif90: boolean;
};

const monatVon = (d: Date) => d.toISOString().slice(0, 7);

/**
 * Kohorten der bezahlten Kanaele: wer im Monat M ueber Kanal K kam, gegen das,
 * was K im Monat M gekostet hat. Der Rohertrag zaehlt nach Tagen seit der
 * Registrierung (7/30/90) — so laesst sich ein Monat mit viel Jahresabos
 * fair mit einem mit Monatsabos vergleichen.
 */
export function kohorten(e: Eingaben & { jetzt: Date; zusammen?: boolean }): Kohorte[] {
  // zusammen: alle bezahlten Kanaele als EINE Kohorte je Monat (Kanal "bezahlt") —
  // so rechnet die Budget-Regel, die nicht je Plattform, sondern fuer die Werbung
  // als Ganzes gilt.
  const kanalVon = (k: string) => (e.zusammen ? "bezahlt" : k);
  const schluessel = (monat: string, kanal: string) => `${monat}|${kanal}`;
  const map = new Map<string, Kohorte & { _zahlungen: { tage: number; roh: number }[] }>();
  const hole = (monat: string, kanal: string) => {
    const s = schluessel(monat, kanal);
    let k = map.get(s);
    if (!k) {
      const [y, m] = monat.split("-").map(Number);
      const ende = new Date(Date.UTC(y, m, 1));
      k = {
        monat,
        kanal,
        registrierungen: 0,
        kostenRappen: 0,
        rohertrag7: 0,
        rohertrag30: 0,
        rohertrag90: 0,
        rohertragBisher: 0,
        roas7: null,
        roas30: null,
        roas90: null,
        rueckzahlTage: null,
        reif90: e.jetzt.getTime() - ende.getTime() >= 90 * TAG_MS,
        _zahlungen: [],
      };
      map.set(s, k);
    }
    return k;
  };
  for (const r of e.regs) if (istBezahlt(r.kanal)) hole(monatVon(r.registriertAm), kanalVon(r.kanal)).registrierungen++;
  for (const k of e.kosten) {
    const kanal = PLATTFORM_KANAL[k.plattform] ?? "andere-anzeige";
    hole(k.datum.slice(0, 7), kanalVon(kanal)).kostenRappen += k.kostenRappen;
  }
  for (const p of e.zahlungen) {
    if (!istBezahlt(p.kanal) || !p.registriertAm) continue;
    const k = hole(monatVon(p.registriertAm), kanalVon(p.kanal));
    const tage = Math.max(0, (p.bezahltAm.getTime() - p.registriertAm.getTime()) / TAG_MS);
    const roh = rohertragRappen(p, e.modellRappenJeMonat);
    k._zahlungen.push({ tage, roh });
    k.rohertragBisher += roh;
    if (tage <= 7) k.rohertrag7 += roh;
    if (tage <= 30) k.rohertrag30 += roh;
    if (tage <= 90) k.rohertrag90 += roh;
  }
  const ergebnis: Kohorte[] = [];
  for (const k of map.values()) {
    if (k.kostenRappen > 0) {
      k.roas7 = k.rohertrag7 / k.kostenRappen;
      k.roas30 = k.rohertrag30 / k.kostenRappen;
      k.roas90 = k.rohertrag90 / k.kostenRappen;
      let summe = 0;
      for (const z of k._zahlungen.sort((a, b) => a.tage - b.tage)) {
        summe += z.roh;
        if (summe >= k.kostenRappen) {
          k.rueckzahlTage = Math.ceil(z.tage);
          break;
        }
      }
    }
    const { _zahlungen, ...rest } = k;
    void _zahlungen;
    ergebnis.push(rest);
  }
  return ergebnis.sort((a, b) => b.monat.localeCompare(a.monat) || a.kanal.localeCompare(b.kanal));
}

export type Bilanz = {
  umsatzRappen: number;
  rohertragRappen: number;
  /** Rohertrag aus Konten, die ueber bezahlte Werbung kamen — die Grundlage der Selbstfinanzierung. */
  rohertragBezahltRappen: number;
  werbekostenRappen: number;
  agentenkostenRappen: number;
  /** Was das Marketing unter dem Strich gebracht hat: Rohertrag bezahlter Kanaele − Werbung − Agenten. */
  ergebnisBezahltRappen: number;
  neueAbos: number;
  registrierungen: number;
};

export function bilanz(e: Eingaben & { von: Date; bis: Date; agentenkostenUsd: number; usdChf: number }): Bilanz {
  const b: Bilanz = {
    umsatzRappen: 0,
    rohertragRappen: 0,
    rohertragBezahltRappen: 0,
    werbekostenRappen: 0,
    agentenkostenRappen: Math.round(e.agentenkostenUsd * e.usdChf * 100),
    ergebnisBezahltRappen: 0,
    neueAbos: 0,
    registrierungen: e.regs.filter((r) => imFenster(r.registriertAm, e.von, e.bis)).length,
  };
  for (const p of e.zahlungen) {
    if (!imFenster(p.bezahltAm, e.von, e.bis)) continue;
    const roh = rohertragRappen(p, e.modellRappenJeMonat);
    b.umsatzRappen += p.betragRappen;
    b.rohertragRappen += roh;
    if (istBezahlt(p.kanal)) b.rohertragBezahltRappen += roh;
    if (p.art === "erst" && p.betragRappen > 0) b.neueAbos++;
  }
  for (const k of e.kosten) if (imFenster(tagAus(k.datum), e.von, e.bis)) b.werbekostenRappen += k.kostenRappen;
  b.ergebnisBezahltRappen = b.rohertragBezahltRappen - b.werbekostenRappen - b.agentenkostenRappen;
  return b;
}

/** Franken mit Apostroph, wie auf /admin — "1'234.50 CHF". Fuer Texte an die Rollen und die Seite. */
export function chf(rappen: number): string {
  const betrag = Math.abs(Math.round(rappen));
  const ganz = Math.floor(betrag / 100).toString().replace(/\B(?=(\d{3})+(?!\d))/g, "'");
  const rest = (betrag % 100).toString().padStart(2, "0");
  return `${rappen < 0 && betrag > 0 ? "−" : ""}${ganz}.${rest} CHF`;
}

export function prozent(x: number | null | undefined, stellen = 0): string {
  return x == null ? "–" : `${(x * 100).toFixed(stellen)} %`;
}
