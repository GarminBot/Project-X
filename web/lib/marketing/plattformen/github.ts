// GitHub: Wissensartikel als Datei in site/content/wissen/ — die Website ist
// ein statischer Export aus dem Repo, ein neuer Artikel ist also ein Commit.
// Seit dem 18.10.2026 dazu GENAU EINE weitere Datei: die Bewertungen
// (site/content/bewertungen.json, lib/bewertungWebsite.ts). Seit dem
// 20.10.2026 die Instagram-Beitraege: site/content/instagram.json und ihre
// Bilder unter site/public/instagram/ (lib/instagramWebsite.ts).
//
// Der Schluessel ist ein fein abgestufter Token (Fine-grained PAT) mit NUR
// „Contents: Read and write“ auf DIESEM Repo. Selbst wenn er entwischt, kann
// er keinen Workflow, kein Geheimnis und kein anderes Repo anfassen — und
// dieser Adapter schreibt ausschliesslich unter site/content/wissen/, in die
// eine Bewertungs-Datei, in die eine Instagram-Datei und unter
// site/public/instagram/ (nur Namen nach INSTAGRAM_BILD).

import { holeJson, PlattformFehler } from "./netz";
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

/** Die Bewertungen der Website (lib/bewertungWebsite.ts) — die einzige Datei ausserhalb von site/content/wissen/. */
export const BEWERTUNGEN_DATEI = "site/content/bewertungen.json";

/**
 * Schreibt (oder ersetzt) site/content/bewertungen.json. Nur gueltiges JSON:
 * die Website liest die Datei beim Bauen, und ein kaputter Inhalt hielte
 * sniixx.com an (site/lib/bewertungen.ts wirft dann lieber laut).
 */
export async function bewertungenSchreiben(e: Pick<MarketingEinstellungen, "konten">, inhalt: string, nachricht: string): Promise<{ commit: string; vorher: string | null }> {
  JSON.parse(inhalt);
  const { repo: r, zweig } = repo(e);
  const h = await kopf();
  let sha: string | null = null;
  try {
    const alt = await holeJson<{ sha?: string }>("GitHub", `https://api.github.com/repos/${r}/contents/${BEWERTUNGEN_DATEI}?ref=${encodeURIComponent(zweig)}`, { headers: h });
    sha = alt.sha ?? null;
  } catch (err) {
    if (!(err instanceof Error && /404|Not Found/i.test(err.message))) throw err;
  }
  const antwort = await holeJson<{ commit?: { sha?: string } }>("GitHub", `https://api.github.com/repos/${r}/contents/${BEWERTUNGEN_DATEI}`, {
    method: "PUT",
    headers: { ...h, "content-type": "application/json" },
    body: JSON.stringify({ message: nachricht, content: Buffer.from(inhalt, "utf8").toString("base64"), branch: zweig, ...(sha ? { sha } : {}) }),
  });
  return { commit: antwort.commit?.sha ?? "", vorher: sha };
}

// ── INSTAGRAM (lib/instagramWebsite.ts, seit dem 20.10.2026) ─────────────────

/** Welche Beitraege die Website zeigt — die App schreibt sie, site/lib/instagram.ts liest sie. */
export const INSTAGRAM_DATEI = "site/content/instagram.json";
/** Ihre Bilder: <unsere Kennung>-<Breite>.webp (lib/instagram.ts bildName). */
export const INSTAGRAM_ORDNER = "site/public/instagram";
export const INSTAGRAM_BILD = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}-\d{3,4}\.webp$/;

export type InstagramAenderung = {
  /** Der ganze Inhalt von site/content/instagram.json. */
  json: string;
  /** Neue Bilder fuer site/public/instagram/. */
  bilder: { name: string; daten: Uint8Array }[];
  /**
   * Die Bilder, die schon dort liegen und bleiben (nur Namen). Alles andere
   * unter site/public/instagram/ nach INSTAGRAM_BILD nimmt der Commit heraus
   * — die App sagt, was sein soll, nicht was weg muss. So bleibt auch nichts
   * liegen, dessen Zeile es nicht mehr gibt (etwa nach einem Eingriff von Hand).
   */
  behalten: string[];
};

const zweigPfad = (zweig: string) => zweig.split("/").map(encodeURIComponent).join("/");

/**
 * Datei und Bilder in EINEM Commit (Git-Data-Schnittstelle: Blobs, Baum,
 * Commit, Zweig nachziehen). Mit der Contents-Schnittstelle waere jedes Bild
 * ein eigener Commit — und jeder Commit ein Bau von sniixx.com, der eine Zeile
 * ohne ihr Bild saehe (site/lib/instagram.ts bricht dann laut ab).
 *
 * Hat jemand den Zweig inzwischen weitergeschoben (422, kein Vorspulen),
 * baut der Adapter den Baum auf dem neuen Stand noch einmal — hoechstens
 * dreimal. Nie mit force: ein fremder Commit geht nie verloren.
 */
