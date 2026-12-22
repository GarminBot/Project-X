/**
 * Die mit KI erzeugten Bilder unter public/ki - ERZEUGT von
 * werkzeug/ki/verarbeite.cjs (Liste in ki.json), nicht von Hand gepflegt.
 * Die Menschen darauf gibt es nicht; das sagen auch die Bildnachweise auf
 * /ueber. Kein Fotograf, kein Ort: deshalb nicht in lib/fotos.ts.
 *
 * `job` ist die Kennung bei Higgsfield, ueber die sich das Original laden laesst.
 */
export const KI_BILDER = {
  "laeuferin-nacht": { breiten: [2000, 1400, 900] as const, seiten: 1.7708, fokus: "50% 0%", alt: "Schwarzweiss: eine Läuferin sprintet nachts im Regen frontal auf die Kamera zu, unter ihrem Fuss spritzt das Wasser vom Asphalt.", job: "cd947141-e6c9-4b27-9738-f17608280e58" },
  "laeuferin-labor": { breiten: [2000, 1400, 900] as const, seiten: 1.7708, fokus: "50% 0%", alt: "Dieselbe Läuferin in derselben Haltung, jetzt in einem weissen Labor: an Schulter und Oberschenkel kleben Sensoren mit dünnen Kabeln.", job: "3010c57e-85e4-4371-a7bf-251973474129" },
  "laeuferin-nacht-hoch": { breiten: [1080, 720] as const, seiten: 0.5000, fokus: "50% 0%", alt: "Schwarzweiss: eine Läuferin sprintet nachts im Regen frontal auf die Kamera zu, unter ihrem Fuss spritzt das Wasser vom Asphalt.", job: "cd947141-e6c9-4b27-9738-f17608280e58" },
  "laeuferin-labor-hoch": { breiten: [1080, 720] as const, seiten: 0.5000, fokus: "50% 0%", alt: "Dieselbe Läuferin in derselben Haltung, jetzt in einem weissen Labor: an Schulter und Oberschenkel kleben Sensoren mit dünnen Kabeln.", job: "3010c57e-85e4-4371-a7bf-251973474129" },
  "laeufer-nacht": { breiten: [2000, 1400, 900] as const, seiten: 1.7708, fokus: "50% 0%", alt: "Schwarzweiss: ein Läufer sprintet nachts im Regen frontal auf die Kamera zu, neben ihm brennt ein Flutlicht.", job: "81cfc236-dc41-41a4-97d3-e35b7399e2ef" },
  "laeufer-labor": { breiten: [2000, 1400, 900] as const, seiten: 1.7708, fokus: "50% 0%", alt: "Derselbe Läufer in derselben Haltung, jetzt in einem weissen Labor mit Sensoren an Brust, Schultern und Oberschenkeln.", job: "da5dc012-7bfb-486e-9813-f8517f1d1c11" },
  "fussballschuhe": { breiten: [2000, 1400, 900] as const, seiten: 1.3364, fokus: "36% 60%", alt: "Schwarzweiss: ein Paar schmutzige Fussballschuhe hängt nachts an einem Maschendrahtzaun, hinten auf dem Platz leuchtet ein rotes Licht.", job: "5b1b8e68-3260-45e7-b7d4-fb3629fe669f" },
  "teller": { breiten: [2000, 1400, 900] as const, seiten: 1.3364, fokus: "34% 42%", alt: "Schwarzweiss von oben: ein Teller mit Linsen-Curry und Reis auf einem schwarzen Tisch, daneben eine Hand mit Löffel und einer Sportuhr mit rotem Ring.", job: "b47a1e53-2b73-4854-a485-ddf29e727ba8" },
  "bordstein": { breiten: [2000, 1400, 900] as const, seiten: 1.3364, fokus: "66% 45%", alt: "Schwarzweiss: ein erschöpfter Läufer sitzt nachts mit gesenktem Kopf auf dem Bordstein, Dampf steigt auf, hinten leuchten rote Rücklichter.", job: "10df1344-e9fe-4aea-89ff-3c2941b926fe" },
  "unterfuehrung": { breiten: [2000, 1400, 900] as const, seiten: 1.7708, fokus: "68% 45%", alt: "Schwarzweiss: eine Läuferin sprintet nachts durch eine nasse Unterführung aus Beton, hinter ihr zieht ein roter Lichtstreifen durchs Bild.", job: "7832b5f1-61a0-4eb7-86de-3781be883b3e" },
  "schnuersenkel": { breiten: [2000, 1400, 900] as const, seiten: 1.7708, fokus: "62% 40%", alt: "Schwarzweiss: ein Läufer sitzt vor Tagesanbruch auf der Bettkante und bindet sich den Laufschuh, im Hintergrund glimmt ein rotes Licht.", job: "3a4b3068-f1a1-4a0a-b793-5332b6425171" },
  "handgelenk": { breiten: [2000, 1400, 900] as const, seiten: 1.7708, fokus: "62% 50%", alt: "Schwarzweiss: eine geballte Faust im Regen, am Handgelenk eine runde Sportuhr ohne Marke, um das Zifferblatt ein roter Ring.", job: "2168cfbe-b025-4c7c-9540-072c4e11aa39" },
  "lauftreff": { breiten: [1400, 900] as const, seiten: 1.3364, fokus: "48% 30%", alt: "Schwarzweiss: drei Freunde stehen nach dem Lauf nachts Arm in Arm unter einer Brücke, verschwitzt, und lachen laut, eine Faust geht in die Luft.", job: "3223d033-51f7-4a84-bc4e-5dd3544fd2be" },
  "seeweg": { breiten: [1400, 900] as const, seiten: 1.3364, fokus: "46% 30%", alt: "Schwarzweiss bei hellem Tag: eine Frau mit Locken joggt auf einem Weg am See, lacht und breitet die Arme aus, zwei Freundinnen laufen hinter ihr.", job: "2a643bf6-47ff-465a-9a65-f241dee2d997" },
} as const;

export type KiBildName = keyof typeof KI_BILDER;
