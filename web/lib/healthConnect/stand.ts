// Der Stand der Android-Sync-App, fertig fuer die Anzeige. Dieselben
// Schwellen wie bei der iOS-App (lib/syncAppStand.ts: 6 Stunden gelb, 24
// rot), aber andere Saetze: auf Android gibt es keine TestFlight-Frist, und
// was den Hintergrund stoppt, ist die Akku-Optimierung oder eine entzogene
// Freigabe in Health Connect — nicht das Wegwischen im App-Switcher.
//
// Importfrei bis auf den gemeinsamen Teil, rein und ohne Uhr pruefbar.

import { SYNC_APP_GELB_MIN, SYNC_APP_ROT_MIN, zeitspanne, type SyncAppLage, type SyncAppStand } from "@/lib/syncAppStand";

export function hcLage(stand: SyncAppStand): SyncAppLage {
  if (!stand) {
    return {
      ton: "leer",
      kurz: "noch nichts angekommen",
      satz: "Noch nichts angekommen — ist die Sync-App installiert, gekoppelt und in Health Connect freigegeben?",
    };
  }
  const werte = `${stand.samples} ${stand.samples === 1 ? "Eintrag" : "Einträge"}`;
  if (stand.veraltetMin > SYNC_APP_ROT_MIN) {
    return {
      ton: "schlecht",
      kurz: `seit ${zeitspanne(stand.veraltetMin).replace(/^vor /, "")} nichts`,
      satz: `Letzter Lauf ${stand.wann} (${werte}) — seither nichts mehr. Öffne die Sync-App einmal. Hat Android sie im Hintergrund eingeschränkt (Akku-Optimierung), läuft der Hintergrund-Sync erst danach wieder; prüf auch in Health Connect unter App-Berechtigungen, ob Sniixx Sync noch lesen darf.`,
    };
  }
  if (stand.veraltetMin > SYNC_APP_GELB_MIN) {
    return {
      ton: "warn",
      kurz: `zuletzt ${stand.wann}`,
      satz: `Letzter Lauf ${stand.wann} (${werte}) — beim nächsten Öffnen oder Hintergrund-Lauf liefert die App nach.`,
    };
  }
  return { ton: "gut", kurz: `Sync-App ${stand.wann}`, satz: `Letzter Lauf ${stand.wann}, ${werte} · App ${stand.app}` };
}
