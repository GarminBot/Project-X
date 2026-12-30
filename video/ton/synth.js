/*
 * Musik und Klaenge des Launch-Videos, synthetisiert mit der Web-Audio-API
 * und offline gerendert (OfflineAudioContext). Laeuft im Browser; der
 * Aufruf kommt aus ton/baue-ton.mjs mit den Ereignissen aus src/cues.ts.
 *
 * d-Moll, 120 BPM: ein Schlag 0.5 s, ein Takt 2 s — dieselbe Taktkarte wie
 * das Bild (src/takt.ts). Keine Samples, keine Lizenzfrage: jeder Klang ist
 * hier gebaut.
 *
 * Der Reel (REEL.md) nutzt dieselben Instrumente mit eigenem Tempo und eigenem
 * Arrangement: baue(cues, sekunden, { bpm, arrangement: "reelArrangement" })
 * reicht Instrumente und Busse an window.reelArrangement (ton/reel.js) weiter.
 * Ohne drittes Argument laeuft alles wie bisher.
 */
(function () {
  const SR = 48000;
  let BPM = 120;
  let SCHLAG = 60 / BPM;
  let TAKT = SCHLAG * 4;
  const FPS = 30;
  const T = (bild) => bild / FPS;
  const tb = (takt, schlag = 0) => takt * TAKT + schlag * SCHLAG;
  const mtof = (m) => 440 * Math.pow(2, (m - 69) / 12);

  // Akkorde (MIDI): Dm9 · Bbmaj7 · F(add9) · C(add9)
  const AKK = {
    Dm: { bass: 38, pad: [50, 57, 60, 64, 65], arp: [62, 65, 69, 72, 74, 72, 69, 65] },
    Bb: { bass: 34, pad: [46, 53, 57, 62, 65], arp: [58, 62, 65, 69, 70, 69, 65, 62] },
    F: { bass: 41, pad: [53, 60, 65, 67, 69], arp: [65, 69, 72, 76, 77, 76, 72, 69] },
    C: { bass: 36, pad: [48, 55, 60, 62, 64], arp: [60, 64, 67, 72, 74, 72, 67, 64] },
  };
  const FOLGE = ["Dm", "Bb", "F", "C"];
  const akkordImTakt = (b) => FOLGE[(((b - 5) % 4) + 4) % 4];

  window.baue = async function (cues, sekunden, opt = {}) {
    if (opt.bpm) { BPM = opt.bpm; SCHLAG = 60 / BPM; TAKT = SCHLAG * 4; }
    const ctx = new OfflineAudioContext(2, Math.ceil(sekunden * SR), SR);
    const rnd = (() => { let s = 12345; return () => ((s = (s * 1103515245 + 12345) % 2147483648) / 2147483648); })();

    // ── Busse ─────────────────────────────────────────────
    const PEGEL = opt.pegel ?? 0.7; // vor dem Limiter: weniger Begrenzung, mehr Punch, rund -14 LUFS
    const master = ctx.createGain(); master.gain.value = PEGEL;
    const glue = ctx.createDynamicsCompressor();
    glue.threshold.value = -16; glue.ratio.value = 2.5; glue.attack.value = 0.01; glue.release.value = 0.18; glue.knee.value = 8;
    const limiter = ctx.createDynamicsCompressor();
    limiter.threshold.value = -2; limiter.ratio.value = 20; limiter.attack.value = 0.001; limiter.release.value = 0.08; limiter.knee.value = 0;
    const summeHP = ctx.createBiquadFilter(); summeHP.type = "highpass"; summeHP.frequency.value = 28; summeHP.Q.value = 0.7;
    master.connect(summeHP); summeHP.connect(glue); glue.connect(limiter); limiter.connect(ctx.destination);

    const musik = ctx.createGain(); musik.gain.value = 0.62;
    const musikFilter = ctx.createBiquadFilter(); musikFilter.type = "lowpass"; musikFilter.frequency.value = 20000; musikFilter.Q.value = 0.7;
    musik.connect(musikFilter); musikFilter.connect(master);
    const pump = ctx.createGain(); pump.gain.value = 1; pump.connect(musik); // Pad und Bass, geduckt von der Bassdrum
    const drums = ctx.createGain(); drums.gain.value = 0.9; drums.connect(musik);
    const sfx = ctx.createGain(); sfx.gain.value = 0.85; sfx.connect(master);

    // Hall: erzeugte Impulsantwort, 3.2 s, leicht dunkel
    const hall = ctx.createConvolver();
    const irLen = Math.floor(SR * 3.2);
    const ir = ctx.createBuffer(2, irLen, SR);
    for (let ch = 0; ch < 2; ch++) {
      const d = ir.getChannelData(ch);
      let z = 0;
      for (let i = 0; i < irLen; i++) {
        const t = i / SR;
        const n = rnd() * 2 - 1;
        z = z * 0.55 + n * 0.45;
        d[i] = t < 0.012 ? 0 : z * Math.exp(-t / 0.95) * (t < 0.08 ? 0.6 + rnd() * 0.8 : 1);
      }
    }
    hall.buffer = ir;
    const hallRein = ctx.createGain(); hallRein.gain.value = 0.34;
    const hallHP = ctx.createBiquadFilter(); hallHP.type = "highpass"; hallHP.frequency.value = 220;
    hallRein.connect(hallHP); hallHP.connect(hall); hall.connect(master);

    // Echo: punktierte Achtel, Ping-Pong
    const echoRein = ctx.createGain(); echoRein.gain.value = 0.3;
    const dl = ctx.createDelay(2); dl.delayTime.value = SCHLAG * 0.75;
    const dr = ctx.createDelay(2); dr.delayTime.value = SCHLAG * 0.75;
    const fb = ctx.createGain(); fb.gain.value = 0.38;
    const echoLP = ctx.createBiquadFilter(); echoLP.type = "lowpass"; echoLP.frequency.value = 3800;
    const pl = ctx.createStereoPanner(); pl.pan.value = -0.7;
    const pr = ctx.createStereoPanner(); pr.pan.value = 0.7;
    echoRein.connect(dl); dl.connect(pl); pl.connect(master); dl.connect(dr); dr.connect(pr); pr.connect(master); dr.connect(echoLP); echoLP.connect(fb); fb.connect(dl);

    // Rauschen
    const RAUSCH_S = 8;
    const rausch = ctx.createBuffer(2, SR * RAUSCH_S, SR);
    for (let ch = 0; ch < 2; ch++) { const d = rausch.getChannelData(ch); for (let i = 0; i < d.length; i++) d[i] = rnd() * 2 - 1; }
    // Versatz so, dass der Puffer nie vor dem Klang endet (sonst reisst ein Becken hoerbar ab)
    const rauschQuelle = (t, dauer) => { const s = ctx.createBufferSource(); s.buffer = rausch; s.loop = true; s.start(t, rnd() * Math.max(0, RAUSCH_S - dauer - 0.2)); s.stop(t + dauer + 0.05); return s; };

    // Weiche Saettigung
    const kurve = (drive) => { const n = 2048, c = new Float32Array(n); for (let i = 0; i < n; i++) { const x = (i / (n - 1)) * 2 - 1; c[i] = Math.tanh(x * drive) / Math.tanh(drive); } return c; };
    const saett = (drive) => { const w = ctx.createWaveShaper(); w.curve = kurve(drive); w.oversample = "2x"; return w; };

    const hk = (g, t, a, peak, d, rest = 0.0001) => {
      g.gain.setValueAtTime(0.0001, Math.max(0, t - 0.001));
      g.gain.linearRampToValueAtTime(peak, t + a);
      g.gain.exponentialRampToValueAtTime(Math.max(rest, 0.0001), t + a + d);
    };
    const panner = (p) => { const s = ctx.createStereoPanner(); s.pan.value = p; return s; };
    const an = (quelle, ...kette) => { let q = quelle; for (const k of kette) { q.connect(k); q = k; } return q; };
    const send = (knoten, hallAnteil = 0, echoAnteil = 0) => {
      if (hallAnteil) { const g = ctx.createGain(); g.gain.value = hallAnteil; knoten.connect(g); g.connect(hallRein); }
      if (echoAnteil) { const g = ctx.createGain(); g.gain.value = echoAnteil; knoten.connect(g); g.connect(echoRein); }
    };

    // ── Schlagzeug ────────────────────────────────────────
    function kick(t, vel = 1, ziel = drums) {
      const o = ctx.createOscillator(); o.type = "sine";
      o.frequency.setValueAtTime(165, t); o.frequency.exponentialRampToValueAtTime(52, t + 0.07); o.frequency.exponentialRampToValueAtTime(44, t + 0.3);
      const g = ctx.createGain(); hk(g, t, 0.002, 1.0 * vel, 0.42);
      an(o, g, saett(1.8), ziel); o.start(t); o.stop(t + 0.5);
      const n = rauschQuelle(t, 0.02); const hp = ctx.createBiquadFilter(); hp.type = "highpass"; hp.frequency.value = 2500;
      const gn = ctx.createGain(); hk(gn, t, 0.001, 0.22 * vel, 0.012); an(n, hp, gn, ziel);
      // Ducken von Pad und Bass
      pump.gain.setValueAtTime(1, t); pump.gain.linearRampToValueAtTime(opt.ducken ?? 0.32, t + 0.012); pump.gain.setTargetAtTime(1, t + 0.05, 0.09);
    }
    function klatsch(t, vel = 1) {
      for (let i = 0; i < 3; i++) {
        const n = rauschQuelle(t + i * 0.011, 0.02); const bp = ctx.createBiquadFilter(); bp.type = "bandpass"; bp.frequency.value = 1350; bp.Q.value = 0.9;
        const g = ctx.createGain(); hk(g, t + i * 0.011, 0.001, 0.5 * vel, 0.012); an(n, bp, g, drums);
      }
      const n = rauschQuelle(t + 0.03, 0.25); const bp = ctx.createBiquadFilter(); bp.type = "bandpass"; bp.frequency.value = 1150; bp.Q.value = 0.7;
      const g = ctx.createGain(); hk(g, t + 0.03, 0.002, 0.42 * vel, 0.19); an(n, bp, g, drums); send(g, 0.55);
      const o = ctx.createOscillator(); o.frequency.setValueAtTime(200, t); o.frequency.exponentialRampToValueAtTime(160, t + 0.08);
      const go = ctx.createGain(); hk(go, t, 0.001, 0.25 * vel, 0.1); an(o, go, drums); o.start(t); o.stop(t + 0.2);
    }
    function hat(t, vel = 1, offen = false, pan = 0.25) {
      const d = offen ? 0.22 : 0.035;
      const n = rauschQuelle(t, d + 0.02); const hp = ctx.createBiquadFilter(); hp.type = "highpass"; hp.frequency.value = 7200;
      const bp = ctx.createBiquadFilter(); bp.type = "peaking"; bp.frequency.value = 10500; bp.gain.value = 6;
      const g = ctx.createGain(); hk(g, t, 0.001, (offen ? 0.16 : 0.13) * vel, d); an(n, hp, bp, g, panner(pan), drums);
    }
    function becken(t, vel = 1, dauer = 2.2) {
      const n = rauschQuelle(t, dauer); const hp = ctx.createBiquadFilter(); hp.type = "highpass"; hp.frequency.value = 4200;
      const g = ctx.createGain(); hk(g, t, 0.002, 0.3 * vel, dauer); an(n, hp, g, drums); send(g, 0.35);
    }
    function wirbel(t0, t1) {
      // Snare-Wirbel: von Achteln zu Zweiunddreissigsteln, lauter werdend
      let t = t0;
      while (t < t1) {
        const p = (t - t0) / (t1 - t0);
        const schritt = p < 0.35 ? SCHLAG / 2 : p < 0.7 ? SCHLAG / 4 : SCHLAG / 8;
        const n = rauschQuelle(t, 0.1); const bp = ctx.createBiquadFilter(); bp.type = "bandpass"; bp.frequency.value = 1600 + p * 1400; bp.Q.value = 0.8;
        const g = ctx.createGain(); hk(g, t, 0.001, 0.12 + 0.4 * p * p, 0.08); an(n, bp, g, drums); send(g, 0.25);
        const o = ctx.createOscillator(); o.frequency.setValueAtTime(210 + 120 * p, t); const go = ctx.createGain(); hk(go, t, 0.001, 0.12 + 0.2 * p, 0.06); an(o, go, drums); o.start(t); o.stop(t + 0.1);
        t += schritt;
      }
    }

    // ── Melodisches ───────────────────────────────────────
    function bass(t, dauer, note, vel = 1) {
      const f = mtof(note);
      const lp = ctx.createBiquadFilter(); lp.type = "lowpass"; lp.Q.value = 5;
      lp.frequency.setValueAtTime(160, t); lp.frequency.linearRampToValueAtTime(950 * vel, t + 0.01); lp.frequency.exponentialRampToValueAtTime(240, t + 0.16);
      const g = ctx.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(0.34 * vel, t + 0.006); g.gain.setValueAtTime(0.3 * vel, t + dauer - 0.03); g.gain.linearRampToValueAtTime(0.0001, t + dauer);
      for (const det of [-7, 7]) { const o = ctx.createOscillator(); o.type = "sawtooth"; o.frequency.value = f; o.detune.value = det; o.connect(lp); o.start(t); o.stop(t + dauer + 0.02); }
      const sub = ctx.createOscillator(); sub.type = "sine"; sub.frequency.value = f / 2; const gs = ctx.createGain(); gs.gain.value = 0.9; an(sub, gs, g); sub.start(t); sub.stop(t + dauer + 0.02);
      an(lp, g, pump);
    }
    function pad(t, dauer, noten, vol = 1, cutoff = 2200, cutoffEnd) {
      const lp = ctx.createBiquadFilter(); lp.type = "lowpass"; lp.Q.value = 0.6;
      lp.frequency.setValueAtTime(cutoff, t); if (cutoffEnd) lp.frequency.exponentialRampToValueAtTime(cutoffEnd, t + dauer);
      const g = ctx.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(0.09 * vol, t + Math.min(0.35, dauer * 0.3)); g.gain.setValueAtTime(0.09 * vol, t + dauer - 0.05); g.gain.linearRampToValueAtTime(0.0001, t + dauer + 0.6);
      noten.forEach((n, j) => {
        [-14, -5, 5, 14].forEach((det, i) => {
          const o = ctx.createOscillator(); o.type = "sawtooth"; o.frequency.value = mtof(n); o.detune.value = det + (rnd() - 0.5) * 4;
          const p = panner(((i % 2 ? 1 : -1) * (0.3 + 0.15 * ((j + i) % 3))));
          an(o, p, lp); o.start(t); o.stop(t + dauer + 0.7);
        });
      });
      const hp = ctx.createBiquadFilter(); hp.type = "highpass"; hp.frequency.value = 170; hp.Q.value = 0.6;
      an(lp, hp, g, pump); send(g, 0.45);
    }
    function pluck(t, note, vel = 1, pan = 0, echo = 0.4) {
      const f = mtof(note);
      const lp = ctx.createBiquadFilter(); lp.type = "lowpass"; lp.Q.value = 3;
      lp.frequency.setValueAtTime(5200 * vel, t); lp.frequency.exponentialRampToValueAtTime(700, t + 0.22);
      const g = ctx.createGain(); hk(g, t, 0.003, 0.13 * vel, 0.32);
      const o1 = ctx.createOscillator(); o1.type = "sawtooth"; o1.frequency.value = f;
      const o2 = ctx.createOscillator(); o2.type = "square"; o2.frequency.value = f * 2; o2.detune.value = 4;
      const g2 = ctx.createGain(); g2.gain.value = 0.3;
      o1.connect(lp); an(o2, g2, lp); const aus = an(lp, g, panner(pan)); aus.connect(musik); send(g, 0.2, echo);
      o1.start(t); o2.start(t); o1.stop(t + 0.4); o2.stop(t + 0.4);
    }
    function stab(t, noten, vel = 1) {
      const lp = ctx.createBiquadFilter(); lp.type = "lowpass"; lp.frequency.setValueAtTime(5000, t); lp.frequency.exponentialRampToValueAtTime(900, t + 0.7);
      const g = ctx.createGain(); hk(g, t, 0.004, 0.16 * vel, 0.9);
      noten.forEach((n) => [-12, 0, 12].forEach((det) => { const o = ctx.createOscillator(); o.type = "sawtooth"; o.frequency.value = mtof(n + 12); o.detune.value = det; o.connect(lp); o.start(t); o.stop(t + 1.1); }));
      an(lp, g, musik); send(g, 0.6, 0.25);
    }
    function glocke(t, freq, vel = 1, ziel = sfx, hallA = 0.3) {
      [[1, 1, 1.2], [2.76, 0.4, 0.5], [5.4, 0.18, 0.25], [8.9, 0.08, 0.12]].forEach(([mult, amp, dec]) => {
        const o = ctx.createOscillator(); o.frequency.value = freq * mult; const g = ctx.createGain(); hk(g, t, 0.002, 0.18 * amp * vel, dec);
        an(o, g, ziel); send(g, hallA); o.start(t); o.stop(t + dec + 0.1);
      });
    }

    // ── Effekte ───────────────────────────────────────────
    function herz(t, vel = 1) {
      const schlag = (tt, f0, f1, amp, dec) => {
        const o = ctx.createOscillator(); o.frequency.setValueAtTime(f0, tt); o.frequency.exponentialRampToValueAtTime(f1, tt + 0.1);
        const lp = ctx.createBiquadFilter(); lp.type = "lowpass"; lp.frequency.value = 220;
        const g = ctx.createGain(); hk(g, tt, 0.004, amp * vel, dec); an(o, lp, g, saett(1.4), sfx); o.start(tt); o.stop(tt + dec + 0.1);
        const n = rauschQuelle(tt, 0.06); const nl = ctx.createBiquadFilter(); nl.type = "lowpass"; nl.frequency.value = 400;
        const gn = ctx.createGain(); hk(gn, tt, 0.002, 0.25 * amp * vel, 0.05); an(n, nl, gn, sfx);
      };
      schlag(t, 78, 44, 1.0, 0.26);
      schlag(t + 0.2, 92, 52, 0.62, 0.2);
    }
    function einschlag(t, gross = 1) {
      kick(t, 1.2, sfx);
      const o = ctx.createOscillator(); o.frequency.setValueAtTime(72, t); o.frequency.exponentialRampToValueAtTime(27, t + 1.6);
      const g = ctx.createGain(); hk(g, t, 0.004, 0.95, 2.6); an(o, g, saett(2.2), sfx); o.start(t); o.stop(t + 2.8);
      const n = rauschQuelle(t, 1.4); const lp = ctx.createBiquadFilter(); lp.type = "lowpass"; lp.frequency.setValueAtTime(5000, t); lp.frequency.exponentialRampToValueAtTime(300, t + 1.2);
      const gn = ctx.createGain(); hk(gn, t, 0.002, 0.55, 1.2); an(n, lp, gn, sfx); send(gn, 0.9);
      becken(t, 1.1 * gross, 2.8);
    }
    function riser(t0, t1, vol = 1) {
      const d = t1 - t0;
      const n = rauschQuelle(t0, d); const bp = ctx.createBiquadFilter(); bp.type = "bandpass"; bp.Q.value = 2.5;
      bp.frequency.setValueAtTime(260, t0); bp.frequency.exponentialRampToValueAtTime(9500, t1);
      const g = ctx.createGain(); g.gain.setValueAtTime(0.0001, t0); g.gain.exponentialRampToValueAtTime(0.42 * vol, t1 - 0.02); g.gain.linearRampToValueAtTime(0.0001, t1);
      an(n, bp, g, sfx); send(g, 0.4);
      const o = ctx.createOscillator(); o.type = "sawtooth"; o.frequency.setValueAtTime(110, t0); o.frequency.exponentialRampToValueAtTime(880, t1);
      const lp = ctx.createBiquadFilter(); lp.type = "lowpass"; lp.frequency.setValueAtTime(400, t0); lp.frequency.exponentialRampToValueAtTime(4000, t1);
      const go = ctx.createGain(); go.gain.setValueAtTime(0.0001, t0); go.gain.exponentialRampToValueAtTime(0.07 * vol, t1 - 0.02); go.gain.linearRampToValueAtTime(0.0001, t1);
      an(o, lp, go, sfx); o.start(t0); o.stop(t1 + 0.05);
    }
    function rueckwaerts(t0, t1, vol = 1) {
      const n = rauschQuelle(t0, t1 - t0); const hp = ctx.createBiquadFilter(); hp.type = "highpass"; hp.frequency.value = 3000;
      const g = ctx.createGain(); g.gain.setValueAtTime(0.0001, t0); g.gain.exponentialRampToValueAtTime(0.35 * vol, t1 - 0.01); g.gain.linearRampToValueAtTime(0.0001, t1);
      an(n, hp, g, sfx);
    }
    function whoosh(t, dauer = 0.42, vol = 1, richtung = 1) {
      const n = rauschQuelle(t, dauer); const bp = ctx.createBiquadFilter(); bp.type = "bandpass"; bp.Q.value = 1.4;
      bp.frequency.setValueAtTime(richtung > 0 ? 350 : 3500, t); bp.frequency.exponentialRampToValueAtTime(richtung > 0 ? 3200 : 300, t + dauer * 0.8);
      const g = ctx.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(0.4 * vol, t + dauer * 0.6); g.gain.linearRampToValueAtTime(0.0001, t + dauer);
      const p = ctx.createStereoPanner(); p.pan.setValueAtTime(-0.7 * richtung, t); p.pan.linearRampToValueAtTime(0.7 * richtung, t + dauer);
      an(n, bp, g, p, sfx); send(g, 0.25);
    }
    function klick(t, vol = 1, hoch = 4000) {
      const n = rauschQuelle(t, 0.01); const hp = ctx.createBiquadFilter(); hp.type = "highpass"; hp.frequency.value = hoch;
      const g = ctx.createGain(); hk(g, t, 0.0005, 0.35 * vol, 0.006); an(n, hp, g, sfx);
      const o = ctx.createOscillator(); o.frequency.value = 1800; const go = ctx.createGain(); hk(go, t, 0.0005, 0.08 * vol, 0.015); an(o, go, sfx); o.start(t); o.stop(t + 0.03);
    }
    function pop(t, i = 0, vol = 1) {
      const f0 = 560 * Math.pow(2, (i % 5) * 2 / 12);
      const o = ctx.createOscillator(); o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(f0 * 1.6, t + 0.04);
      const g = ctx.createGain(); hk(g, t, 0.002, 0.22 * vol, 0.08); an(o, g, sfx); send(g, 0.15); o.start(t); o.stop(t + 0.12);
      klick(t, 0.4 * vol);
    }
    function stempel(t, i = 0, vol = 1) {
      const f0 = 150 - (i % 3) * 12;
      const o = ctx.createOscillator(); o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(f0 * 0.5, t + 0.2);
      const g = ctx.createGain(); hk(g, t, 0.002, 0.75 * vol, 0.24); an(o, g, saett(2), sfx); o.start(t); o.stop(t + 0.3);
      const n = rauschQuelle(t, 0.12); const bp = ctx.createBiquadFilter(); bp.type = "bandpass"; bp.frequency.value = 900; bp.Q.value = 0.6;
      const gn = ctx.createGain(); hk(gn, t, 0.001, 0.5 * vol, 0.09); an(n, bp, gn, sfx); send(gn, 0.35);
    }
    function klappen(t, anzahl = 6, dauer = 0.32) {
      // Fallblatt: die Ziffern rollen
      for (let i = 0; i < anzahl; i++) {
        const tt = t + (dauer * i) / anzahl * (1 - i / (anzahl * 2.5));
        const n = rauschQuelle(tt, 0.012); const bp = ctx.createBiquadFilter(); bp.type = "bandpass"; bp.frequency.value = 2600 + rnd() * 900; bp.Q.value = 2;
        const g = ctx.createGain(); hk(g, tt, 0.0005, 0.3, 0.01); an(n, bp, g, panner(-0.4), sfx);
      }
    }
    function zeitSchlag(t) {
      const o = ctx.createOscillator(); o.frequency.setValueAtTime(110, t); o.frequency.exponentialRampToValueAtTime(55, t + 0.14);
      const g = ctx.createGain(); hk(g, t, 0.002, 0.6, 0.2); an(o, g, saett(2), sfx); o.start(t); o.stop(t + 0.3);
      const n = rauschQuelle(t, 0.05); const hp = ctx.createBiquadFilter(); hp.type = "highpass"; hp.frequency.value = 1800;
      const gn = ctx.createGain(); hk(gn, t, 0.001, 0.35, 0.04); an(n, hp, gn, sfx); send(gn, 0.4);
      glocke(t, mtof(86), 0.35, sfx, 0.45);
      klappen(t + 0.13, 7, 0.36);
    }
    function ding(t) { glocke(t, mtof(88), 1); glocke(t + 0.11, mtof(93), 0.8); }
    function senden(t) {
      const n = rauschQuelle(t, 0.18); const bp = ctx.createBiquadFilter(); bp.type = "bandpass"; bp.Q.value = 2;
      bp.frequency.setValueAtTime(700, t); bp.frequency.exponentialRampToValueAtTime(5000, t + 0.16);
      const g = ctx.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(0.25, t + 0.09); g.gain.linearRampToValueAtTime(0.0001, t + 0.18); an(n, bp, g, sfx);
      pop(t + 0.12, 2, 0.8);
    }
    function empfangen(t) { pop(t, 0, 0.9); pop(t + 0.08, 3, 0.8); }
    function tippen(t) { klick(t + rnd() * 0.03, 0.35, 3000 + rnd() * 2000); }
    function piep(t, n = 2) {
      for (let i = 0; i < n; i++) {
        const o = ctx.createOscillator(); o.type = "square"; o.frequency.value = 2093; const lp = ctx.createBiquadFilter(); lp.type = "lowpass"; lp.frequency.value = 5000;
        const g = ctx.createGain(); g.gain.setValueAtTime(0.0001, t + i * 0.12); g.gain.linearRampToValueAtTime(0.06, t + i * 0.12 + 0.004); g.gain.setValueAtTime(0.06, t + i * 0.12 + 0.06); g.gain.linearRampToValueAtTime(0.0001, t + i * 0.12 + 0.07);
        an(o, lp, g, sfx); o.start(t + i * 0.12); o.stop(t + i * 0.12 + 0.08);
      }
    }
    function ausloeser(t) {
      klick(t, 0.9, 2500); klick(t + 0.055, 0.7, 2000);
      const n = rauschQuelle(t, 0.07); const bp = ctx.createBiquadFilter(); bp.type = "bandpass"; bp.frequency.value = 3200; bp.Q.value = 0.8;
      const g = ctx.createGain(); hk(g, t, 0.001, 0.3, 0.06); an(n, bp, g, sfx);
    }
    function alarm(t) {
      stempel(t, 2, 1.1);
      [110, 116.5, 164.8].forEach((f) => {
        const o = ctx.createOscillator(); o.type = "sawtooth"; o.frequency.value = f; const lp = ctx.createBiquadFilter(); lp.type = "lowpass"; lp.frequency.value = 900;
        const g = ctx.createGain(); hk(g, t, 0.01, 0.07, 0.8); an(o, lp, g, sfx); send(g, 0.4); o.start(t); o.stop(t + 1);
      });
    }
    function runter(t) {
      whoosh(t, 0.4, 0.9, -1);
      const o = ctx.createOscillator(); o.frequency.setValueAtTime(700, t); o.frequency.exponentialRampToValueAtTime(180, t + 0.35);
      const g = ctx.createGain(); hk(g, t, 0.01, 0.12, 0.35); an(o, g, sfx); o.start(t); o.stop(t + 0.45);
    }
    function schimmer(t, vol = 1) {
      [74, 77, 81, 84, 86, 89].forEach((m, i) => glocke(t + i * 0.045, mtof(m), 0.28 * vol, sfx, 0.6));
    }
    function zeichnen(t, dauer) {
      const o = ctx.createOscillator(); o.type = "triangle"; o.frequency.setValueAtTime(mtof(62), t); o.frequency.exponentialRampToValueAtTime(mtof(74), t + dauer);
      const g = ctx.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(0.05, t + 0.2); g.gain.linearRampToValueAtTime(0.0001, t + dauer);
      an(o, g, sfx); send(g, 0.5, 0.3); o.start(t); o.stop(t + dauer + 0.05);
    }
    function schnitt(t, i) {
      kick(t, 1.15, sfx);
      stempel(t, i, 0.7);
      // Kurzer Schweif: die Schnitte kommen alle 333 ms, mit 0.35 s Rauschen verschmierten sie ineinander
      const n = rauschQuelle(t, 0.25); const hp = ctx.createBiquadFilter(); hp.type = "highpass"; hp.frequency.value = 2500;
      const g = ctx.createGain(); hk(g, t, 0.001, 0.22, 0.16); an(n, hp, g, sfx); send(g, 0.25);
    }
    function sog(t) {
      rueckwaerts(t - 0.1, t + 0.35, 0.7);
      whoosh(t, 0.45, 0.6, 1);
    }

    const ende = sekunden;
    if (opt.arrangement) {
      // Ein anderes Arrangement (der Reel, ton/reel.js) bekommt Instrumente und Busse
      window[opt.arrangement]({
        ctx, SR, SCHLAG, TAKT, T, mtof, rnd, hk, an, send, panner, saett, rauschQuelle, AKK,
        master, musik, musikFilter, pump, drums, sfx, hallRein, echoRein,
        kick, klatsch, hat, becken, wirbel, bass, pad, pluck, stab, glocke, herz, einschlag, riser, rueckwaerts, whoosh, klick, pop,
        stempel, klappen, zeitSchlag, ding, senden, empfangen, tippen, piep, ausloeser, alarm, runter, schimmer, zeichnen, schnitt, sog,
      }, cues, sekunden, opt);
    } else {
    // ── Arrangement ───────────────────────────────────────
    // Takt 0-1: Puls. Dunkle Flaeche, tiefe Drohne
    pad(tb(0), 4, AKK.Dm.pad, 0.38, 380, 700);
    {
      const o = ctx.createOscillator(); o.frequency.value = mtof(26); const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, 0); g.gain.linearRampToValueAtTime(0.11, 3); g.gain.setValueAtTime(0.16, tb(4, 3.5)); g.gain.linearRampToValueAtTime(0.0001, tb(4, 3.8));
      an(o, g, musik); o.start(0); o.stop(tb(5));
    }
    // Takt 2-3: das Leben. Die Flaeche oeffnet sich, eine Uhr tickt
    pad(tb(2), 4, AKK.Bb.pad, 0.65, 600, 1600);
    for (let i = 0; i < 16; i++) hat(tb(2) + i * SCHLAG / 2, i % 2 ? 0.45 : 0.8, false, i % 2 ? -0.3 : 0.3);
    for (let i = 0; i < 8; i++) bass(tb(3) + i * SCHLAG / 2, SCHLAG / 2 - 0.02, 38, 0.55 + i * 0.04);
    // Takt 4: der Bruch. Sechzehntel, Riser, dann Stille vor dem Drop
    pad(tb(4), 1.75, AKK.C.pad, 0.7, 1200, 5000);
    for (let i = 0; i < 14; i++) hat(tb(4) + i * SCHLAG / 4, 0.4 + i * 0.04, false, (i % 2 ? -1 : 1) * 0.4);
    for (let i = 0; i < 6; i++) bass(tb(4) + i * SCHLAG / 4, SCHLAG / 4 - 0.01, 38 + (i % 2) * 12, 0.7);
    riser(tb(3), tb(4, 3.5), 0.9);
    rueckwaerts(tb(4, 1.5), tb(4, 3.5), 1);

    // Der Groove: Takt 5-27 und 31-32, mit Varianten
    const groove = (b, art) => {
      const ak = AKK[akkordImTakt(b)];
      const t0 = tb(b);
      const nacht = art === "nacht";
      for (let s = 0; s < 4; s++) kick(t0 + s * SCHLAG, s === 0 ? 1 : 0.92);
      if (!nacht) { klatsch(t0 + SCHLAG, 0.9); klatsch(t0 + 3 * SCHLAG, 1); }
      for (let e = 0; e < 8; e++) {
        const t = t0 + e * SCHLAG / 2;
        if (!nacht) hat(t, e % 2 ? 0.9 : 0.35, e % 2 === 1 && art !== "leicht", e % 2 ? 0.3 : -0.2);
        if (e % 2 === 1) bass(t, SCHLAG / 2 - 0.02, ak.bass, nacht ? 0.6 : 0.95);
        else if (art === "voll") bass(t, SCHLAG / 2 - 0.05, ak.bass + 12, 0.45);
      }
      if (art === "voll" || art === "arp") for (let x = 0; x < 16; x++) hat(t0 + x * SCHLAG / 4 + SCHLAG / 8, 0.25, false, 0.55);
      pad(t0, TAKT, ak.pad, nacht ? 0.8 : 1, nacht ? 700 : 2400);
      if (art !== "leicht" && !nacht) {
        for (let x = 0; x < 16; x++) {
          const n = ak.arp[x % 8] + (art === "voll" && x >= 8 ? 12 : 0);
          pluck(t0 + x * SCHLAG / 4, n, x % 4 === 0 ? 1 : 0.72, x % 2 ? 0.35 : -0.35, 0.35);
        }
      }
      if (nacht) for (let x = 0; x < 8; x++) pluck(t0 + x * SCHLAG / 2, ak.arp[x % 8] - 12, 0.6, 0, 0.5);
    };
    // Drop
    einschlag(tb(5), 1);
    stab(tb(5), AKK.Dm.pad, 1);
    for (let b = 5; b <= 25; b++) {
      let art = "arp";
      if (b === 5 || b === 6) art = "voll";
      if (b === 9 || b === 10) art = "leicht";
      if (b === 20 || b === 21) art = "nacht";
      if (b >= 22) art = "voll";
      groove(b, art);
    }
    // Fuellungen und Akzente
    wirbel(tb(12, 3), tb(13));
    becken(tb(13), 0.8);
    becken(tb(16), 0.6);
    becken(tb(22), 0.9);
    wirbel(tb(25, 2), tb(26));
    riser(tb(25), tb(26), 0.7);
    // Pegelkurve der Musik: Drop, Sport und Finale vorne, die Funktionsszenen eine Spur dahinter
    const kurveMusik = [[0, 1], [tb(7), 1], [tb(7, 2), 0.82], [tb(25), 0.84], [tb(26), 1], [tb(30), 0.86], [tb(31), 1]];
    musik.gain.setValueAtTime(0.62, 0);
    for (let i = 1; i < kurveMusik.length; i++) musik.gain.linearRampToValueAtTime(0.62 * kurveMusik[i][1], kurveMusik[i][0]);
    // Nacht: der Mix wird dunkel, danach wieder offen
    musikFilter.frequency.setValueAtTime(20000, tb(20) - 0.05);
    musikFilter.frequency.exponentialRampToValueAtTime(1400, tb(20, 1));
    musikFilter.frequency.setValueAtTime(1400, tb(21, 3));
    musikFilter.frequency.exponentialRampToValueAtTime(20000, tb(22));
    // Takt 26-27: neun Sportarten — auf jedem Schlag ein Treffer, darunter Bass und Flaeche
    for (let b = 26; b <= 27; b++) {
      const ak = AKK[akkordImTakt(b)];
      pad(tb(b), TAKT, ak.pad, 1.1, 3200);
      for (let e = 0; e < 8; e++) bass(tb(b) + e * SCHLAG / 2, SCHLAG / 2 - 0.02, ak.bass + (e % 2 ? 12 : 0), 1);
      for (let x = 0; x < 16; x++) hat(tb(b) + x * SCHLAG / 4, x % 2 ? 0.5 : 0.8, false, x % 2 ? 0.4 : -0.4);
      if (b === 27) for (let s = 2; s < 4; s++) { kick(tb(b) + s * SCHLAG, 1); klatsch(tb(b) + s * SCHLAG, 0.8); }
    }
    // Takt 28-29: Pause. Nur Flaeche und eine ruhige Melodie
    [["Dm", 0], ["Bb", 2], ["F", 4], ["C", 6]].forEach(([a, s]) => pad(tb(28, s), SCHLAG * 2, AKK[a].pad, 0.9, 1600));
    const melodie = [74, 72, 69, 72, 70, 69, 65, 67, 69, 72, 77, 76, 74, 72, 76, 74];
    melodie.forEach((n, i) => pluck(tb(28) + i * SCHLAG / 2, n, 0.75, i % 2 ? 0.3 : -0.3, 0.55));
    // Takt 30: Aufbau
    pad(tb(30), TAKT, AKK.C.pad, 1.1, 900, 8000);
    wirbel(tb(30), tb(30, 3.75));
    riser(tb(30), tb(30, 3.8), 1.1);
    rueckwaerts(tb(30, 2), tb(30, 3.8), 1.1);
    for (let i = 0; i < 16; i++) bass(tb(30) + i * SCHLAG / 4, SCHLAG / 4 - 0.01, 36 + (i % 2) * 12, 0.5 + i * 0.03);
    // Takt 31-32: das Finale
    einschlag(tb(31), 1.3);
    stab(tb(31), AKK.Dm.pad, 1.1);
    stab(tb(32), AKK.Bb.pad, 0.8);
    for (let b = 31; b <= 32; b++) groove(b, "voll");
    // Takt 33: Ausklang — ein langer Akkord, der verhallt
    pad(tb(33), 1.4, [50, 57, 62, 64, 69], 1.1, 2600, 900);
    stab(tb(33), [50, 57, 64], 0.5);
    glocke(tb(33), mtof(86), 0.6, musik, 0.8);

    // ── Die Ereignisse aus dem Bild ───────────────────────
    for (const c of cues) {
      const t = T(c.bild);
      if (t >= ende) continue;
      switch (c.art) {
        case "herz": herz(t, c.wert ?? 1); break;
        case "text": klick(t, 0.25, 6000); break;
        case "stempel": stempel(t, c.wert ?? 0, c.wert === 5 ? 1.1 : 0.95); break;
        case "fallen": whoosh(t, 0.9, 0.9, -1); for (let i = 0; i < 7; i++) klick(t + 0.2 + rnd() * 0.6, 0.35, 1500); break;
        case "flatline": { const o = ctx.createOscillator(); o.frequency.value = 988; const g = ctx.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(0.05, t + 0.01); g.gain.setValueAtTime(0.05, t + 0.14); g.gain.linearRampToValueAtTime(0.0001, t + 0.16); an(o, g, sfx); o.start(t); o.stop(t + 0.2); break; }
        case "einschlag": break; // im Arrangement
        case "glanz": schimmer(t, 0.9); break;
        case "whoosh": whoosh(t - 0.12, 0.5, 0.7); break;
        case "chip": pluck(t, [62, 65, 67, 69, 72, 74, 77, 79, 81, 84, 86][c.wert % 11], 0.8, ((c.wert % 3) - 1) * 0.5, 0.2); klick(t, 0.2); break;
        case "wisch": whoosh(t, T(8) + 0.02, 0.85, 1); break;
        case "zeit": zeitSchlag(t); break;
        case "zeitLeise": klappen(t + 0.12, 7, 0.36); glocke(t, mtof(86), 0.2, sfx, 0.4); break;
        case "mitteilung": ding(t); break;
        case "oeffnen": whoosh(t, 0.3, 0.45, 1); break;
        case "marke": pop(t, c.wert ?? 0, 0.7); break;
        case "flug": whoosh(t, 0.66, 0.7, 1); break;
        case "uhr": piep(t, 2); break;
        case "senden": senden(t); break;
        case "tippen": tippen(t); break;
        case "empfangen": empfangen(t); break;
        case "gleiten": whoosh(t, 0.4, 0.45, -1); break;
        case "heben": whoosh(t, 0.55, 0.6, 1); break;
        case "klick": klick(t, 0.8, 2500); break;
        case "schrumpfen": runter(t); break;
        case "pop": pop(t, c.wert ?? 0, 0.85); break;
        case "ausloeser": ausloeser(t); break;
        case "sog": sog(t); break;
        case "alarm": alarm(t); break;
        case "runter": runter(t); break;
        case "zeichnen": zeichnen(t, T(c.wert ?? 50)); break;
        case "schnitt": schnitt(t, c.wert ?? 0); break;
        case "raster": schimmer(t, 1); becken(t, 0.6); break;
        case "karte": whoosh(t - 0.1, 0.35, 0.4); glocke(t, mtof([74, 77, 81][c.wert % 3]), 0.5, sfx, 0.6); break;
        case "knopf": [74, 78, 81, 86].forEach((m, i) => glocke(t + i * 0.06, mtof(m), 0.45, sfx, 0.5)); break;
        default: break;
      }
    }
    } // Ende des langen Arrangements

    // Ende: sanft auf null in den letzten 0.4 s
    master.gain.setValueAtTime(PEGEL, ende - 0.45);
    master.gain.linearRampToValueAtTime(0.0001, ende - 0.02);

    const buf = await ctx.startRendering();
    // Kennzahlen
    const L = buf.getChannelData(0), R = buf.getChannelData(1);
    let peak = 0, sum = 0;
    for (let i = 0; i < L.length; i++) { const a = Math.max(Math.abs(L[i]), Math.abs(R[i])); if (a > peak) peak = a; sum += L[i] * L[i] + R[i] * R[i]; }
    const rms = Math.sqrt(sum / (2 * L.length));
    window.__puffer = buf;
    return { peak, peakDb: 20 * Math.log10(peak), rmsDb: 20 * Math.log10(rms), sekunden: buf.duration };
  };

  /**
   * Normiert auf `zielDb` Spitze und schreibt ein 24-bit-WAV (Download).
   * `ausgleichS`: so viele Sekunden am Anfang weglassen (hinten mit Stille
   * auffuellen). Die zwei DynamicsCompressor der Summe (Glue, Limiter) schauen
   * in Chromium je 6 ms voraus und verzoegern damit alles um 12.0 ms (gemessen:
   * Sprung bei 0.100 s kommt bei 0.112 s an). Der Reel gleicht das aus; die
   * lange Fassung bleibt, wie sie ist (0).
   */
  window.speichere = function (zielDb, name, ausgleichS = 0) {
    const buf = window.__puffer;
    const roh = [buf.getChannelData(0), buf.getChannelData(1)];
    const k = Math.round(ausgleichS * SR);
    const [L, R] = k > 0 ? roh.map((c) => { const x = new Float32Array(c.length); x.set(c.subarray(k)); return x; }) : roh;
    let peak = 0;
    for (let i = 0; i < L.length; i++) peak = Math.max(peak, Math.abs(L[i]), Math.abs(R[i]));
    const g = Math.pow(10, zielDb / 20) / peak;
    const n = L.length, bytes = 3;
    const ab = new ArrayBuffer(44 + n * 2 * bytes);
    const v = new DataView(ab);
    const w = (o, s) => { for (let i = 0; i < s.length; i++) v.setUint8(o + i, s.charCodeAt(i)); };
    w(0, "RIFF"); v.setUint32(4, 36 + n * 2 * bytes, true); w(8, "WAVE"); w(12, "fmt "); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 2, true);
    v.setUint32(24, SR, true); v.setUint32(28, SR * 2 * bytes, true); v.setUint16(32, 2 * bytes, true); v.setUint16(34, 8 * bytes, true); w(36, "data"); v.setUint32(40, n * 2 * bytes, true);
    let o = 44;
    for (let i = 0; i < n; i++) {
      for (const ch of [L, R]) {
        const x = Math.max(-1, Math.min(1, ch[i] * g));
        const iv = Math.round(x * 8388607);
        v.setUint8(o, iv & 255); v.setUint8(o + 1, (iv >> 8) & 255); v.setUint8(o + 2, (iv >> 16) & 255);
        o += 3;
      }
    }
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([ab], { type: "audio/wav" }));
    a.download = name;
    document.body.appendChild(a);
    a.click();
    return g;
  };
})();
