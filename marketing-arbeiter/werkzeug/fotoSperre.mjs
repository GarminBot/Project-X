// Jedes Foto nur einmal (Fynn, 09.11.2026: „bau eine sperre ein, dass jedes
// foto nur 1mal verwendet werden darf. Wenn du keine guten fotos mehr findest
// dann sag es mir dann suche ich nach geeigneten fotos“).
//
// Das Register steht im App-Repo unter web/lib/marketing/fotoVerwendung.json,
// im Routinen-Repo als fotos-verwendet.json (veroeffentlichen.mjs kopiert es).
// Darin steht jedes Foto, das je in einem Beitrag stand, mit Beitrag, Folie
// und Datum, und jedes Foto der Bibliothek (site/public/fotos), auch die
// freien. render.mjs und werkzeug/fotos.mjs lesen und schreiben es nur ueber
// diese Datei; die App liest es in lib/marketing/fotoSperre.ts.
//
// Ein Foto erkennt die Sperre auf drei Wegen, jeder genuegt:
// - am Namen der Bibliothek (…/fotos/<name>-<breite>.webp, auch eine Kopie
//   unter einem anderen Ordner),
// - an den Bytes der Datei (SHA-256),
// - am Bild selbst (dHash, 64 Bit, hoechstens DHASH_GRENZE Bit verschieden):
//   dieselbe Aufnahme in anderer Groesse oder anderem Format. Ein Ausschnitt,
//   der als eigene Datei gespeichert wurde, faellt da nicht sicher auf.

