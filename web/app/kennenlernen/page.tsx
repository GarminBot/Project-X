import { redirect } from "next/navigation";

// Die Kennenlernphase läuft seit 2026-08-01 IM CHAT statt über dieses
// Formular (auf Nutzerwunsch: "der AI-Bot fragt teils vordefinierte Fragen
// und trägt es nachher so ein") — siehe ONBOARDING_SUFFIX in lib/coach.ts.
// Der Coach stellt die Fragen im Gespräch, speichert die Antworten selbst
// über seine Werkzeuge (update_athlete_settings, manage_memory, manage_races,
// edit_planned_workouts für einen mitgebrachten Fremdplan) und schliesst die
// Phase mit introCompleted=true ab.
//
// Diese Route bleibt als Weiterleitung bestehen, weil alte Links (Verlauf,
// Lesezeichen, Umleitungen aus altem Client-Cache) weiterhin hierher zeigen.
// Der frühere Formular-Weg (Text + PDF) existiert weiterhin auf /profil.
export default function KennenlernenPage() {
  redirect("/coach");
}
