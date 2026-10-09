// GitHub: Wissensartikel als Datei in site/content/wissen/ — die Website ist
// ein statischer Export aus dem Repo, ein neuer Artikel ist also ein Commit.
//
// Der Schluessel ist ein fein abgestufter Token (Fine-grained PAT) mit NUR
// „Contents: Read and write“ auf DIESEM Repo. Selbst wenn er entwischt, kann
// er keinen Workflow, kein Geheimnis und kein anderes Repo anfassen — und
// dieser Adapter schreibt ausschliesslich unter site/content/wissen/.

import { holeJson } from "./netz";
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

/** Der Artikel als Markdown-Datei mit Kopf — dieselbe Form, die site/lib/wissen.ts liest. */
export function artikelDatei(a: { titel: string; beschreibung: string; suchbegriff: string; regeln: string[]; markdown: string; datum: string }): string {
  const zeile = (s: string) => s.replace(/\r?\n/g, " ").replace(/"/g, "'").trim();
  return [
    "---",
    `titel: "${zeile(a.titel)}"`,
    `beschreibung: "${zeile(a.beschreibung)}"`,
    `suchbegriff: "${zeile(a.suchbegriff)}"`,
    `regeln: "${a.regeln.join(", ")}"`,
    `datum: "${a.datum}"`,
    "---",
    "",
    a.markdown.trim(),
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
