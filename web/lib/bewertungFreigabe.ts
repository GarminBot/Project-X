// Bewertungen — der Weg zum Inhaber und seine Freigabe.
//
// Jede beantwortete Bewertung kommt GENAU EINMAL als Nachricht in den
// Marketing-Bot (lib/marketing/freigabeTelegram.ts, mit Ersatz ueber den
// Coach-Bot): Sterne, Text, wer, ob sie erscheinen darf. Hat der Athlet
// zugestimmt, stehen zwei Knoepfe darunter — „Zeigen“ oder „Nicht zeigen“.
// Ohne Zustimmung nur die Information: die Note zaehlt im Schnitt, die Stimme
// erscheint nicht einzeln (Entscheid 18.10.2026).
//
// Ein Knopf zaehlt nur vom Telegram-Konto des Betreibers — dieselbe Regel wie
// bei jeder Marketing-Freigabe (istBetreiberTelegram).
//
// Gemeldet wird, sobald der Athlet fertig ist (lib/bewertungAntwort.ts) und
// sonst stuendlich im Takt (app/api/cron/marketing/route.ts) — dort auch der
// Stand auf der Website (lib/bewertungWebsite.ts).

import { darfErscheinen, meldeBereit, meldeText, websiteStand } from "./bewertung";
import {
  beanspruecheMeldung,
  bewerterAngaben,
  bewertungenFuerWebsite,
  bewertungPerId,
  entscheideFreigabe,
  gibMeldungFrei,
  meldeKandidaten,
  merkeMeldung,
  type BewertungRow,
} from "./bewertungRepo";
import { veroeffentlicheBewertungen } from "./bewertungWebsite";
import { meldeBewertungAnInhaber, schliesseBewertungsNachricht } from "./marketing/freigabeTelegram";
import { istBetreiberTelegram } from "./marketing/telegramBotAblauf";

/** Der Text fuer den Inhaber — aus dem aktuellen Stand gerechnet, auch beim Umschreiben nach dem Entscheid. */
async function textFuer(b: BewertungRow): Promise<string> {
  const [wer, alle] = await Promise.all([bewerterAngaben(b.userId), bewertungenFuerWebsite()]);
  const stand = websiteStand(alle);
  return meldeText({
    wert: b.wert ?? 0,
    text: b.text,
    zustimmung: b.zustimmung,
    vorname: wer.vorname,
    sportart: wer.sportart,
    seit: wer.seit,
    kanal: b.anfrageKanal,
    schnitt: stand.schnitt,
    anzahl: stand.anzahl,
    team: wer.team,
  });
}

/**
 * Meldet diese Bewertung dem Inhaber, wenn sie bereit ist — genau einmal
 * (bedingtes UPDATE auf gemeldet_am). Scheitert der Versand, wird die
 * Reservierung zurueckgegeben, und der naechste Takt versucht es wieder.
 */
export async function meldeWennBereit(id: string, jetzt = new Date()): Promise<"gemeldet" | "nicht-bereit" | "schon" | "kein-ziel" | "fehler"> {
  const vorab = await bewertungPerId(id);
  if (!vorab || !meldeBereit(vorab, jetzt)) return vorab?.gemeldetAm ? "schon" : "nicht-bereit";
  const b = await beanspruecheMeldung(id, jetzt);
  if (!b) return "schon";
  try {
    // Gab es schon eine Meldung (der Athlet hat danach ergaenzt): die alte als
    // ersetzt markieren und ihre Knoepfe wegnehmen — entschieden wird nur auf
    // dem ganzen Text.
    if (b.telegram) {
      const { vorname } = await bewerterAngaben(b.userId);
      await schliesseBewertungsNachricht(
        b.telegram as { chatId?: number; messageId?: number | null; bot?: unknown },
        `Ersetzt — ${vorname || "der Athlet"} hat den Text ergänzt. Die neue Meldung mit dem ganzen Text steht darunter.`,
      );
    }
    const knoepfe = darfErscheinen(b.zustimmung)
      ? [[{ text: "✓ Zeigen", callback_data: `bf:j:${b.id}` }, { text: "✗ Nicht zeigen", callback_data: `bf:n:${b.id}` }]]
      : null;
    const gesendet = await meldeBewertungAnInhaber(await textFuer(b), knoepfe);
    if (!gesendet) {
      await gibMeldungFrei(id);
      return "kein-ziel";
    }
    await merkeMeldung(id, gesendet);
    return "gemeldet";
  } catch (err) {
    console.error(`Bewertung ${id}: Meldung an den Inhaber fehlgeschlagen:`, err);
    await gibMeldungFrei(id).catch(() => {});
    return "fehler";
  }
}

