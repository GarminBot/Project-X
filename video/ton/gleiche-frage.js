/*
 * Der Ton der Reels «Gleiche Frage» (GLEICHE-FRAGE.md): 128.57 BPM wie der
 * Launch-Reel, die Instrumente und Busse aus ton/synth.js. Die Szenen stehen
 * in Schlaegen (src/gleiche-frage/folge5.ts SZENEN, ueber baue-ton.mjs), die
 * Ereignisse (Zitate, Stempel, Zeitraffer, VS) in Bildern derselben Datei.
 *
 * Bogen: Intro mit Puls bis zum «VS», dann leicht unter dem Chatbot (die
 * Pops der Zitate muessen tragen), mit Arpeggio unter Sniixx, voll im Plan,
 * dunkel und halb so schnell im Fazit, Einschlag und Schlussakkord am Ende.
 */
(function () {
  window.gleicheFrageArrangement = function (w, cues, sekunden, opt) {
    const { ctx, SCHLAG, T, mtof, rnd, hk, an, send, saett, rauschQuelle, AKK, musik, musikFilter, drums, sfx } = w;
    const S = (schlag) => schlag * SCHLAG;
    // Szenen-Anfaenge in Schlaegen (haken, chatbot, sniixx, plan, fazit, ende); opt.schlaege ist das Ende des Reels
    const SZ = Object.fromEntries(Object.entries(opt.szenen).map(([n, [a]]) => [n, a]));
    const ANFANG = SZ.chatbot; // ab hier zaehlen die Takte

    // ── Zusaetzliche Instrumente (wie im Launch-Reel) ─────
    function kickDruck(t, vel = 1) {
      w.kick(t, vel);
      const o = ctx.createOscillator(); o.frequency.setValueAtTime(62, t); o.frequency.exponentialRampToValueAtTime(42, t + 0.22);
      const g = ctx.createGain(); hk(g, t, 0.003, 0.5 * vel, 0.26); an(o, g, saett(1.6), drums); o.start(t); o.stop(t + 0.35);
    }
    function snare(t, vel = 1) {
      const o = ctx.createOscillator(); o.type = "triangle"; o.frequency.setValueAtTime(240, t); o.frequency.exponentialRampToValueAtTime(170, t + 0.07);
      const go = ctx.createGain(); hk(go, t, 0.001, 0.42 * vel, 0.11); an(o, go, saett(1.5), drums); o.start(t); o.stop(t + 0.2);
      const n = rauschQuelle(t, 0.24); const hp = ctx.createBiquadFilter(); hp.type = "highpass"; hp.frequency.value = 1100;
      const bp = ctx.createBiquadFilter(); bp.type = "peaking"; bp.frequency.value = 4200; bp.gain.value = 5;
      const gn = ctx.createGain(); hk(gn, t, 0.001, 0.5 * vel, 0.17); an(n, hp, bp, gn, drums); send(gn, 0.32);
      w.klatsch(t + 0.004, 0.55 * vel);
    }
    function lead(t, note, dauer, vel = 1) {
      const lp = ctx.createBiquadFilter(); lp.type = "lowpass"; lp.Q.value = 2; lp.frequency.setValueAtTime(6200, t); lp.frequency.exponentialRampToValueAtTime(1800, t + dauer);
      const g = ctx.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(0.085 * vel, t + 0.006); g.gain.exponentialRampToValueAtTime(0.03 * vel, t + dauer); g.gain.linearRampToValueAtTime(0.0001, t + dauer + 0.05);
      [-9, 0, 9].forEach((det) => { const o = ctx.createOscillator(); o.type = "square"; o.frequency.value = mtof(note); o.detune.value = det; o.connect(lp); o.start(t); o.stop(t + dauer + 0.1); });
      an(lp, g, musik); send(g, 0.3, 0.35);
    }
    /** Vorspulen: ein Band, das schneller wird (Zeitraffer), mit Ticks auf Sechzehnteln. */
    function vorspulen(t0, t1) {
      const d = t1 - t0;
      const o = ctx.createOscillator(); o.type = "sawtooth"; o.frequency.setValueAtTime(180, t0); o.frequency.exponentialRampToValueAtTime(1400, t1);
      const bp = ctx.createBiquadFilter(); bp.type = "bandpass"; bp.Q.value = 3; bp.frequency.setValueAtTime(600, t0); bp.frequency.exponentialRampToValueAtTime(3600, t1);
      const g = ctx.createGain(); g.gain.setValueAtTime(0.0001, t0); g.gain.linearRampToValueAtTime(0.05, t0 + 0.08); g.gain.setValueAtTime(0.05, t1 - 0.06); g.gain.linearRampToValueAtTime(0.0001, t1);
      an(o, bp, g, sfx); o.start(t0); o.stop(t1 + 0.05);
      for (let t = t0; t < t1 - 0.02; t += S(0.25)) w.klick(t, 0.22, 5200);
      w.klick(t1, 0.7, 2600);
      if (d > 1) w.whoosh(t1 - 0.3, 0.32, 0.4, -1);
    }

    // ── Harmonie je Takt (ab dem Chatbot) ─────────────────
    // Intro Dm, dann Dm Bb F C | Dm Bb F C | Dm Bb (Plan) | Dm C (Fazit) | Dm (Ende)
    const TAKTE = ["Dm", "Bb", "F", "C", "Dm", "Bb", "F", "C", "Dm", "Bb", "Dm", "C", "Dm", "Dm"];
    const akk = (b) => AKK[b < ANFANG ? "Dm" : TAKTE[Math.min(TAKTE.length - 1, Math.floor((b - ANFANG) / 4))]];
    const MOTIV = {
      Dm: [69, null, 74, null, 77, 76, 74, null],
      Bb: [70, null, 74, null, 77, null, 74, 72],
      F: [72, null, 77, null, 81, 79, 77, null],
      C: [76, null, 79, null, 84, null, 79, 76],
    };
    const imTakt = (b) => ((((b - ANFANG) % 4) + 4) % 4);

    function schlag(b, stil) {
      const t = S(b);
      const ak = akk(b);
      const it = imTakt(b);
      const zwei = it === 1 || it === 3;
      switch (stil) {
        case "intro": {
          kickDruck(t, b === 0 ? 1 : 0.85);
          if (b >= 2 && b % 2 === 0) w.klatsch(t, 0.45);
          for (let e = 0; e < 2; e++) w.hat(t + e * S(0.5), e ? 0.8 : 0.4, e === 1, e ? 0.3 : -0.2);
          w.bass(t + S(0.5), S(0.5) - 0.02, ak.bass, 0.75);
          break;
        }
        case "leicht":
        case "arp":
        case "voll": {
          kickDruck(t, it === 0 ? 1 : 0.94);
          if (zwei) snare(t, stil === "leicht" ? 0.78 : 1);
          for (let e = 0; e < 2; e++) w.hat(t + e * S(0.5), e ? 0.9 : 0.4, e === 1 && stil !== "leicht", e ? 0.3 : -0.2);
          if (stil !== "leicht") for (let x = 0; x < 4; x++) w.hat(t + x * S(0.25) + S(0.125), 0.22, false, 0.55);
          w.bass(t + S(0.5), S(0.5) - 0.02, ak.bass, 0.95);
          if (stil === "voll") w.bass(t, S(0.5) - 0.05, ak.bass + 12, 0.5);
          if (stil !== "leicht") {
            for (let x = 0; x < 4; x++) {
              const i = it * 4 + x;
              w.pluck(t + x * S(0.25), ak.arp[i % 8] + (stil === "voll" && it >= 2 ? 12 : 0), x === 0 ? 0.9 : 0.6, x % 2 ? 0.35 : -0.35, 0.3);
            }
          }
          if (stil === "voll") {
            const motiv = MOTIV[TAKTE[Math.min(TAKTE.length - 1, Math.floor((b - ANFANG) / 4))]];
            for (let e = 0; e < 2; e++) { const n = motiv[it * 2 + e]; if (n) lead(t + e * S(0.5), n, S(0.45)); }
          }
          break;
        }
        case "fazit": {
          // Halbe Zeit: Kick auf 1 und 3, Snare auf 3, tiefer Bass; die Saetze tragen
          if (it === 0 || it === 2) kickDruck(t, 0.9);
          if (it === 2) snare(t, 0.6);
          w.bass(t, S(1) - 0.04, ak.bass, 0.6);
          w.hat(t + S(0.5), 0.45, false, 0.3);
          w.pluck(t, ak.arp[(b * 3) % 8] - 12, 0.55, 0, 0.5);
          break;
        }
        default: break;
      }
      if (it === 0 && b >= ANFANG && stil !== "still") w.pad(t, S(4), ak.pad, stil === "fazit" ? 0.8 : 1, stil === "fazit" ? 800 : 2600);
    }

    const stilFuer = (b) => {
      if (b < SZ.chatbot) return "intro";
      if (b < SZ.sniixx) return "leicht";
      if (b < SZ.plan) return "arp";
      if (b < SZ.fazit) return "voll";
      if (b < SZ.ende) return "fazit";
      if (b < SZ.ende + 4) return "voll";
      return "still";
    };
    // Ohne Musik (opt.ohneMusik): nur die Klaenge der Bild-Ereignisse, und nur solche ohne
    // Tonhoehe — darunter legt Fynn in Instagram einen Song, mit dem sich nichts beissen darf.
    const MUSIK = !opt.ohneMusik;
    if (MUSIK) {
    for (let b = 0; b < opt.schlaege; b++) schlag(b, stilFuer(b));
    w.pad(0, S(SZ.chatbot), AKK.Dm.pad, 0.7, 700, 2400);

    // Filter: Intro oeffnet sich, das Fazit wird dunkel, das Ende wieder hell
    musikFilter.frequency.setValueAtTime(1100, 0);
    musikFilter.frequency.exponentialRampToValueAtTime(5200, S(SZ.chatbot) - 0.05);
    musikFilter.frequency.setValueAtTime(20000, S(SZ.chatbot));
    musikFilter.frequency.setValueAtTime(20000, S(SZ.fazit) - 0.05);
    musikFilter.frequency.exponentialRampToValueAtTime(1500, S(SZ.fazit) + 0.3);
    musikFilter.frequency.setValueAtTime(1500, S(SZ.ende) - 0.6);
    musikFilter.frequency.exponentialRampToValueAtTime(20000, S(SZ.ende));

    // Pegel: unter den Zitaten etwas zurueck, damit die Pops tragen
    musik.gain.setValueAtTime(0.6, 0);
    musik.gain.setValueAtTime(0.6, S(SZ.chatbot));
    musik.gain.linearRampToValueAtTime(0.5, S(SZ.chatbot) + 0.3);
    musik.gain.setValueAtTime(0.5, S(SZ.plan) - 0.2);
    musik.gain.linearRampToValueAtTime(0.62, S(SZ.plan));

    // Fuellungen und Aufbauten
    w.riser(S(SZ.chatbot - 2), S(SZ.chatbot) - 0.03, 0.7);
    w.becken(S(SZ.chatbot), 0.55);
    w.wirbel(S(SZ.sniixx - 1), S(SZ.sniixx));
    w.becken(S(SZ.sniixx), 0.6);
    w.riser(S(SZ.plan - 3), S(SZ.plan) - 0.03, 0.9);
    w.becken(S(SZ.plan), 0.8);
    w.wirbel(S(SZ.ende - 1.5), S(SZ.ende));
    w.rueckwaerts(S(SZ.ende - 1), S(SZ.ende) - 0.02, 0.9);
    // Schlussakkord, der verhallt
    w.pad(S(SZ.ende + 4), S(2), [50, 57, 62, 64, 69], 0.7, 2200, 700);
    w.stab(S(SZ.ende + 4), [50, 57, 64], 0.45);
    w.glocke(S(SZ.ende + 4), mtof(86), 0.5, musik, 0.8);
    }

    // ── Die Ereignisse aus dem Bild ───────────────────────
    const PLUCKS = [62, 65, 69, 72, 74, 77, 81];
    for (const c of cues) {
      const t = T(c.bild);
      if (t >= sekunden) continue;
      switch (c.art) {
        case "start": if (MUSIK) w.stab(t, AKK.Dm.pad, 0.55); break;
        case "heben": w.whoosh(t, 0.4, 0.55, 1); break;
        case "vs": w.einschlag(t, 1.1); if (MUSIK) w.stab(t, AKK.Dm.pad, 1); break;
        case "whoosh": w.whoosh(t - 0.12, 0.45, 0.8); break;
        case "zeitraffer": vorspulen(t, T(c.bild + (c.wert ?? 20))); break;
        case "empfangen": w.empfangen(t); break;
        case "pop": w.pop(t, c.wert ?? 0, 0.95); break;
        case "stempel": {
          // Die Musik kurz zurueck, sonst verschwinden die Stempel unter Bassdrum und Arpeggio
          // (gemessen 01.11.: die zwei Sniixx-Stempel nur +5 dB ueber dem Grund, die des Chatbots +12)
          if (MUSIK) {
            musik.gain.setValueAtTime(0.5, t - 0.01); musik.gain.linearRampToValueAtTime(0.28, t + 0.03);
            musik.gain.setValueAtTime(0.28, t + 0.2); musik.gain.linearRampToValueAtTime(0.5, t + 0.4);
          }
          w.stempel(t, c.wert ?? 0, 1.35);
          if (MUSIK) w.glocke(t + 0.03, mtof(88 + ((c.wert ?? 0) % 2) * 5), 0.4, sfx, 0.4);
          break;
        }
        case "zeichnen": if (MUSIK) w.zeichnen(t, 0.5); w.klick(t, 0.35, 3000); break;
        case "gleiten": w.whoosh(t, 0.35, 0.55, -1); break;
        case "chip": if (MUSIK) w.pluck(t, PLUCKS[(c.wert ?? 0) % PLUCKS.length], 0.85, (((c.wert ?? 0) % 3) - 1) * 0.5, 0.2); w.klick(t, MUSIK ? 0.25 : 0.5); break;
        case "sog": w.sog(t); break;
        case "ein": w.whoosh(t - 0.18, 0.26, 0.7, 1); w.klick(t, 0.6, 2500); break;
        case "einschlag": w.einschlag(t, 1.2); if (MUSIK) w.stab(t, AKK.Dm.pad, 1.05); break;
        case "knopf": if (MUSIK) [74, 78, 81, 86].forEach((m, i) => w.glocke(t + i * 0.05, mtof(m), 0.5, sfx, 0.5)); else w.pop(t, 2, 0.9); break;
        case "bio": w.pop(t, 4, 0.9); if (MUSIK) w.glocke(t, mtof(93), 0.4, sfx, 0.5); break;
        // Ab Folge 1: die Wendung (ein Wert aus der App gegen eine Annahme) bremst das Band ab, dann ein tiefer Schlag
        case "fakt": {
          const o = ctx.createOscillator(); o.type = "sawtooth"; o.frequency.setValueAtTime(380, t); o.frequency.exponentialRampToValueAtTime(38, t + 0.36);
          const lp = ctx.createBiquadFilter(); lp.type = "lowpass"; lp.frequency.setValueAtTime(2600, t); lp.frequency.exponentialRampToValueAtTime(180, t + 0.36);
          const g = ctx.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(0.14, t + 0.01); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.38);
          an(o, lp, g, sfx); o.start(t); o.stop(t + 0.42);
          w.einschlag(t + 0.34, 0.95);
          break;
        }
        // Ab Folge 1: der Wechsel zu Sniixx. Ohne Musik nur ein Wisch (die Signatur hat eine Tonhöhe)
        case "signatur": w.whoosh(t - 0.1, 0.42, 0.75, 1); if (!MUSIK) w.pop(t + 0.3, 3, 0.8); break;
        default: break;
      }
    }
    void rnd;
  };
})();
