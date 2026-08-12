// Nährwert-Datenbank: rechnet die Werte einer Mahlzeit aus erkannten Zutaten,
// statt sie schätzen zu lassen.
//
// WARUM NICHT CRONOMETER: Cronometer ist die App, die der Athlet kennt — aber
// sie hat für Endnutzer keine öffentliche API (live geprüft: cronometer.com/api
// antwortet 404, api.cronometer.com existiert nicht; die "Pro API" ist ein
// Produkt für Ernährungsberater mit eigenem Vertrag). Die GENAUIGKEIT, um die
// es geht, kommt ohnehin nicht von Cronometer selbst, sondern von der
// Datenbank dahinter: USDA FoodData Central. Die ist offiziell, kostenlos und
// öffentlich — also greifen wir direkt auf dieselbe Quelle zu.
//
// DER FALLSTRICK, den diese Datei löst: Die USDA-Suche versteht nur Englisch
// UND liefert oft plausibel aussehenden Unsinn. Live gemessen:
//   "Hühnerbrust"      -> 2016 Treffer, erster: "Silk COCO OAT H&H CREAMER"
//   "spaghetti cooked" -> erster Treffer: "Spaghetti squash" (49 kcal/100g,
//                         echte Spaghetti haben ~158)
// Ein blindes "nimm den ersten Treffer" wäre also SCHLECHTER als Claudes
// Schätzung. Deshalb liefert Claude pro Zutat zusätzlich seine eigene
// kcal/100g-Schätzung, und hier wird unter mehreren Kandidaten derjenige
// gewählt, der am besten dazu passt. Passt keiner, gewinnt Claudes Schätzung.
// Die Datenbank PRÄZISIERT damit nur — sie kann das Ergebnis nie verschlechtern.

const API = "https://api.nal.usda.gov/fdc/v1/foods/search";

// Generische Rohdaten und zubereitete Speisen statt Markenprodukte: "Branded"
// enthält zehntausende Etiketten mit viel Rauschen (siehe Creamer-Beispiel).
const DATA_TYPES = "Foundation,SR Legacy,Survey (FNDDS)";

// Nährstoff-IDs der USDA-Systematik.
const N_KCAL = 1008;
const N_PROTEIN = 1003;
const N_FAT = 1004;
const N_CARBS = 1005;

// Wie weit darf der Datenbank-Treffer von Claudes Schätzung abweichen, um noch
// als "dasselbe Lebensmittel" zu gelten? 60 % nach oben/unten ist grosszügig
// genug für Zubereitungsunterschiede (Nudeln al dente vs. weich, mit/ohne Öl),
// aber eng genug, um Spaghettikürbis (49) von Spaghetti (158) zu trennen.
const TOLERANZ = 0.6;

// Zeitbudget: die Analyse läuft in einer Vercel-Function mit 60 s. Pro Zutat
// ein Abruf — bei einem Teller mit fünf Zutaten darf das den Modellaufruf
// nicht überholen.
const GESAMT_BUDGET_MS = 12_000;
const EINZEL_TIMEOUT_MS = 5_000;

export type Zutat = {
  /** Anzeigename auf Deutsch, z.B. "Spaghetti (gekocht)". */
  name: string;
  /** Englischer Suchbegriff für die Datenbank, z.B. "pasta, cooked". */
  suchbegriff: string;
  /** Menge in Gramm (bei Flüssigkeiten: Milliliter ≈ Gramm). */
  gramm: number;
  /** Claudes eigene Schätzung pro 100 g — Plausibilitätsanker UND Fallback. */
  kcalPro100g: number;
  proteinPro100g: number;
  carbsPro100g: number;
  fatPro100g: number;
};

export type NaehrwertErgebnis = {
  calories: number;
  protein: number;
  carbs: number;
  fat: number;
  /** Wie viele Zutaten aus der Datenbank kamen (Rest: Claudes Schätzung). */
  ausDatenbank: number;
  gesamt: number;
  /** Pro Zutat eine Zeile für die ehrliche Anzeige. */
  herkunft: string[];
};

type UsdaTreffer = { description: string; kcal: number; protein: number; carbs: number; fat: number };

function naehrwert(food: Record<string, unknown>, id: number): number | null {
  const liste = (food.foodNutrients as { nutrientId?: number; value?: number }[] | undefined) ?? [];
  const n = liste.find((x) => x.nutrientId === id);
  return typeof n?.value === "number" ? n.value : null;
}

/** Kandidaten für einen Suchbegriff holen — alle Werte je 100 g. */
async function suche(begriff: string, apiKey: string): Promise<UsdaTreffer[]> {
  const params = new URLSearchParams({
    query: begriff,
    pageSize: "5",
    dataType: DATA_TYPES,
    api_key: apiKey,
  });
  const res = await fetch(`${API}?${params.toString()}`, {
    signal: AbortSignal.timeout(EINZEL_TIMEOUT_MS),
    // Nährwerte ändern sich nicht — der Next.js-Cache spart Abrufe und hält
    // uns weit unter dem USDA-Ratenlimit (1000/Stunde).
    next: { revalidate: 60 * 60 * 24 * 30 },
  });
  if (!res.ok) throw new Error(`USDA-Abruf fehlgeschlagen: ${res.status}`);
  const json = (await res.json()) as { foods?: Record<string, unknown>[] };
  return (json.foods ?? [])
    .map((f) => {
      const kcal = naehrwert(f, N_KCAL);
      if (kcal == null) return null;
      return {
        description: String(f.description ?? "?"),
        kcal,
        protein: naehrwert(f, N_PROTEIN) ?? 0,
        carbs: naehrwert(f, N_CARBS) ?? 0,
        fat: naehrwert(f, N_FAT) ?? 0,
      };
    })
    .filter((x): x is UsdaTreffer => x !== null);
}

