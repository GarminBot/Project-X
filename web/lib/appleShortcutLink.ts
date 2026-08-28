// Der Ein-Tipp-Weg fuer den KOSTENLOSEN Apple-Health-Kanal (Kurzbefehle).
//
// WAS GEHT UND WAS NICHT — an Apples Regeln geprueft, nicht geraten:
//
// - Ein fertiger Kurzbefehl laesst sich NICHT serverseitig erzeugen und
//   still installieren: seit iOS 15 importiert die Kurzbefehle-App nur von
//   Apple SIGNIERTE Dateien, und signieren kann nur `shortcuts sign` auf
//   einem Mac. Der einzige saubere Verteilweg ist ein iCloud-Link: der
//   Betreiber erstellt den Kurzbefehl EINMAL auf einem iPhone, teilt ihn
//   ("iCloud-Link kopieren"), und jeder Athlet fuegt ihn mit einem Tipp
//   hinzu. Der Link steht in APPLE_HEALTH_SHORTCUT_URL — die Bauanleitung
//   fuer den Betreiber ist DEPLOYMENT.md Schritt 11.
//
// - Personalisiert wird per Aufruf MIT EINGABE, nicht durch Abtippen: Apples
//   offizielles URL-Schema shortcuts://run-shortcut?name=…&input=text&text=…
//   (support.apple.com/guide/shortcuts/apd624386f42) fuehrt den Kurzbefehl
//   einmal aus und uebergibt die persoenliche Ingest-Adresse als Eingabe.
//   Der Kurzbefehl erkennt die Eingabe, speichert sie in einer Datei und
//   liest sie bei jedem spaeteren Lauf von dort.
//
// - Die taegliche AUTOMATION kann weder ein Link noch eine App anlegen:
//   persoenliche Automationen lassen sich nicht teilen, exportieren oder
//   programmatisch erzeugen (Apple-Plattformgrenze, discussions.apple.com/
//   thread/254467149). Dieser eine Schritt (~30 Sekunden) bleibt Handarbeit
//   und steht deshalb als eigener, ehrlicher Punkt in der Anleitung — ihn zu
//   verschweigen hiesse, dass die Einrichtung "fertig" aussieht und dann
//   nie von selbst laeuft.

/**
 * Muss EXAKT dem Namen des geteilten Kurzbefehls entsprechen — der
 * run-shortcut-Aufruf findet ihn ausschliesslich ueber den Namen. Wer den
 * Kurzbefehl beim Betreiber neu erstellt, benennt ihn genau so.
 */
export const APPLE_SHORTCUT_NAME = "AI-Coach Sync";

/**
 * Einrichtungs-Link: fuehrt den (bereits hinzugefuegten) Kurzbefehl einmal
 * mit der persoenlichen Ingest-Adresse als Eingabe aus.
 *
 * Die Adresse enthaelt `?`, `&`, `=` und ein base64url-Token — ohne Kodierung
 * wuerde das erste `&` den aeusseren Link zerlegen (dieselbe Falle wie beim
 * Health-Auto-Export-Deep-Link, lib/healthAutoExportLink.ts). Bewusst
 * encodeURIComponent statt URLSearchParams: Letzteres kodiert Leerzeichen als
 * `+`, und ob Apples Handler `+` im Query als Leerzeichen liest, ist nirgends
 * dokumentiert — `%20` (Apples eigenes Beispiel) ist eindeutig.
 */
export function shortcutEinrichtenLink(persoenlicheAdresse: string): string {
  return `shortcuts://run-shortcut?name=${encodeURIComponent(APPLE_SHORTCUT_NAME)}&input=text&text=${encodeURIComponent(persoenlicheAdresse)}`;
}
