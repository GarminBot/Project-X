/**
 * Die installierbare Web-App (PWA): Farben, Erkennung, Install-Aufforderung.
 *
 * ── WAS "INSTALLIEREN" HIER HEISST ───────────────────────────────────────
 * Kein Store, kein Download: der Browser legt ein Symbol an (Startmenue,
 * Dock, Home-Bildschirm) und oeffnet dieselbe Seite in einem eigenen Fenster
 * ohne Adressleiste. Was dafuer noetig ist, liegt an vier Stellen:
 *
 *   app/manifest.ts      Name, Icons, Startadresse, Farben — das lesen
 *                        Chromium (Windows, macOS, Android) und Safari.
 *   app/layout.tsx       Apple-Meta-Tags (iOS liest das Manifest nur halb),
 *                        die theme-color je Farbschema, und das winzige
 *                        Kopf-Skript, das die Install-Aufforderung des
 *                        Browsers festhaelt (siehe unten).
 *   app/icon.png, app/apple-icon.png, app/favicon.ico
 *                        Dateikonventionen von Next: Tab-Symbol und das
 *                        Symbol fuer den iOS-Home-Bildschirm. Erzeugt von
 *                        scripts/marke.mjs aus der einen SVG.
 *   public/sw.js         Der Service Worker — bewusst nur fuer die
 *                        Offline-Seite, kein Zwischenspeicher fuer die App.
 *
 * ── WARUM DIE AUFFORDERUNG IM KOPF-SKRIPT LANDET ─────────────────────────
 * Chromium meldet "beforeinstallprompt" genau einmal, sobald es das Manifest
 * geprueft hat — meist kurz nach dem Laden, und NICHT verlaesslich erst nach
 * der Hydrierung. Ein React-Effekt, der den Horcher spaeter anmeldet, hat
 * das Ereignis dann schon verpasst, und der Knopf "Als App installieren"
 * bliebe fuer immer stumm. Deshalb haelt das blockierende Skript in
 * app/layout.tsx das Ereignis auf window fest und meldet es ueber
 * INSTALLIERBAR_EREIGNIS; dieses Modul liest es nur noch.
 *
 * Dieses Modul hat KEINE Nebenwirkungen beim Laden: app/manifest.ts laeuft
 * auf dem Server und importiert nur die Farben. Die Browser-Funktionen
 * greifen erst beim Aufruf auf window zu.
 */

/**
 * Die Grundflaeche der App in beiden Fassungen — muss mit --background in
 * app/globals.css uebereinstimmen (tests/pwa.test.mjs prueft das). Sie
 * steht im Manifest (Startbildschirm, Fensterrahmen) und in den theme-color-
 * Tags: der Rahmen des App-Fensters soll mit der Kopfzeile verschmelzen,
 * nicht in Markengruen daneben stehen.
 */
export const HINTERGRUND = { hell: "#faf7f6", dunkel: "#1a0f0e" } as const;

/** Das Ereignis, mit dem das Kopf-Skript eine festgehaltene Aufforderung meldet. */
export const INSTALLIERBAR_EREIGNIS = "sniixx-installierbar";

