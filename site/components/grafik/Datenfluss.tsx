import Kette from "./Kette";

/**
 * Der Datenfluss, wie er in web/ gebaut ist: Quellen → eine Datenbank →
 * gerechnete Regeln → der Coach → die Kanaele. Der Kasten in der Mitte ist
 * betont, weil dort die eine Wahrheit liegt (AUFTRAG-DATENBANK-ALS-ZENTRUM).
 */
export default function Datenfluss({ className = "" }: { className?: string }) {
  return (
    <figure className={className}>
      <Kette
        spalten="md:grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)_auto_minmax(0,1fr)_auto_minmax(0,1fr)_auto_minmax(0,1fr)]"
        kaesten={[
          { kicker: "Quellen", titel: "Uhr, Kalender, Teller", zeilen: ["Garmin, Apple Health, Polar, Strava", "Kalender-Abo, Google, Outlook", "Foto vom Teller, Cronometer", "Und du, im Chat"] },
          { kicker: "Tresor", titel: "Eine Datenbank", zeilen: ["Jede Einheit, jede Nacht, jede Mahlzeit ist eine Zeile.", "App und Coach lesen dieselbe."], betont: true },
          { kicker: "Regeln", titel: "In Code gerechnet", zeilen: ["Trainingslast, Überlastung, das Tages-Urteil, dein Bedarf", "Aus der Sportwissenschaft, nicht aus dem Modell"] },
          { kicker: "Coach", titel: "Das Sprachmodell", zeilen: ["Bekommt Zahlen und Urteil, formuliert, fragt nach", "Und trägt ein, was du ihm sagst"] },
          { kicker: "Zu dir", titel: "App, Telegram, WhatsApp", zeilen: ["Startseite, Plan, Analyse", "Morgens von selbst", "Trainings zurück auf die Uhr"] },
        ]}
      />
      <figcaption className="mt-3 text-[13px] text-grau">Was das Modell nicht rechnet, kann es nicht falsch rechnen: es bekommt das Ergebnis.</figcaption>
    </figure>
  );
}
