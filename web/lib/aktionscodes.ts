// Aktionscodes — ein Code für viele, gedruckt auf einer Drucksache.
//
// Ein Einladungscode (lib/invites.ts) gilt genau einmal und gehört einer
// Person. Ein Aktionscode steht auf einem Flyer und gilt für jeden, der ihn
// eintippt oder über den QR-Code mitbringt: solange er gültig ist und nur für
// ein NEUES Konto, denn der Bonus wird bei der Registrierung gesetzt und nur
// dort (lib/codeEinloesen.ts, für beide Wege: Passwort und Google).
//
// Er legt die Probezeit INSGESAMT fest, nicht den Bonus. Gedruckt steht
// „30 Tage gratis“, also müssen es 30 bleiben, auch wenn sich die normale
// Probezeit wieder ändert (Fynn, 04.11.2026: „mit dem qr code und diesem link
// sollte man 30 tage bekommen“). Der Bonus ist deshalb gesamtTage minus die
// Probezeit, die für dieses Konto gilt (probezeitRegel), nie negativ: wer vor
// dem Stichtag registriert ist, hat die 30 Tage schon.
//
// EINE Liste für App UND Drucksachen: druck/render.mjs liest Code, Tage,
// Gültigkeit und Kampagne von hier, baut daraus den QR-Code und prüft ihn.
// Darum OHNE Importe (Node liest die Datei dort direkt, wie lib/marketing/herkunft.ts).

export type Aktionscode = {
  /** So, wie er gedruckt steht: gross, ohne Trennzeichen. */
  code: string;
  /** Probezeit insgesamt mit diesem Code, in Tagen. */
  gesamtTage: number;
  /** Letzter Tag, an dem er gilt — Zürcher Datum, einschliesslich. */
  gueltigBis: string;
  /**
   * Die Kampagnen-Parameter der Drucksache — dieselben wie im QR-Code. Wer den
   * Code eintippt statt zu scannen, landet damit in derselben Kampagne
   * (lib/marketing/herkunftRepo.ts, legeHerkunftAn).
   */
  kampagne: { utm_source: string; utm_medium: string; utm_campaign: string };
  /** Wofür er gedruckt wurde — für /admin. */
  anlass: string;
};

export const AKTIONSCODES: readonly Aktionscode[] = [
  {
    code: "CHLAUSLAUF",
    gesamtTage: 30,
    gueltigBis: "2027-01-31",
    kampagne: { utm_source: "runclub", utm_medium: "flyer", utm_campaign: "flyer-chlauslauf-niederrohrdorf" },
    anlass: "Flyer im Päckli am 45. Chlauslauf Niederrohrdorf (5.12.2026)",
  },
];

/** Gross, ohne Trennzeichen — wie normalisiereCode in lib/invites.ts. */
export function normalisiereAktionscode(eingabe: string): string {
  return eingabe.trim().toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 40);
}

/** Der Tag in Zürich (JJJJ-MM-TT): ein Code gilt bis Mitternacht dort, nicht in UTC. */
export function zuercherTag(jetzt: Date): string {
  return new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Zurich", year: "numeric", month: "2-digit", day: "2-digit" }).format(jetzt);
}

export type AktionscodeLage = { aktion: Aktionscode; gueltig: boolean };

/**
 * Ist die Eingabe ein Aktionscode — und gilt er heute noch? null heisst: kein
 * Aktionscode (vielleicht ein Einladungscode). Ein abgelaufener kommt mit
 * `gueltig: false` zurück, damit die Registrierung sagen kann, bis wann er galt.
 */
export function aktionscodeLage(eingabe: string, jetzt: Date = new Date()): AktionscodeLage | null {
  const roh = normalisiereAktionscode(eingabe);
  if (!roh) return null;
  const aktion = AKTIONSCODES.find((a) => a.code === roh);
  if (!aktion) return null;
  return { aktion, gueltig: zuercherTag(jetzt) <= aktion.gueltigBis };
}

/** Der Bonus eines Codes für ein Konto mit `regelTage` Probezeit — nie negativ. */
export function bonusTageFuer(aktion: Aktionscode, regelTage: number): number {
  return Math.max(0, aktion.gesamtTage - regelTage);
}

/** „31. Januar 2027“ — für Meldungen und die Drucksache. */
export function gueltigBisText(aktion: Aktionscode): string {
  const [j, m, t] = aktion.gueltigBis.split("-").map(Number);
  const monate = ["Januar", "Februar", "März", "April", "Mai", "Juni", "Juli", "August", "September", "Oktober", "November", "Dezember"];
  return `${t}. ${monate[m - 1]} ${j}`;
}
