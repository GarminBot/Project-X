// GitHub: Wissensartikel als Datei in site/content/wissen/ — die Website ist
// ein statischer Export aus dem Repo, ein neuer Artikel ist also ein Commit.
//
// Der Schluessel ist ein fein abgestufter Token (Fine-grained PAT) mit NUR
// „Contents: Read and write“ auf DIESEM Repo. Selbst wenn er entwischt, kann
// er keinen Workflow, kein Geheimnis und kein anderes Repo anfassen — und
// dieser Adapter schreibt ausschliesslich unter site/content/wissen/.

import { holeJson } from "./netz";
import { ARTIKEL_APP_ANSICHTEN, ARTIKEL_FOTOS } from "../artikelBilder";
import { artikelTextFehler } from "../artikelText";
import { PREISLISTE } from "../preisliste";
import { geheimnis, NichtVerbunden } from "../zugaenge";
import type { MarketingEinstellungen } from "../einstellungen";

export const ARTIKEL_ORDNER = "site/content/wissen";

function repo(e: Pick<MarketingEinstellungen, "konten">): { repo: string; zweig: string } {
  const r = (e.konten.githubRepo ?? "").trim();
  if (!/^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(r)) throw new NichtVerbunden("GitHub (Repo „besitzer/name“ fehlt in den Einstellungen)");
  return { repo: r, zweig: (e.konten.githubZweig ?? "main").trim() || "main" };
}

async function kopf(): Promise<Record<string, string>> {
  const t = await geheimnis("github");
  if (!t) throw new NichtVerbunden("GitHub");
  return { authorization: `Bearer ${t}`, accept: "application/vnd.github+json", "x-github-api-version": "2022-11-28", "user-agent": "sniixx-marketing" };
}

/**
 * Der Artikel als Markdown-Datei mit Kopf — dieselbe Form, die site/lib/wissen.ts liest.
 *
 * bild (Kopffoto) und appBild (App-Ansicht nach dem ersten Absatz) seit dem
 * 13.10.2026. Nur Namen aus der festen Liste (lib/marketing/artikelBilder.ts)
 * kommen in den Kopf; fehlt bild (eine Aktion von vorher), waehlt die Website
 * das Foto nach dem Thema — ohne Foto erscheint kein Artikel.
 *
 * Wirft, wenn die Website den Text nicht naehme (lib/marketing/artikelText.ts):
 * lieber eine gescheiterte Aktion als ein Commit, der sniixx.com anhaelt.
 */
export function artikelDatei(a: {
  titel: string;
  beschreibung: string;
  suchbegriff: string;
  regeln: string[];
  markdown: string;
  datum: string;
  bild?: string;
  appBild?: string;
}): string {
  const zeile = (s: string) => s.replace(/\r?\n/g, " ").replace(/"/g, "'").trim();
  // Die Probezeit steht auf der Website nur als Platzhalter und kommt beim
  // Bauen aus dem Code (site/lib/zahlen.ts, Waechter site/tests/zusagen).
  // Seit dem 13.10.2026 lehnt der Katalog eine getippte Zahl schon beim
  // Vorschlag ab (lib/marketing/artikelText.ts) — das Modell lernt dort den
  // Satz. Eine Aktion, die vorher freigegeben wurde, kann sie noch tragen
  // (die zwei ersten Artikel hatten „30 Tage kostenlos“): genau die heutige
  // Zahl vor „Tage kostenlos“ wird verlustfrei zum Platzhalter, sonst nichts.
  const markdown = a.markdown.trim().replace(new RegExp(`(?<![\\d'.])${PREISLISTE.probezeitTage}(\\s*Tage\\s+kostenlos)`, "gi"), "{{probezeit_tage}}$1");
  // Zuletzt dieselbe Pruefung wie beim Vorschlag. Was hier noch durchfaellt,
  // braeche den Build von sniixx.com (unbekannter Platzhalter) oder ihren
  // Waechter (getippter Preis) — dann geht der Artikel nicht hinaus, und die
  // Aktion scheitert mit dem Grund, statt die Website anzuhalten.
  const fehler = [a.titel, a.beschreibung, markdown].flatMap(artikelTextFehler);
  if (fehler.length) throw new Error(`Artikel nicht geschrieben, die Website nähme ihn nicht: ${fehler.join(" ")}`);
  const bild = a.bild && Object.hasOwn(ARTIKEL_FOTOS, a.bild) ? a.bild : null;
  const appBild = a.appBild && Object.hasOwn(ARTIKEL_APP_ANSICHTEN, a.appBild) ? a.appBild : null;
  return [
    "---",
    `titel: "${zeile(a.titel)}"`,
    `beschreibung: "${zeile(a.beschreibung)}"`,
    `suchbegriff: "${zeile(a.suchbegriff)}"`,
    `regeln: "${a.regeln.join(", ")}"`,
    `datum: "${a.datum}"`,
    ...(bild ? [`bild: "${bild}"`] : []),
    ...(appBild ? [`appBild: "${appBild}"`] : []),
    "---",
    "",
    markdown,
    "",
  ].join("\n");
}

/** Schreibt (oder ersetzt) einen Artikel. Gibt den Commit zurueck — und was es fuer ein Rueckgaengig braucht. */
export async function artikelSchreiben(
  e: Pick<MarketingEinstellungen, "konten">,
  slug: string,
  inhalt: string,
  nachricht: string,
): Promise<{ commit: string; pfad: string; vorher: string | null }> {
  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug)) throw new Error(`Ungueltiger Slug ${slug}`);
  const { repo: r, zweig } = repo(e);
  const pfad = `${ARTIKEL_ORDNER}/${slug}.md`;
  const h = await kopf();
  let sha: string | null = null;
  try {
    const alt = await holeJson<{ sha?: string }>("GitHub", `https://api.github.com/repos/${r}/contents/${pfad}?ref=${encodeURIComponent(zweig)}`, { headers: h });
    sha = alt.sha ?? null;
  } catch (err) {
    if (!(err instanceof Error && /404|Not Found/i.test(err.message))) throw err;
  }
  const antwort = await holeJson<{ commit?: { sha?: string } }>("GitHub", `https://api.github.com/repos/${r}/contents/${pfad}`, {
    method: "PUT",
    headers: { ...h, "content-type": "application/json" },
    body: JSON.stringify({ message: nachricht, content: Buffer.from(inhalt, "utf8").toString("base64"), branch: zweig, ...(sha ? { sha } : {}) }),
  });
  return { commit: antwort.commit?.sha ?? "", pfad, vorher: sha };
}
