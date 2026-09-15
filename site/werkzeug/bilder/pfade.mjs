// Gemeinsame Pfade der Bild-Werkzeuge — abgeleitet aus der Lage dieser
// Datei, nicht getippt. Laeuft in jedem Klon des Repos.
import { fileURLToPath } from "node:url";
import path from "node:path";
import { readFileSync } from "node:fs";

export const WERKZEUG = path.dirname(fileURLToPath(import.meta.url));
export const REPO = path.resolve(WERKZEUG, "..", "..", "..");
export const SITE = path.join(REPO, "site");
export const WEB = path.join(REPO, "web");
export const BILDER = path.join(SITE, "public", "bilder");

/** Die App im Entwicklungsmodus mit dem Sichtpruefungs-Bypass (siehe README). */
export const APP = process.env.SNIIXX_APP ?? "http://localhost:3011";
/** Der statische Export der Website, ausgeliefert von statik.mjs. */
export const SITE_LOKAL = "http://localhost:3079";

/** Das Demo-Konto "Mara Wensch" (mwensch@test.local) — nur in der lokalen Datenbank. */
export const DEMO_USER = "b43e90d9-17be-4f98-9ada-660250b03c84";

/** web/.env.local als Objekt — die Werkzeuge brauchen DATABASE_URL (lokal). */
export function env() {
  return Object.fromEntries(
    readFileSync(path.join(WEB, ".env.local"), "utf8")
      .split(/\r?\n/)
      .filter((l) => /^[A-Z_]+=/.test(l))
      .map((l) => {
        const i = l.indexOf("=");
        return [l.slice(0, i), l.slice(i + 1).replace(/^"|"$/g, "")];
      }),
  );
}

/** Saat und Eingriffe duerfen NUR die lokale Datenbank treffen. */
export function nurLokal(url) {
  if (!/localhost|127\.0\.0\.1/.test(url ?? "")) throw new Error("DATABASE_URL zeigt nicht auf localhost — die Bild-Werkzeuge laufen nur gegen die lokale Datenbank");
  return url;
}
