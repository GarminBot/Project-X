/**
 * Der Stand der iOS-Sync-App, fertig fuer die Anzeige — an EINER Stelle.
 *
 * Gelesen wird `connections.meta.syncApp.letzterLauf` (lib/healthkit/
 * verarbeite.ts schreibt es nach jedem angenommenen Batch). Daraus entsteht
 * hier sowohl die Kurzform fuer die Kopfzeile auf /verbindungen ("vor 5 Min")
 * als auch der Satz in der Karte, mit denselben Schwellen: 6 Stunden gelb,
 * 24 Stunden rot (AUFTRAG-IOS-SYNC-APP.md 3.2). Vorher lagen die Schwellen in
 * der Client-Komponente und die Zeitspanne in der Seite — zwei Stellen, die
 * auseinanderlaufen konnten.
 *
 * Importfrei und mit `jetzt` als Parameter, damit es ohne Datenbank und ohne
 * Uhr pruefbar ist. Die Seite rechnet "jetzt" serverseitig — Date.now()
 * waehrend des Renderns einer Client-Komponente ist unrein.
 */

export type SyncAppStand = {
  wann: string;
  trigger: string;
  samples: number;
  app: string;
  veraltetMin: number;
} | null;

export const SYNC_APP_GELB_MIN = 6 * 60;
export const SYNC_APP_ROT_MIN = 24 * 60;

export function zeitspanne(min: number): string {
  return min < 1
    ? "gerade eben"
    : min < 60
      ? `vor ${min} Min`
      : min < 1440
        ? `vor ${Math.round(min / 60)} Std`
        : `vor ${Math.round(min / 1440)} ${Math.round(min / 1440) === 1 ? "Tag" : "Tagen"}`;
}

export function syncAppStand(meta: Record<string, unknown> | null, jetzt: number = Date.now()): SyncAppStand {
  type Lauf = { at?: string; trigger?: string; samples?: number; app?: string };
  const l = (meta?.syncApp as { letzterLauf?: Lauf } | undefined)?.letzterLauf;
  if (!l?.at) return null;
  const at = Date.parse(l.at);
  if (!Number.isFinite(at)) return null;
  const min = Math.max(0, Math.round((jetzt - at) / 60000));
  return { wann: zeitspanne(min), trigger: l.trigger ?? "unbekannt", samples: l.samples ?? 0, app: l.app ?? "?", veraltetMin: min };
}

export type SyncAppLage = {
  ton: "gut" | "warn" | "schlecht" | "leer";
  /** Fuer die Kopfzeile: drei, vier Woerter. */
  kurz: string;
  /** Fuer die Karte: ein Satz, der sagt, was zu tun ist — oder nichts. */
  satz: string;
};

export function syncAppLage(stand: SyncAppStand): SyncAppLage {
  if (!stand) {
    return { ton: "leer", kurz: "noch nichts angekommen", satz: "Noch nichts angekommen — ist die App installiert und gekoppelt?" };
  }
  const werte = `${stand.samples} ${stand.samples === 1 ? "Wert" : "Werte"}`;
  if (stand.veraltetMin > SYNC_APP_ROT_MIN) {
    return {
      ton: "schlecht",
      kurz: `seit ${zeitspanne(stand.veraltetMin).replace(/^vor /, "")} nichts`,
      // Zwei Ursachen, zwei Raete — und die zweite kann der Athlet NICHT selbst
      // beheben: TestFlight-Builds laufen 90 Tage nach dem Upload ab, danach
      // startet die App gar nicht mehr. Bis zum 08.09.2026 stand hier nur der
      // erste Rat ("oeffne die App einmal"), also genau das, was in diesem Fall
      // unmoeglich ist — der Athlet suchte den Fehler bei sich (Audit).
      satz: `Letzter Lauf ${stand.wann} (${werte}) — seither nichts mehr. Öffne die App einmal: wurde sie im App-Switcher weggewischt, läuft der Hintergrund-Sync erst danach wieder. Startet sie gar nicht mehr, ist der Beta-Build abgelaufen (TestFlight-Builds gelten 90 Tage) — dann braucht es einen neuen Build vom Betreiber; melde dich, du kannst dort selbst nichts tun.`,
    };
  }
  if (stand.veraltetMin > SYNC_APP_GELB_MIN) {
    return {
      ton: "warn",
      kurz: `zuletzt ${stand.wann}`,
      satz: `Letzter Lauf ${stand.wann} (${werte}) — beim nächsten Entsperren oder Öffnen liefert die App nach.`,
    };
  }
  return { ton: "gut", kurz: `Sync-App ${stand.wann}`, satz: `Letzter Lauf ${stand.wann}, ${werte} · App ${stand.app}` };
}
