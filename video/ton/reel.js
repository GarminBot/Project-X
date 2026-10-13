/*
 * Das Arrangement des Reels (REEL.md): 128.57 BPM, ein Schlag 14 Bilder.
 * Laeuft im Browser nach ton/synth.js; baue(cues, sekunden, { bpm,
 * arrangement: "reelArrangement" }) reicht Instrumente und Busse herein.
 * Die Ereignisse kommen aus src/reel/cues.ts, die Szenen stehen hier in
 * Schlaegen wie in src/reel/takt.ts.
 *
 * Druckvoller als die lange Fassung: geschichtete Bassdrum mit Sub, eine
 * echte Snare (Fell + Teppich + Klatschen) auf 2 und 4, Sechzehntel-Hats,
 * rollender Bass. Vor dem Drop und vor dem Finale je ein Aufbau mit Pause.
 */
(function () {
  window.reelArrangement = function (w, cues, sekunden, opt) {
    const { ctx, SCHLAG, T, mtof, rnd, hk, an, send, saett, rauschQuelle, AKK, musik, musikFilter, drums, sfx } = w;
    const S = (schlag) => schlag * SCHLAG; // Schlag -> Sekunden
    // Szenen in Schlaegen: aus src/reel/takt.ts SZENEN (ueber ton/baue-ton.mjs), keine Kopie hier
    const SZ = Object.fromEntries(Object.entries(opt.szenen).map(([n, [a]]) => [n, a]));
    SZ.ende = opt.schlaege;
    const NACHT_LANG = opt.szenen.nacht[1];

    // ── Zusaetzliche Instrumente ─────────────────────────
    /** Bassdrum mit Sub-Schicht: der Kick der langen Fassung plus ein tiefer Sinus. */
    function kickDruck(t, vel = 1) {
      w.kick(t, vel);
      const o = ctx.createOscillator(); o.frequency.setValueAtTime(62, t); o.frequency.exponentialRampToValueAtTime(42, t + 0.22);
      const g = ctx.createGain(); hk(g, t, 0.003, 0.5 * vel, 0.26); an(o, g, saett(1.6), drums); o.start(t); o.stop(t + 0.35);
    }
    /** Snare: Fell (Ton), Teppich (Rauschen), dazu das Klatschen der langen Fassung. */
    function snare(t, vel = 1) {
      const o = ctx.createOscillator(); o.type = "triangle"; o.frequency.setValueAtTime(240, t); o.frequency.exponentialRampToValueAtTime(170, t + 0.07);
      const go = ctx.createGain(); hk(go, t, 0.001, 0.42 * vel, 0.11); an(o, go, saett(1.5), drums); o.start(t); o.stop(t + 0.2);
      const n = rauschQuelle(t, 0.24); const hp = ctx.createBiquadFilter(); hp.type = "highpass"; hp.frequency.value = 1100;
      const bp = ctx.createBiquadFilter(); bp.type = "peaking"; bp.frequency.value = 4200; bp.gain.value = 5;
      const gn = ctx.createGain(); hk(gn, t, 0.001, 0.5 * vel, 0.17); an(n, hp, bp, gn, drums); send(gn, 0.32);
      w.klatsch(t + 0.004, 0.55 * vel);
    }
    /** Ein heller Lead-Ton fuer das Motiv nach dem Drop. */
    function lead(t, note, dauer, vel = 1) {
      const lp = ctx.createBiquadFilter(); lp.type = "lowpass"; lp.Q.value = 2; lp.frequency.setValueAtTime(6200, t); lp.frequency.exponentialRampToValueAtTime(1800, t + dauer);
      const g = ctx.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(0.085 * vel, t + 0.006); g.gain.exponentialRampToValueAtTime(0.03 * vel, t + dauer); g.gain.linearRampToValueAtTime(0.0001, t + dauer + 0.05);
      [-9, 0, 9].forEach((det) => { const o = ctx.createOscillator(); o.type = "square"; o.frequency.value = mtof(note); o.detune.value = det; o.connect(lp); o.start(t); o.stop(t + dauer + 0.1); });
      an(lp, g, musik); send(g, 0.3, 0.35);
    }

    // ── Harmonie je Takt ──────────────────────────────────
    // Intro Dm Bb C, dann Dm Bb F C ab dem Drop, vor dem Finale Bb C, Finale Dm Bb Dm.
    const TAKTE = ["Dm", "Bb", "C", "Dm", "Bb", "F", "C", "Dm", "Bb", "F", "C", "Bb", "C", "Dm", "Bb", "Dm"];
    const akk = (schlag) => AKK[TAKTE[Math.min(TAKTE.length - 1, Math.floor(schlag / 4))]];
    // Ein kurzes Motiv auf die vier Akkorde (Achtel, null = Pause)
    const MOTIV = {
      Dm: [69, null, 74, null, 77, 76, 74, null],
      Bb: [70, null, 74, null, 77, null, 74, 72],
      F: [72, null, 77, null, 81, 79, 77, null],
      C: [76, null, 79, null, 84, null, 79, 76],
    };

    /** Ein Schlag Musik im gewaehlten Stil. */
    function schlag(b, stil) {
      const t = S(b);
      const ak = akk(b);
      const imTakt = ((b % 4) + 4) % 4;
      const zwei = imTakt === 1 || imTakt === 3;
      switch (stil) {
        case "intro": {
          // Noch ohne Snare: sie kommt mit dem Leben, der volle Beat erst mit dem Drop
          kickDruck(t, imTakt === 0 ? 0.95 : 0.85);
          if (b >= 4 && zwei) w.klatsch(t, 0.45);
          for (let e = 0; e < 2; e++) w.hat(t + e * S(0.5), e ? 0.8 : 0.4, e === 1, e ? 0.3 : -0.2);
          w.bass(t + S(0.5), S(0.5) - 0.02, ak.bass, 0.75);
          break;
        }
        case "leben": {
          kickDruck(t, 0.95);
          if (zwei) snare(t, 0.75);
          for (let x = 0; x < 4; x++) w.hat(t + x * S(0.25), x % 2 ? 0.55 : 0.85, false, x % 2 ? -0.35 : 0.35);
          for (let x = 0; x < 4; x++) w.bass(t + x * S(0.25), S(0.25) - 0.01, ak.bass + (x % 2) * 12, 0.7);
          break;
        }
        case "voll":
        case "arp":
        case "leicht": {
          kickDruck(t, imTakt === 0 ? 1 : 0.94);
          if (zwei) snare(t, stil === "leicht" ? 0.8 : 1);
          for (let e = 0; e < 2; e++) w.hat(t + e * S(0.5), e ? 0.9 : 0.4, e === 1 && stil !== "leicht", e ? 0.3 : -0.2);
          if (stil !== "leicht") for (let x = 0; x < 4; x++) w.hat(t + x * S(0.25) + S(0.125), 0.22, false, 0.55);
          w.bass(t + S(0.5), S(0.5) - 0.02, ak.bass, 0.95);
          if (stil === "voll") w.bass(t, S(0.5) - 0.05, ak.bass + 12, 0.5);
          if (stil !== "leicht") {
            for (let x = 0; x < 4; x++) {
              const i = imTakt * 4 + x;
              w.pluck(t + x * S(0.25), ak.arp[i % 8] + (stil === "voll" && imTakt >= 2 ? 12 : 0), x === 0 ? 1 : 0.7, x % 2 ? 0.35 : -0.35, 0.3);
            }
          }
          if (stil === "voll") {
            const motiv = MOTIV[TAKTE[Math.floor(b / 4)]];
            for (let e = 0; e < 2; e++) { const n = motiv[imTakt * 2 + e]; if (n) lead(t + e * S(0.5), n, S(0.45)); }
          }
          break;
        }
        case "nacht": {
          // Halbe Zeit, in Schlaegen der Szene: der Alarm (Schlag 2) steht frei,
          // und Schlag 4 gehoert ganz dem Stempel "zurueckgestuft" (kein Kick, kein Bass).
          // Danach zieht es an: Kick auf 5 und 6, Snare auf 5, der Wirbel fuehrt in die Sportarten.
          const r = b - SZ.nacht;
          if (r === 0 || r === 3 || r >= 5) kickDruck(t, 0.9);
          if (r === 5) snare(t, 0.7);
          if (r !== 4) w.bass(t, S(1) - 0.04, ak.bass, 0.6);
          w.hat(t + S(0.5), 0.5, false, 0.3);
          w.pluck(t, ak.arp[(b * 3) % 8] - 12, 0.6, 0, 0.5);
          break;
        }
        case "sport": {
          // Die Schnitte selbst sind die Bassdrum (Cue "schnitt"); darunter Bass und Hats
          for (let x = 0; x < 4; x++) w.hat(t + x * S(0.25), x % 2 ? 0.5 : 0.8, false, x % 2 ? 0.4 : -0.4);
          for (let e = 0; e < 2; e++) w.bass(t + e * S(0.5), S(0.5) - 0.02, ak.bass + (e % 2 ? 12 : 0), 1);
          if (zwei) snare(t, 0.85);
          break;
        }
        default: break;
      }
      // Die Flaeche einmal je Takt
      if (imTakt === 0 && stil !== "still") w.pad(t, S(4), ak.pad, stil === "nacht" ? 0.8 : stil === "intro" ? 0.7 : 1, stil === "nacht" ? 700 : 2600);
    }

    // ── Der Ablauf ───────────────────────────────────────
    const stilFuer = (b) => {
      if (b < SZ.leben) return "intro";
      if (b < SZ.leben + 4) return "leben"; // ab Schlag 4 der Szene faellt alles
      if (b < SZ.drop) return "still";
      if (b < SZ.verbinden) return "voll";
      if (b < SZ.chat) return "arp";
      if (b < SZ.nacht) return "leicht";
      if (b < SZ.sport) return "nacht";
      if (b < SZ.sport + 4.5) return "sport";
      if (b < SZ.finale - 1) return "voll";
      if (b < SZ.finale) return "still"; // ein Schlag Luft vor dem Finale
      if (b < SZ.finale + 8) return "voll";
      return "still";
    };
    for (let b = 0; b < SZ.ende; b++) schlag(b, stilFuer(b));
    // Die Flaeche unter dem Bruch (Takt 2 ist C, er traegt in den Drop)
    w.pad(S(SZ.leben + 4), S(2), AKK.C.pad, 0.8, 1400, 6000);

    // Filter: das Intro oeffnet sich bis zum Drop, die Nacht wird dunkel
    musikFilter.frequency.setValueAtTime(900, 0);
    musikFilter.frequency.exponentialRampToValueAtTime(3200, S(SZ.leben));
    musikFilter.frequency.exponentialRampToValueAtTime(9000, S(SZ.drop) - 0.05);
    musikFilter.frequency.setValueAtTime(20000, S(SZ.drop));
    musikFilter.frequency.setValueAtTime(20000, S(SZ.nacht) - 0.05);
    musikFilter.frequency.exponentialRampToValueAtTime(1300, S(SZ.nacht) + 0.25);
    // Der Filter oeffnet sich erst nach dem Stempel (Schlag 4 der Nacht)
    musikFilter.frequency.setValueAtTime(1300, S(SZ.nacht + Math.min(4.5, NACHT_LANG - 2)));
    musikFilter.frequency.exponentialRampToValueAtTime(20000, S(SZ.sport));

    // Pegel der Musik: im Chat eine Spur zurueck, damit Senden, Tippen und Stempel tragen
    musik.gain.setValueAtTime(0.62, 0);
    musik.gain.setValueAtTime(0.62, S(SZ.chat));
    musik.gain.linearRampToValueAtTime(0.5, S(SZ.chat) + 0.3);
    musik.gain.setValueAtTime(0.5, S(SZ.nacht) - 0.3);
    musik.gain.linearRampToValueAtTime(0.62, S(SZ.nacht));

    // Aufbau vor dem Drop: Riser, Rueckwaerts-Becken, Pause (die Cues "fallen" und "flatline" liegen darin)
    w.riser(S(SZ.leben + 2), S(SZ.drop) - 0.03, 1.1);
    w.rueckwaerts(S(SZ.leben + 4.5), S(SZ.drop) - 0.02, 1.1);
    // Fuellungen
    w.wirbel(S(SZ.chat - 1), S(SZ.chat));
    w.becken(S(SZ.verbinden), 0.7);
    w.becken(S(SZ.chat), 0.6);
    w.wirbel(S(SZ.nacht - 1.5), S(SZ.nacht));
    w.wirbel(S(SZ.sport - 1), S(SZ.sport));
    w.becken(S(SZ.sport), 0.8);
    // Aufbau vor dem Finale
    w.riser(S(SZ.sport + 5), S(SZ.finale) - 0.03, 1.1);
    w.wirbel(S(SZ.sport + 6), S(SZ.finale - 1));
    w.rueckwaerts(S(SZ.finale - 1.5), S(SZ.finale) - 0.02, 1);
    // Schluss: ein langer Akkord, der verhallt, die Herzschlaege (Cues) darueber
    // (leiser als der Beat davor, damit die zwei Herzschlaege darueber hoerbar bleiben)
    w.pad(S(SZ.finale + 8), S(4), [50, 57, 62, 64, 69], 0.7, 2200, 700);
    w.stab(S(SZ.finale + 8), [50, 57, 64], 0.4);
    w.glocke(S(SZ.finale + 8), mtof(86), 0.5, musik, 0.8);

    // ── Die Ereignisse aus dem Bild ───────────────────────
    for (const c of cues) {
      const t = T(c.bild);
      if (t >= sekunden) continue;
      switch (c.art) {
        case "herz": w.herz(t, c.wert ?? 1); break;
        case "ein": w.whoosh(t - 0.18, 0.26, 0.7, 1); w.klick(t, 0.6, 2500); break;
        // Der Stempel der Nacht (6) steht im dunklen Mix allein und darf lauter sein
        case "stempel": w.stempel(t, c.wert ?? 0, c.wert === 5 ? 1.1 : c.wert === 6 ? 1.3 : 1.0); break;
        case "fallen": w.whoosh(t, 0.9, 1, -1); for (let i = 0; i < 7; i++) w.klick(t + 0.15 + rnd() * 0.5, 0.35, 1500); break;
        case "flatline": {
          const o = ctx.createOscillator(); o.frequency.value = 988; const g = ctx.createGain();
          g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(0.06, t + 0.01); g.gain.setValueAtTime(0.06, t + 0.32); g.gain.linearRampToValueAtTime(0.0001, t + 0.36);
          an(o, g, sfx); o.start(t); o.stop(t + 0.4); break;
        }
        case "drop": w.einschlag(t, 1.1); w.stab(t, AKK.Dm.pad, 1.1); break;
        case "einschlag": w.einschlag(t, 1.3); w.stab(t, AKK.Dm.pad, 1.1); break;
        case "glanz": w.schimmer(t, 0.9); break;
        case "whoosh": w.whoosh(t - 0.12, 0.45, 0.75); break;
        case "chip": w.pluck(t, [62, 65, 67, 69, 72, 74, 77, 79, 81][c.wert % 9], 0.85, ((c.wert % 3) - 1) * 0.5, 0.2); w.klick(t, 0.25); break;
        case "senden": w.senden(t); break;
        case "tippen": w.tippen(t); break;
        case "empfangen": w.empfangen(t); break;
        case "gleiten": w.whoosh(t, 0.35, 0.5, -1); break;
        case "heben": w.whoosh(t, 0.45, 0.6, 1); break;
        case "klick": w.klick(t, 0.8, 2500); break;
        case "schrumpfen": w.runter(t); break;
        case "pop": w.pop(t, c.wert ?? 0, 0.95); break;
        case "alarm": w.alarm(t); break;
        case "runter": w.runter(t); break;
        case "schnitt": w.schnitt(t, c.wert ?? 0); break;
        case "raster": w.schimmer(t, 1); w.becken(t, 0.6); break;
        case "knopf": [74, 78, 81, 86].forEach((m, i) => w.glocke(t + i * 0.05, mtof(m), 0.5, sfx, 0.5)); break;
        case "bio": w.pop(t, 4, 0.9); w.glocke(t, mtof(93), 0.4, sfx, 0.5); break;
        default: break;
      }
    }
  };
})();
