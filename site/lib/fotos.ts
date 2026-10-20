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
  "hero": { breiten: [2000, 1400, 900] as const, seiten: 1.6, fokus: "50% 55%", alt: "Ein Läufer in gelber Jacke rennt über eine Hängebrücke im Berner Oberland, vor ihm Tannenwald, Fels und die tief stehende Sonne.", fotograf: "Fabio Comparelli", ort: "Berner Oberland", unsplash: "uq2E2V4LhCY" },
  "hero-hoch": { breiten: [900, 600] as const, seiten: 0.8, fokus: "50% 50%", alt: "Ein Läufer in gelber Jacke rennt über eine Hängebrücke im Berner Oberland, vor ihm Tannenwald, Fels und die tief stehende Sonne.", fotograf: "Fabio Comparelli", ort: "Berner Oberland", unsplash: "uq2E2V4LhCY" },
  "schluss": { breiten: [2000, 1400, 900] as const, seiten: 2, fokus: "50% 50%", alt: "Die Tremola am Gotthardpass von oben: Kehre um Kehre über grüne Hänge, auf der Strasse zwei Radfahrer.", fotograf: "Adrian Schledorn", ort: "Gotthardpass TI", unsplash: "_JfxcCWBlAY" },
  "problem": { breiten: [1400, 900, 600] as const, seiten: 1.5, fokus: "50% 55%", alt: "Jemand rennt am Bahnsteig in Zürich neben einer roten S-Bahn her, in der Bewegung verwischt.", fotograf: "Cheng Lin", ort: "Zürich", unsplash: "fSJmzixS1Z8" },
  "sport-laufsport": { breiten: [1200, 800, 500] as const, seiten: 0.8, fokus: "50% 62%", alt: "Eine Läuferin auf dem Uferweg am Zugersee zwischen zwei gestutzten Bäumen, dahinter der See im warmen Licht.", fotograf: "Ilia Bronskiy", ort: "Zug ZG", unsplash: "KYrEV5K3ERY" },
  "sport-radsport": { breiten: [800, 500] as const, seiten: 0.8, fokus: "80% 50%", alt: "Ein Rennvelofahrer im roten Trikot steht an der Grossglockner-Hochalpenstrasse, hinter ihm ein verschneiter Gipfel.", fotograf: "Urs Golling (Maloja Pushbikers)", ort: "Grossglockner-Hochalpenstrasse, Österreich", unsplash: "5-3-Rjd0d_U" },
  "sport-mountainbike": { breiten: [800, 500] as const, seiten: 0.8, fokus: "50% 50%", alt: "Ein Mountainbiker mit Rucksack fährt den Trail vom Jochpass hinunter, unten der Engstlensee und die Berge.", fotograf: "Kay Liedl", ort: "Jochpass BE", unsplash: "AtDCLyqdCD4" },
  "sport-triathlon": { breiten: [800, 500] as const, seiten: 0.8, fokus: "50% 30%", alt: "Triathlon in Erlangen: ein dichtes Feld von Schwimmern im Wasser, daneben gelbe Bojen und ein Begleitboot, hinten eine Brücke.", fotograf: "Markus Spiske", ort: "Erlangen, Deutschland", unsplash: "p33USAasLp0" },
  "sport-hyrox": { breiten: [800, 500] as const, seiten: 0.8, fokus: "50% 50%", alt: "Ein Athlet macht Ausfallschritte mit einem schweren Sandsack auf den Schultern, hinter ihm weitere Starter im Wettkampf.", fotograf: "Grace Anne Bobadilla", ort: "Brisbane, Australien", unsplash: "S2u10SEGh_Y" },
  "sport-fitness": { breiten: [800, 500] as const, seiten: 0.8, fokus: "50% 20%", alt: "Schwarzweiss: ein Mann mit nacktem Oberkörper zieht sich an der Klimmzugstange hoch, von hinten fotografiert.", fotograf: "Edgar Chaparro", ort: "Albuquerque, USA", unsplash: "sHfo3WOgGTU" },
  "sport-fussball": { breiten: [800, 500] as const, seiten: 0.8, fokus: "45% 50%", alt: "Zwei Fussballer in blauem und orangem Trikot sprinten nebeneinander über den Rasen eines Sportplatzes.", fotograf: "Janosch Jost", ort: "Bronschhofen SG", unsplash: "i8XiabUW3mw" },
  "sport-motocross": { breiten: [800, 500] as const, seiten: 0.8, fokus: "80% 50%", alt: "Ein Motocross-Fahrer mit der Startnummer 351 legt sich in die Kurve, Erde spritzt auf, dahinter ein Zaun.", fotograf: "viklundvisuals", ort: "ohne Ortsangabe", unsplash: "DRZSodn4PO4" },
  "sport-langlauf": { breiten: [800, 500] as const, seiten: 0.8, fokus: "80% 50%", alt: "Schwarzweiss von oben: ein Langläufer im Aufstieg neben der gespurten Loipe, sein Schatten fällt lang in den Schnee.", fotograf: "Tom Dils", ort: "Mount Van Hoevenberg, USA", unsplash: "ZEraBEoSRSw" },
  "zuerich": { breiten: [1400, 900, 600] as const, seiten: 1.5, fokus: "50% 50%", alt: "Ein Radfahrer am frühen Morgen am Bürkliplatz in Zürich, der See im kühlen Licht.", fotograf: "Tomi Blasic", ort: "Zürich", unsplash: "7mkBkcnrxnc" },
  "funktionen": { breiten: [2000, 1400, 900] as const, seiten: 2.2, fokus: "35% 55%", alt: "Ein Läufer mit Rucksack auf einem Uferweg bei Spiez, unter Bäumen, daneben der Thunersee und die Berge.", fotograf: "Alin Andersen", ort: "Spiez BE", unsplash: "XGAT-0KpnkU" },
  "geraete": { breiten: [2000, 1400, 900] as const, seiten: 2.2, fokus: "55% 85%", alt: "Eine Hand greift eine raue Felskante, am Handgelenk eine Sportuhr, im Hintergrund unscharf die Strasse.", fotograf: "Oliver Schwendener", ort: "Bern", unsplash: "hSQ3DFK3auU" },
  "wissenschaft": { breiten: [2000, 1400, 900] as const, seiten: 2.2, fokus: "50% 40%", alt: "Ein Hochspringer liegt rücklings über der Latte, unter ihm die rote Anlage eines Sportplatzes in Beringen.", fotograf: "Andri Aeschlimann", ort: "Beringen SH", unsplash: "PEyvTV1K5JE" },
  "ueber": { breiten: [2000, 1400, 900] as const, seiten: 2.2, fokus: "50% 55%", alt: "Grüne Hügel bei Hirzel im Morgennebel, einzelne Bäume ragen heraus.", fotograf: "Ricardo Gomez Angel", ort: "Hirzel ZH", unsplash: "EcHGbi8Lakc" },
  "panorama": { breiten: [2000, 1400, 900] as const, seiten: 2.4, fokus: "30% 50%", alt: "Mountainbiker hintereinander auf einem schmalen Weg am steilen Grashang des Balmeregghorns, unter ihnen ein Wolkenmeer.", fotograf: "Kay Liedl", ort: "Hasliberg BE", unsplash: "hQnexAhuf-E" },
} as const;

export type FotoName = keyof typeof FOTOS;
