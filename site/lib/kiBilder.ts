/**
 * Die mit KI erzeugten Bilder unter public/ki - ERZEUGT von
 * werkzeug/ki/verarbeite.cjs (Liste in ki.json), nicht von Hand gepflegt.
 * Die Menschen darauf gibt es nicht; das sagen auch die Bildnachweise auf
 * /ueber. Kein Fotograf, kein Ort: deshalb nicht in lib/fotos.ts.
 *
 * `job` ist die Kennung bei Higgsfield, ueber die sich das Original laden laesst.
 */
export const KI_BILDER = {
  "unterfuehrung": { breiten: [2000, 1400, 900] as const, seiten: 1.7708, fokus: "68% 45%", alt: "Schwarzweiss: eine Läuferin sprintet nachts durch eine nasse Unterführung aus Beton, hinter ihr zieht ein roter Lichtstreifen durchs Bild.", job: "7832b5f1-61a0-4eb7-86de-3781be883b3e" },
  "unterfuehrung-hoch": { breiten: [1080, 720] as const, seiten: 0.5647, fokus: "50% 0%", alt: "Schwarzweiss: eine Läuferin sprintet nachts durch eine nasse Unterführung aus Beton, hinter ihr zieht ein roter Lichtstreifen durchs Bild.", job: "fe259766-a768-49fc-9e8b-2d7bcc0656ff" },
  "schnuersenkel": { breiten: [2000, 1400, 900] as const, seiten: 1.7708, fokus: "62% 40%", alt: "Schwarzweiss: ein Läufer sitzt vor Tagesanbruch auf der Bettkante und bindet sich den Laufschuh, im Hintergrund glimmt ein rotes Licht.", job: "3a4b3068-f1a1-4a0a-b793-5332b6425171" },
  "schnuersenkel-hoch": { breiten: [1080, 720] as const, seiten: 0.5647, fokus: "60% 0%", alt: "Schwarzweiss: ein Läufer sitzt vor Tagesanbruch auf der Bettkante und bindet sich den Laufschuh, im Hintergrund glimmt ein rotes Licht.", job: "d0b7a395-13ab-40d2-902a-698c8a14af19" },
  "handgelenk": { breiten: [2000, 1400, 900] as const, seiten: 1.7708, fokus: "62% 50%", alt: "Schwarzweiss: eine geballte Faust im Regen, am Handgelenk eine runde Sportuhr ohne Marke, um das Zifferblatt ein roter Ring.", job: "2168cfbe-b025-4c7c-9540-072c4e11aa39" },
  "handgelenk-hoch": { breiten: [1080, 720] as const, seiten: 0.5647, fokus: "60% 0%", alt: "Schwarzweiss: eine geballte Faust im Regen, am Handgelenk eine runde Sportuhr ohne Marke, um das Zifferblatt ein roter Ring.", job: "4cc59a6c-622e-4bed-b2e9-61210772980e" },
  "crew": { breiten: [2000, 1400, 900] as const, seiten: 2.3494, fokus: "38% 40%", alt: "Schwarzweiss: vier Läuferinnen und Läufer kommen unter einem Viadukt aus dem Nebel, am Boden brennt eine rote Fackel.", job: "3dc74168-f1a5-46b7-8b69-7aa4d116deaf" },
} as const;

export type KiBildName = keyof typeof KI_BILDER;
