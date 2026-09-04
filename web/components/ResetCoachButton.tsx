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
        className="rounded-full border border-rose-300 px-4 py-1.5 text-[13px] font-medium text-rose-600 hover:bg-rose-50 dark:border-rose-900 dark:text-rose-400 dark:hover:bg-rose-950/40"
      >
        Coach-Wissen löschen & neu starten
      </button>
    </form>
  );
}
