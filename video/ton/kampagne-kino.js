/*
 * Musik für KINO-LA-1 «Kopfhörer rein» (video/KAMPAGNE.md): hell, treibend,
 * Indie mit gezupften Gitarren, um 167 BPM (die Vorlage von Runna liegt bei 178).
 *
 * Das Raster: ein Schlag 0.36 s = genau 9 Bilder bei 25 fps, also liegt jeder
 * Schlag auf einem ganzen Bild. Der Drop sitzt auf dem Tastendruck der Uhr
 * (1.80 s, Bild 45); jeder Schnitt im Drehbuch liegt auf einem Schlag
 * (video/kampagne/videos-kino.mjs, `takt`; die Prüfung hält beides gleich).
 *
 *   0 bis Drop     gedämpft, leise: die Musik im Kopfhörer, der noch nicht im Ohr ist
 *   Schlag 0       Drop: E-Dur, Bassdrum, Snare, Tamburin, Bass in Achteln, Gitarren
 *   Schlag 8       H-Dur
 *   Schlag 16      cis-Moll
 *   Schlag 20–24   Atempause (die Supertotale): nur Gitarre und Fläche, ein Anstieg
 *   Schlag 24      wieder voll, A-Dur (das Lachen in die Linse)
 *   Schlag 32      Stopp: nur das Spritzen der Pfütze (Originalton)
 *   Schlag 34      Schriftzug: Schlag, E-Dur, die zwei Glocken der Serie (E6, H6)
 *   ab Schlag 37   Endkarte, die Glocken klingen aus
 *
 * Die Gitarre ist eine gezupfte Saite nach Karplus-Strong, im Browser
 * gerechnet: keine Samples, keine Lizenzfrage, auch nicht in Anzeigen.
 * Aufruf über baue([], sekunden, { bpm, arrangement: "kampagneKinoHell", drop, … }).
 */