/** Chromiums Install-Ereignis — nicht in lib.dom, deshalb hier deklariert. */
export interface BeforeInstallPromptEvent extends Event {
  prompt(): Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

declare global {
  interface Window {
    /** Vom Kopf-Skript in app/layout.tsx gesetzt, hier verbraucht. */
    __sniixxInstall?: BeforeInstallPromptEvent;
  }
}

/**
 * Was der Athlet auf dieser Plattform tun kann, um Sniixx als App zu haben.
 *
 *   unbekannt      Server oder erster Durchgang — es steht der neutrale Text.
 *   installiert    Laeuft schon als App (eigenes Fenster) oder wurde gerade
 *                  installiert.
 *   aufforderung   Der Browser hat seine Aufforderung geliefert: ein Knopf
 *                  genuegt (Chrome/Edge auf Windows, macOS, Android).
 *   ios            iPhone/iPad: Teilen → Zum Home-Bildschirm. Es gibt keine
 *                  Aufforderung und keinen Knopf — nur die Geste.
 *   mac-safari     Safari auf dem Mac: Ablage → Zum Dock hinzufuegen.
 *   firefox        Kann keine Web-Apps installieren.
 *   browser-menue  Chromium ohne Aufforderung: ueber das Browser-Menue — oder
 *                  die App ist schon installiert und laeuft gerade im Tab.
 */
export type InstallLage =
  | "unbekannt"
  | "installiert"
  | "aufforderung"
  | "ios"
  | "mac-safari"
  | "firefox"
  | "browser-menue";

/** Rein: aus dem, was der Browser ueber sich sagt, die Lage ableiten. */
export function erkenneInstallLage(u: {
  userAgent: string;
  standalone: boolean;
  aufforderung: boolean;
  maxTouchPoints: number;
}): InstallLage {
  if (u.standalone) return "installiert";
  if (u.aufforderung) return "aufforderung";
  const ua = u.userAgent;
  // iPadOS meldet sich seit Version 13 als "Macintosh" — der einzige
  // Unterschied zum Mac im User-Agent ist der Touchscreen.
  const ios = /iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && u.maxTouchPoints > 1);
  if (ios) return "ios";
  if (/Firefox\//.test(ua)) return "firefox";
  const chromium = /Chrome\/|Chromium\/|CriOS|Edg\/|OPR\//.test(ua);
  if (/Macintosh/.test(ua) && /Safari\//.test(ua) && !chromium) return "mac-safari";
  return "browser-menue";
}

/** Die Texte auf /profil, je Lage. Hier statt in der Komponente, damit ein Test sie sieht. */
export const INSTALL_TEXTE: Record<InstallLage, { titel: string; text: string }> = {
  unbekannt: {
    titel: "Sniixx als App",
    text: "Eigenes Fenster, eigenes Symbol — ohne Store, ohne Download. Es ist dieselbe Seite, nur als App.",
  },
  installiert: {
    titel: "Läuft als App",
    text: "Sniixx ist installiert und läuft in einem eigenen Fenster. Die Leiste führt durch die App; Abmelden steht ganz unten unter «Mehr», die Darstellung weiter unten auf dieser Seite.",
  },
  aufforderung: {
    titel: "Als App installieren",
    text: "Ein Klick: der Browser legt ein Symbol an (Startmenü, Dock oder Home-Bildschirm) und öffnet Sniixx künftig in einem eigenen Fenster ohne Adressleiste. Nichts wird heruntergeladen.",
  },
  ios: {
    titel: "Zum Home-Bildschirm",
    text: "Tippe in Safari unten auf Teilen (das Kästchen mit dem Pfeil nach oben) und dann auf «Zum Home-Bildschirm». Das Sniixx-Symbol erscheint neben deinen anderen Apps; beim ersten Öffnen einmal anmelden.",
  },
  "mac-safari": {
    titel: "Zum Dock hinzufügen",
    text: "In Safari: Menü «Ablage» → «Zum Dock hinzufügen». Sniixx öffnet sich danach wie ein Programm, mit eigenem Symbol im Dock.",
  },
  firefox: {
    titel: "In Firefox nicht möglich",
    text: "Firefox kann Web-Apps nicht als eigenes Fenster installieren. Öffne diese Seite in Chrome, Edge oder Safari — dort steht «Installieren» im Menü.",
  },
  "browser-menue": {
    titel: "Über das Browser-Menü",
    text: "Rechts in der Adressleiste erscheint ein Install-Symbol, oder im Browser-Menü steht «Sniixx installieren». Fehlt beides, ist die App vermutlich schon installiert — dann öffne sie über ihr Symbol.",
  },
};

// Nach einer Installation in diesem Tab: Chromium laesst den Tab, wo er ist,
// und oeffnet die App daneben. Ohne dieses Merkzeichen saehe der Tab danach
// wieder "browser-menue" — als waere nichts geschehen.
let geradeInstalliert = false;

/** Laeuft die Seite gerade als installierte App (eigenes Fenster)? */
export function istStandalone(): boolean {
  if (typeof window === "undefined") return false;
  const nav = navigator as Navigator & { standalone?: boolean };
  // display-mode: standalone kennt jeder; navigator.standalone ist Safaris
  // aelterer Weg auf dem iPhone.
  return window.matchMedia?.("(display-mode: standalone)").matches === true || nav.standalone === true;
}

export function liesInstallLage(): InstallLage {
  if (typeof window === "undefined") return "unbekannt";
  return erkenneInstallLage({
    userAgent: navigator.userAgent,
    standalone: geradeInstalliert || istStandalone(),
    aufforderung: Boolean(window.__sniixxInstall),
    maxTouchPoints: navigator.maxTouchPoints ?? 0,
  });
}

/** Fuer useSyncExternalStore: meldet, sobald sich die Lage aendern kann. */
export function abonniereInstallLage(melde: () => void): () => void {
  const ab = () => melde();
  const installiert = () => {
    geradeInstalliert = true;
    window.__sniixxInstall = undefined;
    melde();
  };
  window.addEventListener(INSTALLIERBAR_EREIGNIS, ab);
  window.addEventListener("appinstalled", installiert);
  const mq = window.matchMedia("(display-mode: standalone)");
  mq.addEventListener("change", ab);
  return () => {
    window.removeEventListener(INSTALLIERBAR_EREIGNIS, ab);
    window.removeEventListener("appinstalled", installiert);
    mq.removeEventListener("change", ab);
  };
}

/**
 * Den Install-Dialog des Browsers oeffnen. Muss aus einem Klick heraus
 * gerufen werden — prompt() verlangt eine Nutzergeste, und die gilt nur bis
 * zum ersten await. Deshalb steht prompt() hier VOR jedem await.
 */
export async function installieren(): Promise<"accepted" | "dismissed" | "keine-aufforderung"> {
  const e = window.__sniixxInstall;
  if (!e) return "keine-aufforderung";
  const dialog = e.prompt();
  // Die Aufforderung ist einmalig — nach dem Dialog ist sie verbraucht, egal
  // wie er ausging. Chromium liefert bei Ablehnung spaeter eine neue.
  window.__sniixxInstall = undefined;
  await dialog;
  const { outcome } = await e.userChoice;
  if (outcome === "accepted") geradeInstalliert = true;
  window.dispatchEvent(new Event(INSTALLIERBAR_EREIGNIS));
  return outcome;
}

/**
 * Die theme-color-Tags an die tatsaechliche Darstellung angleichen.
 *
 * Next schreibt zwei Tags mit media-Attribut (hell/dunkel nach System). Die
 * App laesst den Athleten aber AUSDRUECKLICH waehlen (ThemeSchalter,
 * data-theme am html-Element) — und ein dunkel gewaehltes Sniixx auf einem
 * hellen System haette sonst einen hellen Fensterrahmen ueber dunkler Seite.
 * Bei "System" bekommt jedes Tag seine media-Farbe zurueck.
 */
export function syncThemeColor(): void {
  if (typeof document === "undefined") return;
  const wahl = document.documentElement.getAttribute("data-theme");
  document.querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]').forEach((m) => {
    const system = (m.getAttribute("media") ?? "").includes("dark") ? HINTERGRUND.dunkel : HINTERGRUND.hell;
    m.content = wahl === "dark" ? HINTERGRUND.dunkel : wahl === "light" ? HINTERGRUND.hell : system;
  });
}
