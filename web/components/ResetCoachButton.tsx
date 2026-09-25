"use client";

const CONFIRM_TEXT =
  "Wirklich alles löschen, was der Coach über dich weiss?\n\n" +
  "Gelöscht werden: Ziel, Rahmenbedingungen, Vorlieben, Trainingshistorie, Methodik-Präferenz und der gesamte Chat-Verlauf.\n" +
  "Erhalten bleiben: Sportart/Level, verbundene Geräte, synchronisierte Trainings- und Gesundheitsdaten, Wettkämpfe.\n\n" +
  "Danach beginnt die Kennenlernphase von vorne.";

export default function ResetCoachButton({ action }: { action: () => void }) {
  return (
    <form
      action={action}
      onSubmit={(e) => {
        if (!confirm(CONFIRM_TEXT)) e.preventDefault();
      }}
    >
      <button
        type="submit"
        className="knopf-zweit-klein border-[color:var(--brand-line)] text-brand"
      >
        Coach-Wissen löschen & neu starten
      </button>
    </form>
  );
}
