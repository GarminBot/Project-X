import { test } from "node:test";
import assert from "node:assert/strict";
import { planUnvollstaendig, pruefePlan } from "../../lib/planSanity.ts";
import { normalisiereSkelett } from "../../lib/skeleton.ts";
import { normalisierePlan } from "../../lib/planNormalize.ts";

const OHNE_HISTORIE = { einheiten: 0, gruppen: [], minutenProWoche: 0, laengsteEinheitMin: 0 };

// Skelett NUR ueber sport, kein hinweis — laut settingsTool.ts required:["tag","rolle"] erlaubt.
const NUR_SPORT = normalisiereSkelett({
  eintraege: [{ tag: "Mi", rolle: "fix", sport: "fussball" }],
  gesetztAm: "2026-08-01T00:00:00Z",
  quelle: "chat",
});

const plan = [
  { date: "2026-08-17", title: "Grundlage", detail: "", durationMin: 60, sessionTyp: "z1z2" },
  { date: "2026-08-18", title: "Intervalle", detail: "", durationMin: 75, sessionTyp: "hit" },
  { date: "2026-08-19", title: "Fussballtraining", detail: "", durationMin: 90, sessionTyp: "z1z2" },
  { date: "2026-08-20", title: "Ruhetag", detail: "", durationMin: 0, sessionTyp: "ruhe" },
  { date: "2026-08-21", title: "Grundlage", detail: "", durationMin: 60, sessionTyp: "z1z2" },
  { date: "2026-08-22", title: "Longrun", detail: "", durationMin: 90, sessionTyp: "z1z2" },
  { date: "2026-08-23", title: "Ruhetag", detail: "", durationMin: 0, sessionTyp: "ruhe" },
];

test("DRIFT: normalisierePlan haelt es fuer abgedeckt, pruefePlan nicht", () => {
  const norm = normalisierePlan(
    plan.map((p) => ({ ...p, day: "" })),
    { von: "2026-08-17", tage: 7, skelett: NUR_SPORT },
  );
  console.log("normalisierePlan fixErgaenzt:", JSON.stringify(norm.bericht.fixErgaenzt));
  const b = pruefePlan(plan, OHNE_HISTORIE, { skelett: NUR_SPORT });
  console.log("pruefePlan:", JSON.stringify(b, null, 1));
  console.log("planUnvollstaendig:", planUnvollstaendig(b));
});

test("Volumen: Unterschreitung wird nicht gemeldet", () => {
  const real = { einheiten: 20, gruppen: [], minutenProWoche: 180, laengsteEinheitMin: 90 };
  const duenn = [{ date: "2026-08-17", title: "Grundlage", detail: "", durationMin: 40, sessionTyp: "z1z2" }];
  console.log("unter Niveau:", JSON.stringify(pruefePlan(duenn, real)));
});
