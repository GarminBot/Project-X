"use server";

// Die Server-Aktionen von /admin/marketing/finanzen: eine eigene Buchung
// anlegen, eine wiederkehrende beenden, eine loeschen. Jede ruft ZUERST
// requireAdmin() — Server Actions laufen nicht zwingend durch den Proxy
// (CLAUDE.md), die Pruefung gehoert also hierher. Geschrieben wird in
// lib/finanzenRepo.ts; hier wird nur geprueft und zurueckgeleitet.

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireAdmin } from "./auth";
import { datumText, istIsoDatum, pruefeEigeneEingabe } from "./finanzen";
import { beendeEigeneBuchung, istFehlendeTabelle, legeEigeneBuchungAn, loescheEigeneBuchung } from "./finanzenRepo";
import { zurichDayKey } from "./time";

const SEITE = "/admin/marketing/finanzen";
const FEHLT = "Die Tabelle für eigene Buchungen fehlt noch: Migration 0118 ist in dieser Datenbank nicht angewendet.";
const feld = (f: FormData, n: string) => String(f.get(n) ?? "").trim();
const istId = (v: string) => /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v);

/** Zurueck auf die Seite, im selben Zeitraum, mit einer Meldung — und zur Liste der eigenen Buchungen. */
function zurueck(f: FormData, meldung: string, art: "ok" | "fehler" = "ok"): never {
  revalidatePath(SEITE);
  const teile = new URLSearchParams();
  const zeitraum = feld(f, "zeitraum");
  if (/^(\d{4}(-\d{2})?|alles)$/.test(zeitraum)) teile.set("zeitraum", zeitraum);
  teile.set(art === "ok" ? "meldung" : "fehler", meldung.slice(0, 400));
  redirect(`${SEITE}?${teile.toString()}#eigene`);
}

/** Ein Datenbankfehler als Satz — die fehlende Tabelle mit ihrem Grund, alles andere ins Protokoll. */
function fehlerText(err: unknown, satz: string): string {
  if (istFehlendeTabelle(err)) return FEHLT;
  console.error(`[Finanzen] ${satz}`, err);
  return satz;
}

export async function eigeneBuchungAnlegenAction(f: FormData): Promise<void> {
  await requireAdmin();
  const r = pruefeEigeneEingabe(
    {
      name: feld(f, "name"),
      kategorie: feld(f, "kategorie"),
      betrag: feld(f, "betrag"),
      waehrung: feld(f, "waehrung"),
      rhythmus: feld(f, "rhythmus"),
      datum: feld(f, "datum"),
      bis: feld(f, "bis"),
      notiz: feld(f, "notiz"),
    },
    zurichDayKey(new Date()),
  );
  if (!r.ok) zurueck(f, r.fehler, "fehler");
  let fehler: string | null = null;
  try {
    await legeEigeneBuchungAn(r.posten);
  } catch (err) {
    fehler = fehlerText(err, "Die Buchung liess sich nicht speichern.");
  }
  if (fehler) zurueck(f, fehler, "fehler");
  zurueck(f, `„${r.posten.name}“ eingetragen.`);
}

/**
 * Eine wiederkehrende Buchung beenden. Was bis dahin gefallen ist, bleibt im
 * Journal — gekuendigt heisst nicht, dass Vercel die letzten Monate nicht
 * gekostet hat.
 */
export async function eigeneBuchungBeendenAction(f: FormData): Promise<void> {
  await requireAdmin();
  const id = feld(f, "id");
  const bis = feld(f, "bis") || zurichDayKey(new Date());
  if (!istId(id) || !istIsoDatum(bis)) zurueck(f, "Ungültige Anfrage.", "fehler");
  let name: string | null = null;
  let fehler: string | null = null;
  try {
    name = await beendeEigeneBuchung(id, bis);
  } catch (err) {
    // Meist: das Ende laege vor dem ersten Datum (die Datenbank prueft bis >= datum).
    fehler = fehlerText(err, "Das Enddatum liess sich nicht setzen — liegt es vor dem ersten Datum?");
  }
  if (fehler) zurueck(f, fehler, "fehler");
  if (!name) zurueck(f, "Diese Buchung läuft nicht über dieses Datum hinaus.", "fehler");
  zurueck(f, `„${name}“ endet am ${datumText(bis)}.`);
}

/** Eine eigene Buchung ganz entfernen — auch aus den vergangenen Monaten. Fuer Tippfehler; wer kuendigt, beendet. */
export async function eigeneBuchungLoeschenAction(f: FormData): Promise<void> {
  await requireAdmin();
  const id = feld(f, "id");
  if (!istId(id)) zurueck(f, "Ungültige Anfrage.", "fehler");
  let name: string | null = null;
  let fehler: string | null = null;
  try {
    name = await loescheEigeneBuchung(id);
  } catch (err) {
    fehler = fehlerText(err, "Die Buchung liess sich nicht löschen.");
  }
  if (fehler) zurueck(f, fehler, "fehler");
  zurueck(f, name ? `„${name}“ gelöscht.` : "Diese Buchung gibt es nicht mehr.", name ? "ok" : "fehler");
}
