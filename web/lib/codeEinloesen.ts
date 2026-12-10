// Ein Code bei der Registrierung — EIN Weg für beide Eingänge:
// app/api/auth/signup/route.ts (mit Passwort) und lib/willkommenAction.ts
// (über Google). Wer daneben einen dritten Eingang baut, nimmt dieselben
// zwei Schritte: pruefeCode VOR dem Anlegen, wendeAktionscodeAn DANACH.
//
// Zwei Arten Code teilen sich ein Feld:
//   Einladungscode (lib/invites.ts) — einmalig, gehört einem Werber, wird hier
//     atomar reserviert und bei einem späteren Fehlschlag wieder freigegeben.
//   Aktionscode (lib/aktionscodes.ts) — einer für viele, auf einem Flyer;
//     nichts zu reservieren, nur gültig oder abgelaufen.
import { eq, inArray, or, sql } from "drizzle-orm";
import { db } from "@/db";
import { athleteProfiles, marketingHerkunft } from "@/db/schema";
import { AKTIONSCODES, aktionscodeLage, bonusTageFuer, gueltigBisText, type Aktionscode } from "./aktionscodes";
import { loeseEinladungEin, type EingeloesterCode } from "./invites";
import { kontaktAus, type Herkunft } from "./marketing/herkunft";
import { probezeitRegel } from "./probezeit";

export type GepruefterCode =
  | { art: "keiner" }
  | { art: "einladung"; daten: EingeloesterCode }
  | { art: "aktion"; aktion: Aktionscode }
  | { art: "abgelaufen"; aktion: Aktionscode }
  | { art: "ungueltig" };

/**
 * Vor dem Anlegen: was für ein Code ist es, und gilt er? Ein Einladungscode
 * ist danach eingelöst (atomar) — scheitert die Registrierung, gibt der
 * Aufrufer ihn mit gibEinladungZurueck frei, wie bisher.
 */
export async function pruefeCode(eingabe: string | null | undefined, jetzt: Date = new Date()): Promise<GepruefterCode> {
  const roh = (eingabe ?? "").trim();
  if (!roh) return { art: "keiner" };
  // Zuerst die Aktionscodes: sie stehen im Code, nicht in der Datenbank, und
  // ein Aktionscode darf nie als Einladung verbraucht werden.
  const lage = aktionscodeLage(roh, jetzt);
  if (lage) return lage.gueltig ? { art: "aktion", aktion: lage.aktion } : { art: "abgelaufen", aktion: lage.aktion };
  const daten = await loeseEinladungEin(roh);
  return daten ? { art: "einladung", daten } : { art: "ungueltig" };
}

/** Die Meldung für einen abgelaufenen Aktionscode — sie sagt, bis wann er galt. */
export function abgelaufenMeldung(aktion: Aktionscode): string {
  return `Der Code ${aktion.code} galt bis ${gueltigBisText(aktion)}. Du kannst dich auch ohne Code registrieren — lass das Feld einfach leer.`;
}

/**
 * Nach dem Anlegen: die Probezeit auf die Tage des Aktionscodes bringen.
 * Gerechnet mit der Regel, die für dieses Konto gilt (registriert = jetzt),
 * also nie mehr als versprochen und nie weniger. WIRFT NIE — das Konto steht
 * bereits, ein Fehler hier darf die Registrierung nicht scheitern lassen.
 */
