// Die Schrift fuer eingebrannten Text — mitgeliefert, nicht vom Container erhofft.
//
// ── WARUM ───────────────────────────────────────────────────────────────────
// Vercels Node-Container bringt keine brauchbare Schrift mit. librsvg findet
// dort eine, der die lateinischen Glyphen fehlen, und zeichnet Ersatzrechtecke.
// Live am 19.09.2026 auf dem Dashboard: elf Kaestchen statt "© swisstopo" —
// also genau die Quellenangabe, die swisstopos Bedingungen "bei digitalen
// Darstellungen in jedem Fall" verlangen. Lokal Zeichen fuer Zeichen
// reproduziert, indem FONTCONFIG_FILE auf eine Konfiguration ohne
// Schriftverzeichnisse zeigte: dasselbe Bild, dieselben elf Rechtecke.
//
// Gemessen (500x60, "© swisstopo", 30 px):
//   ohne Schrift   396 helle Pixel  → Ersatzrechtecke
//   mit Geist      899 helle Pixel  → lesbarer Text
//
// ── WARUM FONTCONFIG UND NICHT @font-face ───────────────────────────────────
// librsvg loest Schriften ausschliesslich ueber fontconfig auf. Eine im SVG
// eingebettete Schrift (@font-face mit data-URI) ignoriert es. Und fontconfig
// liest seine Konfiguration EINMAL beim ersten Gebrauch und behaelt sie —
// deshalb muss FONTCONFIG_FILE stehen, BEVOR das erste SVG gerendert wird.
// Ein spaeterer Aufruf ist wirkungslos.
//
// ── WARUM GEIST ─────────────────────────────────────────────────────────────
// 123 KB gegen 739 KB bei DejaVu Sans, und alle Zeichen, die hier vorkommen,
// sind belegt: ©, ·, Umlaute, Gedankenstrich (einmal gerendert und angesehen).
// SIL Open Font License 1.1, ohne reservierten Namen — Weitergabe erlaubt,
// solange der Lizenztext mitgeht (assets/schrift/LICENSE-Geist.txt).
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

/** Der Name, auf den `font-family` im SVG zeigen muss. */
export const SCHRIFT_FAMILIE = "Geist";

const DATEI = "Geist-Regular.ttf";

/**
 * Wo die Schrift liegen kann.
 *
 * `process.cwd()` ist auf Vercel das Verzeichnis mit dem .next-Ordner, lokal
 * `web/`. Beim Ausfuehren aus dem Repo-Wurzelverzeichnis (Tests, Skripte)
 * fehlt das `web/` davor — deshalb beide Formen, statt sich auf eine zu
 * verlassen. `__dirname` taugt nicht: im gebuendelten Lambda zeigt es
 * woanders hin als im Quellbaum.
 */
function kandidaten(): string[] {
  const cwd = process.cwd();
  return [join(cwd, "assets", "schrift"), join(cwd, "web", "assets", "schrift")];
}

/** XML kennt fuenf Zeichen, die in einem Pfad stehen duerfen und escaped gehoeren. */
function xml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

/**
 * Zustand im Modulscope — und warum er hier richtig ist.
 *
 * Auf Vercel hat jede Invocation ihren eigenen Speicher; ein Modulzustand ist
 * deshalb normalerweise ein Fehler. Was hier steht, IST aber ein Zustand des
 * Prozesses und gehoert nirgendwo sonst hin: fontconfig liest seine
 * Konfiguration genau einmal je Prozess und behaelt sie. Eine neue Invocation
 * hat eine neue fontconfig-Instanz UND einen neuen Modulzustand — die beiden
 * laufen also nie auseinander.
 *
 * In der Datenbank waere es schlicht falsch: eine Invocation, die den Eintrag
 * dort faende, haette ihre eigene fontconfig trotzdem nicht eingerichtet und
 * wuerde das Einrichten ueberspringen.
 */
let erledigt = false;
let gefunden: string | null = null;

/**
 * Macht die mitgelieferte Schrift fuer librsvg auffindbar.
 *
 * Muss vor dem ERSTEN SVG-Rendern laufen (siehe Kopf). Idempotent, wirft nie:
 * ohne Schrift bleibt es beim bisherigen Verhalten, und der Lesbarkeits-Riegel
 * in lib/routeBild.ts haelt das Bild dann zurueck, statt eine unlesbare
 * Quellenangabe auszuliefern.
 *
 * Eine schon gesetzte FONTCONFIG_FILE wird NICHT ueberschrieben — wer sie von
 * aussen setzt (Tests, eigener Container), meint es so.
 */
export function schriftBereitstellen(): boolean {
  if (erledigt) return gefunden != null;
  erledigt = true;

  try {
    const verzeichnis = kandidaten().find((v) => existsSync(join(v, DATEI)));
    if (!verzeichnis) {
      console.warn(`[schrift] ${DATEI} nicht gefunden — eingebrannter Text bleibt ungerendert.`);
      return false;
    }
    gefunden = verzeichnis;

    if (process.env.FONTCONFIG_FILE) return true;

    // fontconfig braucht ein beschreibbares Cache-Verzeichnis. Auf Lambda ist
    // NUR /tmp beschreibbar, das Projektverzeichnis ist es nicht.
    const basis = join(tmpdir(), "aicoach-schrift");
    const cache = join(basis, "cache");
    mkdirSync(cache, { recursive: true });

    const conf = join(basis, "fonts.conf");
    writeFileSync(
      conf,
      `<?xml version="1.0"?>\n<!DOCTYPE fontconfig SYSTEM "fonts.dtd">\n<fontconfig>\n  <dir>${xml(verzeichnis)}</dir>\n  <cachedir>${xml(cache)}</cachedir>\n</fontconfig>\n`,
      "utf8",
    );
    process.env.FONTCONFIG_FILE = conf;
    return true;
  } catch (err) {
    console.warn(`[schrift] Bereitstellung fehlgeschlagen: ${err instanceof Error ? err.message : String(err)}`);
    return gefunden != null;
  }
}
