// expo-widgets setzt `aps-environment` in die Entitlements der App — immer,
// auch mit enablePushNotifications: false (plugin/build/ios/withPushNotifications.js
// im Paket, Stand 57.0.28). Gedacht ist es fuer Live Activities, die per Push
// gestartet werden. Die Sync-App hat keine Live Activities und keinen Push:
// das Entitlement wuerde nur die Push-Faehigkeit an die App-ID haengen (EAS
// gleicht die Faehigkeiten beim Build ab) und im Profil mitlaufen.
//
// Native fragt das Paket den Push-Token nur ab, wenn JS einen Hoerer dafuer
// anmeldet (addPushToStartTokenListener) — das tut die App nirgends. Ohne
// Entitlement geht also nichts verloren.
//
// Plain JS, weil Expo lokale Plugins per require laedt. Steht in app.config.ts
// VOR "expo-widgets": Mods laufen in umgekehrter Reihenfolge, das Loeschen muss
// also frueher registriert sein, um spaeter zu laufen
// (tests/widgetAnsicht.test.mjs prueft das Ergebnis, nicht die Annahme).
const { withEntitlementsPlist } = require("expo/config-plugins");

module.exports = function withOhnePush(config) {
  return withEntitlementsPlist(config, (mod) => {
    delete mod.modResults["aps-environment"];
    return mod;
  });
};
