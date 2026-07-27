import NutritionPanel from "@/components/NutritionPanel";
import { requireExistingUser } from "@/lib/auth";
import { getNutritionSummary } from "@/lib/nutritionStore";

export const metadata = { title: "Ernährung — AI-Coach" };

// Server-Komponente: liest den Ernährungsspeicher (Aggregation der bereits
// geloggten Mahlzeiten, siehe lib/nutritionStore.ts) und übergibt ihn an die
// Client-Komponente, die zwischen Foto-Analyse und Speicher umschaltet.
export default async function ErnaehrungPage() {
  const user = await requireExistingUser();
  const summary = await getNutritionSummary(user.sub);
  return <NutritionPanel summary={summary} />;
}