export async function instagramSchreiben(
  e: Pick<MarketingEinstellungen, "konten">,
  a: InstagramAenderung,
  nachricht: string,
): Promise<{ commit: string; geloescht: string[] }> {
  JSON.parse(a.json);
  for (const n of [...a.bilder.map((b) => b.name), ...a.behalten]) {
    if (!INSTAGRAM_BILD.test(n)) throw new Error(`Ungueltiger Bildname ${n}`);
  }
  const { repo: r, zweig } = repo(e);
  const h = await kopf();
  const api = `https://api.github.com/repos/${r}`;
  const senden = (body: unknown) => ({ method: "POST", headers: { ...h, "content-type": "application/json" }, body: JSON.stringify(body) });

  // Die Bilder zuerst: ein Blob haengt an keinem Stand und ueberlebt jeden neuen Versuch.
  const blobs: { path: string; sha: string }[] = [];
  for (const b of a.bilder) {
    const res = await holeJson<{ sha?: string }>("GitHub", `${api}/git/blobs`, senden({ content: Buffer.from(b.daten).toString("base64"), encoding: "base64" }));
    if (!res.sha) throw new PlattformFehler("GitHub", 500, `Bild ${b.name} hochgeladen, aber ohne Kennung zurueck`);
    blobs.push({ path: `${INSTAGRAM_ORDNER}/${b.name}`, sha: res.sha });
  }

  // Was im Ordner liegt: geloescht wird nur, was es gibt (ein Pfad, der fehlt,
  // laesst GitHub den ganzen Baum ablehnen), und nur Bilder nach dem Muster —
  // eine andere Datei dort fasst der Adapter nie an.
  let vorhanden: string[] = [];
  try {
    const liste = await holeJson<{ name: string; type: string }[]>("GitHub", `${api}/contents/${INSTAGRAM_ORDNER}?ref=${encodeURIComponent(zweig)}`, { headers: h });
    vorhanden = (Array.isArray(liste) ? liste : []).filter((x) => x.type === "file").map((x) => x.name);
  } catch (err) {
    if (!(err instanceof PlattformFehler && err.status === 404)) throw err;
  }
  const bleibt = new Set([...a.behalten, ...a.bilder.map((b) => b.name)]);
  const geloescht = vorhanden.filter((n) => INSTAGRAM_BILD.test(n) && !bleibt.has(n));

  for (let versuch = 1; ; versuch++) {
    const ref = await holeJson<{ object?: { sha?: string } }>("GitHub", `${api}/git/ref/heads/${zweigPfad(zweig)}`, { headers: h });
    const spitze = ref.object?.sha;
    if (!spitze) throw new PlattformFehler("GitHub", 500, `Zweig ${zweig} ohne Commit`);
    const basis = await holeJson<{ tree?: { sha?: string } }>("GitHub", `${api}/git/commits/${spitze}`, { headers: h });
    if (!basis.tree?.sha) throw new PlattformFehler("GitHub", 500, `Commit ${spitze} ohne Baum`);
    const baum = await holeJson<{ sha?: string }>(
      "GitHub",
      `${api}/git/trees`,
      senden({
        base_tree: basis.tree.sha,
        tree: [
          ...blobs.map((b) => ({ path: b.path, mode: "100644", type: "blob", sha: b.sha })),
          { path: INSTAGRAM_DATEI, mode: "100644", type: "blob", content: a.json },
          ...geloescht.map((n) => ({ path: `${INSTAGRAM_ORDNER}/${n}`, mode: "100644", type: "blob", sha: null })),
        ],
      }),
    );
    if (!baum.sha) throw new PlattformFehler("GitHub", 500, "Baum ohne Kennung zurueck");
    const commit = await holeJson<{ sha?: string }>("GitHub", `${api}/git/commits`, senden({ message: nachricht, tree: baum.sha, parents: [spitze] }));
    if (!commit.sha) throw new PlattformFehler("GitHub", 500, "Commit ohne Kennung zurueck");
    try {
      await holeJson("GitHub", `${api}/git/refs/heads/${zweigPfad(zweig)}`, {
        method: "PATCH",
        headers: { ...h, "content-type": "application/json" },
        body: JSON.stringify({ sha: commit.sha, force: false }),
      });
      return { commit: commit.sha, geloescht };
    } catch (err) {
      if (err instanceof PlattformFehler && err.status === 422 && versuch < 3) continue;
      throw err;
    }
  }
}
