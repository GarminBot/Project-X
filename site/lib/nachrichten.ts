import type { Nachricht } from "@/components/Telegram";

/**
 * Die Nachrichten der nachgestellten Messenger-Ansichten (components/Telegram.tsx).
 *
 * MORGEN ist die Morgennachricht des Demo-Kontos vom 15.09.2026, Wort fuer
 * Wort — dieselbe, die auf den Screenshots im Chat steht. KRANKHEIT ist
 * nachgestellt: der Ablauf folgt Abschnitt 11.2 des Referenzdokuments
 * (Symptome oberhalb des Halses: locker bleibt, hart wird zurueckgestuft;
 * Fieber oder unterhalb: Ruhe bis zwei Tage symptomfrei), gerechnet in
 * web/lib/krankheit.ts. Keine Diagnose, keine Zusage — der letzte Satz
 * verweist an die Praxis, wie der Fusszeilen-Hinweis der App.
 */
export const MORGEN: Nachricht[] = [
  {
    von: "coach",
    zeit: "06:52",
    text:
      "Guten Morgen Mara. 7.7 h Schlaf, Ruhepuls 51 — genau deine Norm, HRV 68. Die Nacht passt.\n\n" +
      "Heute steht der lockere Dauerlauf am Morgen, abends der Lauftreff um 19:00. Zwischen den beiden liegt die Sitzung um 14 Uhr; iss davor richtig, nicht erst um 18 Uhr. Nach dem Lauftreff nichts Hartes mehr dranhängen, die Intervalle kommen am Donnerstag.\n\n" +
      "Es wird 27 Grad: trink über den Tag verteilt, nicht erst vor dem Lauftreff.",
  },
];

/**
 * Dieselbe Nachricht fuer die Startseite, gekuerzt um das eine Fachwort: wer
 * gerade anfaengt, kennt HRV nicht. Gestrichen, nicht umformuliert; dass
 * Nachrichten gekuerzt sind, sagt der Hinweis in content/start/tag.md.
 */
export const MORGEN_KURZ = ohneStelle(MORGEN[0].text, ", HRV 68");

function ohneStelle(text: string, stelle: string): string {
  if (!text.includes(stelle)) throw new Error(`lib/nachrichten.ts: „${stelle}“ steht nicht mehr in der Morgennachricht.`);
  return text.replace(stelle, "");
}

export const KRANKHEIT: Nachricht[] = [
  { von: "du", zeit: "07:10", text: "Seit gestern Abend Halsweh und Schnupfen, kein Fieber. Lauftreff heute?" },
  {
    von: "coach",
    zeit: "07:11",
    text:
      "Erkältung oberhalb des Halses: locker darfst du, Tempo nicht. Den Lauftreff habe ich gestrichen und dir 30 Minuten ruhig eingetragen — nur, wenn es sich gut anfühlt.\n\n" +
      "Kommt Fieber dazu oder rutscht es in die Brust, ist Ruhe angesagt, bis du zwei Tage ohne Symptome bist. Wird es nicht besser oder tut etwas weh: ab in die Praxis, das entscheidet nicht die App.",
  },
];
