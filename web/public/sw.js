// Der Service Worker von Sniixx. BEWUSST MINIMAL.
//
// Er tut genau eines: ist das Netz weg, zeigt er statt der Browser-Fehlerseite
// eine eigene (public/offline.html). Sonst nichts — insbesondere legt er KEINE
// Seiten, Skripte oder Daten im Cache ab.
//
// Warum nicht mehr? Plan, Trainings und Coach liegen auf dem Server; eine
// zwischengespeicherte Seite waere ein alter Stand, der sich wie der aktuelle
// anfuehlt — genau die Sorte Abweichung, die CLAUDE.md fuer diese App als
// Hauptproblem beschreibt. Und ein Service Worker, der Next-Bundles cached,
// zeigt nach jedem Deploy so lange die alte Fassung, bis er sich selbst
// erneuert hat. Beides wollen wir nicht.
//
// Nur Navigationen werden angefasst (Seitenaufrufe); alle anderen Anfragen
// (Skripte, Bilder, API) laufen ohne respondWith am Worker vorbei, so als
// gaebe es ihn nicht.
//
// Registriert wird er nur in Produktion (components/PwaStart.tsx).
// Geprueft in tests/pwa.test.mjs — gegen dieses Verhalten, nicht gegen den Text.

const VERSION = "sniixx-offline-v1";
const OFFLINE = "/offline.html";

self.addEventListener("install", (ereignis) => {
  ereignis.waitUntil(
    caches
      .open(VERSION)
      // cache: "reload" — die Offline-Seite kommt frisch vom Server, nicht
      // aus dem HTTP-Cache des Browsers.
      .then((cache) => cache.add(new Request(OFFLINE, { cache: "reload" })))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener("activate", (ereignis) => {
  ereignis.waitUntil(
    caches
      .keys()
      .then((namen) => Promise.all(namen.filter((n) => n !== VERSION).map((n) => caches.delete(n))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener("fetch", (ereignis) => {
  if (ereignis.request.mode !== "navigate") return;
  ereignis.respondWith(
    fetch(ereignis.request).catch(() =>
      caches.match(OFFLINE).then(
        (seite) =>
          seite ||
          new Response("Offline — keine Verbindung zum Server.", {
            status: 503,
            headers: { "Content-Type": "text/plain; charset=utf-8" },
          }),
      ),
    ),
  );
});
