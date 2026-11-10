/*
 * Der Ton des Reels «Selbstversuch» (SELBSTVERSUCH.md): ruhig, nicht pochend.
 *
 * Fynn, 10.11.2026: «mach es nicht so krass pochend wie die anderen». Deshalb
 * keine Bassdrum, kein Klatschen, kein Pumpen: eine weiche Flaeche, ein
 * Sinus-Bass ohne Anschlag, ein gedaempftes E-Piano in Vierteln und Achteln,
 * dazu Luft. Den Puls gibt nur ein sehr leiser Tupfer auf den Zwischenschlaegen.
 * 90 BPM wie das Bild (ein Schlag 20 Bilder), a-Moll: a F C G, der Wechsel der
 * Akkorde liegt auf den Schnitten.
 *
 * Ohne Wertung (GLEICHE-FRAGE.md): Chatbot und Sniixx laufen ueber dieselbe
 * Musik, gleich laut. Der Unterschied ist nur die Klangfarbe (beim Chatbot ist
 * die Musik etwas weicher gefiltert) und die Signatur der Serie, zwei Glocken
 * (E6 und H6), wenn Sniixx kommt und am Ende. Kein Klang fuer «gescheitert».
 *
 * Aufruf ueber baue(cues, sekunden, { bpm, arrangement: "selbstversuchRuhig", zeiten }).
 * Eigene Klaenge aus ton/synth.js, also auf Instagram und TikTok frei.
 */
