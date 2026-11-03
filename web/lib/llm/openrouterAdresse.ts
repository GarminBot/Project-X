// Die Adresse von OpenRouter — eine Stelle fuer die Modellaufrufe
// (lib/llm/aufruf.ts) und die Gegenprobe der Kosten (lib/llm/openrouterKonto.ts).
// Eigene Datei ohne Importe, damit die Finanz-Seite nicht den ganzen
// Aufrufer samt SDK mitlaedt.
//
// Umlenkbar, damit die Nachweis-Laeufe aus Phase 6 gegen einen lokalen
// Attrappen-Anbieter laufen koennen — ohne echte Aufrufe, ohne Kosten und
// ohne dass ein Test von der Verfuegbarkeit eines fremden Dienstes abhaengt.
// Anthropics SDK kann dasselbe von Haus aus (ANTHROPIC_BASE_URL).
export const OPENROUTER_BASIS = (process.env.OPENROUTER_BASE_URL || "https://openrouter.ai/api/v1").replace(/\/+$/, "");
