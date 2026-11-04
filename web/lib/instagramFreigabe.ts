// Instagram-Beitraege — die Suche, der Weg zum Inhaber und sein Entscheid.
// Die Regeln stehen in lib/instagram.ts, die Datenbank in lib/instagramRepo.ts,
// die Website in lib/instagramWebsite.ts.
//
// Stuendlich aus /api/cron/marketing (vor dem Takt der Rollen und unabhaengig
// von dessen Schalter, wie die Bewertungen): suchen, Neues merken, Fehlendes
// pruefen, Neues melden (hoechstens MELDUNGEN_JE_TAKT), die Website nachziehen.
//
// Ein Knopf zaehlt nur vom Telegram-Konto des Betreibers — dieselbe Regel wie
// bei jeder Marketing-Freigabe (istBetreiberTelegram), in beiden Bots.

import {
  istArt,
  istNutzername,
  MELDUNGEN_JE_TAKT,
  meldeKnoepfe,
  meldeText,
  type Art,
  type MeldeZustand,
} from "./instagram";
import {
  beanspruecheMeldung,
  beitragPerId,
  entscheide,
  gibMeldungFrei,
  meldeKandidaten,
  merkeGefundene,
  merkeMeldung,
  merkeSuche,
  nimmVonWebsite,
  pruefeFehlende,
  type BeitragRow,
} from "./instagramRepo";
import { veroeffentlicheInstagram, type VeroeffentlichenOpts } from "./instagramWebsite";
import { meldeInstagramAnInhaber, schliesseInstagramNachricht } from "./marketing/freigabeTelegram";
import type { MarkierterBeitrag } from "./marketing/plattformen/meta";
import { istBetreiberTelegram } from "./marketing/telegramBotAblauf";

export type Suche = () => Promise<{ beitraege: MarkierterBeitrag[]; vollstaendig: boolean }>;

/** Die echte Suche: GET /<ig>/tags mit dem Zugang der Marketing-Zentrale. Wirft NichtVerbunden ohne Meta. */
async function echteSuche(): ReturnType<Suche> {
  const { ladeEinstellungen } = await import("./marketing/einstellungen");
  const { instagramMarkierungen } = await import("./marketing/plattformen/meta");
  return instagramMarkierungen(await ladeEinstellungen());
}

/** Die Angaben einer Zeile fuer die Nachricht — vor dem Wegnehmen gelesen, danach fehlen sie. */
function angaben(b: BeitragRow): { nutzer: string; beschriftung: string | null; veroeffentlichtAm: Date | null; art: Art; permalink: string | null } | null {
  if (!istNutzername(b.nutzer) || !istArt(b.art)) return null;
  return { nutzer: b.nutzer, beschriftung: b.beschriftung, veroeffentlichtAm: b.veroeffentlichtAm, art: b.art, permalink: b.permalink };
}

async function schliesse(b: BeitragRow, zustand: MeldeZustand, knoepfe: "frei" | "zu"): Promise<void> {
  const a = angaben(b);
  if (!a || !b.telegram) return;
  await schliesseInstagramNachricht(b.telegram, meldeText(a, zustand), meldeKnoepfe(b.id, a, knoepfe));
}

/**
 * Meldet einen neuen Beitrag dem Inhaber — genau einmal (bedingtes UPDATE
 * neu → gemeldet). Scheitert der Versand, geht er zurueck auf "neu", und der
 * naechste Takt versucht es wieder.
 */
export async function meldeBeitrag(id: string, bildUrl: string | null, jetzt = new Date()): Promise<"gemeldet" | "schon" | "kein-ziel" | "fehler"> {
  const b = await beanspruecheMeldung(id, jetzt);
  if (!b) return "schon";
  const a = angaben(b);
  try {
    if (!a) throw new Error("Zeile ohne Namen oder Art");
    const gesendet = await meldeInstagramAnInhaber(meldeText(a), meldeKnoepfe(b.id, a, "offen"), bildUrl);
    if (!gesendet) {
      await gibMeldungFrei(id);
      return "kein-ziel";
    }
    await merkeMeldung(id, gesendet);
    return "gemeldet";
  } catch (err) {
    console.error(`Instagram ${id}: Meldung an den Inhaber fehlgeschlagen:`, err);
    await gibMeldungFrei(id).catch(() => {});
    return "fehler";
  }
}

/**
 * Ein Knopf unter einer Meldung — fuer BEIDE Bots dieselbe Regel: nur vom
 * Telegram-Konto des Betreibers, und jeder Uebergang genau einmal.
 *   ja   — gemeldet → frei: der Inhaber sagt damit, die Person ist einverstanden
 *          (Entscheid 20.10.2026: EIN Knopf). Danach die Website.
 *   nein — gemeldet → nicht: nie gezeigt, nie wieder gefragt, ohne Person.
 *   weg  — frei → entfernt: die Bilder kommen mit der Website-Datei aus dem Repo.
 */
