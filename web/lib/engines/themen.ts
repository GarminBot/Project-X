// Wovon ein Satz handelt: seine Themenwoerter, auf eine gemeinsame Form gebracht. Der Merk-Lauf
// (merkPruefung.ts), das Gedaechtnis mit Feldern (gedaechtnisStruktur.ts) und die Auswahl fuer
// eine Frage (memory.ts) vergleichen damit. Ein eigenes Modul, weil merkPruefung.ts die Auswahl
// importiert: die Auswahl kaeme sonst nicht an die Themen heran. Rein, ohne Import.

/** Klein, ohne Umlaute, nur Buchstaben und Ziffern, ein Leerzeichen dazwischen. */
export function flach(s: string): string {
  return s
    .toLowerCase()
    .replace(/ä/g, "ae")
    .replace(/ö/g, "oe")
    .replace(/ü/g, "ue")
    .replace(/ß/g, "ss")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

/** Woerter, die in fast jedem Trainingssatz stehen: sie machen zwei Eintraege nicht verwandt. */
const ALLERWELT = new Set(
  (
    "aber alle allem alles auch beim bitte coach dann dass dein deine dem den der des die dies diese dieser dieses doch " +
    "durch eine einem einen einer eines einheit einheiten etwas fuer ganz gibt gilt haben heute immer jede jeden jeder " +
    "jetzt kann kein keine keinen mehr mein meine mich mir nach nicht noch nur oder ohne plan planen schon seine sich sind " +
    "soll sollen statt tag tage tagen training trainings trainiert ueber unter viel wenn werden will wird wieder woche " +
    "wochen wuenscht zwischen absprache abmachung dauerhaft athlet athleten bleibt bleiben stand macht machen geht vom von " +
    "also bald dafuer damit dazu denn dort drei ende erst etwa euch fall falls fast fuenf gern gerne gleich gross habe hast hier ihre " +
    "ihrem ihren ihrer kurz lang lange laut mach mache mehrere meinst moechte muss neue neuen oben passt sehr sein seinen seit sollte " +
    "sowie sowieso trotz unten vier vorher wann ware waere war waren warum weil weiter weniger wie wird wollte zudem zwei " +
    "kannst koennen koennte koenntest wuerde wuerdest nochmal nochmals schicken schick schickst sagen sagst gesagt zeigen weisst " +
    "findest glaubst denkst hallo danke merci eigentlich vielleicht wirklich naechste naechsten naechster gestern frage steht stehen"
  ).split(" "),
);

/** Verschiedene Woerter fuer dasselbe: ein Eintrag sagt "Motocross", der Athlet "mx". */
const GLEICH: [RegExp, string][] = [
  [/^(?:mx|motocross|motos?|moto|fahrtage?n?|motorrad)$/, "mx"],
  [/^(?:kraft|krafttraining|krafteinheit(?:en)?|gym|athletik|gewichte)$/, "kraft"],
  [/^(?:lauf|laufen|laeufe|laeufen|laufe|joggen|jogging|longrun|laufeinheit(?:en)?)$/, "lauf"],
  [/^(?:rad|velo|radfahren|rolle|bike|ausfahrt|ausfahrten|radeinheit(?:en)?)$/, "rad"],
  [/^(?:schwimm\w*|pool|hallenbad)$/, "schwimmen"],
  [/^(?:mo|montag\w*)$/, "montag"],
  [/^(?:di|dienstag\w*)$/, "dienstag"],
  [/^(?:mi|mittwoch\w*)$/, "mittwoch"],
  [/^(?:do|donnerstag\w*)$/, "donnerstag"],
  [/^(?:fr|freitag\w*)$/, "freitag"],
  [/^(?:sa|samstag\w*)$/, "samstag"],
  [/^(?:so|sonntag\w*)$/, "sonntag"],
  [/^(?:unterarm\w*|griff\w*|armpump)$/, "unterarm"],
  [/^(?:wdh|wiederholung\w*|reps?)$/, "wiederholung"],
  [/^(?:muskel\w*|muskulatur|skelettmusk\w*|magermasse)$/, "muskelmasse"],
  [/^doppel(?:tage?n?|einheit(?:en)?|training\w*|tag\w*)$/, "doppeltag"],
];

/** Die Themenwoerter eines Satzes, auf eine gemeinsame Form gebracht. */
export function themen(text: string): Set<string> {
  const raus = new Set<string>();
  for (const w of flach(text).split(" ")) {
    const gleich = GLEICH.find(([r]) => r.test(w));
    if (gleich) raus.add(gleich[1]);
    // Der Wortstamm: "Intervalle" und "Intervallen" sind dasselbe Thema.
    else if (w.length >= 4 && !/^\d/.test(w) && !ALLERWELT.has(w)) raus.add(w.slice(0, 7));
  }
  return raus;
}

/** Wie viele Themen zwei Saetze teilen. */
export function gemeinsameThemen(a: string, b: string): number {
  const mengeB = themen(b);
  return [...themen(a)].filter((w) => mengeB.has(w)).length;
}
