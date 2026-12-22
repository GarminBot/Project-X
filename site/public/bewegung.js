/*
  Das eine Skript der Website, unter 7 KB (tests/design). Was jeder Punkt tut
  und warum: README.md, „Was /bewegung.js tut".
  1 html.bewegt · 2 .hebe · 3 data-zaehler · 4 Herkunft · 5 Hinweis · 6 Film
  7 Aktionscode · 8 Besuche zaehlen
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
    // /login traegt ihn ins Feld (web/lib/aktionscodes.ts)
    var c = (q.get("einladung") || "").replace(/[^A-Za-z0-9]/g, "").slice(0, 40);
    if (c) teile.push("einladung=" + c);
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
        // Nur Knoepfe in die App, nie Links der Website (auch gleiche Domain).
        if (a.href.indexOf(app + "/") !== 0 || a.host === location.host) return;
        weiter.push([a, a.href]);
        a.href += (a.href.indexOf("?") < 0 ? "?" : "&") + merk;
      });
    }
  } catch {}
  // Vor dem Zaehlen faellt alles ausser Pfad und utm_ weg: Klick-Kennungen
  // und Codes gehen nicht an Vercel (tests/messung).
  try {
    if (wahl !== "nein") {
      var utm = teile.filter(function (t) { return !t.indexOf("utm_"); }).join("&");
      window.vaq = [["beforeSend", function (e) {
        e.url = location.origin + location.pathname + (utm && "?" + utm);
        return e;
      }]];
      var z = d.createElement("script");
      z.src = "/_vercel/insights/script.js";
      d.head.appendChild(z);
    }
  } catch {}
  try {
    var k = c || (q.get("aktion") || "").replace(/[^A-Za-z0-9]/g, "").slice(0, 40);
    var a = d.querySelector('[data-aktion="' + k.toUpperCase() + '"]');
    if (a && Date.now() < +a.getAttribute("data-bis")) {
      a.hidden = false;
      var p = a.getAttribute("data-probe");
      d.querySelectorAll(".knopf span,[data-angebot],[data-angebot] span").forEach(function (s) {
        var t = s.textContent;
        if (!s.children.length && t.indexOf(p + " Tage") == 0) s.textContent = a.getAttribute("data-tage") + t.slice(p.length);
      });
      if (wahl !== "nein")
        d.querySelectorAll("a[href]").forEach(function (l) {
          if (app && l.href.indexOf(app + "/") === 0 && l.host !== location.host) {
            if (c || /einladung=/.test(merk)) return;
            if (!weiter.some(function (w) { return w[0] === l; })) weiter.push([l, l.href]);
            l.href += (l.href.indexOf("?") < 0 ? "?" : "&") + "einladung=" + k.toUpperCase();
            return;
          }
          if (l.host !== location.host || (l.hash && l.pathname === location.pathname)) return;
          var u = new URL(l.href);
          u.searchParams.set("aktion", k.toUpperCase());
          weiter.push([l, l.href]);
          l.href = u.href;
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
    var vs = f.querySelectorAll("video");
    function los(v) {
      var p = v.play();
      if (p) p.catch(function () {});
    }
    vs.forEach(function (v) {
      v.onclick = function () {
        if (!v.played.length) los(v);
      };
      v.onplay = function () {
        vs.forEach(function (o) {
          if (o !== v) o.pause();
        });
      };
    });
    window.matchMedia("(min-width: 768px)").addEventListener("change", function () {
      var n = vs[0].offsetWidth ? vs[0] : vs[1];
      var a = n === vs[0] ? vs[1] : vs[0];
      var lief = !a.paused;
      a.pause();
      n.currentTime = a.currentTime;
      if (lief) los(n);
    });
  });
  if (!("IntersectionObserver" in window)) return;
  var ruhig = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  var hoehe = window.innerHeight || d.documentElement.clientHeight;

  // Einmal beim Start: was im Bild steht, bekommt .da vor dem Verstecken.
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
