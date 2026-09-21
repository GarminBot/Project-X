/**
 * Die Fotos unter public/fotos mit Massen, Bildfokus und Bildtext - ERZEUGT
 * vom Foto-Werkzeug (werkzeug/fotos/verarbeite.cjs, Liste in fotos.json),
 * nicht von Hand gepflegt. Jedes Foto liegt in den genannten
 * Breiten als <name>-<breite>.avif und .webp vor; tests/fotos.test.mjs haelt
 * Manifest und Dateien zusammen. Die Quellen stehen in public/fotos/QUELLEN.md.
 *
 * `seiten` ist Breite geteilt durch Hoehe, `fokus` der Bildpunkt, der beim
 * Beschnitt erhalten bleibt (object-position).
 */
export const FOTOS = {
  "hero": { breiten: [2000, 1400, 900] as const, seiten: 1.6, fokus: "50% 45%", alt: "Ein Läufer in roter Jacke läuft einen Wiesenpfad zwischen nebelverhangenen grünen Bergflanken hinunter.", fotograf: "Lucas Canino", unsplash: "MFCzJQoFXzc" },
  "hero-hoch": { breiten: [900, 600] as const, seiten: 0.8, fokus: "50% 45%", alt: "Ein Läufer in roter Jacke läuft einen Wiesenpfad zwischen nebelverhangenen grünen Bergflanken hinunter.", fotograf: "Lucas Canino", unsplash: "MFCzJQoFXzc" },
  "schluss": { breiten: [2000, 1400, 900] as const, seiten: 2, fokus: "50% 55%", alt: "Ein Rennrad auf einer leeren Strasse durch grüne Hügel, darüber Wolken im Morgenlicht.", fotograf: "Urban Vintage", unsplash: "VfUN94cUy4o" },
  "problem": { breiten: [1400, 900, 600] as const, seiten: 1.5, fokus: "50% 50%", alt: "Eine Läuferin am frühen Morgen am Seeufer einer Stadt, die Skyline spiegelt sich in einer Pfütze.", fotograf: "Robert V. Ruggiero", unsplash: "XOzA_9zvOXA" },
  "sport-laufsport": { breiten: [1200, 800, 500] as const, seiten: 0.8, fokus: "40% 50%", alt: "Ein Trailrunner auf einem Bergpfad, im Hintergrund Gletscher und Felsgipfel.", fotograf: "Brian Metzler", unsplash: "nmWQ2SKvj5M" },
  "sport-radsport": { breiten: [800, 500] as const, seiten: 0.8, fokus: "60% 50%", alt: "Ein Rennradfahrer in einer Kurve auf einer Forststrasse im dunklen Nadelwald.", fotograf: "Viktor Bystrov", unsplash: "Gi0OMNguFaw" },
  "sport-mountainbike": { breiten: [800, 500] as const, seiten: 0.8, fokus: "50% 50%", alt: "Ein Mountainbiker auf einem Waldweg, Licht fällt durch die Bäume.", fotograf: "Tim Foster", unsplash: "qrIy8dBzCVU" },
  "sport-triathlon": { breiten: [800, 500] as const, seiten: 0.8, fokus: "35% 50%", alt: "Ein Schwimmer im Kraulzug auf einem dunklen See, dahinter Berge unter Wolken.", fotograf: "Todd Quackenbush", unsplash: "E9PJO_vL3E8" },
  "sport-hyrox": { breiten: [800, 500] as const, seiten: 0.8, fokus: "40% 50%", alt: "Eine Athletin schiebt einen beladenen Schlitten über den Hallenboden.", fotograf: "Alora Griffiths", unsplash: "AkEr0jc5Lvs" },
  "sport-fitness": { breiten: [800, 500] as const, seiten: 0.8, fokus: "50% 50%", alt: "Eine Athletin hebt eine schwere Langhantel in einer dunklen Halle.", fotograf: "Rodrigo Rodrigues", unsplash: "78E-sY8mVsM" },
  "sport-fussball": { breiten: [800, 500] as const, seiten: 0.8, fokus: "45% 45%", alt: "Ein Fussballer trifft den Ball im Volley, dahinter ein dramatischer Himmel.", fotograf: "Sven Kucinic", unsplash: "Z0KjmjxUsKs" },
  "sport-motocross": { breiten: [800, 500] as const, seiten: 0.8, fokus: "50% 50%", alt: "Ein Motocross-Fahrer in roter Ausrüstung auf einem Felsvorsprung über einem Bergsee.", fotograf: "Davide Zanotti", unsplash: "vywvUvgCw58" },
  "sport-langlauf": { breiten: [800, 500] as const, seiten: 0.8, fokus: "50% 55%", alt: "Zwei Langläufer in der Loipe durch einen verschneiten Wald, mit langen Schatten.", fotograf: "Greg Rosenke", unsplash: "y1thcIL8p6Y" },
  "zuerich": { breiten: [1400, 900, 600] as const, seiten: 1.5, fokus: "50% 50%", alt: "Ein Radfahrer am frühen Morgen am Bürkliplatz in Zürich, der See im kühlen Licht.", fotograf: "Tomi Blasic", unsplash: "7mkBkcnrxnc" },
  "funktionen": { breiten: [2000, 1400, 900] as const, seiten: 2.2, fokus: "50% 40%", alt: "Ein Läufer in der Abenddämmerung in der Stadt, der Blick geht zur Uhr am Handgelenk.", fotograf: "Harry Gillen", unsplash: "aWq5OYs59-o" },
  "geraete": { breiten: [2000, 1400, 900] as const, seiten: 2.2, fokus: "50% 45%", alt: "Ein Läufer in orangefarbener Jacke stellt die Sportuhr am Handgelenk ein.", fotograf: "Muskan Bhan", unsplash: "8ySE4_fmy5Y" },
  "wissenschaft": { breiten: [2000, 1400, 900] as const, seiten: 2.2, fokus: "50% 50%", alt: "Läuferinnen und Läufer von oben auf einer roten Bahn, mit langen Schatten in den Bahnen.", fotograf: "Steven Lelham", unsplash: "atSaEOeE8Nk" },
  "ueber": { breiten: [2000, 1400, 900] as const, seiten: 2.2, fokus: "50% 55%", alt: "Grüne Hügel bei Hirzel im Morgennebel, einzelne Bäume ragen heraus.", fotograf: "Ricardo Gomez Angel", unsplash: "EcHGbi8Lakc" },
} as const;

export type FotoName = keyof typeof FOTOS;
