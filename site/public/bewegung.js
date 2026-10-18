/*
  Das eine Skript der Website. Handgeschrieben, ohne Framework, unter 7 KB
  (tests/design.test.mjs misst das). Es tut sechs Dinge und sonst nichts:

  1. Meldet, dass es laeuft (html.bewegt) - erst dann versteckt globals.css
     die .hebe-Elemente bis zu ihrem Auftritt. Faellt das Skript aus, ist
     alles von Anfang an sichtbar.
  2. Zeigt .hebe-Elemente, sobald sie ins Bild kommen (IntersectionObserver,
     einmalig; kein Scroll-Ereignis, kein Zustand). Was beim Start schon im
     Bild steht, wird SOFORT gezeigt, einmal gemessen, bevor html.bewegt
     gesetzt wird - so haengt der sichtbare Teil der Seite nie daran, wann
     der Browser die erste Beobachtung liefert (nach einem Seitenwechsel mit
     View Transition kann das ein paar Bilder dauern).
  3. Zaehlt Zahlen mit data-zaehler hoch, wenn sie ins Bild kommen. Die Zahl
     steht vorher schon fertig im HTML - fuer Vorleser, Suchmaschinen und
     Browser ohne Skript; gezaehlt wird nur die Anzeige.

  Bei prefers-reduced-motion bleibt das Einblenden (globals.css macht daraus
  ein blosses Ueberblenden), das Zaehlen entfaellt.

  4. Reicht Kampagnen-Parameter (utm_*, Klick-IDs der Werbeplattformen) und
     den Host der verweisenden Seite an jeden Knopf in die App weiter
     (AUFTRAG-MARKETING-AGENTUR.md, Abschnitt 7). Kein Cookie, kein Dritter:
     gemerkt fuer den Tab in sessionStorage, damit es auch nach einem Klick
     auf /preise noch da ist. Die App liest es in proxy.ts. Die Liste ist
     dieselbe wie in web/lib/marketing/herkunft.ts (Test haelt sie gleich).
     Nach „Nicht merken" (5.) weder gemerkt noch weitergegeben.
  5. Zeigt den Hinweis (components/Hinweis.tsx), bis der Browser eine
     Antwort kennt. Die Antwort ist das einzige Dauerhafte der Website:
     localStorage sx_hinweis, "ok" oder "nein".
  6. Startet den Film (Film.tsx) per Knopf oder Klick aufs Titelbild, haelt
     das andere Format an und uebergibt beim Drehen.
*/
(function () {
  var d = document;
  var wahl = null;
  var weiter = [];
  try {
    wahl = localStorage.getItem("sx_hinweis");
  } catch {}
  try {
    var NAMEN = ["utm_source", "utm_medium", "utm_campaign", "utm_content", "utm_term", "gclid", "gbraid", "wbraid", "fbclid", "ttclid"];
    var app = d.documentElement.getAttribute("data-app") || "";
    var q = new URLSearchParams(location.search);
    var teile = [];
    NAMEN.forEach(function (n) {
      var w = q.get(n);
      if (w) teile.push(n + "=" + encodeURIComponent(w.slice(0, 200)));
    });
    var von = "";
    try {
      von = d.referrer ? new URL(d.referrer).hostname : "";
    } catch {}
    if (von && !/(^|\.)sniixx\.com$/.test(von)) teile.push("h_ref=" + encodeURIComponent(von));
    var merk = "";
    if (wahl !== "nein") {
      if (teile.length) {
        teile.push("h_seite=" + encodeURIComponent(location.pathname));
        merk = teile.join("&");
        sessionStorage.setItem("sx_herkunft", merk);
      } else merk = sessionStorage.getItem("sx_herkunft") || "";
    }
    if (merk && app) {
      d.querySelectorAll("a[href]").forEach(function (a) {
        // Nur Knoepfe in die App — nie ein Link innerhalb der Website, auch
        // dann nicht, wenn die App-Adresse (Bau ohne NEXT_PUBLIC_APP_URL)
        // auf dieselbe Domain zeigt.
        if (a.href.indexOf(app + "/") !== 0 || a.host === location.host) return;
        weiter.push([a, a.href]);
        a.href += (a.href.indexOf("?") < 0 ? "?" : "&") + merk;
      });
    }
  } catch {}
  try {
    var h = d.getElementById("hinweis");
    if (h && !wahl) {
      h.hidden = false;
      h.addEventListener("click", function (e) {
        var b = e.target.closest && e.target.closest("[data-hinweis]");
        if (!b) return;
        var w = b.getAttribute("data-hinweis");
        h.hidden = true;
        if (w === "nein") {
          weiter.forEach(function (p) {
            p[0].href = p[1];
          });
        }
        try {
          localStorage.setItem("sx_hinweis", w);
          if (w === "nein") sessionStorage.removeItem("sx_herkunft");
        } catch {}
      });
    }
  } catch {}
  d.querySelectorAll(".film").forEach(function (f) {
    var k = f.querySelector("button");
    var vs = f.querySelectorAll("video");
    function sicht() {
      return vs[0].offsetWidth ? vs[0] : vs[1];
    }
    function los() {
      var v = sicht();
      v.controls = true;
      var p = v.play();
      if (p) p.catch(function () {});
    }
    vs.forEach(function (v) {
      v.controls = false;
      v.onclick = function () {
        if (!v.controls) los();
      };
      v.onplay = function () {
        vs.forEach(function (o) {
          if (o !== v) o.pause();
        });
        v.controls = true;
        if (d.activeElement === k) v.focus();
        k.hidden = true;
      };
    });
    k.hidden = false;
    k.onclick = los;
    window.matchMedia("(min-width: 768px)").addEventListener("change", function () {
      var n = sicht();
      var a = n === vs[0] ? vs[1] : vs[0];
      if (!a.controls) return;
      var lief = !a.paused;
      a.pause();
      n.currentTime = a.currentTime;
      n.controls = true;
      if (lief) los();
    });
  });
  if (!("IntersectionObserver" in window)) return;
  var ruhig = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  var hoehe = window.innerHeight || d.documentElement.clientHeight;

  // Einmalige Messung beim Start, nicht beim Scrollen: was jetzt im Bild
  // steht, bekommt sein .da, bevor irgendetwas versteckt wird.
  var alle = d.querySelectorAll(".hebe");
  var offen = [];
  for (var i = 0; i < alle.length; i++) {
    var r = alle[i].getBoundingClientRect();
    if (r.top < hoehe * 0.92 && r.bottom > 0) alle[i].classList.add("da");
    else offen.push(alle[i]);
  }
  d.documentElement.classList.add("bewegt");

  var heben = new IntersectionObserver(
    function (eintraege) {
      eintraege.forEach(function (e) {
        if (!e.isIntersecting) return;
        e.target.classList.add("da");
        heben.unobserve(e.target);
      });
    },
    { rootMargin: "0px 0px -8% 0px", threshold: 0.06 },
  );
  offen.forEach(function (el) {
    heben.observe(el);
  });

  function zaehle(el) {
    var roh = el.getAttribute("data-zaehler");
    var ziel = parseFloat(roh);
    if (isNaN(ziel) || ruhig) return;
    var dezimalen = (roh.split(".")[1] || "").length;
    var dauer = 1100;
    var start = null;
    function schritt(t) {
      if (start === null) start = t;
      var p = Math.min(1, (t - start) / dauer);
      var e = 1 - Math.pow(1 - p, 3);
      el.textContent = (ziel * e).toFixed(dezimalen);
      if (p < 1) requestAnimationFrame(schritt);
      else el.textContent = roh;
    }
    el.textContent = (0).toFixed(dezimalen);
    requestAnimationFrame(schritt);
  }
  var zaehlen = new IntersectionObserver(
    function (eintraege) {
      eintraege.forEach(function (e) {
        if (!e.isIntersecting) return;
        zaehle(e.target);
        zaehlen.unobserve(e.target);
      });
    },
    { threshold: 0.5 },
  );
  d.querySelectorAll("[data-zaehler]").forEach(function (el) {
    zaehlen.observe(el);
  });
})();
