// Drehzettel: der Longrun am Sonntag, 6.12.2026, wie er am Mittag feststand:
// allein, Tageslicht, Nebel. Aus 2026-12-06-longrun.mjs blieb, was ohne
// Kamera-Person und bei Tageslicht geht. KINO-MS-1 (Shots 10 bis 12) geht mit
// Stativ auch allein. KINO-LA-2 ist ohne die drei Shots dabei, für die jemand
// die Kamera halten oder mitlaufen muss: Oben über dem Nebel ist das Licht selten,
// die Shots unten im Nebel lassen sich nachholen. Aufbau der Datei im Kopf von
// 2026-12-06-longrun.mjs.
//
//   node werkzeug/kampagne-drehzettel.mjs kampagne/drehzettel/2026-12-06-longrun-allein-nebel.mjs
export default {
  titel: "Longrun allein im Nebel",
  datum: "So 6.12.2026",
  kleider: {
    hell: "Ecru-Langarm (ab 8 °C das T-Shirt), dunkle Shorts (unter 3 °C schwarze Tights darunter), rote Socken, helle Schuhe",
    egal: "im Training Langarm oder Regenjacke",
  },
  gruppen: [
    {
      titel: "Passt zu jedem Longrun",
      wann: "immer",
      videos: [
        { id: "KINO-MS-4", shots: [1], was: "Shot 1: Laufen von der Seite", wer: "allein mit Stativ", kleider: "hell" },
        { id: "STIMME-MS-1", shots: [1], was: "die Pfütze in Zeitlupe (120 fps)", wer: "allein mit Stativ", kleider: "egal" },
        { id: "KINO-LA-5", shots: [12], wann: "abends", was: "Training 6: abends mit der Faszienrolle", wer: "allein mit Stativ", kleider: "egal" },
      ],
    },
    {
      titel: "Nur wenn du Montag bis Samstag dieser Woche schon gefilmt hast",
      wann: "Woche",
      videos: [
        { id: "ALLTAG-MS-1", shots: [9], was: "Shot 9: «SO · Longrun», dazu ein Alltags-Clip", wer: "allein mit Stativ", kleider: "hell" },
        { id: "KINO-MS-1", shots: [10, 11, 12], was: "Shots 10–12: «SO Longrun»", wer: "allein mit Stativ", kleider: "hell" },
      ],
    },
    {
      titel: "Nur wenn deine Runde über den Nebel führt: Obergrenze mindestens 50 m unter der Kuppe, oben ab 14:30",
      wann: "Nebel",
      videos: [
        { id: "KINO-LA-2", shots: [1, 2, 4, 5, 8, 9, 10, 11, 12, 13], was: "Shots 1, 2, 4, 5 und 8–13", wer: "allein mit Stativ; Shots 3, 6 und 7 später mit Kamera-Person", kleider: "hell" },
      ],
    },
  ],
  hinweise: {
    "KINO-LA-5": ["Nur Training, das wirklich in deinem Plan steht."],
    "STIMME-MS-1": ["Heute nur die Pfütze: eine der vier Zeitlupen, 2.5 s im Video. Bei über 3 °C, sonst nasser Asphalt."],
    "ALLTAG-MS-1": [
      "Dazu ein zweiter Clip vom Alltag davor (5 bis 10 s), wie an den anderen Tagen.",
      "Die Woche auf /plan heute als Bildschirmaufnahme sichern (Shot 2), solange es noch diese Woche ist.",
    ],
    "KINO-MS-1": [
      "Im Drehbuch steht eine Kamera-Person, diese drei Shots gehen aber auch allein: Stativ hinstellen, Aufnahme starten, durchs Bild laufen.",
      "Die Woche auf /plan heute als Bildschirmaufnahme sichern (Shot 1), solange es noch diese Woche ist.",
    ],
    "KINO-LA-2": [
      "Shots 3, 6 und 7 brauchen jemanden, der die Kamera hält oder mitläuft. Die holst du an einem anderen Nebeltag nach, unten im Nebel geht das überall.",
      "Allein am Hügel: Sag jemandem, welche Runde du läufst.",
    ],
  },
  mitnehmen: "Kleines Stativ, Powerbank, Stirnlampe, Wetter-App mit Nebelobergrenze, zweites Langarm für nach dem Aufstieg, trockene rote Socken, warme Jacke, Mütze und Handschuhe für zwischen den Takes.",
};
