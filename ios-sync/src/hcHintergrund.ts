// Hintergrund auf ANDROID: eine WorkManager-Aufgabe (expo-background-task),
// fruehestens alle 15 Minuten, nur mit Netz und genug Akku. Health Connect
// kennt kein Wecken bei neuen Daten wie HealthKit — dieser Takt und das
// Oeffnen der App sind die beiden Wege.
//
// Lesen im Hintergrund braucht die Freigabe "Im Hintergrund lesen"
// (READ_HEALTH_DATA_IN_BACKGROUND). Fehlt sie, scheitert jedes Lesen der
// Aufgabe — hcLauf meldet die Arten dann als nicht lesbar, und der Server
// loescht deshalb nichts. Der Lauf beim Oeffnen bleibt der garantierte Weg.

import * as BackgroundTask from "expo-background-task";
import * as TaskManager from "expo-task-manager";
import { ladeKopplung } from "./hcSpeicher";
import { hcSync } from "./hcSync";

const AUFGABE = "aicoach-sync-hc";
let gestartet = false;

export async function starteHcHintergrund(): Promise<void> {
  if (gestartet) return;
  try {
    if (!(await ladeKopplung())) return;
    gestartet = true;
    await BackgroundTask.registerTaskAsync(AUFGABE, { minimumInterval: 15 });
  } catch {
    // Kein Hintergrund — der Lauf beim Oeffnen bleibt.
  }
}

export async function beendeHcHintergrund(): Promise<void> {
  gestartet = false;
  try {
    await BackgroundTask.unregisterTaskAsync(AUFGABE);
  } catch {
    // war nicht registriert
  }
}

// Die Aufgabe muss beim Laden des Moduls definiert sein: WorkManager startet
// die App ohne Oberflaeche, und TaskManager sucht die Definition im globalen
// Scope (wie hintergrund.ts auf dem iPhone).
TaskManager.defineTask(AUFGABE, async () => {
  try {
    const e = await hcSync("aufgabe");
    return /fehlgeschlagen|nicht erreichbar|Zeitüberschreitung|abgewiesen/.test(e.eintrag.ergebnis)
      ? BackgroundTask.BackgroundTaskResult.Failed
      : BackgroundTask.BackgroundTaskResult.Success;
  } catch {
    return BackgroundTask.BackgroundTaskResult.Failed;
  }
});
