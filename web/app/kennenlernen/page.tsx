import { redirect } from "next/navigation";

// Die Kennenlernphase hatte drei Fassungen: ein Formular auf dieser Route
// (bis 2026-08-01), danach ein Gespraech im Chat (Fragenkatalog im
// System-Prompt), und seit AUFTRAG-ONBOARDING.md ein Ablauf in Schritten auf
// /einrichten — jeder Schritt speichert sofort, das Level wird gerechnet
// statt geraten, und kein Modell muss eine Reihenfolge einhalten.
//
// Diese Route bleibt als Weiterleitung bestehen, weil alte Links (Verlauf,
// Lesezeichen, Umleitungen aus altem Client-Cache) weiterhin hierher zeigen.
export default function KennenlernenPage() {
  redirect("/einrichten");
}