/** Alles Faellige melden — fuer den stuendlichen Takt. */
export async function meldeBereite(jetzt = new Date()): Promise<{ gemeldet: number; fehler: number; ohneZiel: number }> {
  let gemeldet = 0;
  let fehler = 0;
  let ohneZiel = 0;
  for (const b of await meldeKandidaten(jetzt)) {
    const r = await meldeWennBereit(b.id, jetzt);
    if (r === "gemeldet") gemeldet++;
    else if (r === "fehler") fehler++;
    else if (r === "kein-ziel") ohneZiel++;
  }
  return { gemeldet, fehler, ohneZiel };
}

/**
 * Ein Knopf unter einer Bewertung — fuer BEIDE Bots dieselbe Regel: nur vom
 * Telegram-Konto des Betreibers, nur einmal, nur mit Zustimmung des Athleten.
 * Danach steht das Ergebnis in der Nachricht, und die Website wird neu
 * geschrieben (scheitert das, holt es der Takt nach).
 */
export async function entscheideBewertung(
  telegramId: number | undefined | null,
  id: string,
  entscheid: "ja" | "nein",
  opts: { veroeffentlichen?: typeof veroeffentlicheBewertungen } = {},
): Promise<{ ok: boolean; kurz: string }> {
  if (!(await istBetreiberTelegram(telegramId))) return { ok: false, kurz: "Nur der Betreiber kann das freigeben." };
  const b = await entscheideFreigabe(id, entscheid === "ja" ? "frei" : "nicht");
  if (!b) {
    const jetzt = await bewertungPerId(id);
    if (!jetzt) return { ok: false, kurz: "Diese Bewertung gibt es nicht mehr." };
    if (jetzt.freigabe) return { ok: false, kurz: "Schon entschieden." };
    return { ok: false, kurz: "Ohne Zustimmung des Athleten gibt es nichts freizugeben." };
  }
  let website: string;
  try {
    website = await (opts.veroeffentlichen ?? veroeffentlicheBewertungen)();
  } catch (err) {
    console.error(`Bewertung ${id}: Website nicht geschrieben — der Takt holt es nach:`, err);
    website = "Website folgt mit dem nächsten Takt";
  }
  const ergebnis = entscheid === "ja" ? `✓ Freigegeben — ${website}.` : "✗ Wird nicht einzeln gezeigt — zählt weiter im Schnitt.";
  await schliesseBewertungsNachricht(b.telegram as { chatId?: number; messageId?: number | null; bot?: unknown } | null, `${await textFuer(b)}\n\n${ergebnis}`);
  return { ok: true, kurz: entscheid === "ja" ? "Freigegeben." : "Wird nicht gezeigt." };
}

/** Der stuendliche Schritt: melden, was bereit ist, und die Website nachziehen. Wirft nie. */
export async function bewertungenTakt(jetzt = new Date()): Promise<string> {
  const teile: string[] = [];
  try {
    const m = await meldeBereite(jetzt);
    if (m.gemeldet || m.fehler || m.ohneZiel) teile.push(`${m.gemeldet} gemeldet${m.fehler ? `, ${m.fehler} Fehler` : ""}${m.ohneZiel ? `, ${m.ohneZiel} ohne Telegram des Betreibers` : ""}`);
  } catch (err) {
    teile.push(`Meldung: ${err instanceof Error ? err.message : String(err)}`);
  }
  try {
    teile.push(`Website: ${await veroeffentlicheBewertungen({ jetzt })}`);
  } catch (err) {
    teile.push(`Website: Fehler — ${err instanceof Error ? err.message : String(err)}`);
  }
  return teile.join(" · ");
}
