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
  "sport-laufsport": { breiten: [1200, 800, 500] as const, seiten: 0.8, fokus: "72% 50%", alt: "Zwei Menschen joggen auf einem Schotterweg an der Dranse bei Martigny, unter Kiefern und im Sommerlicht.", fotograf: "Alain Rouiller", ort: "Martigny VS", unsplash: "f7ewIFSg96Y" },
  "sport-radsport": { breiten: [800, 500] as const, seiten: 0.8, fokus: "42% 50%", alt: "Ein Radfahrer mit Helm auf einem Rennrad, mitgezogen fotografiert auf dem Turbinenplatz in Zürich, der Hintergrund verwischt.", fotograf: "Rapha Wilde", ort: "Zürich", unsplash: "rmYiwuuQ7NY" },
  "sport-mountainbike": { breiten: [800, 500] as const, seiten: 0.8, fokus: "50% 38%", alt: "Ein Mountainbiker in roter Jacke springt über eine Kante, unter ihm das Tal und verschneite Gipfel bei Leysin.", fotograf: "Nathanaël Desmeules", ort: "Leysin VD", unsplash: "Nvvmuwm5hUw" },
  "sport-triathlon": { breiten: [800, 500] as const, seiten: 0.8, fokus: "50% 62%", alt: "Ein Schwimmer im Kraulzug holt Luft, mit Brille und Badekappe, das Wasser spritzt um ihn.", fotograf: "Nathanaël Desmeules", ort: "Schweiz", unsplash: "1qHcXlmMdtw" },
  "sport-hyrox": { breiten: [800, 500] as const, seiten: 0.8, fokus: "50% 42%", alt: "Ein Athlet in Shorts und Laufschuhen springt weit in die Luft, über ihm Wolken, unter ihm eine Betonmauer in Basel.", fotograf: "Emanuel Kionke", ort: "Basel", unsplash: "qsYRwpM-S58" },
  "sport-fitness": { breiten: [800, 500] as const, seiten: 0.8, fokus: "62% 55%", alt: "Ein Kletterer mit freiem Oberkörper zieht sich an einer sonnigen Felswand bei Nendaz hoch, das Seil läuft neben ihm.", fotograf: "Yente Van Eynde", ort: "Nendaz VS", unsplash: "st6wsr25wOI" },
  "sport-fussball": { breiten: [800, 500] as const, seiten: 0.8, fokus: "45% 50%", alt: "Zwei Fussballer in blauem und orangem Trikot sprinten nebeneinander über den Rasen eines Sportplatzes.", fotograf: "Janosch Jost", ort: "Bronschhofen SG", unsplash: "i8XiabUW3mw" },
  "sport-motocross": { breiten: [800, 500] as const, seiten: 0.8, fokus: "50% 55%", alt: "Ein Motocross-Fahrer in orange-schwarzer Ausrüstung am dunklen Waldrand, dahinter verschneite Berge.", fotograf: "Leon Z.", ort: "Luzern", unsplash: "6XRB4ULpt40" },
  "sport-langlauf": { breiten: [800, 500] as const, seiten: 0.8, fokus: "58% 50%", alt: "Langlauf in roter Jacke auf einer frisch gespurten Loipe, links und rechts verschneite Tannen.", fotograf: "Stéphane Fellay", ort: "Bern", unsplash: "08lyoyhqxnE" },
  "zuerich": { breiten: [1400, 900, 600] as const, seiten: 1.5, fokus: "50% 50%", alt: "Ein Radfahrer am frühen Morgen am Bürkliplatz in Zürich, der See im kühlen Licht.", fotograf: "Tomi Blasic", ort: "Zürich", unsplash: "7mkBkcnrxnc" },
  "funktionen": { breiten: [2000, 1400, 900] as const, seiten: 2.2, fokus: "35% 55%", alt: "Ein Läufer mit Rucksack auf einem Uferweg bei Spiez, unter Bäumen, daneben der Thunersee und die Berge.", fotograf: "Alin Andersen", ort: "Spiez BE", unsplash: "XGAT-0KpnkU" },
  "geraete": { breiten: [2000, 1400, 900] as const, seiten: 2.2, fokus: "55% 85%", alt: "Eine Hand greift eine raue Felskante, am Handgelenk eine Sportuhr, im Hintergrund unscharf die Strasse.", fotograf: "Oliver Schwendener", ort: "Bern", unsplash: "hSQ3DFK3auU" },
  "wissenschaft": { breiten: [2000, 1400, 900] as const, seiten: 2.2, fokus: "50% 40%", alt: "Ein Hochspringer liegt rücklings über der Latte, unter ihm die rote Anlage eines Sportplatzes in Beringen.", fotograf: "Andri Aeschlimann", ort: "Beringen SH", unsplash: "PEyvTV1K5JE" },
  "ueber": { breiten: [2000, 1400, 900] as const, seiten: 2.2, fokus: "50% 55%", alt: "Grüne Hügel bei Hirzel im Morgennebel, einzelne Bäume ragen heraus.", fotograf: "Ricardo Gomez Angel", ort: "Hirzel ZH", unsplash: "EcHGbi8Lakc" },
  "panorama": { breiten: [2000, 1400, 900] as const, seiten: 2.4, fokus: "30% 50%", alt: "Mountainbiker hintereinander auf einem schmalen Weg am steilen Grashang des Balmeregghorns, unter ihnen ein Wolkenmeer.", fotograf: "Kay Liedl", ort: "Hasliberg BE", unsplash: "hQnexAhuf-E" },
} as const;

export type FotoName = keyof typeof FOTOS;