import { createHash } from "node:crypto";
import { execSync } from "node:child_process";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { basename, dirname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const HIER = dirname(fileURLToPath(import.meta.url));

/** Ab hier zaehlt die Regel: was davor mehrfach gepostet wurde, bleibt als Geschichte stehen. */
export const STICHTAG = "2026-11-09";
/** dHash: hoechstens so viele der 64 Bit verschieden = dieselbe Aufnahme. Gemessen am 09.11.2026: dieselbe Aufnahme in 900 und 2000 px 0 Bit, verschiedene Fotos der Bibliothek mindestens 18 Bit, der Hochformat-Ausschnitt hero-hoch 11 Bit (dafuer der Alias). */
export const DHASH_GRENZE = 8;
/** Kleinere Bilder sind kein Foto (Symbole, Logos). */
export const MIN_BREITE = 300;

/** Wo das Register liegt: SX_FOTO_REGISTER, sonst die Kopie im Routinen-Repo, sonst das App-Repo. */
export function registerPfad() {
  if (process.env.SX_FOTO_REGISTER) return resolve(process.env.SX_FOTO_REGISTER);
  for (const p of [join(HIER, "..", "fotos-verwendet.json"), join(HIER, "..", "..", "web", "lib", "marketing", "fotoVerwendung.json")]) {
    if (existsSync(p)) return p;
  }
  return null;
}

export function ladeRegister(pfad = registerPfad()) {
  if (!pfad || !existsSync(pfad)) {
    throw new Error("Das Foto-Register fehlt (web/lib/marketing/fotoVerwendung.json bzw. fotos-verwendet.json). Ohne Register rendert keine Folie mit Foto.");
  }
  const r = JSON.parse(readFileSync(pfad, "utf8"));
  if (!Array.isArray(r.fotos)) throw new Error(`${pfad}: kein Feld «fotos»`);
  return { ...r, pfad };
}

/** Schreibt das Register in fester Reihenfolge (Fotos nach id, Verwendungen nach Datum), damit ein Diff lesbar bleibt. */
export function speichereRegister(r) {
  const { pfad, ...rest } = r;
  rest.fotos = [...rest.fotos]
    .map((f) => ({ ...f, verwendet: [...(f.verwendet ?? [])].sort((a, b) => `${a.datum} ${a.beitrag} ${a.folie}`.localeCompare(`${b.datum} ${b.beitrag} ${b.folie}`)) }))
    .sort((a, b) => a.id.localeCompare(b.id));
  writeFileSync(pfad, `${JSON.stringify(rest, null, 2)}\n`);
}

/** Der Name in der Bibliothek, wenn die Adresse ein Foto der Website ist (…/fotos/<name>-<breite>.<endung>). */
export function bibliotheksName(adresse, r) {
  const pfad = decodeURIComponent(String(adresse).split("?")[0].split("#")[0]);
  const m = /(?:^|\/)fotos\/([a-z0-9]+(?:-[a-z0-9]+)*?)-(\d{3,4})\.(?:webp|avif|jpe?g|png)$/i.exec(pfad);
  if (!m) return null;
  const name = r.alias?.[m[1]] ?? m[1];
  return r.fotos.some((f) => f.bibliothek && f.id === name) ? name : null;
}

export const sha256 = (bytes) => createHash("sha256").update(bytes).digest("hex");

export function hamming(a, b) {
  if (!a || !b || a.length !== b.length) return Infinity;
  let d = 0;
  for (let k = 0; k < a.length; k += 4) {
    let x = parseInt(a.slice(k, k + 4), 16) ^ parseInt(b.slice(k, k + 4), 16);
    while (x) {
      d += x & 1;
      x >>= 1;
    }
  }
  return d;
}

/** Das Register-Foto, das diese Aufnahme ist (Name der Bibliothek, gleiche Bytes oder fast gleicher dHash). */
export function findeFoto(r, ident) {
  return (
    (ident.bibliothek && r.fotos.find((f) => f.id === ident.bibliothek)) ||
    (ident.sha256 && r.fotos.find((f) => (f.sha256 ?? []).includes(ident.sha256))) ||
    (ident.dhash && r.fotos.find((f) => (f.dhash ?? []).some((h) => hamming(h, ident.dhash) <= DHASH_GRENZE))) ||
    null
  );
}

const wo = (v) => `${v.beitrag}${v.folie ? (/^\d/.test(v.folie) ? ` Folie ${v.folie}` : `, ${v.folie}`) : ""} (${v.datum}${v.stand === "geplant" ? ", geplant" : ""})`;
export const verwendungText = (f) => (f.verwendet ?? []).map(wo).join("; ");

/** Freie Fotos der Bibliothek, mit Motiv. */
export const freieFotos = (r) => r.fotos.filter((f) => f.bibliothek && !(f.verwendet ?? []).length);

export function keinFotoFreiText(r) {
  const frei = freieFotos(r);
  return frei.length
    ? `Noch frei: ${frei.map((f) => `${f.id} (${f.motiv})`).join(", ")}.`
    : "In der Bibliothek ist KEIN Foto mehr frei. Bau die Folie ohne Foto (App-Ansicht oder reine Fläche mit data-ohne-bild) oder sag dem Inhaber, dass neue Fotos fehlen — er sucht sie selbst.";
}

/**
 * Prueft die Fotos einer Folie. Gesperrt ist ein Foto, das schon in einem
 * anderen Beitrag oder auf einer anderen Folie desselben Beitrags steht.
 * Dieselbe Folie desselben Beitrags darf neu gerendert werden.
 */
export function pruefeFotos(r, fotos, { beitrag, folie }) {
  const gesperrt = [];
  const neu = [];
  const schonHier = [];
  for (const foto of fotos) {
    const f = findeFoto(r, foto.ident);
    const andere = (f?.verwendet ?? []).filter((v) => !(v.beitrag === beitrag && String(v.folie) === String(folie)));
    if (f && andere.length) gesperrt.push({ foto, eintrag: f, andere });
    else if (f && (f.verwendet ?? []).length) schonHier.push({ foto, eintrag: f });
    else neu.push({ foto, eintrag: f });
  }
  return { gesperrt, neu, schonHier };
}

/**
 * Raeumt einen Platz (Beitrag und Folie) vor dem Eintragen: was dort «geplant»
 * stand und jetzt nicht mehr auf der Folie ist (Foto getauscht, Folie ohne
 * Foto neu gebaut), wird wieder frei. «gepostet» bleibt immer stehen. Ein
 * Foto ausserhalb der Bibliothek ohne Verwendung braucht keinen Eintrag mehr,
 * ausser seine Datei liegt im Repo (`behaeltEintrag`).
 * Gibt die Namen zurueck, die frei wurden.
 */
export function raeumePlatz(r, { beitrag, folie }, bleiben = new Set()) {
  const frei = [];
  for (const f of r.fotos) {
    if (bleiben.has(f.id)) continue;
    const vorher = f.verwendet ?? [];
    f.verwendet = vorher.filter((v) => !(v.beitrag === beitrag && String(v.folie) === String(folie) && v.stand === "geplant"));
    if (f.verwendet.length !== vorher.length) frei.push(f.id);
  }
  r.fotos = r.fotos.filter(behaeltEintrag);
  return frei;
}

/**
 * Bleibt der Eintrag im Register? Ein Foto ausserhalb der Bibliothek ohne
 * Verwendung braucht keinen Eintrag mehr — ausser seine Datei liegt im Repo
 * (video/public/fotos, site/public): die muss die Sperre weiter erkennen, auch
 * wenn das Foto gerade frei ist. Am 11.11.2026 loeschte «freigeben» so den
 * Eintrag von video/public/fotos/rennen.jpg, und der Waechter «jede Fotodatei
 * im Repo …» wurde rot.
 */
export function behaeltEintrag(f) {
  return Boolean(f.bibliothek) || (f.verwendet ?? []).length > 0 || /^(video\/public\/fotos|site\/public)\//.test(f.quelle ?? "");
}

/**
 * Traegt ein Foto fuer Beitrag und Folie ein (legt den Eintrag an, wenn es ihn
 * nicht gibt). Stand und Datum eines Platzes, der schon eingetragen ist,
 * bleiben: eine neu gerenderte Folie eines geposteten Beitrags bleibt
 * «gepostet». Nur ein ausdruecklicher stand (fotos.mjs --gepostet) aendert ihn.
 */
export function reserviere(r, { foto, eintrag }, { beitrag, folie, datum, stand }) {
  let f = eintrag;
  if (!f) {
    const basis = basename(String(foto.datei ?? foto.url ?? "foto")).replace(/\.[a-z0-9]+$/i, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "foto";
    let id = basis;
    for (let k = 2; r.fotos.some((x) => x.id === id); k++) id = `${basis}-${k}`;
    f = { id, bibliothek: false, motiv: foto.motiv ?? "", quelle: foto.quelle ?? "", verwendet: [] };
    r.fotos.push(f);
  }
  if (foto.ident.sha256 && !(f.sha256 ?? []).includes(foto.ident.sha256)) f.sha256 = [...(f.sha256 ?? []), foto.ident.sha256];
  if (foto.ident.dhash && !(f.dhash ?? []).some((h) => hamming(h, foto.ident.dhash) <= DHASH_GRENZE)) f.dhash = [...(f.dhash ?? []), foto.ident.dhash];
  const hier = (v) => v.beitrag === beitrag && String(v.folie) === String(folie);
  const alt = (f.verwendet ?? []).find(hier);
  const neu = alt ? { ...alt, stand: stand ?? alt.stand } : { beitrag, folie: String(folie), datum, stand: stand ?? "geplant" };
  f.verwendet = [...(f.verwendet ?? []).filter((v) => !hier(v)), neu];
  return f;
}

/** Der Text, mit dem render.mjs und fotos.mjs eine gesperrte Folie abweisen. */
export function gesperrtText(r, gesperrt) {
  return [
    "GESPERRT: Jedes Foto steht nur in EINEM Beitrag, auf EINER Folie (Fynn, 09.11.2026). Diese Folie nimmt ein Foto, das schon verwendet ist:",
    ...gesperrt.map((g) => `- ${g.eintrag.id}${g.eintrag.motiv ? ` («${g.eintrag.motiv}»)` : ""}: ${g.andere.map(wo).join("; ")}`),
    keinFotoFreiText(r),
    "Kein PNG geschrieben. Ein Entwurf, der nie gepostet wird, gibt seine Fotos mit «node werkzeug/fotos.mjs freigeben <beitrag>» zurück.",
  ].join("\n");
}

/** Pfad im Register: relativ zum Repo, wenn die Datei darin liegt. */
export function quelleVon(adresse) {
  if (!String(adresse).startsWith("file:")) return String(adresse).split("?")[0];
  const datei = fileURLToPath(adresse);
  const repo = resolve(HIER, "..", "..");
  const rel = relative(repo, datei);
  return rel.startsWith("..") ? basename(datei) : rel.replaceAll("\\", "/");
}

export const heute = () => new Date().toLocaleDateString("sv-SE", { timeZone: "Europe/Zurich" });

// ── Im Browser: dHash ──────────────────────────────────────────────────────

export function ladePlaywright() {
  const orte = [process.env.SX_PLAYWRIGHT, (() => {
    try {
      return execSync("npm root -g", { encoding: "utf8" }).trim();
    } catch {
      return null;
    }
  })()].filter(Boolean);
  for (const ort of orte) {
    try {
      return createRequire(join(ort, "noop.js"))("playwright");
    } catch {
      // naechster Ort
    }
  }
  return null;
}

const TYP = { webp: "image/webp", avif: "image/avif", png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", gif: "image/gif" };
export const typVon = (adresse) => TYP[/\.([a-z0-9]+)$/i.exec(String(adresse).split("?")[0])?.[1]?.toLowerCase()] ?? "application/octet-stream";

/**
 * dHash je Bild, im Browser gerechnet (Chromium dekodiert WebP und AVIF):
 * auf 72×64 verkleinert, in 9×8 Felder gemittelt, Graustufen, jedes Feld mit
 * seinem rechten Nachbarn verglichen. Eine fast einfarbige Flaeche hat keinen
 * dHash (null) — dort zaehlt nur der Name oder die Bytes.
 */
export async function dHashe(seite, liste) {
  return seite.evaluate(async (bilder) => {
    const c = document.createElement("canvas");
    c.width = 72;
    c.height = 64;
    const g = c.getContext("2d", { willReadFrequently: true });
    const aus = [];
    for (const { daten, typ } of bilder) {
      try {
        const blob = await (await fetch(`data:${typ};base64,${daten}`)).blob();
        const bmp = await createImageBitmap(blob, { resizeWidth: 72, resizeHeight: 64, resizeQuality: "high" });
        g.clearRect(0, 0, 72, 64);
        g.drawImage(bmp, 0, 0);
        const px = g.getImageData(0, 0, 72, 64).data;
        const feld = [];
        for (let y = 0; y < 8; y++) {
          for (let x = 0; x < 9; x++) {
            let s = 0;
            for (let yy = 0; yy < 8; yy++) {
              for (let xx = 0; xx < 8; xx++) {
                const i = ((y * 8 + yy) * 72 + x * 8 + xx) * 4;
                s += 0.299 * px[i] + 0.587 * px[i + 1] + 0.114 * px[i + 2];
              }
            }
            feld.push(s / 64);
          }
        }
        const mittel = feld.reduce((a, b) => a + b, 0) / feld.length;
        const streuung = Math.sqrt(feld.reduce((a, b) => a + (b - mittel) ** 2, 0) / feld.length);
        if (streuung < 3) {
          aus.push(null);
          continue;
        }
        let hex = "";
        for (let y = 0; y < 8; y++) {
          let byte = 0;
          for (let x = 0; x < 8; x++) byte = (byte << 1) | (feld[y * 9 + x] > feld[y * 9 + x + 1] ? 1 : 0);
          hex += byte.toString(16).padStart(2, "0");
        }
        aus.push(hex);
      } catch {
        aus.push(null);
      }
    }
    return aus;
  }, liste.map((b) => ({ daten: Buffer.from(b.bytes).toString("base64"), typ: b.typ })));
}

/** Liest eine Datei oder Adresse (file: oder Pfad) als Bytes. https braucht den Browser — siehe render.mjs. */
export function leseDatei(adresse) {
  const pfad = String(adresse).startsWith("file:") ? fileURLToPath(adresse) : resolve(String(adresse));
  return readFileSync(pfad);
}
