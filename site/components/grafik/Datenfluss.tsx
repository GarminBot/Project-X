import Kette from "./Kette";

/**
 * Der Datenfluss, wie er in web/ gebaut ist: Quellen → eine Datenbank →
 * gerechnete Regeln → der Coach → die Kanaele. Alles
 * laeuft durch die eine Datenbank (AUFTRAG-DATENBANK-ALS-ZENTRUM).
 */
export default function Datenfluss() {
  return (
    <Kette
      schritte={[
        { name: "Quellen", titel: "Uhr, Kalender, Teller", zeilen: ["Garmin, Apple Health, Polar, Wahoo", "Kalender-Abo, Google, Outlook", "Foto vom Teller, Cronometer", "Und du, im Chat"] },
        { name: "Tresor", titel: "Eine Datenbank", zeilen: ["Jede Einheit, jede Nacht, jede Mahlzeit ist eine Zeile.", "App und Coach lesen dieselbe."] },
        { name: "Regeln", titel: "In Code gerechnet", zeilen: ["Trainingslast, Überlastung, das Tages-Urteil, dein Bedarf", "Aus der Sportwissenschaft, nicht aus dem Modell"] },
        { name: "Coach", titel: "Das Sprachmodell", zeilen: ["Bekommt Zahlen und Urteil, formuliert, fragt nach", "Und trägt ein, was du ihm sagst"] },
        { name: "Zu dir", titel: "App, Telegram, WhatsApp", zeilen: ["Startseite, Plan, Analyse", "Morgens von selbst", "Trainings zurück auf die Uhr"] },
      ]}
      unterschrift="Was das Modell nicht rechnet, kann es nicht falsch rechnen: es bekommt das Ergebnis."
    />
  );
}
