// Zeitreise fuer die Bildserie: verschiebt `Date` in einem Node-Prozess um
// einen festen Versatz.
//
//   ZEITREISE_MS=<versatz in ms> NODE_OPTIONS="--require <pfad>/zeitreise.cjs" node …
//
// WARUM: Die Demo-Geschichte der Website spielt an einem Dienstag (Saat,
// Morgennachricht, Chat, Bildbeschreibungen — seed-demo.mjs, HEUTE), und die
// App nimmt "heute" vom Uhrzeitgeber. Bis zum 25.09.2026 liess sich die Serie
// deshalb nur an einem echten Dienstag schiessen. Mit demselben Versatz fuer
// Saat, Tagesziel, App-Server und Browser (shot.mjs setzt dessen Uhr) steht
// die ganze Kette auf demselben Zeitpunkt.
//
// WAS NICHT MITREIST: die Datenbank. Postgres rechnet `now()` mit der echten
// Uhr. Gemessen am 25.09.2026: die Ansichten der App vergleichen Datumswerte
// mit Parametern aus JavaScript (`gte(date, vonIso)`, `datum >= ${heute}`),
// `current_date` kommt im Code nicht vor, `now()` nur in Sperren,
// Ratenbegrenzung und Schreib-Zeitstempeln. Die Saat schreibt ihre
// Zeitstempel deshalb aus JavaScript, nicht mit `now()`.
//
// Ein fester Versatz statt eines festen Zeitpunkts: die Uhr laeuft weiter,
// und alle Prozesse, die denselben Versatz bekommen, sehen dieselbe Zeit.
"use strict";
const versatz = Number(process.env.ZEITREISE_MS);
if (Number.isFinite(versatz) && versatz !== 0) {
  const Echt = Date;
  function Zeit(...a) {
    // Date() ohne new liefert einen Text — auch der soll verschoben sein.
    if (!new.target) return new Echt(Echt.now() + versatz).toString();
    return Reflect.construct(Echt, a.length === 0 ? [Echt.now() + versatz] : a, new.target);
  }
  // Derselbe Prototyp: `x instanceof Date` gilt fuer alte wie neue Objekte,
  // und Bibliotheken, die Date-Objekte erkennen (pg, Drizzle), merken nichts.
  Zeit.prototype = Echt.prototype;
  Zeit.now = () => Echt.now() + versatz;
  Zeit.parse = Echt.parse;
  Zeit.UTC = Echt.UTC;
  Object.defineProperty(Zeit, Symbol.hasInstance, { value: (v) => v instanceof Echt });
  globalThis.Date = Zeit;
  // Fuer shot.mjs: dort darf der Versatz nicht ein zweites Mal dazukommen.
  globalThis.__zeitreise = { versatz };
}
