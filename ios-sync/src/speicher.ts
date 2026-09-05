// Was die App auf dem iPhone behaelt — und was bewusst nicht.
//
//   Kopplung (Token + Server)   Schluesselbund (expo-secure-store), nur dieses
//                                Geraet, lesbar nach dem ersten Entsperren —
//                                so kann auch ein Hintergrundlauf (Phase 3)
//                                das Token lesen. Der Schutz der Gesundheits-
//                                daten selbst liegt bei HealthKit: gesperrt
//                                heisst dort ohnehin unlesbar.
//   Zustand (Anker, Protokoll)  eine JSON-Datei im Dokumente-Ordner. Anker
//                                sind HealthKit-Cursor ohne Inhalt; das
//                                Protokoll nennt Zahlen, keine Werte.
//   Gesundheitsdaten            NICHTS. Kein Zwischenspeicher, keine Warte-
//                                schlange (siehe lauf.ts, Kopf).
//
// Ein Anker aus einer Wiederherstellung auf ein neues iPhone passt nicht zu
// dessen HealthKit — die Abfrage wirft dann, hk.ts setzt den Anker zurueck,
// und der Server erkennt Doppeltes an der UUID. Deshalb darf die Datei im
// Backup bleiben.

import * as SecureStore from "expo-secure-store";
import { File, Paths } from "expo-file-system";
import { kopplungAus, type Kopplung } from "./kopplung";
import { leererZustand, type Zustand } from "./lauf";

const KEY_KOPPLUNG = "aicoach.kopplung.link";
const SECURE_OPTS: SecureStore.SecureStoreOptions = {
  keychainAccessible: SecureStore.AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY,
};
const ZUSTAND_DATEI = "aicoach-sync-zustand.json";

function zustandDatei(): File {
  return new File(Paths.document, ZUSTAND_DATEI);
}

export async function ladeKopplung(): Promise<Kopplung | null> {
  try {
    const link = await SecureStore.getItemAsync(KEY_KOPPLUNG, SECURE_OPTS);
    return kopplungAus(link);
  } catch {
    return null;
  }
}

/** Speichert den Link so, wie er kam — geprueft wird beim Lesen (kopplungAus). */
export async function speichereKopplung(link: string): Promise<Kopplung | null> {
  const k = kopplungAus(link);
  if (!k) return null;
  await SecureStore.setItemAsync(KEY_KOPPLUNG, link.trim(), SECURE_OPTS);
  return k;
}

export async function entkoppeln(): Promise<void> {
  try {
    await SecureStore.deleteItemAsync(KEY_KOPPLUNG, SECURE_OPTS);
  } catch {
    // war nie gesetzt
  }
  const f = zustandDatei();
  if (f.exists) f.delete();
}

export async function ladeZustand(): Promise<Zustand> {
  const f = zustandDatei();
  if (!f.exists) return leererZustand();
  try {
    const roh = JSON.parse(await f.text()) as Partial<Zustand>;
    // Fehlende Felder (aeltere App-Version) bekommen die Vorgabe — nie ein
    // undefined, an dem der Lauf dann scheitert.
    return { ...leererZustand(), ...roh, anker: roh.anker ?? {}, protokoll: Array.isArray(roh.protokoll) ? roh.protokoll : [] };
  } catch {
    return leererZustand();
  }
}

export async function speichereZustand(z: Zustand): Promise<void> {
  const f = zustandDatei();
  if (!f.exists) f.create();
  f.write(JSON.stringify(z));
}