export async function entscheideInstagram(
  telegramId: number | undefined | null,
  id: string,
  entscheid: "ja" | "nein" | "weg",
  opts: { veroeffentlichen?: (o?: VeroeffentlichenOpts) => Promise<string>; jetzt?: Date } = {},
): Promise<{ ok: boolean; kurz: string }> {
  if (!(await istBetreiberTelegram(telegramId))) return { ok: false, kurz: "Nur der Betreiber kann das freigeben." };
  const jetzt = opts.jetzt ?? new Date();
  const vorher = await beitragPerId(id);
  if (!vorher) return { ok: false, kurz: "Diesen Beitrag gibt es nicht mehr." };
  const website = async () => {
    try {
      return await (opts.veroeffentlichen ?? veroeffentlicheInstagram)({ jetzt });
    } catch (err) {
      console.error(`Instagram ${id}: Website nicht geschrieben — der Takt holt es nach:`, err);
      return "Website folgt mit dem nächsten Takt";
    }
  };

  if (entscheid === "weg") {
    if (!(await nimmVonWebsite(id, jetzt))) {
      return { ok: false, kurz: vorher.status === "entfernt" ? "Schon von der Website genommen." : "Dieser Beitrag steht nicht auf der Website." };
    }
    await schliesse(vorher, { art: "weg", ergebnis: await website() }, "zu");
    return { ok: true, kurz: "Von der Website genommen." };
  }

  if (!(await entscheide(id, entscheid === "ja" ? "frei" : "nicht", jetzt))) {
    if (vorher.status === "neu") return { ok: false, kurz: "Noch nicht gemeldet." };
    if (vorher.status === "entfernt") return { ok: false, kurz: "Auf Instagram nicht mehr markiert — erledigt." };
    return { ok: false, kurz: "Schon entschieden." };
  }
  if (entscheid === "nein") {
    await schliesse(vorher, { art: "nicht" }, "zu");
    return { ok: true, kurz: "Wird nicht gezeigt." };
  }
  await schliesse(vorher, { art: "frei", ergebnis: await website() }, "frei");
  return { ok: true, kurz: "Freigegeben." };
}

/**
 * Der stuendliche Schritt. Wirft nie; gibt einen Satz fuer das Protokoll
 * zurueck und legt die Lage fuer /admin/marketing/einstellungen ab.
 */
export async function instagramTakt(
  jetzt = new Date(),
  opts: { suche?: Suche; veroeffentlichen?: (o?: VeroeffentlichenOpts) => Promise<string> } = {},
): Promise<string> {
  const teile: string[] = [];
  let urls = new Map<string, string>();
  let gesehen: Set<string> | null = null;
  try {
    const { beitraege, vollstaendig } = await (opts.suche ?? echteSuche)();
    gesehen = new Set(beitraege.map((b) => b.mediaId));
    urls = new Map(beitraege.filter((b) => b.bildUrl).map((b) => [b.mediaId, b.bildUrl as string]));
    const { neu } = await merkeGefundene(beitraege, jetzt);
    teile.push(`${beitraege.length} markiert${neu ? `, ${neu} neu` : ""}${vollstaendig ? "" : " (Suche nicht bis zum Ende)"}`);
    // Weg ist nur, was eine VOLLSTAENDIGE Suche zweimal nicht fand (lib/instagram.ts istVerschwunden).
    if (vollstaendig) {
      const weg = await pruefeFehlende(
        beitraege.map((b) => b.mediaId),
        jetzt,
      );
      for (const b of weg) await schliesse(b, { art: "verschwunden", warGezeigt: b.status === "frei" }, "zu");
      if (weg.length) teile.push(`${weg.length} nicht mehr markiert`);
    }
    await merkeSuche({ am: jetzt.toISOString(), ergebnis: "ok", text: teile.join(", "), gefunden: beitraege.length, vollstaendig });
  } catch (err) {
    const name = err instanceof Error ? err.name : "";
    const text = err instanceof Error ? err.message : String(err);
    const wartet = name === "NichtVerbunden" || /nicht verbunden/i.test(text);
    teile.push(wartet ? `wartet auf die Meta-Verbindung (${text})` : `Suche: Fehler — ${text}`);
    await merkeSuche({ am: jetzt.toISOString(), ergebnis: wartet ? "wartet" : "fehler", text }).catch(() => {});
  }

  // Melden nur mit einer Suche dieses Takts: sie liefert die frische Bildadresse,
  // und was sie nicht mehr fand, soll gar nicht erst gemeldet werden.
  if (gesehen) {
    const inDieserSuche = gesehen;
    let gemeldet = 0;
    let fehler = 0;
    let ohneZiel = 0;
    const kandidaten = (await meldeKandidaten().catch(() => [])).filter((b) => inDieserSuche.has(b.mediaId)).slice(0, MELDUNGEN_JE_TAKT);
    for (const b of kandidaten) {
      // Ohne Bildadresse (Reel mit lizenzierter Musik und ohne Titelbild) geht die Meldung als Text — „Beitrag öffnen“ zeigt ihn.
      const r = await meldeBeitrag(b.id, urls.get(b.mediaId) ?? null, jetzt);
      if (r === "gemeldet") gemeldet++;
      else if (r === "fehler") fehler++;
      else if (r === "kein-ziel") ohneZiel++;
    }
    if (gemeldet || fehler || ohneZiel) teile.push(`${gemeldet} gemeldet${fehler ? `, ${fehler} Fehler` : ""}${ohneZiel ? `, ${ohneZiel} ohne Telegram des Betreibers` : ""}`);
  }

  try {
    // Die Adressen dieser Suche — scheiterte sie, gar keine (eine zweite Suche scheiterte genauso).
    teile.push(`Website: ${await (opts.veroeffentlichen ?? veroeffentlicheInstagram)({ jetzt, bildUrls: async () => urls })}`);
  } catch (err) {
    teile.push(`Website: Fehler — ${err instanceof Error ? err.message : String(err)}`);
  }
  return teile.join(" · ");
}
