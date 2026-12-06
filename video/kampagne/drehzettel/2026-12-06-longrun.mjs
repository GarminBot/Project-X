// Drehzettel: der Longrun am Sonntag, 6.12.2026. Welche Shots aus den Drehbüchern
// an diesem Lauf gehen, nach Wetter und Licht geordnet. Hier stehen nur Kennungen,
// Shot-Nummern und was für diesen Tag dazukommt; Bild, Kamera, Handlung, Ton,
// Text, Ort, Licht und Regie kommen aus den Drehbüchern (videos-*.mjs).
//
//   node werkzeug/kampagne-drehzettel.mjs kampagne/drehzettel/2026-12-06-longrun.mjs
//
// Aufbau (gilt für jede Datei hier):
//   titel, datum      Kopf der ersten Seite und Fusszeile
//   kleider           Name → Beschreibung, z. B. hell und dunkel. Mehr als eines
//                     heisst: vor dem Lauf entscheiden. «egal» ist ein Zusatz für
//                     die Videos, denen die Kleider egal sind.
//   gruppen           je Bedingung (Wetter, Licht, Woche): titel, wann (das Kürzel
//                     in der Spalte «Wann») und die videos mit
//                     id, shots (Nummern wie auf der Seite zum Drehen, 1 = erste
//                     Einstellung, oder "alle" ohne Endkarte), was, wer, kleider,
//                     wann (nur wenn anders als in der Gruppe)
//   zusatz            weitere Bedingung einzelner Shots (Spalte «Wann»)
//   hinweise          was nur für diesen Tag gilt, fett über der Regie
//   mitnehmen         eine Zeile; ohne sie gilt KLEIDUNG.mitbringen
export default {
  titel: "Longrun",
  datum: "So 6.12.2026",
  kleider: {
    hell: "Ecru-Langarm (ab 8 °C das T-Shirt), dunkle Shorts (unter 3 °C schwarze Tights darunter), rote Socken, helle Schuhe",
    dunkel: "schwarzes oder anthrazitfarbenes Langarm, schwarze Shorts oder Tights, rote Socken, Kappe in Ecru",
    egal: "im Training Langarm oder Regenjacke",
  },
  gruppen: [
    {
      titel: "Passt zu jedem Longrun",
      wann: "immer",
      videos: [
        { id: "MANIFEST-LA-1", shots: [5, 6, 7, 8, 9], was: "Shots 5–9: Pfütze, Uhr, grauer Feldweg, Überholen, Gesicht", wer: "Kamera-Person; für Shot 8 jemand, der wirklich schneller läuft (Einwilligung)", kleider: "dunkel" },
        { id: "POV-LA-1", shots: "alle", was: "ganzes Video", wer: "Nordic-Walkerin (Einwilligung) und Kamera-Person; Einheit mit Pulsziel", kleider: "hell" },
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
        { id: "KINO-MS-1", shots: [10, 11, 12], was: "Shots 10–12: «SO Longrun»", wer: "Kamera-Person", kleider: "hell" },
      ],
    },
    {
      titel: "Nur wenn du im Dunkeln oder in der Dämmerung losläufst",
      wann: "dunkel",
      videos: [
        { id: "MANIFEST-LA-1", shots: [1, 2, 3, 4], was: "Shots 1–4: Wecker, Bettkante, Haustür, Strasse im Regen", wer: "Kamera-Person", kleider: "dunkel" },
        { id: "MANIFEST-MS-1", shots: [1, 4, 6, 9, 14, 16], was: "Shots 1, 4, 6, 9, 14, 16: Ufer, Uhr, Schotterweg, Laterne, Feld", wer: "Kamera-Person", kleider: "dunkel" },
        { id: "KINO-LA-5", shots: [2, 16], was: "Training 1 und 8: Flur mit Stirnlampe", wer: "allein mit Stativ", kleider: "egal" },
        { id: "KINO-LA-3", shots: "alle", was: "ganzes Video", wer: "Kamera-Person (Warnweste)", kleider: "hell" },
      ],
    },
    {
      titel: "Nur bei bewölktem Himmel ohne Regen, 10 bis 15 Uhr, mit Pfütze und Wasser auf der Strecke",
      wann: "bewölkt",
      videos: [{ id: "KINO-LA-1", shots: "alle", was: "ganzes Video", wer: "Kamera-Person", kleider: "hell" }],
    },
    {
      titel: "Nur bei Hochnebel und einem Hügel, der darüber hinausragt (ab 14:30)",
      wann: "Nebel",
      videos: [{ id: "KINO-LA-2", shots: "alle", was: "ganzes Video", wer: "Kamera-Person", kleider: "hell" }],
    },
    {
      titel: "Nur bei Regen",
      wann: "Regen",
      videos: [{ id: "KINO-LA-5", shots: [4, 14], was: "Training 2 und 7: Füsse im Matsch, nasse Schuhe im Flur", wer: "allein mit Stativ", kleider: "egal" }],
    },
  ],
  zusatz: {
    "MANIFEST-LA-1": { 3: "+ Regen", 4: "+ Regen", 5: "über 3 °C" },
    "MANIFEST-MS-1": { 9: "+ Regen" },
  },
  hinweise: {
    "KINO-LA-5": [
      "Training 2 ist ein Paar mit Ziel 3: derselbe Ausschnitt wie das Foto der Füsse vom Ziel.",
      "Nur Training, das wirklich in deinem Plan steht.",
    ],
    "STIMME-MS-1": ["Heute nur die Pfütze: eine der vier Zeitlupen, 2.5 s im Video. Bei über 3 °C, sonst nasser Asphalt."],
    "ALLTAG-MS-1": [
      "Dazu ein zweiter Clip vom Alltag davor (5 bis 10 s), wie an den anderen Tagen.",
      "Die Woche auf /plan heute als Bildschirmaufnahme sichern (Shot 2), solange es noch diese Woche ist.",
    ],
    "KINO-MS-1": ["Die Woche auf /plan heute als Bildschirmaufnahme sichern (Shot 1), solange es noch diese Woche ist."],
    "MANIFEST-LA-1": ["Ist die Stimme noch nicht aufgenommen, trotzdem drehen und jede Einstellung lang laufen lassen; geschnitten wird später auf die Stimme."],
    "MANIFEST-MS-1": ["Ist die Stimme noch nicht aufgenommen, trotzdem drehen und jede Einstellung lang laufen lassen; geschnitten wird später auf die Stimme."],
  },
  mitnehmen: "Kleines Stativ, Powerbank, Stirnlampe, weisse Kabel-Kopfhörer (KINO-LA-1), trockene rote Socken, zweites Paar Schuhe, Ersatz-Shirt, Handtuch, warme Jacke, Einwilligungen und Stift.",
};
