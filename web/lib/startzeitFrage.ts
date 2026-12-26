// Die Frage nach der Startzeit eines Rennens (R-155): fester Text, und ob davon schon die Rede war.
//
// WARUM NICHT IM KONTEXT DES COACHS: ein Block, der in jeder Nachricht steht und «frag ihn einmal» sagt, laesst das
// Modell jedes Mal fragen. Deshalb fragt der Code, genau einmal je Rennen (lib/startzeitFragePflege.ts). Ohne die
// Startzeit weiss niemand, wann das Einlaufen beginnt, und angenommen wird sie nie: der Zeitplan vom letzten Jahr
// gilt nicht fuer dieses.
//
// Rein, ohne Datenbank.

import { normalisiere, saetzeMitStelle } from "./engines/aussagen";
import { nenntDatum } from "./engines/fahrtagBesprochen";
import { tageIm } from "./engines/planAussage";
import { aufwaermWort, einlaufMinuten, istRennen, moeglicheWahl, type RenntagAthlet, type RenntagRennen } from "./renntag";
import { nenntRennen } from "./renntagPlan";
import { weekdayShortZurich, zurichDayKey } from "./time";

export const STARTZEIT_FRAGE = "startzeit-frage";

type Nachricht = { role: string; content: string; createdAt: Date | string };

const START = /\b(?:start(?:zeit\w*|schuss|e|et|est|en|t|block)?|los)\b/;
const UHRZEIT = /(?<![\d:.,])(?:[01]?\d|2[0-3])(?:[:.][0-5]\d(?![\d:.]| ?(?:\/|min|pro|je|km))| ?uhr\b)/;
const FRAGT_ZEIT = /\b(?:wann|startzeit|wie ?viel uhr|welche(?:r|n)? (?:uhr)?zeit)\b/;
const VOM_RENNEN = /\b(?:rennen|wettkampf|startzeit|startschuss|renntag)\b/;

/**
 * War von der Startzeit dieses Rennens schon die Rede? Er hat sie genannt, dann traegt der Coach sie aus dem Verlauf
 * ein; oder der Coach hat danach gefragt. Ein Satz ueber einen anderen Tag («morgen starte ich um 7 Uhr») zaehlt nicht.
 *
 * `rennen` sind alle, die eingetragen sind: Nennt die Nachricht eines mit Namen oder Tag, gilt sie nur dem, sonst dem
 * naechsten. Die Frage zum ersten Rennen spricht auch von «Rennen»: nach dem zweiten haette sonst nie jemand gefragt.
 */
export function startzeitBesprochen(verlauf: readonly Nachricht[], r: RenntagRennen, rennen: readonly RenntagRennen[]): boolean {
  return verlauf.some((m) => {
    const am = zurichDayKey(new Date(m.createdAt));
    const ganz = normalisiere(m.content);
    const tage = tageIm(ganz, am);
    const genannt = rennen.filter((x) => nenntRennen(m.content, x.name) || tage.includes(x.date) || nenntDatum(ganz, x.date));
    const naechster = rennen.flatMap((x) => (istRennen(x) && x.date >= am ? [x.date] : [])).sort()[0];
    const vomRennen = genannt.length > 0 ? genannt.some((x) => x.name === r.name && x.date === r.date) : r.date === naechster && VOM_RENNEN.test(ganz);
    return (
      vomRennen &&
      saetzeMitStelle(m.content).some(({ satz }) =>
        normalisiere(satz)
          .split(/[,;:] /)
          .some((t) => {
            const tage = tageIm(t, am);
            if (!START.test(t) || (tage.length > 0 && !tage.includes(r.date))) return false;
            return m.role === "user" ? UHRZEIT.test(t) : satz.includes("?") && FRAGT_ZEIT.test(t);
          }),
      )
    );
  });
}

/** Die Frage. Mit Uhr und ohne eigene Wahl steht dabei, was es sonst noch gibt: sonst erfaehrt er es nie. */
export function startzeitFrageText(r: RenntagRennen, athlet: RenntagAthlet, mitUhr: boolean): string {
  const wort = aufwaermWort(r, athlet);
  const auf = einlaufMinuten(r, null, athlet) > 0;
  const [, monat, tag] = r.date.split("-");
  const frage =
    `Am ${weekdayShortZurich(r.date)}, ${tag}.${monat}. steht «${r.name}» an. Um wie viel Uhr startest du?` +
    (auf ? ` Dann sage ich dir, wann du mit dem ${wort} beginnst.` : "");
  const wahl = mitUhr && !r.wettkampfDaten?.renntag?.uhr ? moeglicheWahl(r, athlet) : [];
  const mehr = wahl.includes("zielpace") ? `${auf ? "auch " : ""}das Rennen mit deiner Zielpace` : wahl.includes("ganz") ? "alle Läufe und Stationen als Liste" : null;
  return mehr ? `${frage}\n\nFür deine Uhr ist ${auf ? `nur das ${wort}` : "nichts"} vorgesehen. Willst du dort ${mehr}, sag es mir.` : frage;
}
