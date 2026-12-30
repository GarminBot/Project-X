// Eine Schrittfolge als eine Zeile, damit ein Test sie neben ihrem Text lesen laesst (tests/uhrBauplan*.test.mjs):
//
//   auf 12 [6:00-6:10] | 4x(5 «170-180 Schritte/min», P 3 «Traben») | 39 «Gleichmässig» | aus 5
//
// Zeiten ab einer Minute in Minuten, darunter in Sekunden («20s»), Strecken in Metern («400m»), Ziele in eckigen
// Klammern (Tempo, «bpm», «W»). «P» ist eine Pause, «R» eine Satzpause.

const ART = { warmup: "auf ", cooldown: "aus ", recovery: "P ", rest: "R ", interval: "" };
const zahl = (x) => String(Math.round(x * 100) / 100);
const tempo = (m) => `${Math.floor(m + 1e-9)}:${String(Math.round((m % 1) * 60) % 60).padStart(2, "0")}`;

function einer(s) {
  if (s.kind === "repeat") return `${s.iterations}x(${s.steps.map(einer).join(", ")})`;
  const mass = s.distanceMeters != null ? `${s.distanceMeters}m` : s.durationMinutes < 1 ? `${Math.round(s.durationMinutes * 60)}s` : zahl(s.durationMinutes);
  const t = s.target;
  const ziel = !t ? "" : t.type === "pace" ? ` [${tempo(t.min)}-${tempo(t.max)}]` : ` [${t.min}-${t.max} ${t.type === "power" ? "W" : "bpm"}]`;
  const kraft = `${s.reps != null ? ` ${s.reps}Wdh` : ""}${s.gewichtKg != null ? ` ${s.gewichtKg}kg` : ""}`;
  const name = s.description ? ` «${s.description}»` : "";
  return `${ART[s.stepType]}${mass}${kraft}${ziel}${name}${s.hinweis ? ` {${s.hinweis}}` : ""}`;
}
export const kurzform = (steps) => steps.map(einer).join(" | ");
