// Geschlecht aus dem Athletenprofil — EINE Lesart fuer alle Verbraucher.
//
// ── WARUM EIN EIGENES MODUL ────────────────────────────────────────────────
//
// Geschrieben wird ausschliesslich "m" oder "w" (Registrierung Schritt 2 und
// update_athlete_settings validieren beide dagegen). Gelesen wurde es bis
// hierher aber an mehreren Stellen verschieden: lib/tdee.ts kennt fuenf
// Schreibweisen je Geschlecht, lib/coach.ts prueft schlicht `sex === "m"`.
// Solange nur der Kalorienbedarf daran hing, war das folgenlos.
//
// Mit dem Athletinnen-Framework haengen daran Trainingsentscheidungen
// (RF-01.3: kein Downgrade aus HRV/Ruhepuls allein) und Gesundheitshinweise
// (RF-10/RF-11: Eisen). Eine zweite Lesart hiesse dann: der Kalorienbedarf
// rechnet mit "weiblich", das Gate nicht — aus denselben Daten zwei
// Antworten. Genau die Fehlerklasse, die dieses Projekt schon zweimal bezahlt
// hat (zwei Ruhepuls-Definitionen in einer Reihe; eine neue Quelle in vier
// handgepflegten Listen).
//
// Bewusst OHNE Importe, damit es sich ohne Datenbank pruefen laesst — wie
// lib/restingHrMethod.ts und lib/healthMerge.ts.
//
// ── WARUM DREI ZUSTAENDE UND KEIN BOOLEAN ──────────────────────────────────
//
// "unbekannt" ist ein eigener, haeufiger Zustand: in Produktion haben zwei
// von vier Konten kein Geschlecht hinterlegt. RF-16 verbietet ausdruecklich
// jede Ableitung — ein Boolean wuerde "unbekannt" stillschweigend zu
// "nicht weiblich" machen, und dann laeuft eine Athletin ohne Angabe in
// dieselbe Fehlalarm-Logik, die RF-01 gerade abstellt. Sichtbar bleiben
// heisst hier: die Aufrufer koennen entscheiden, ob sie nachfragen.

export type Geschlecht = "m" | "w" | "unbekannt";

// Die Schreibweisen stammen aus lib/tdee.ts, wo sie sich ueber die Zeit
// angesammelt haben. Uebernommen statt gekuerzt: der Kalorienbedarf hat sie
// bisher akzeptiert, und ein Athlet, dessen Wert ploetzlich nicht mehr
// gelesen wird, bekaeme kommentarlos eine andere Bedarfsrechnung.
const MAENNLICH = new Set(["m", "mann", "male", "maennlich", "männlich"]);
const WEIBLICH = new Set(["w", "f", "frau", "female", "weiblich"]);

export function leseGeschlecht(sex: string | null | undefined): Geschlecht {
  const g = (sex ?? "").trim().toLowerCase();
  if (MAENNLICH.has(g)) return "m";
  if (WEIBLICH.has(g)) return "w";
  return "unbekannt";
}

/**
 * Gilt fuer diesen Athleten das Athletinnen-Delta (RF-01 bis RF-16)?
 *
 * Ausdruecklich false bei "unbekannt": RF-16 verbietet die Ableitung, und ein
 * Downgrade-Verhalten stillschweigend zu aendern, ohne dass jemand das
 * Geschlecht angegeben hat, waere genau das.
 */
export function istAthletin(sex: string | null | undefined): boolean {
  return leseGeschlecht(sex) === "w";
}