export async function wendeAktionscodeAn(
  userId: string,
  aktion: Aktionscode,
  jetzt: Date = new Date(),
  abh: {
    schreibe?: (userId: string, bonus: number) => Promise<void>;
    alarm?: (art: string, text: string) => Promise<boolean>;
  } = {},
): Promise<number> {
  const schreibe =
    abh.schreibe ??
    (async (id: string, bonus: number) => {
      await db.update(athleteProfiles).set({ probezeitBonusTage: bonus }).where(eq(athleteProfiles.userId, id));
    });
  let bonus = 0;
  try {
    bonus = bonusTageFuer(aktion, probezeitRegel({ registriertAm: jetzt }).tage);
    if (bonus <= 0) return 0;
  } catch (err) {
    console.error(`[Aktionscode] Bonus fuer ${userId} nicht gerechnet:`, err);
    return 0;
  }
  // Einmal wiederholen: ein kurzer Aussetzer der Datenbank am Anlass (viele
  // Registrierungen gleichzeitig) darf aus 30 nicht still 14 Tage machen.
  for (let versuch = 1; versuch <= 2; versuch += 1) {
    try {
      await schreibe(userId, bonus);
      return bonus;
    } catch (err) {
      console.error(`[Aktionscode] Bonus fuer ${userId} nicht gesetzt (Versuch ${versuch}):`, err);
    }
  }
  // Scheitert es zweimal, erfaehrt es der Betreiber und kann die Tage von Hand
  // setzen. Je Konto eine eigene Art: sendeOpsAlarm meldet jede Art nur einmal
  // am Tag, und zwei Konten am selben Tag sind zwei Faelle.
  try {
    const alarm = abh.alarm ?? (await import("./opsAlarm")).sendeOpsAlarm;
    await alarm(
      `aktionscode-${userId}`,
      `Aktionscode ${aktion.code}: die Probetage (${bonus} zusätzlich) liessen sich für Konto ${userId} nicht setzen. Das Konto hat jetzt nur die normale Probezeit — bitte probezeit_bonus_tage = ${bonus} von Hand setzen.`,
    );
  } catch (err) {
    console.error(`[Aktionscode] Alarm fuer ${userId} nicht zugestellt:`, err);
  }
  return 0;
}

/**
 * Die Herkunft eines Aktionscodes: dieselben Kampagnen-Parameter wie im
 * QR-Code. Wer den Code eintippt statt zu scannen, zählt damit zur selben
 * Kampagne. Nur als Ersatz, wenn kein Cookie eine Herkunft mitbringt.
 */
export function herkunftAusAktionscode(aktion: Aktionscode, jetzt: Date = new Date()): Herkunft | null {
  const k = kontaktAus(new URLSearchParams(aktion.kampagne), jetzt);
  return k ? { erster: k, letzter: k } : null;
}

/**
 * Wie viele Konten ein Aktionscode gebracht hat — für /admin. Ein Konto zählt,
 * wenn es den Code eingelöst hat (marketing_herkunft.aktionscode, seit 0126)
 * ODER über die Kampagne seines Flyers kam (QR-Code gescannt, Code danach
 * gelöscht). Jedes Konto einmal, auch wenn beides zutrifft.
 *
 * Bis zum 09.12.2026 zählte nur die Kampagne. Wer zuerst gegoogelt und den
 * Code dann eingetippt hatte, trug die Herkunft aus dem Cookie (google-suche)
 * und fehlte im Zähler, obwohl er 30 Tage bekam.
 */
export async function zaehleAktionscodeAnmeldungen(): Promise<Map<string, number>> {
  const codes = AKTIONSCODES.map((a) => a.code);
  const kampagnen = AKTIONSCODES.map((a) => a.kampagne.utm_campaign);
  const zahl = new Map<string, number>(AKTIONSCODES.map((a) => [a.code, 0]));
  if (codes.length === 0) return zahl;
  const zeilen = await db
    .select({ aktionscode: marketingHerkunft.aktionscode, kampagne: marketingHerkunft.kampagne, n: sql<number>`count(*)` })
    .from(marketingHerkunft)
    .where(or(inArray(marketingHerkunft.aktionscode, codes), inArray(marketingHerkunft.kampagne, kampagnen)))
    .groupBy(marketingHerkunft.aktionscode, marketingHerkunft.kampagne);
  for (const a of AKTIONSCODES) {
    const n = zeilen
      .filter((z) => z.aktionscode === a.code || z.kampagne === a.kampagne.utm_campaign)
      .reduce((summe, z) => summe + Number(z.n), 0);
    zahl.set(a.code, n);
  }
  return zahl;
}