(function () {
  window.selbstversuchRuhig = function (w, cues, sekunden, opt) {
    const { ctx, SCHLAG, T, mtof, hk, an, send, panner, rauschQuelle, musik, musikFilter, sfx, master } = w;
    const Z = opt.zeiten;
    const S = (b) => b * SCHLAG;
    const ENDE = sekunden;
    const ohne = !!opt.ohneMusik;

    // ── Instrumente ───────────────────────────────────────
    /** Sinus-Bass ohne Anschlag: kommt in 90 ms, geht in 300 ms. */
    function grund(t, dauer, note, vel = 1) {
      const o = ctx.createOscillator(); o.type = "sine"; o.frequency.value = mtof(note);
      const o2 = ctx.createOscillator(); o2.type = "sine"; o2.frequency.value = mtof(note + 12);
      const g2 = ctx.createGain(); g2.gain.value = 0.5;
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(0.17 * vel, t + 0.09);
      g.gain.setValueAtTime(0.17 * vel, Math.max(t + 0.1, t + dauer - 0.32)); g.gain.linearRampToValueAtTime(0.0001, t + dauer);
      o.connect(g); an(o2, g2, g); g.connect(musik);
      o.start(t); o.stop(t + dauer + 0.05); o2.start(t); o2.stop(t + dauer + 0.05);
    }
    /** Gedaempftes E-Piano: Sinus, eine leise Oktave, ein kurzer Hammer. */
    function taste(t, note, vel = 1, pan = 0, laenge = 1.5) {
      if (t < 0 || t >= ENDE) return;
      const f = mtof(note);
      const g = ctx.createGain(); hk(g, t, 0.007, 0.26 * vel, laenge);
      const o1 = ctx.createOscillator(); o1.type = "sine"; o1.frequency.value = f;
      const o2 = ctx.createOscillator(); o2.type = "triangle"; o2.frequency.value = f * 2;
      const g2 = ctx.createGain(); hk(g2, t, 0.004, 0.07 * vel, 0.3);
      const o3 = ctx.createOscillator(); o3.type = "sine"; o3.frequency.value = f * 3.01;
      const g3 = ctx.createGain(); hk(g3, t, 0.002, 0.03 * vel, 0.09);
      const lp = ctx.createBiquadFilter(); lp.type = "lowpass"; lp.frequency.value = 3400;
      o1.connect(lp); an(o2, g2, lp); an(o3, g3, lp); an(lp, g, panner(pan), musik); send(g, 0.4, 0.2);
      for (const o of [o1, o2, o3]) { o.start(t); o.stop(t + laenge + 0.3); }
    }
    /** Luft: breites, leises Rauschen, das langsam kommt und geht. */
    function luft(t, dauer, vol = 1, mitte = 2400) {
      const n = rauschQuelle(t, dauer); const bp = ctx.createBiquadFilter(); bp.type = "bandpass"; bp.frequency.value = mitte; bp.Q.value = 0.45;
      const g = ctx.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(0.03 * vol, t + dauer * 0.45); g.gain.linearRampToValueAtTime(0.0001, t + dauer);
      an(n, bp, g, musik); send(g, 0.3);
    }
    /** Der Puls: ein sehr leiser, kurzer Tupfer aus Rauschen (wie ein Besen), nie ein Schlag. */
    function tupf(t, vel = 1, pan = 0) {
      if (t < 0 || t >= ENDE) return;
      const n = rauschQuelle(t, 0.07); const bp = ctx.createBiquadFilter(); bp.type = "bandpass"; bp.frequency.value = 5200; bp.Q.value = 0.8;
      const g = ctx.createGain(); hk(g, t, 0.006, 0.075 * vel, 0.06); an(n, bp, g, panner(pan), musik);
    }
    /** Ein weiches Tief auf einem Kapitel: schwillt an und sinkt, kein Anschlag. */
    function tief(t, vel = 1) {
      const o = ctx.createOscillator(); o.type = "sine"; o.frequency.setValueAtTime(62, t); o.frequency.exponentialRampToValueAtTime(41, t + 0.9);
      const g = ctx.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(0.24 * vel, t + 0.09); g.gain.exponentialRampToValueAtTime(0.0001, t + 1.3);
      an(o, g, sfx); o.start(t); o.stop(t + 1.4);
    }
    /** Ein heller, leiser Ton fuer eine markierte Stelle oder eine Zeile. */
    function pling(t, note, vel = 1, pan = 0) {
      if (t < 0 || t >= ENDE) return;
      const o = ctx.createOscillator(); o.type = "sine"; o.frequency.value = mtof(note);
      const g = ctx.createGain(); hk(g, t, 0.004, 0.1 * vel, 0.5); an(o, g, panner(pan), sfx); send(g, 0.5, 0.15);
      o.start(t); o.stop(t + 0.7);
    }
    /** Die Signatur der Serie: E6 und H6, dazu ein leiser heller Akkord. */
    function signatur(t, vel = 1) {
      w.glocke(t, mtof(88), 0.62 * vel, musik, 0.55);
      w.glocke(t + 0.13, mtof(95), 0.54 * vel, musik, 0.65);
    }

    // ── Harmonie: a F C G, Wechsel auf den Schnitten (Schlaege) ──
    const AKK = {
      a: { bass: 33, pad: [57, 60, 64, 71], ton: [76, 72, 69, 79] },
      F: { bass: 29, pad: [53, 57, 60, 64], ton: [77, 72, 69, 76] },
      C: { bass: 36, pad: [52, 55, 60, 62], ton: [76, 72, 67, 74] },
      G: { bass: 31, pad: [55, 59, 62, 64], ton: [74, 71, 67, 79] },
    };
    const b = (bild) => bild / 20; // Bild -> Schlag
    // [Schlag, Akkord]: jeder Abschnitt beginnt auf seinem Schnitt
    const FOLGE = [
      [0, "a"], [b(Z.tag1), "F"], [b(Z.b1), "C"], [b(Z.c1), "G"],
      [b(Z.tag2), "a"], [b(Z.b2), "F"], [b(Z.wechsel2), "C"], [b(Z.wechsel2) + 4, "G"],
      [b(Z.d2), "a"], [b(Z.uhr2), "F"], [b(Z.tag3), "C"], [b(Z.b3), "G"],
      [b(Z.c3), "a"], [b(Z.fazit), "F"], [b(Z.fazit) + 3, "G"], [b(Z.pointe), "a"], [b(Z.ende), "C"],
    ];
    const SCHLAEGE = sekunden / SCHLAG;
    /** Welche Farbe die Musik in diesem Abschnitt hat: wie voll, wie hell. */
    function art(schlag) {
      const bild = schlag * 20;
      if (bild < Z.tag1) return { piano: 0.8, puls: 0, hoch: 0, pad: 0.42 };
      if (bild >= Z.fazit && bild < Z.pointe) return { piano: 0.6, puls: 0, hoch: 0, pad: 0.36 };
      if (bild >= Z.pointe && bild < Z.ende) return { piano: 0, puls: 0, hoch: 0, pad: 0.3 };
      if (bild >= Z.ende) return { piano: 0.85, puls: 0, hoch: 1, pad: 0.42 };
      const sniixx = bild >= Z.wechsel2 && bild < Z.tag3;
      return { piano: 0.9, puls: 1, hoch: sniixx ? 1 : 0, pad: 0.4 };
    }

    if (!ohne) {
      FOLGE.forEach(([von, name], i) => {
        const bis = FOLGE[i + 1]?.[0] ?? SCHLAEGE;
        const a = AKK[name];
        const t0 = S(von), dauer = S(bis - von);
        const A = art(von + 0.01);
        w.pad(t0, dauer, a.pad, A.pad, 1500, 2100);
        grund(t0, Math.min(dauer, S(3.6)), a.bass, 0.9);
        // E-Piano: auf den Schlaegen 1 und 3 ein Akkordton, dazwischen einzelne Achtel
        for (let s = 0; s < bis - von - 0.01; s += 0.5) {
          const schlag = von + s;
          const X = art(schlag + 0.01);
          const t = S(schlag);
          const ganz = Math.abs(s - Math.round(s)) < 0.01;
          const nr = Math.round(s * 2);
          if (X.piano > 0) {
            if (ganz && nr % 4 === 0) taste(t, a.ton[0] - 12, 0.9 * X.piano, -0.25);
            if (ganz && nr % 4 === 2) taste(t, a.ton[1], 0.7 * X.piano, 0.25);
            if (!ganz && nr % 4 === 3) taste(t, a.ton[2], 0.5 * X.piano, 0.1, 1.1);
            if (X.hoch && ganz && nr % 8 === 6) taste(t, a.ton[3], 0.55, -0.1, 1.8);
            if (X.hoch && !ganz && nr % 8 === 1) taste(t, a.ton[0], 0.4, 0.3, 1.2);
          }
          if (X.puls > 0 && !ganz) tupf(t, 0.8, nr % 4 === 1 ? -0.3 : 0.3);
          if (X.puls > 0 && ganz && nr % 4 === 2) tupf(t, 0.45, 0);
        }
      });
      // Luft unter den langen Abschnitten
      luft(0, S(b(Z.tag1)) + 0.6, 1.2);
      luft(S(b(Z.wechsel2)) - 0.4, 3.2, 1.3, 3200);
      luft(S(b(Z.fazit)), S(b(Z.ende) - b(Z.fazit)), 1.0, 1800);

      // Klangfarbe: beim Chatbot etwas weicher, mit Sniixx offen, in der Pointe dunkel, am Ende offen
      const fz = (bild) => bild / 30;
      musikFilter.frequency.setValueAtTime(3000, 0);
      musikFilter.frequency.setValueAtTime(3000, fz(Z.wechsel2) - 0.1);
      musikFilter.frequency.exponentialRampToValueAtTime(18000, fz(Z.wechsel2) + 0.25);
      musikFilter.frequency.setValueAtTime(18000, fz(Z.tag3) - 0.25);
      musikFilter.frequency.exponentialRampToValueAtTime(3000, fz(Z.tag3) + 0.1);
      musikFilter.frequency.setValueAtTime(3000, fz(Z.pointe) - 0.2);
      musikFilter.frequency.exponentialRampToValueAtTime(1500, fz(Z.pointe) + 0.3);
      musikFilter.frequency.setValueAtTime(1500, fz(Z.ende) - 0.3);
      musikFilter.frequency.exponentialRampToValueAtTime(18000, fz(Z.ende) + 0.1);
    }

    // ── Die Ereignisse aus dem Bild ───────────────────────
    const akkordBei = (t) => { let n = "a"; for (const [von, name] of FOLGE) if (S(von) <= t + 0.01) n = name; return AKK[n]; };
    let marke = 0;
    for (const c of cues) {
      const t = T(c.bild);
      if (t >= ENDE - 0.05) continue;
      const a = akkordBei(t);
      switch (c.art) {
        case "kapitel":
          // Der Vorhang zieht durch: Luft davor, ein weiches Tief auf dem Schnitt, ein einzelner Ton
          w.rueckwaerts(Math.max(0, t - 0.4), t, 0.22);
          w.whoosh(Math.max(0, t - 0.3), 0.62, 0.36, 1);
          tief(t, 0.9);
          if (!ohne) taste(t + 0.02, a.ton[0], 0.9, 0, 2.2);
          break;
        case "fenster": w.whoosh(Math.max(0, t - 0.06), 0.3, 0.2, c.wert % 2 ? 1 : -1); break;
        case "raffer": {
          // Der Plan laeuft durch: Luft, die mitzieht, und leises Ticken, das schneller und wieder langsamer wird
          const d = (c.wert ?? 70) / 30;
          luft(t, d + 0.2, 2.2, 4200);
          for (let i = 0; i < 26; i++) {
            const p = i / 25;
            const lage = p < 0.5 ? 2 * p * p : 1 - Math.pow(-2 * p + 2, 2) / 2;
            w.klick(t + 0.1 + lage * (d - 0.2), 0.1 + 0.08 * Math.sin(Math.PI * p), 4200);
          }
          break;
        }
        case "marke": pling(t + 0.1, a.ton[marke++ % 4] + 12, 0.75, marke % 2 ? -0.3 : 0.3); w.klick(t + 0.1, 0.12, 6000); break;
        case "gut": pling(t, a.ton[1] + 12, 0.9, -0.2); pling(t + 0.09, a.ton[0] + 12, 0.9, 0.2); break;
        case "wert": pling(t + 0.12, [84, 88, 91, 93, 96][c.wert % 5], 1.0, (c.wert % 3 - 1) * 0.4); w.klick(t + 0.12, 0.16, 5000); break;
        case "sniixx": w.whoosh(Math.max(0, t - 0.1), 0.7, 0.34, 1); if (!ohne) signatur(t + 0.24, 1); break;
        case "wisch": w.whoosh(Math.max(0, t - 0.08), 0.4, 0.3, 1); break;
        case "uhr": w.whoosh(t, 0.55, 0.32, 1); tief(t + 0.05, 0.6); w.piep(t + 0.62, 2); break;
        case "fehl": w.klick(t, 0.3, 2600); break;
        case "fazit": w.whoosh(Math.max(0, t - 0.2), 0.6, 0.3, -1); tief(t, 0.5); break;
        case "karte": w.whoosh(Math.max(0, t - 0.08), 0.36, 0.22, 1); break;
        case "zeile": w.klick(t + 0.06, 0.2, 4600); pling(t + 0.06, a.ton[c.wert % 4] + 12, 0.6, c.wert % 2 ? 0.25 : -0.25); break;
        case "pointe": w.rueckwaerts(Math.max(0, t - 0.5), t, 0.2); tief(t + 0.04, 0.75); break;
        case "pointeRot": if (!ohne) signatur(t, 0.85); else pling(t, 88, 1.2); break;
        case "ende": w.whoosh(Math.max(0, t - 0.2), 0.6, 0.3, 1); if (!ohne) { signatur(t + 0.3, 1.05); taste(t + 0.3, 60, 0.9, 0, 2.6); } break;
        default: break;
      }
    }
    // Die Musik gleich laut ueber das ganze Reel; das Ende blendet der Master aus (synth.js)
    void master;
  };
})();
