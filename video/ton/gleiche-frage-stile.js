/*
 * Zwei neue, eigene Songs fuer die Reels «Gleiche Frage» (GLEICHE-FRAGE.md),
 * im Stil dessen, was im November 2026 auf TikTok und Instagram im Trend ist —
 * ohne fremde Melodie: ein Stil (Rhythmus, Klangfarbe) ist nicht geschuetzt,
 * eine Melodie schon (URG Art. 11). Beide im Tempo der Schnitte (128.57 BPM),
 * damit jeder Schnitt auf einem Schlag bleibt.
 *
 *   gleicheFrageDembow — Dembow-Groove (der am schnellsten wachsende TikTok-Sound
 *                        am 01.11.2026 ist ein Dembow), g-Moll, eigenes Hook-Riff
 *   gleicheFragePhonk  — Phonk/Montagem: Kuhglocken-Melodie, verzerrte 808, f-Moll
 *
 * Die Klaenge der Bild-Ereignisse kommen aus ton/gleiche-frage.js (ohneMusik),
 * damit beide Songs dieselben Pops, Stempel und Einschlaege tragen.
 */
(function () {
  /** Gemeinsame Bausteine fuer beide Stile. */
  function werkzeug(w) {
    const { ctx, SCHLAG, hk, an, send, saett, rauschQuelle, mtof, musik, drums, pump } = w;
    const S = (schlag) => schlag * SCHLAG;
    const X = S(0.25); // ein Sechzehntel
    function kickDruck(t, vel = 1) {
      w.kick(t, vel);
      const o = ctx.createOscillator(); o.frequency.setValueAtTime(64, t); o.frequency.exponentialRampToValueAtTime(40, t + 0.2);
      const g = ctx.createGain(); hk(g, t, 0.003, 0.45 * vel, 0.22); an(o, g, saett(1.8), drums); o.start(t); o.stop(t + 0.3);
    }
    /** Knackige Snare fuer Dembow: kurz, hell, mit Klatschen. */
    function snareKurz(t, vel = 1) {
      const o = ctx.createOscillator(); o.type = "triangle"; o.frequency.setValueAtTime(330, t); o.frequency.exponentialRampToValueAtTime(210, t + 0.05);
      const go = ctx.createGain(); hk(go, t, 0.001, 0.32 * vel, 0.07); an(o, go, saett(1.4), drums); o.start(t); o.stop(t + 0.12);
      const n = rauschQuelle(t, 0.14); const hp = ctx.createBiquadFilter(); hp.type = "highpass"; hp.frequency.value = 1800;
      const gn = ctx.createGain(); hk(gn, t, 0.001, 0.42 * vel, 0.09); an(n, hp, gn, drums); send(gn, 0.18);
      w.klatsch(t + 0.003, 0.4 * vel);
    }
    /** Schuettler: sehr kurzes, helles Rauschen. */
    function shaker(t, vel = 1, pan = 0) {
      const n = rauschQuelle(t, 0.06); const hp = ctx.createBiquadFilter(); hp.type = "highpass"; hp.frequency.value = 7000;
      const p = ctx.createStereoPanner(); p.pan.value = pan;
      const g = ctx.createGain(); hk(g, t, 0.002, 0.12 * vel, 0.035); an(n, hp, g, p, drums);
    }
    /** 808: Sinus mit Gleiten in den Ton, Saettigung, langes Ausklingen. */
    function bass808(t, dauer, note, vel = 1, gleitVon = 0, verzerrt = 1.6) {
      const o = ctx.createOscillator(); o.type = "sine";
      const ziel = mtof(note);
      o.frequency.setValueAtTime(gleitVon ? mtof(gleitVon) : ziel * 1.9, t);
      o.frequency.exponentialRampToValueAtTime(ziel, t + (gleitVon ? 0.09 : 0.03));
      const lp = ctx.createBiquadFilter(); lp.type = "lowpass"; lp.frequency.value = 900;
      const g = ctx.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(0.5 * vel, t + 0.006);
      g.gain.setValueAtTime(0.5 * vel, t + dauer * 0.55); g.gain.exponentialRampToValueAtTime(0.0001, t + dauer);
      an(o, saett(verzerrt), lp, g, pump); o.start(t); o.stop(t + dauer + 0.05);
    }
    /** Heller Lead fuer Hooks (drei verstimmte Rechtecke). */
    function lead(t, note, dauer, vel = 1, hell = 6200) {
      const lp = ctx.createBiquadFilter(); lp.type = "lowpass"; lp.Q.value = 2; lp.frequency.setValueAtTime(hell, t); lp.frequency.exponentialRampToValueAtTime(1600, t + dauer);
      const g = ctx.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(0.075 * vel, t + 0.006); g.gain.exponentialRampToValueAtTime(0.025 * vel, t + dauer); g.gain.linearRampToValueAtTime(0.0001, t + dauer + 0.04);
      [-8, 0, 8].forEach((det) => { const o = ctx.createOscillator(); o.type = "square"; o.frequency.value = mtof(note); o.detune.value = det; o.connect(lp); o.start(t); o.stop(t + dauer + 0.08); });
      an(lp, g, musik); send(g, 0.25, 0.3);
    }
    /** Kuhglocke (Phonk): zwei Rechtecke im Verhaeltnis 1:1.48 durch einen Bandpass, kurz. */
    function kuhglocke(t, note, vel = 1, dauer = 0.18) {
      const f = mtof(note);
      const bp = ctx.createBiquadFilter(); bp.type = "bandpass"; bp.frequency.value = f * 1.25; bp.Q.value = 1.2;
      const g = ctx.createGain(); hk(g, t, 0.001, 0.16 * vel, dauer);
      [1, 1.48].forEach((r) => { const o = ctx.createOscillator(); o.type = "square"; o.frequency.value = f * r; o.connect(bp); o.start(t); o.stop(t + dauer + 0.05); });
      an(bp, saett(1.3), g, musik); send(g, 0.12, 0.15);
    }
    /** Musik kurz zuruecknehmen (unter Stempeln), von `basis` auf `tief`. */
    function ducken(t, basis, tief = 0.3) {
      musik.gain.setValueAtTime(basis, t - 0.01); musik.gain.linearRampToValueAtTime(tief, t + 0.03);
      musik.gain.setValueAtTime(tief, t + 0.2); musik.gain.linearRampToValueAtTime(basis, t + 0.4);
    }
    return { S, X, kickDruck, snareKurz, shaker, bass808, lead, kuhglocke, ducken };
  }

  /** Szenen-Anfaenge in Schlaegen (aus der Folge) und die Stempel-Zeitpunkte. */
  function rahmen(w, cues, opt) {
    const SZ = Object.fromEntries(Object.entries(opt.szenen).map(([n, [a]]) => [n, a]));
    const stempel = cues.filter((c) => c.art === "stempel").map((c) => w.T(c.bild));
    return { SZ, stempel };
  }

  // ── Dembow ────────────────────────────────────────────────
  window.gleicheFrageDembow = function (w, cues, sekunden, opt) {
    // Erst die Klaenge der Bild-Ereignisse (ohne Tonhoehe), dann die Musik darunter
    window.gleicheFrageArrangement(w, cues, sekunden, { ...opt, ohneMusik: true });
    const { S, X, kickDruck, snareKurz, shaker, bass808, lead, ducken } = werkzeug(w);
    const { SZ, stempel } = rahmen(w, cues, opt);
    const { musik, musikFilter, mtof } = w;
    const A = SZ.chatbot; // ab hier zaehlen die Takte
    // g-Moll: Gm Eb Bb F (Grundtoene fuer die 808, eine Oktave tief)
    const GRUND = [43, 39, 46, 41];
    const AKKORDE = [[55, 58, 62, 65], [51, 55, 58, 62], [46, 50, 53, 58], [53, 57, 60, 65]];
    const takt = (b) => Math.max(0, Math.floor((b - A) / 4));
    // Eigenes Hook-Riff (zwei Takte in Sechzehnteln, auf den Dembow-Akzenten 3, 6, 11, 14)
    const RIFF = [
      { 0: 79, 3: 77, 6: 79, 8: 82, 11: 79, 14: 77 },
      { 0: 74, 3: 77, 6: 74, 8: 72, 11: 70, 14: 67 },
    ];
    /** Ein Takt Dembow ab Schlag b0 (vier Schlaege). `teile`: welche Spuren laufen. */
    function taktSpielen(b0, teile) {
      const t0 = S(b0);
      const k = takt(b0) % 4;
      for (let x = 0; x < 16; x++) {
        const t = t0 + x * X;
        if (teile.kick && x % 4 === 0) kickDruck(t, x === 0 ? 1 : 0.92);
        if (teile.snare && (x === 3 || x === 6 || x === 11 || x === 14)) snareKurz(t, x === 6 || x === 14 ? 1 : 0.85);
        if (teile.shaker) shaker(t, x % 2 ? 0.55 : 0.95, x % 2 ? 0.35 : -0.25);
        if (teile.bass && (x === 0 || x === 6 || x === 8 || x === 14)) bass808(t, x === 8 ? S(0.7) : S(0.45), GRUND[k] + (x === 14 ? 12 : 0), 1, x === 8 ? GRUND[k] + 7 : 0);
        if (teile.riff) {
          const n = RIFF[takt(b0) % 2][x];
          if (n) lead(t, n + (teile.riff === "hoch" ? 12 : 0), S(0.3), x === 0 ? 1 : 0.85);
        }
      }
      if (teile.akkord) w.pad(t0, S(4), AKKORDE[k], 0.75, 2400);
    }
    // Intro (Haken): gefiltert, nur Kick auf 1 und 3, Shaker; der Drop kommt mit dem Chatbot
    for (let b = 0; b < A; b += 2) {
      kickDruck(S(b), 0.9);
      for (let x = 0; x < 8; x++) shaker(S(b) + x * X, x % 2 ? 0.4 : 0.7);
      if (b % 4 === 2) snareKurz(S(b) + 3 * X, 0.5);
    }
    w.pad(0, S(A), AKKORDE[0], 0.6, 900, 2600);
    w.riser(S(A - 2), S(A) - 0.03, 0.8);
    // Chatbot: Groove ohne Riff (die Zitate brauchen Platz), Sniixx: mit Riff, Plan: Riff hoch
    for (let b = A; b < SZ.sniixx; b += 4) taktSpielen(b, { kick: 1, snare: 1, shaker: 1, bass: 1, akkord: 1 });
    for (let b = SZ.sniixx; b < SZ.plan; b += 4) taktSpielen(b, { kick: 1, snare: 1, shaker: 1, bass: 1, riff: 1 });
    for (let b = SZ.plan; b < SZ.fazit; b += 4) taktSpielen(b, { kick: 1, snare: 1, shaker: 1, bass: 1, riff: "hoch", akkord: 1 });
    // Fazit: Bruch — nur 808 und Klatschen auf 2 und 4, dunkel; zwei Schlaege vor dem Ende der Aufbau
    for (let b = SZ.fazit; b < SZ.ende; b++) {
      const it = (b - A) % 4;
      if (it === 0) bass808(S(b), S(1.8), GRUND[takt(b) % 4], 0.9);
      if (it === 1 || it === 3) w.klatsch(S(b), 0.55);
      if (b >= SZ.ende - 2) for (let x = 0; x < 4; x++) snareKurz(S(b) + x * X, 0.4 + 0.15 * x);
    }
    w.riser(S(SZ.ende - 2), S(SZ.ende) - 0.03, 0.9);
    // Ende: ein Takt voll, dann der Schlussakkord
    taktSpielen(SZ.ende, { kick: 1, snare: 1, shaker: 1, bass: 1, riff: 1 });
    w.stab(S(SZ.ende + 4), [55, 62, 67, 70], 0.5);
    w.pad(S(SZ.ende + 4), S(2), [43, 55, 62, 67, 70], 0.7, 2200, 700);
    bass808(S(SZ.ende + 4), S(2), 43, 0.9);
    // Fuellungen
    w.becken(S(A), 0.6); w.becken(S(SZ.sniixx), 0.55); w.becken(S(SZ.plan), 0.75); w.becken(S(SZ.ende), 0.7);
    // Filter und Pegel: Intro zu, Fazit dunkel
    musikFilter.frequency.setValueAtTime(900, 0);
    musikFilter.frequency.exponentialRampToValueAtTime(4800, S(A) - 0.05);
    musikFilter.frequency.setValueAtTime(20000, S(A));
    musikFilter.frequency.setValueAtTime(20000, S(SZ.fazit) - 0.05);
    musikFilter.frequency.exponentialRampToValueAtTime(1400, S(SZ.fazit) + 0.25);
    musikFilter.frequency.setValueAtTime(1400, S(SZ.ende) - 0.9);
    musikFilter.frequency.exponentialRampToValueAtTime(20000, S(SZ.ende));
    const BASIS = 0.52;
    musik.gain.setValueAtTime(0.62, 0);
    musik.gain.setValueAtTime(0.62, S(A));
    musik.gain.linearRampToValueAtTime(BASIS, S(A) + 0.3);
    stempel.forEach((t) => ducken(t, BASIS));
    musik.gain.setValueAtTime(BASIS, S(SZ.plan) - 0.2);
    musik.gain.linearRampToValueAtTime(0.62, S(SZ.plan));
    void mtof;
  };

  // ── Phonk / Montagem ──────────────────────────────────────
  window.gleicheFragePhonk = function (w, cues, sekunden, opt) {
    window.gleicheFrageArrangement(w, cues, sekunden, { ...opt, ohneMusik: true });
    const { S, X, kickDruck, shaker, bass808, kuhglocke, ducken } = werkzeug(w);
    const { SZ, stempel } = rahmen(w, cues, opt);
    const { musik, musikFilter } = w;
    const A = SZ.chatbot;
    // f-Moll: Fm Db Eb C (808 tief), Kuhglocken-Melodie eigen, zwei Takte in Sechzehnteln
    const GRUND = [41, 37, 39, 36];
    const takt = (b) => Math.max(0, Math.floor((b - A) / 4));
    const GLOCKE = [
      [77, 0, 80, 77, 0, 75, 77, 0, 72, 0, 75, 77, 0, 80, 0, 82],
      [80, 0, 77, 80, 0, 82, 80, 0, 77, 0, 75, 72, 0, 75, 0, 77],
    ];
    function taktSpielen(b0, teile) {
      const t0 = S(b0);
      const k = takt(b0) % 4;
      for (let x = 0; x < 16; x++) {
        const t = t0 + x * X;
        // Funk-Kick: 1, «a» von 1, «und» von 2, 3, «a» von 3
        if (teile.kick && [0, 3, 6, 8, 11].includes(x)) kickDruck(t, x === 0 || x === 8 ? 1 : 0.85);
        if (teile.klatsch && (x === 4 || x === 12)) w.klatsch(t, 0.75);
        if (teile.hats) shaker(t, x % 2 ? 0.6 : 1, x % 2 ? 0.3 : -0.3);
        if (teile.bass && (x === 0 || x === 8)) bass808(t, S(1.9), GRUND[k], teile.bass === "leise" ? 0.6 : 0.85, 0, 3.2);
        if (teile.glocke) { const n = GLOCKE[takt(b0) % 2][x]; if (n) kuhglocke(t, n + (teile.glocke === "hoch" ? 12 : 0), x % 4 === 0 ? 1 : 0.8); }
      }
    }
    // Intro: die Kuhglocke allein, gefiltert, dazu Kick auf 1 — der Drop kommt mit dem Chatbot
    for (let b = 0; b < A; b += 4) taktSpielen(b, { glocke: 1 });
    for (let b = 0; b < A; b += 2) kickDruck(S(b), 0.85);
    w.riser(S(A - 2), S(A) - 0.03, 0.8);
    for (let b = A; b < SZ.sniixx; b += 4) taktSpielen(b, { kick: 1, klatsch: 1, hats: 1, bass: 1 });
    for (let b = SZ.sniixx; b < SZ.plan; b += 4) taktSpielen(b, { kick: 1, klatsch: 1, hats: 1, bass: 1, glocke: 1 });
    for (let b = SZ.plan; b < SZ.fazit; b += 4) taktSpielen(b, { kick: 1, klatsch: 1, hats: 1, bass: 1, glocke: "hoch" });
    // Fazit: nur 808 und Glocke leise, dann Aufbau
    for (let b = SZ.fazit; b < SZ.ende; b += 4) taktSpielen(b, { bass: "leise", klatsch: 1 });
    w.riser(S(SZ.ende - 2), S(SZ.ende) - 0.03, 0.9);
    w.rueckwaerts(S(SZ.ende - 1), S(SZ.ende) - 0.02, 0.8);
    taktSpielen(SZ.ende, { kick: 1, klatsch: 1, hats: 1, bass: 1, glocke: 1 });
    bass808(S(SZ.ende + 4), S(2), 41, 0.9, 0, 3.2);
    kuhglocke(S(SZ.ende + 4), 77, 1, 0.6);
    w.becken(S(A), 0.6); w.becken(S(SZ.sniixx), 0.55); w.becken(S(SZ.plan), 0.75); w.becken(S(SZ.ende), 0.7);
    musikFilter.frequency.setValueAtTime(1200, 0);
    musikFilter.frequency.exponentialRampToValueAtTime(5000, S(A) - 0.05);
    musikFilter.frequency.setValueAtTime(20000, S(A));
    musikFilter.frequency.setValueAtTime(20000, S(SZ.fazit) - 0.05);
    musikFilter.frequency.exponentialRampToValueAtTime(1600, S(SZ.fazit) + 0.25);
    musikFilter.frequency.setValueAtTime(1600, S(SZ.ende) - 0.9);
    musikFilter.frequency.exponentialRampToValueAtTime(20000, S(SZ.ende));
    const BASIS = 0.5;
    musik.gain.setValueAtTime(0.6, 0);
    musik.gain.setValueAtTime(0.6, S(A));
    musik.gain.linearRampToValueAtTime(BASIS, S(A) + 0.3);
    // Die verzerrte 808 deckt die Stempel sonst zu (gemessen: 3 von 6 Einschlaegen hoerbar):
    // tiefer ducken und dem Stempel einen hellen Anschlag dazugeben
    stempel.forEach((t) => { ducken(t, BASIS, 0.16); w.klick(t, 1, 2200); w.stempel(t, 1, 0.7); });
    musik.gain.setValueAtTime(BASIS, S(SZ.plan) - 0.2);
    musik.gain.linearRampToValueAtTime(0.6, S(SZ.plan));
  };
})();
