// Erzeugt serie.json (alle Ausschnitte, je hell und dunkel) und
// einrichten.json (braucht die Einrichtung "offen", eigener Lauf).
// Genau die 14 Bilder, die die Website einbindet — nichts auf Vorrat.
import { writeFileSync } from "node:fs";

import { APP as BASIS, BILDER as OUT } from "./pfade.mjs";
const V = 4 / 3;
const P = 14; // Innenabstand, damit Text nicht an der Kante klebt

const jobs = [
  // Hero: das Dashboard auf dem Handy, 9:16 als Ausschnitt des Anfangs
  { name: "dashboard-handy", url: "/", width: 390, height: 693, maxBreite: 780 },
  // Zahlenreihe des Dashboards — die Wochen-Kilometer darin sind dieselbe
  // Zeile, die der Coach im Chat nennt (chat-zahl); die Saat rechnet beide.
  { name: "dashboard-zahlen", url: "/", width: 1024, height: 900, selector: "#belege-titel", hoch: "section", pad: P, maxBreite: 1200 },
  { name: "verbindungen", url: "/verbindungen", width: 1024, height: 900, selector: "#verbunden", hoch: "section", pad: P, aspekt: V, maxBreite: 1200 },
  // Der Kalender-Abschnitt ist seit dem 03.11.2026 zugeklappt. Geoeffnet wird
  // er hier per Skript, nicht mit ?fokus=kalender: das rollt die Seite weich
  // hin, und das helle Bild entstand mitten in der Bewegung (39 px versetzt).
  { name: "kalender-freigaben", url: "/verbindungen", width: 1024, height: 900, js: "document.querySelector('section[aria-labelledby=\"kalender\"] > details').open = true", bereich: { von: "Kalender-Abos (.ics)", bis: "kein Schreiben zu." }, spalte: "main", padY: 10, maxBreite: 1200 },
  { name: "plan-woche", url: "/plan", width: 1024, height: 900, selector: 'section[aria-label^="Diese Woche"]', pad: P, aspekt: V, maxBreite: 1200 },
  { name: "plan-saison", url: "/plan", width: 1024, height: 900, selector: "#saison", hoch: "section", pad: P, aspekt: V, maxBreite: 1200 },
  { name: "coach-chat", url: "/coach", width: 1024, height: 1500, bereich: { von: "Am Samstag ist ein Fussballturnier", bis: "Aufbau tun." }, padX: 16, padY: 6, aspekt: V, maxBreite: 1200 },
  { name: "chat-planaenderung", url: "/coach", width: 1024, height: 1500, bereich: { von: "Am Samstag ist ein Fussballturnier", bis: "bleiben die Intervalle." }, padX: 16, padY: 6, aspekt: 1.6, maxBreite: 1200 },
  { name: "chat-zahl", url: "/coach", width: 1024, height: 1500, bereich: { von: "Wie viele Kilometer", bis: "in der Woche drin." }, padX: 16, padY: 6, maxBreite: 1200 },
  { name: "analyse-last", url: "/analytics", width: 1024, height: 900, selector: "#last-titel", hoch: "section", pad: P, aspekt: V, maxBreite: 1200 },
  { name: "analyse-heute", url: "/analytics", width: 1024, height: 900, selector: "#heute-titel", hoch: "section", pad: P, aspekt: V, maxBreite: 1200 },
  { name: "ernaehrung-heute", url: "/ernaehrung", width: 1024, height: 900, selector: "#heute", hoch: "section", pad: P, aspekt: V, maxBreite: 1200 },
  { name: "profil-zyklus", url: "/profil", width: 1024, height: 900, bereich: { von: "Eine ausbleibende Periode", bis: "Ein Widerruf" }, spalte: "main", padY: 12, maxBreite: 1200 },
];
const einrichten = [
  // Anker statt selector "main": dessen Kasten reicht je nach Lauf bis in die
  // Kopfzeile hinein — im Bild stand dann ein halbes Logo ueber der Ueberschrift.
  { name: "einrichten-zeit", url: "/einrichten?schritt=zeit", width: 1024, height: 900, bereich: { von: "Schritt 6 von 10", bis: "plant dein Coach." }, spalte: "main", padY: 12, maxBreite: 1200 },
];

function ausbreiten(liste) {
  const a = [];
  for (const j of liste) {
    for (const [thema, scheme] of [["hell", "light"], ["dunkel", "dark"]]) {
      const { name, url, ...rest } = j;
      a.push({ ...rest, url: BASIS + url, scheme, out: `${OUT}/${name}-${thema}.webp` });
    }
  }
  return a;
}
writeFileSync(new URL("./serie.json", import.meta.url), JSON.stringify(ausbreiten(jobs), null, 1));
writeFileSync(new URL("./einrichten.json", import.meta.url), JSON.stringify(ausbreiten(einrichten), null, 1));
console.log(`serie: ${jobs.length * 2} Auftraege, einrichten: ${einrichten.length * 2}`);