(function () {
  window.kampagneKinoHell = function (w, cues, sekunden, opt) {
    const { ctx, SR, SCHLAG, mtof, rnd, hk, an, send, panner, saett, rauschQuelle, musik, musikFilter, drums } = w;
    const DROP = opt.drop; // Sekunden
    const t = (k) => DROP + k * SCHLAG; // Schlag k nach dem Drop
    const ENDE = sekunden;

    // ── Gitarre: Karplus-Strong ───────────────────────────
    const saiten = new Map();
    function saite(freq, dauer, hell) {
      const schl = `${freq.toFixed(2)}|${dauer}|${hell}`;
      if (saiten.has(schl)) return saiten.get(schl);
      const n = Math.floor(SR * dauer);
      const buf = ctx.createBuffer(1, n, SR);
      const d = buf.getChannelData(0);
      const N = Math.max(2, Math.round(SR / freq));
      const zeile = new Float32Array(N);
      // Anschlag: Rauschen, leicht geglättet (Plektrum statt Draht)
      let z = 0;
      for (let i = 0; i < N; i++) { z = z * 0.35 + (rnd() * 2 - 1) * 0.65; zeile[i] = z; }
      const daempf = Math.pow(0.5, 1 / (SR * (0.9 + 0.6 * hell))); // Abklingen über rund eine Sekunde
      let j = 0;
      for (let i = 0; i < n; i++) {
        const a = zeile[j], b = zeile[(j + 1) % N];
        d[i] = a;
        zeile[j] = daempf * (hell * a + (1 - hell) * 0.5 * (a + b));
        j = (j + 1) % N;
      }
      // weicher Ausklang am Ende des Puffers
      const aus = Math.min(n, Math.floor(SR * 0.05));
      for (let i = 0; i < aus; i++) d[n - 1 - i] *= i / aus;
      const korrektur = freq / (SR / N); // Stimmung: N ist ganzzahlig
      const r = { buf, korrektur };
      saiten.set(schl, r);
      return r;
    }
    const gitarreBus = ctx.createGain(); gitarreBus.gain.value = 0.55;
    const gHP = ctx.createBiquadFilter(); gHP.type = "highpass"; gHP.frequency.value = 110;
    const gLP = ctx.createBiquadFilter(); gLP.type = "lowpass"; gLP.frequency.value = 5600;
    an(gitarreBus, gHP, saett(1.4), gLP, musik); send(gLP, 0.22, 0.12);
    /** Eine gezupfte Note. */
    function zupf(zeit, note, vel = 1, pan = 0, dauer = 1.4, hell = 0.55) {
      if (zeit < 0 || zeit >= ENDE) return;
      const { buf, korrektur } = saite(mtof(note), dauer, hell);
      const s = ctx.createBufferSource(); s.buffer = buf; s.playbackRate.value = korrektur;
      const g = ctx.createGain(); g.gain.value = 0.5 * vel;
      // Haas-Breite: rechts 11 ms später
      const l = panner(Math.max(-1, pan - 0.35)), r = panner(Math.min(1, pan + 0.35));
      const dl = ctx.createDelay(0.05); dl.delayTime.value = 0.011;
      an(s, g); g.connect(l); l.connect(gitarreBus); g.connect(dl); dl.connect(r); r.connect(gitarreBus);
      s.start(zeit); s.stop(Math.min(ENDE, zeit + dauer));
    }
    /** Ein Akkord, angeschlagen: ab = von tief nach hoch, auf = umgekehrt. */
    function strum(zeit, noten, vel = 1, ab = true, dauer = 1.2) {
      const folge = ab ? noten : [...noten].reverse();
      folge.forEach((n, i) => zupf(zeit + i * 0.009, n, vel * (ab ? 1 : 0.75) * (0.85 + 0.15 * rnd()), (i / (folge.length - 1) - 0.5) * 0.6, dauer, 0.62));
    }
    /** Gedämpfter Anschlag («tschk»): kurz, perkussiv. */
    function tschk(zeit, vel = 1) {
      if (zeit < 0 || zeit >= ENDE) return;
      const n = rauschQuelle(zeit, 0.05); const bp = ctx.createBiquadFilter(); bp.type = "bandpass"; bp.frequency.value = 2600; bp.Q.value = 1.1;
      const g = ctx.createGain(); hk(g, zeit, 0.001, 0.06 * vel, 0.035); an(n, bp, g, panner(-0.2), gitarreBus);
    }

    // ── Schlagzeug ────────────────────────────────────────
    function snare(zeit, vel = 1) {
      if (zeit < 0 || zeit >= ENDE) return;
      const n = rauschQuelle(zeit, 0.22); const bp = ctx.createBiquadFilter(); bp.type = "bandpass"; bp.frequency.value = 1900; bp.Q.value = 0.65;
      const g = ctx.createGain(); hk(g, zeit, 0.001, 0.5 * vel, 0.17); an(n, bp, g, drums); send(g, 0.28);
      const o = ctx.createOscillator(); o.type = "triangle"; o.frequency.setValueAtTime(205, zeit); o.frequency.exponentialRampToValueAtTime(170, zeit + 0.06);
      const go = ctx.createGain(); hk(go, zeit, 0.001, 0.42 * vel, 0.08); an(o, go, drums); o.start(zeit); o.stop(zeit + 0.15);
    }
    function tamburin(zeit, vel = 1) {
      if (zeit < 0 || zeit >= ENDE) return;
      for (let i = 0; i < 3; i++) {
        const n = rauschQuelle(zeit + i * 0.006, 0.08); const hp = ctx.createBiquadFilter(); hp.type = "highpass"; hp.frequency.value = 6500;
        const pk = ctx.createBiquadFilter(); pk.type = "peaking"; pk.frequency.value = 9000; pk.gain.value = 5;
        const g = ctx.createGain(); hk(g, zeit + i * 0.006, 0.001, (0.07 - i * 0.015) * vel, 0.07); an(n, hp, pk, g, panner(0.55), drums);
      }
    }

    // ── Harmonie ──────────────────────────────────────────
    // E-Dur: E · H · cis · A. Stimmlagen wie auf der Gitarre (offene Griffe).
    const AK = {
      E: { bass: 28, strum: [40, 47, 52, 56, 59, 64], riff: [64, 68, 71, 68, 64, 68, 71, 73] },
      H: { bass: 35, strum: [47, 54, 59, 63, 66], riff: [63, 66, 71, 66, 63, 66, 71, 73] },
      cis: { bass: 37, strum: [49, 56, 61, 64, 68], riff: [64, 68, 73, 68, 64, 68, 73, 75] },
      A: { bass: 33, strum: [45, 52, 57, 61, 64], riff: [64, 69, 73, 69, 64, 69, 73, 76] },
    };

    /** Der volle Groove über acht Schläge ab Schlag k (zwei Takte zu je vier Schlägen). */
    function groove(k0, akkord, schlaege = 8, art = "voll") {
      const A = AK[akkord];
      for (let k = k0; k < k0 + schlaege; k++) {
        const zt = t(k);
        if (zt < 0) continue;
        const imTakt = (k - k0) % 4;
        if (imTakt === 0 || imTakt === 2) w.kick(zt, imTakt === 0 ? 1 : 0.88);
        if (imTakt === 1 || imTakt === 3) snare(zt, imTakt === 3 ? 1 : 0.92);
        w.hat(zt, 0.45, false, -0.25); w.hat(zt + SCHLAG / 2, 0.8, false, 0.3);
        tamburin(zt + SCHLAG / 2, 0.9);
        // Bass in Achteln, auf der Eins etwas stärker
        w.bass(zt, SCHLAG / 2 - 0.02, A.bass + 12, imTakt === 0 ? 0.95 : 0.8);
        w.bass(zt + SCHLAG / 2, SCHLAG / 2 - 0.02, A.bass + 12, 0.72);
        // Rhythmusgitarre: Ab auf dem Schlag, Auf auf der Achtel, dazwischen gedämpft
        strum(zt, A.strum, 0.55, true, 0.5);
        if (art === "voll") strum(zt + SCHLAG / 2, A.strum.slice(-3), 0.4, false, 0.3); else tschk(zt + SCHLAG / 2, 0.8);
        // Lead: der Riff in Vierteln, eine Oktave hoch, mit Echo
        zupf(zt, A.riff[(k - k0) % 8] + 12, (k - k0) % 4 === 0 ? 0.85 : 0.65, ((k - k0) % 2 ? 0.45 : -0.45), 1.1, 0.7);
      }
    }

    // ── Vor dem Drop: gedämpft, wie aus dem Kopfhörer ─────
    musikFilter.frequency.setValueAtTime(420, 0);
    musikFilter.frequency.setValueAtTime(420, DROP - 0.01);
    musikFilter.frequency.exponentialRampToValueAtTime(20000, DROP + 0.004);
    musik.gain.setValueAtTime(0.22, 0);
    musik.gain.setValueAtTime(0.22, DROP - 0.01);
    musik.gain.linearRampToValueAtTime(0.62, DROP + 0.004);
    groove(-5, "A", 5, "leicht"); // die fünf Schläge vor dem Drop (ab 0 s), gedämpft

    // ── Drop und Lauf ─────────────────────────────────────
    w.becken(t(0), 1.0, 2.0);
    strum(t(0), AK.E.strum, 1.0, true, 1.6);
    groove(0, "E");
    groove(8, "H");
    groove(16, "cis", 4);

    // ── Atempause: Schlag 20–24, die Supertotale ─────────
    strum(t(20), AK.A.strum, 0.9, true, 2.0);
    w.pad(t(20), 4 * SCHLAG, [57, 64, 69, 73, 76], 0.9, 900, 4200);
    for (let k = 20; k < 24; k++) zupf(t(k), AK.A.riff[k - 20] + 12, 0.7, (k % 2 ? 0.45 : -0.45), 1.6, 0.7);
    w.riser(t(21), t(24), 0.55);
    w.rueckwaerts(t(22.5), t(24), 0.8);

    // ── Wieder voll: das Lachen in die Linse ─────────────
    w.becken(t(24), 1.0, 2.2);
    w.kick(t(24), 1.05);
    strum(t(24), AK.A.strum, 1.0, true, 1.4);
    groove(24, "A");

    // ── Stopp bei Schlag 32, Schriftzug bei Schlag 34 ────
    // Vor dem Stopp ein kurzer Wirbel, dann nichts: das Spritzen kommt aus dem Originalton.
    w.wirbel(t(31.25), t(32) - 0.01);
    const slam = t(34);
    w.kick(slam, 1.15);
    w.becken(slam, 1.1, 3.0);
    w.einschlag(slam, 0.8);
    strum(slam, [40, 47, 52, 56, 59, 64], 1.15, true, 3.0);
    strum(slam + 0.02, [52, 59, 64, 68, 71, 76], 0.75, true, 3.0);
    w.stab(slam, [52, 56, 59, 64], 0.6);
    w.bass(slam, 1.2, 28 + 12, 1.0);
    // Die Signatur der Serie: E6 und H6
    w.glocke(slam + 0.02, mtof(88), 0.75, musik, 0.6);
    w.glocke(slam + 0.15, mtof(95), 0.62, musik, 0.7);
    w.pad(t(35), ENDE - t(35), [52, 59, 64, 68, 71], 0.55, 1800, 900);
    // Auf der Endkarte noch einmal die Glocken, leiser
    w.glocke(t(37), mtof(88), 0.45, musik, 0.7);
    w.glocke(t(37) + 0.13, mtof(95), 0.38, musik, 0.75);
    // Das Ausblenden der letzten 0.45 s macht synth.js für jedes Arrangement.
  };
})();
