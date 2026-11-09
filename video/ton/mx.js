/*
 * Der eigene Ton des ersten Motocross-Reels (MX.md): ein Phonk-Groove in
 * e-Moll, eigene Kuhglocken-Melodie und eigener Pfeif-Lead, im Tempo und
 * Raster der Musik des Filmers (151 BPM, Schlag 0 bei 0.11 s, Drop 6.07 s,
 * Phrasen 6.07 / 12.43 / 18.79 / 25.15). So liegen die Schnitte des Videos
 * weiter auf Schlaegen, auch wenn der Originalton nicht verwendet werden darf
 * (ein Firmenkonto bekommt auf Instagram nur die Sound Collection, GLEICHE-FRAGE.md).
 * Stil ja, fremde Melodie nein: die Melodie des Originals ist hier nicht
 * nachgebaut (URG Art. 11).
 *
 * Aufruf ueber baue(cues, sekunden, { bpm, arrangement: "mxPhonk", erster, drop, phrasen, karten }).
 * Dazu kurze Klaenge, wenn eine Karte aufgeht (Klick und Luftzug).
 */
(function () {
  window.mxPhonk = function (w, _cues, sekunden, opt) {
    const { ctx, SCHLAG, hk, an, send, saett, rauschQuelle, mtof, musik, musikFilter, drums, pump, sfx } = w;
    const ERST = opt.erster; // Zeit von Schlag 0
    const S = (b) => ERST + b * SCHLAG; // Schlag -> Sekunde
    const X = SCHLAG / 4; // Sechzehntel
    const TAKT0 = -1; // der erste volle Takt beginnt auf Schlag -1 (Akkordwechsel 2.89 = Schlag 7, Drop = Schlag 15)
    const taktStart = (k) => S(TAKT0 + 4 * k);
    const ENDE = sekunden;

    // ── Instrumente (eigene Fassungen, angelehnt an ton/gleiche-frage-stile.js) ──
    function kickDruck(t, vel = 1) {
      w.kick(t, vel);
      const o = ctx.createOscillator(); o.frequency.setValueAtTime(62, t); o.frequency.exponentialRampToValueAtTime(38, t + 0.22);
      const g = ctx.createGain(); hk(g, t, 0.003, 0.5 * vel, 0.24); an(o, g, saett(2), drums); o.start(t); o.stop(t + 0.32);
    }
    function shaker(t, vel = 1, pan = 0) {
      const n = rauschQuelle(t, 0.05); const hp = ctx.createBiquadFilter(); hp.type = "highpass"; hp.frequency.value = 7500;
      const p = ctx.createStereoPanner(); p.pan.value = pan;
      const g = ctx.createGain(); hk(g, t, 0.002, 0.11 * vel, 0.03); an(n, hp, g, p, drums);
    }
    function bass808(t, dauer, note, vel = 1, gleitVon = 0, halten = 0.6) {
      const o = ctx.createOscillator(); o.type = "sine";
      const ziel = mtof(note);
      o.frequency.setValueAtTime(gleitVon ? mtof(gleitVon) : ziel * 1.8, t);
      o.frequency.exponentialRampToValueAtTime(ziel, t + (gleitVon ? 0.12 : 0.035));
      const lp = ctx.createBiquadFilter(); lp.type = "lowpass"; lp.frequency.value = 1100;
      const g = ctx.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(0.5 * vel, t + 0.006);
      g.gain.setValueAtTime(0.5 * vel, t + dauer * halten); g.gain.exponentialRampToValueAtTime(0.0001, t + dauer);
      an(o, saett(3.4), lp, g, pump); o.start(t); o.stop(t + dauer + 0.05);
    }
    function kuhglocke(t, note, vel = 1, dauer = 0.16) {
      const f = mtof(note);
      const bp = ctx.createBiquadFilter(); bp.type = "bandpass"; bp.frequency.value = f * 1.25; bp.Q.value = 1.3;
      const g = ctx.createGain(); hk(g, t, 0.001, 0.15 * vel, dauer);
      [1, 1.48].forEach((r) => { const o = ctx.createOscillator(); o.type = "square"; o.frequency.value = f * r; o.connect(bp); o.start(t); o.stop(t + dauer + 0.05); });
      an(bp, saett(1.4), g, musik); send(g, 0.14, 0.18);
    }
    /** Der Pfeif-Lead der dritten Phrase: fast ein Sinus, mit Vibrato und Gleiten in den Ton. */
    function pfeife(t, note, dauer, vel = 1, vonNote = 0) {
      const o = ctx.createOscillator(); o.type = "triangle";
      o.frequency.setValueAtTime(mtof(vonNote || note - 1), t); o.frequency.exponentialRampToValueAtTime(mtof(note), t + 0.08);
      const vib = ctx.createOscillator(); vib.frequency.value = 5.6; const vg = ctx.createGain(); vg.gain.setValueAtTime(0, t); vg.gain.linearRampToValueAtTime(mtof(note) * 0.012, t + dauer * 0.5);
      vib.connect(vg); vg.connect(o.frequency);
      const lp = ctx.createBiquadFilter(); lp.type = "lowpass"; lp.frequency.value = 3200;
      const g = ctx.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(0.046 * vel, t + 0.05);
      g.gain.setValueAtTime(0.04 * vel, t + dauer * 0.8); g.gain.linearRampToValueAtTime(0.0001, t + dauer);
      an(o, lp, g, musik); send(g, 0.35, 0.3);
      o.start(t); o.stop(t + dauer + 0.05); vib.start(t); vib.stop(t + dauer + 0.05);
    }

    // e-Moll: Em C D Bm (808 Grundtoene), eigene Kuhglocken-Melodie in Sechzehnteln, zwei Takte
    const GRUND = [40, 36, 38, 35];
    const GLOCKE = [
      [76, 0, 0, 79, 0, 76, 0, 74, 76, 0, 0, 79, 0, 81, 79, 0],
      [83, 0, 0, 81, 0, 79, 0, 76, 74, 0, 0, 76, 0, 71, 0, 74],
    ];
    // Pfeif-Lead, je Takt (Note, Laenge in Schlaegen), vier Takte
    const LEAD = [
      [[88, 2], [86, 2]],
      [[84, 3.5]],
      [[86, 2], [83, 2]],
      [[88, 4]],
    ];

    /** Welche Note der Lead im Takt k auf Schlag b haelt (0, wenn keiner). */
    function leadNote(k, b) {
      let a = 0;
      for (const [note, laenge] of LEAD[((k % 4) + 4) % 4]) {
        if (b >= a && b < a + laenge) return note;
        a += laenge;
      }
      return 0;
    }

    /** Ein Takt ab Takt k. `teile`: welche Spuren laufen. */
    function takt(k, teile) {
      const t0 = taktStart(k);
      const akk = ((k % 4) + 4) % 4;
      for (let x = 0; x < 16; x++) {
        const t = t0 + x * X;
        if (t < 0 || t >= ENDE) continue;
        if (teile.kick && [0, 3, 6, 8, 10].includes(x)) kickDruck(t, x === 0 || x === 8 ? 1 : 0.8);
        if (teile.klatsch && (x === 4 || x === 12)) w.klatsch(t, 0.8);
        if (teile.hats) shaker(t, (x % 2 ? 0.55 : 1) * (teile.hats === "leise" ? 0.55 : 1), x % 2 ? 0.3 : -0.3);
        if (teile.bass && (x === 0 || x === 8 || (teile.bass === "voll" && x === 14)))
          bass808(t, x === 14 ? X * 2 : SCHLAG * 1.9, x === 14 ? GRUND[(akk + 1) % 4] : GRUND[akk], teile.bass === "leise" ? 0.55 : 0.85, x === 0 && akk === 0 ? 47 : 0);
        if (teile.glocke) {
          const n = GLOCKE[k % 2][x];
          const l = teile.lead ? leadNote(k, x / 4) : 0;
          const reibt = l && [1, 11].includes((((n - l) % 12) + 12) % 12);
          if (n && !reibt) kuhglocke(t, n + (teile.glocke === "hoch" ? 12 : 0), (x % 4 === 0 ? 1 : 0.8) * (teile.glocke === "intro" ? 1.35 : 1));
        }
      }
      if (teile.lead) {
        let b = 0;
        for (const [note, laenge] of LEAD[((k % 4) + 4) % 4]) {
          const t = t0 + b * SCHLAG;
          if (t < ENDE) pfeife(t, note, Math.min(laenge * SCHLAG * 0.96, ENDE - t), 1);
          b += laenge;
        }
      }
    }

    // --ohne-musik: nur die Klaenge der Karten (in Instagram kommt ein Titel der Sound Collection darunter)
    if (!opt.ohneMusik) {
      // ── Arrangement (Takt 0 = -0.29 s; Drop = Takt 4; Phrasen 4, 8, 12, 16) ──
      // Intro: Glocke gefiltert und leise, ab dem Akkordwechsel (Takt 2) ein Kick auf der Eins
      // Der Haken (0–2.89 s) darf nicht stumm sein: wer mit Ton scrollt, hoert sofort den Groove,
      // rund 7 LU unter dem Drop wie im Original des Filmers
      for (let k = 0; k < 4; k++) takt(k, { glocke: "intro", hats: k >= 2 ? 1 : "leise" });
      for (let k = 0; k < 4; k++) {
        // Takt 0 beginnt vor dem Video (-0.29 s): dort setzt alles auf dem ersten hoerbaren Schlag (0.11 s) ein
        const t0 = Math.max(taktStart(k), S(0));
        kickDruck(t0, k >= 2 ? 0.7 : 0.5);
        if (k >= 2) kickDruck(taktStart(k) + 2 * SCHLAG, 0.6);
        bass808(t0, taktStart(k) + SCHLAG * 3.6 - t0, GRUND[k % 4], k >= 2 ? 0.38 : 0.28, 0, 0.85);
      }
      w.riser(taktStart(3), opt.drop - 0.02, 0.9);
      w.rueckwaerts(opt.drop - SCHLAG, opt.drop - 0.015, 0.85);
      musikFilter.frequency.setValueAtTime(2200, 0);
      musikFilter.frequency.setValueAtTime(2200, taktStart(2));
      musikFilter.frequency.exponentialRampToValueAtTime(5200, opt.drop - 0.04);
      musikFilter.frequency.setValueAtTime(20000, opt.drop);
      // Drop und erste Phrase
      w.einschlag(opt.drop, 0.8);
      for (let k = 4; k < 8; k++) takt(k, { kick: 1, klatsch: 1, hats: 1, bass: k === 7 ? "leise" : 1, glocke: 1 });
      // zweite Phrase: die Glocke eine Oktave hoeher in der zweiten Haelfte, der letzte Takt duenner
      for (let k = 8; k < 12; k++) takt(k, { kick: 1, klatsch: 1, hats: 1, bass: k === 11 ? "leise" : "voll", glocke: k >= 10 ? "hoch" : 1 });
      w.riser(taktStart(11) + 2 * SCHLAG, taktStart(12) - 0.02, 0.6);
      // dritte Phrase: der Pfeif-Lead kommt dazu
      w.becken(taktStart(12), 0.7);
      for (let k = 12; k < 16; k++) takt(k, { kick: 1, klatsch: 1, hats: 1, bass: k === 15 ? "leise" : "voll", glocke: 1, lead: 1 });
      // vierte Phrase und Schluss: voll bis zum letzten Takt, dann ein letzter Schlag, der ausklingt
      w.becken(taktStart(16), 0.75);
      for (let k = 16; k < 18; k++) takt(k, { kick: 1, klatsch: 1, hats: 1, bass: "voll", glocke: 1, lead: 1 });
      const letzter = taktStart(18);
      kickDruck(letzter, 1.05);
      bass808(letzter, ENDE - letzter, GRUND[2], 0.95, 47);
      kuhglocke(letzter, 88, 1, 0.5);
      w.becken(letzter, 0.8, 1.6);
      for (let x = 0; x < 8; x++) shaker(letzter + x * X * 2, 0.5, x % 2 ? 0.3 : -0.3);
      // Ausblenden auf den letzten 0.25 s (das Video endet bei 29.8 s mit einem schwarzen Bild)
      const basis = 0.62;
      musik.gain.setValueAtTime(basis, ENDE - 0.3);
      musik.gain.linearRampToValueAtTime(0.0001, ENDE - 0.02);
      sfx.gain.setValueAtTime(0.85, ENDE - 0.3);
      sfx.gain.linearRampToValueAtTime(0.0001, ENDE - 0.02);
    }

    // ── Die Karten: ein Klick und ein kurzer Luftzug, wenn eine aufgeht ──
    // Der Klick liegt auf der naechsten Sechzehntel, wenn die bis 90 ms nach dem Schnitt kommt
    // (13.16 → 13.22, 18.04 → 18.09, 23.52 → 23.55 s): sonst klingt er als Doppelschlag mit der Bassdrum.
    const aufSchlag = (t) => {
      // die naechste Sechzehntel AB dem Schnitt, hoechstens 90 ms spaeter (nie vor dem Bild);
      // ohne Musik gibt es kein Raster, dort bleibt der Klick auf dem Schnitt
      if (opt.ohneMusik) return t;
      const s = ERST + Math.ceil((t - ERST - 1e-6) / X) * X;
      return s - t <= 0.09 ? s : t;
    };
    // Pop in e-Moll (E5, G5, B5) statt der festen Stufen aus synth.js
    const POP = [76, 79, 83];
    function popMoll(t, i, vol) {
      const f0 = mtof(POP[i % POP.length]);
      const o = ctx.createOscillator(); o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(f0 * 1.5, t + 0.04);
      const g = ctx.createGain(); hk(g, t, 0.002, 0.2 * vol, 0.08); an(o, g, sfx); send(g, 0.15); o.start(t); o.stop(t + 0.12);
    }
    (opt.karten || []).forEach((t, i) => {
      if (t <= 0.05) return; // der Haken steht ab Bild 0, ohne Klang
      const k = aufSchlag(t);
      w.whoosh(Math.max(0, t - 0.2), 0.32, opt.ohneMusik ? 0.45 : 0.8, i % 2 ? -1 : 1);
      w.klick(k, 0.9, 3000);
      if (!opt.ohneMusik) popMoll(k + 0.01, i, 0.55); // der Pop hat eine Tonhoehe, die mit einem fremden Titel kaeme
    });
  };
})();