/**
 * Wählt unter den Kandidaten den plausibelsten — gemessen an Claudes eigener
 * kcal-Schätzung. Genau das verhindert den Spaghettikürbis-Fall.
 */
function besterTreffer(kandidaten: UsdaTreffer[], erwarteteKcal: number): UsdaTreffer | null {
  if (kandidaten.length === 0) return null;
  // Bei einer Zutat ohne nennenswerte Kalorien (Salat, Gewürze) ist ein
  // relativer Vergleich sinnlos — dann reicht der erste Treffer.
  if (erwarteteKcal < 20) return kandidaten[0];

  let beste: UsdaTreffer | null = null;
  let besterAbstand = Infinity;
  for (const k of kandidaten) {
    const abstand = Math.abs(k.kcal - erwarteteKcal) / erwarteteKcal;
    if (abstand < besterAbstand) {
      besterAbstand = abstand;
      beste = k;
    }
  }
  return besterAbstand <= TOLERANZ ? beste : null;
}

/**
 * Rechnet die Mahlzeit aus der Zutatenliste. Fällt für jede einzelne Zutat
 * sauber auf Claudes Schätzung zurück — ein Ausfall der Datenbank oder ein
 * unauffindbares Lebensmittel darf die Analyse nie scheitern lassen.
 */
export async function berechneNaehrwerte(zutaten: Zutat[]): Promise<NaehrwertErgebnis> {
  const apiKey = process.env.USDA_API_KEY;
  const start = Date.now();
  let calories = 0;
  let protein = 0;
  let carbs = 0;
  let fat = 0;
  let ausDatenbank = 0;
  const herkunft: string[] = [];

  for (const z of zutaten) {
    const faktor = Math.max(0, z.gramm) / 100;
    let treffer: UsdaTreffer | null = null;

    if (apiKey && Date.now() - start < GESAMT_BUDGET_MS) {
      try {
        treffer = besterTreffer(await suche(z.suchbegriff, apiKey), z.kcalPro100g);
      } catch (err) {
        console.warn(`foodDb: Suche für "${z.suchbegriff}" fehlgeschlagen:`, err);
      }
    }

    if (treffer) {
      calories += treffer.kcal * faktor;
      protein += treffer.protein * faktor;
      carbs += treffer.carbs * faktor;
      fat += treffer.fat * faktor;
      ausDatenbank++;
      herkunft.push(`${z.name} (${z.gramm} g): ${Math.round(treffer.kcal * faktor)} kcal — USDA "${treffer.description}"`);
    } else {
      calories += z.kcalPro100g * faktor;
      protein += z.proteinPro100g * faktor;
      carbs += z.carbsPro100g * faktor;
      fat += z.fatPro100g * faktor;
      herkunft.push(`${z.name} (${z.gramm} g): ${Math.round(z.kcalPro100g * faktor)} kcal — geschätzt`);
    }
  }

  return {
    calories: Math.round(calories),
    protein: Math.round(protein),
    carbs: Math.round(carbs),
    fat: Math.round(fat),
    ausDatenbank,
    gesamt: zutaten.length,
    herkunft,
  };
}

/** JSON-Schema-Baustein für die Zutatenliste — von meal.ts und mealTool.ts geteilt. */
export const ZUTATEN_SCHEMA = {
  type: "array",
  description: "Bestandteile der Mahlzeit. Lieber wenige grosse Posten als viele winzige.",
  items: {
    type: "object",
    properties: {
      name: { type: "string", description: "Anzeigename deutsch, z.B. 'Spaghetti (gekocht)'." },
      suchbegriff: {
        type: "string",
        // Die Betonung auf ENGLISCH bleibt: die USDA-Suche versteht nur
        // Englisch und liefert auf deutsche Begriffe plausibel aussehenden
        // Unsinn (gemessen: "Huehnerbrust" -> Coco Oat Creamer).
        description: "ENGLISCH, generisch, kein Markenname: 'pasta, cooked', 'chicken breast, roasted'.",
      },
      gramm: { type: "number", description: "Gramm (Fluessigkeit: ml)." },
      kcalPro100g: { type: "number", description: "Deine Schaetzung pro 100 g — Plausibilitaetspruefung fuer den Datenbank-Treffer." },
      proteinPro100g: { type: "number" },
      carbsPro100g: { type: "number" },
      fatPro100g: { type: "number" },
    },
    required: ["name", "suchbegriff", "gramm", "kcalPro100g", "proteinPro100g", "carbsPro100g", "fatPro100g"],
    additionalProperties: false,
  },
} as const;
