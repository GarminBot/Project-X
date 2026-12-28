/** Die Dokumente der Wissenssammlung. `texte` sind Dateien in text/, `url` ist das Ziel der Zeitmarken. */
const GELESEN = "Der gesprochene Text wurde vollständig gelesen, das Bild nicht gesehen. Einblendungen und Grafiken fehlen darum.";
const EIGENE = "Alles ist in eigenen Worten zusammengefasst. In Anführungszeichen stehen kurze Zitate. Was der Sprecher über sich, seine Zahlen und andere Leute sagt, ist seine Aussage und nicht geprüft, ausser es steht dabei.";
const MARKEN = "Die grauen Zahlen neben den Überschriften sind Zeitmarken. Ein Klick darauf öffnet das Video an dieser Stelle.";
const PODCAST = "Grundlage ist die Podcast-Fassung derselben Folge, mit Spracherkennung verschriftlicht. Namen können darum falsch geschrieben sein, und die Zeitmarken können gegenüber YouTube etwas verschoben sein.";
const INTERN = "Internes Arbeitsdokument, nicht zum Weitergeben.";

export const DOKUMENTE = [
  {
    name: "ralston", datei: "1-ralston-marke-aufbauen", reihe: "Marketing-Wissen 1",
    titel: "Eine Marke aufbauen", unter: "Der sechsstündige Kurs von Caleb Ralston: Marke, Content, Team und Geld verdienen, vollständig herausgeschrieben.",
    fuss: "Marketing-Wissen 1 · Eine Marke aufbauen (Caleb Ralston)", url: "https://youtu.be/Ch4Sl0POBhU",
    daten: { Video: "How to Build a Personal Brand (Full Course)", Von: "Caleb Ralston", Erschienen: "4. April 2025, gedreht im Februar 2025", Dauer: "6 Std. 22 Min.", Link: '<a href="https://youtu.be/Ch4Sl0POBhU">youtu.be/Ch4Sl0POBhU</a>' },
    vorwort: [GELESEN, EIGENE, MARKEN, "Die Arbeitsblätter zum Kurs gibt es bei Ralston gratis gegen eine E-Mail-Adresse. Sie sind hier nicht enthalten.", INTERN],
    texte: ["ralston-0.md", "ralston-1.md", "ralston-2a.md", "ralston-2b.md", "ralston-3.md", "ralston-4.md"],
  },
  {
    name: "oren", kurz: true, datei: "2-oren-persoenliche-marke", reihe: "Marketing-Wissen 2",
    titel: "Persönliche Marke für Kreative", unter: "Oren John über Stufen, Formate, Positionierung und den richtigen Zeitrahmen.",
    fuss: "Marketing-Wissen 2 · Persönliche Marke für Kreative (Oren John)", url: "https://youtu.be/qa13iuKa8zA",
    daten: { Video: "The Creative's Guide to Personal Branding (Full Playbook)", Von: "Oren John (orenmeetsworld)", Erschienen: "11. September 2025", Dauer: "36 Min.", Link: '<a href="https://youtu.be/qa13iuKa8zA">youtu.be/qa13iuKa8zA</a>' },
    vorwort: [GELESEN, EIGENE, MARKEN, INTERN],
    texte: ["oren-0.md", "oren.md"],
  },
  {
    name: "briar", kurz: true, datei: "3-briar-content-und-verkauf", reihe: "Marketing-Wissen 3",
    titel: "Content, der verkauft", unter: "Briar Cochran im Gespräch mit Tristan Workman: Ideen, Daten, die Woche im Verhältnis 4 : 2 : 1 und das Nachfassen.",
    fuss: "Marketing-Wissen 3 · Content, der verkauft (Briar Cochran)", url: "https://youtu.be/6Zk5XPNHZY4",
    daten: { Video: "How to make $100k a month with content in 2026", Von: "Briar Cochran bei Tristan Workman", Erschienen: "29. Dezember 2025", Dauer: "3 Std. 8 Min.", Link: '<a href="https://youtu.be/6Zk5XPNHZY4">youtu.be/6Zk5XPNHZY4</a>' },
    vorwort: [GELESEN, EIGENE, PODCAST, MARKEN, INTERN],
    texte: ["briar-0.md", "briar-1.md", "briar-2.md"],
  },
  {
    name: "harry", kurz: true, datei: "4-harry-dry-copywriting", reihe: "Marketing-Wissen 4",
    titel: "Texte, die hängen bleiben", unter: "Harry Dry im Gespräch mit David Perell: drei Regeln für jeden Satz, der Weg zur Anzeige und viele Beispiele.",
    fuss: "Marketing-Wissen 4 · Texte, die hängen bleiben (Harry Dry)", url: "https://youtu.be/TUMjnmfsPeM",
    daten: { Video: "Learn Copywriting in 71 Minutes", Von: "Harry Dry bei David Perell («How I Write»)", Erschienen: "17. Juli 2024", Dauer: "76 Min. (Podcast-Fassung)", Link: '<a href="https://youtu.be/TUMjnmfsPeM">youtu.be/TUMjnmfsPeM</a>' },
    vorwort: [GELESEN, EIGENE, PODCAST, MARKEN, INTERN],
    texte: ["harry-0.md", "harry.md"],
  },
  {
    name: "sniixx", kurz: true, datei: "5-was-heisst-das-fuer-uns", reihe: "Marketing-Wissen 5",
    titel: "Was heisst das für uns?", unter: "Worin sich die vier einig sind, wo sie sich widersprechen und welche Fragen vor dem ersten Beitrag offen sind.",
    fuss: "Marketing-Wissen 5 · Was heisst das für uns?",
    daten: { Grundlage: "Die vier Videos (Dokumente 1 bis 4)", Stand: "28. Dezember 2026" },
    vorwort: ["Dieses Dokument stammt nicht aus den Videos. Es ist eine Einordnung für Sniixx, mit Vorschlägen zum Besprechen.", INTERN],
    texte: ["sniixx.md"],
  },
];
