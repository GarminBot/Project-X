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
 * Dazu KINO-LA-5 «Ziel zuerst» (kampagneKinoZiel, unten): Musik nur im Ziel, Stille im Training.
 */
(function () {
  /**
   * Die Instrumente beider Arrangements: Gitarre (Karplus-Strong), gedämpfter
   * Anschlag, Snare, Tamburin. `sends`: Hall und Echo der Gitarre, Hall der Snare.
   * «Ziel zuerst» nimmt 0: Beim harten Schnitt ins Training soll nichts nachklingen.
   */
  function kinoInstrumente(w, ENDE, sends) {
    const { ctx, SR, mtof, rnd, hk, an, send, panner, saett, rauschQuelle, musik, drums } = w;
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
    an(gitarreBus, gHP, saett(1.4), gLP, musik); send(gLP, sends.hall, sends.echo);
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
      const g = ctx.createGain(); hk(g, zeit, 0.001, 0.5 * vel, 0.17); an(n, bp, g, drums); send(g, sends.snareHall);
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
    return { zupf, strum, tschk, snare, tamburin };
  }

  // E-Dur: E · H · cis · A. Stimmlagen wie auf der Gitarre (offene Griffe).
  const AK = {
    E: { bass: 28, strum: [40, 47, 52, 56, 59, 64], riff: [64, 68, 71, 68, 64, 68, 71, 73] },
    H: { bass: 35, strum: [47, 54, 59, 63, 66], riff: [63, 66, 71, 66, 63, 66, 71, 73] },
    cis: { bass: 37, strum: [49, 56, 61, 64, 68], riff: [64, 68, 73, 68, 64, 68, 73, 75] },
    A: { bass: 33, strum: [45, 52, 57, 61, 64], riff: [64, 69, 73, 69, 64, 69, 73, 76] },
  };

  window.kampagneKinoHell = function (w, cues, sekunden, opt) {
    const { ctx, SR, SCHLAG, mtof, rnd, hk, an, send, panner, saett, rauschQuelle, musik, musikFilter, drums } = w;
    const DROP = opt.drop; // Sekunden
    const t = (k) => DROP + k * SCHLAG; // Schlag k nach dem Drop
    const ENDE = sekunden;

    const { zupf, strum, tschk, snare, tamburin } = kinoInstrumente(w, ENDE, { hall: 0.22, echo: 0.12, snareHall: 0.28 });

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

  /*
   * KINO-LA-5 «Ziel zuerst»: Die Musik läuft durch, aber man hört sie nur im Ziel.
   * Jeder Schnitt ins Training schneidet Musik und Publikum hart weg, dort bleiben
   * Atem und Regen. Ab `stille` (die Zeitlupe) ist alles still bis auf einen
   * Herzschlag, ab `zurueck` kommen Publikum und Musik mit voller Wucht zurück,
   * bei `schriftzug` der Schlag mit den zwei Glocken der Serie.
   * 125 BPM, ein Schlag 0.48 s = 12 Bilder; die Schnitte liegen auf Sechzehnteln
   * (0.12 s = 3 Bilder). Die Abschnitte (Ziel, Training, Endkarte) kommen aus dem
   * Drehbuch (opt.abschnitte). Publikum und Training sind hier Platzhalter für die
   * Hörprobe: Im fertigen Video kommt beides aus dem Originalton.
   */
  window.kampagneKinoZiel = function (w, cues, sekunden, opt) {
    const { ctx, SCHLAG, mtof, rnd, hk, an, panner, rauschQuelle, musik, master } = w;
    const ENDE = sekunden;
    const T = opt.takt;
    const A = [...opt.abschnitte].sort((x, y) => x.von - y.von);
    const Z = A.filter((x) => x.art === "ziel");
    const TR = A.filter((x) => x.art === "training");
    const { zupf, strum, snare, tamburin } = kinoInstrumente(w, ENDE, { hall: 0, echo: 0, snareHall: 0 });

    // ── Drei Welten und ihre Tore ─────────────────────────
    const publikum = ctx.createGain(); publikum.gain.value = 0; publikum.connect(master);
    const training = ctx.createGain(); training.gain.value = 0; training.connect(master);
    const M = 0.62;
    const ereignisse = new Map(); // Zeit -> { musik, publikum, training }
    // Publikum je Ziel-Shot (Drehbuch: Ziel 4 «Schrei», Ziel 8 «am lautesten»)
    const LAUT = [1, 1, 0.9, 1.15, 1, 0.9, 1, 1.3];
    for (const x of A) {
      ereignisse.set(x.von, {
        musik: x.art === "ziel" || x.art === "ende" ? M : 0,
        publikum: x.art === "ziel" ? LAUT[Z.indexOf(x)] ?? 1 : x.art === "ende" ? 0.2 : 0,
        training: x.art === "training" ? 1 : 0,
      });
    }
    ereignisse.set(T.stille, { musik: 0, publikum: 0, training: 0 }); // die Zeitlupe: Stille
    ereignisse.set(T.zurueck, { musik: M * 1.12, publikum: 1.3, training: 0 }); // mit voller Wucht zurück
    ereignisse.set(T.schriftzug, { musik: M, publikum: 0.45, training: 0 }); // Platz für Schlag und Glocken
    const stand = { musik: musik.gain.value, publikum: 0, training: 0 };
    const param = { musik: musik.gain, publikum: publikum.gain, training: training.gain };
    for (const zeit of [...ereignisse.keys()].sort((x, y) => x - y)) {
      const e = ereignisse.get(zeit);
      for (const k of Object.keys(param)) {
        param[k].setValueAtTime(stand[k], Math.max(0, zeit - 0.004));
        param[k].linearRampToValueAtTime(e[k], zeit + 0.002);
        stand[k] = e[k];
      }
    }

    // ── Musik: läuft durch bis zum Schriftzug ────────────
    const FOLGE = ["E", "cis", "A", "H"];
    for (let b = 0; b * SCHLAG < T.schriftzug - 1e-6; b++) {
      const zt = b * SCHLAG;
      const ak = AK[FOLGE[Math.floor(b / 4) % 4]];
      const im = b % 4;
      w.kick(zt, im === 0 ? 1 : 0.9);
      if (im === 1 || im === 3) snare(zt, im === 3 ? 1 : 0.9);
      for (let x = 0; x < 4; x++) w.hat(zt + (x * SCHLAG) / 4, x === 2 ? 0.85 : 0.45, x === 2, x % 2 ? 0.3 : -0.25);
      tamburin(zt + SCHLAG / 2, 0.8);
      w.bass(zt, SCHLAG / 2 - 0.02, ak.bass + 12, im === 0 ? 0.95 : 0.82);
      w.bass(zt + SCHLAG / 2, SCHLAG / 2 - 0.02, ak.bass + 12, 0.72);
      strum(zt, ak.strum, 0.5, true, 0.45);
      strum(zt + SCHLAG / 2, ak.strum.slice(-3), 0.36, false, 0.28);
      zupf(zt, ak.riff[b % 8] + 12, im === 0 ? 0.85 : 0.62, b % 2 ? 0.45 : -0.45, 0.9, 0.7);
      zupf(zt + SCHLAG / 2, ak.riff[(b + 4) % 8] + 12, 0.45, b % 2 ? -0.35 : 0.35, 0.7, 0.7);
    }
    w.becken(T.zurueck, 1.1, 1.8);

    // ── Publikum (Platzhalter für den Originalton) ────────
    function band(t0, t1, freq, q, vol, pan) {
      const dauer = t1 - t0;
      const n = rauschQuelle(t0, dauer);
      const bp = ctx.createBiquadFilter(); bp.type = "bandpass"; bp.frequency.value = freq; bp.Q.value = q;
      const g = ctx.createGain();
      const schritte = Math.max(2, Math.ceil(dauer / 0.12));
      const kurve = new Float32Array(schritte);
      for (let i = 0; i < schritte; i++) kurve[i] = vol * (0.55 + 0.9 * rnd());
      g.gain.setValueCurveAtTime(kurve, t0, dauer);
      an(n, bp, g, panner(pan), publikum);
    }
    band(0, ENDE, 520, 0.7, 0.11, -0.45);
    band(0, ENDE, 1150, 0.9, 0.09, 0.35);
    band(0, ENDE, 2400, 1.1, 0.05, 0);
    for (let t = 0.01; t < ENDE; t += 0.025 + rnd() * 0.05) {
      const n = rauschQuelle(t, 0.03); const bp = ctx.createBiquadFilter(); bp.type = "bandpass"; bp.frequency.value = 1600 + rnd() * 1200; bp.Q.value = 1.2;
      const g = ctx.createGain(); hk(g, t, 0.001, 0.035 * (0.4 + rnd()), 0.018); an(n, bp, g, panner(rnd() * 1.6 - 0.8), publikum);
    }
    function kuhglocke(t, vel = 1, tief = 1) {
      const g = ctx.createGain(); hk(g, t, 0.002, 0.09 * vel, 0.5 * tief);
      const bp = ctx.createBiquadFilter(); bp.type = "bandpass"; bp.frequency.value = 900 / tief; bp.Q.value = 2;
      for (const f of [560, 845]) { const o = ctx.createOscillator(); o.type = "square"; o.frequency.value = f / tief; o.connect(bp); o.start(t); o.stop(t + 0.9); }
      an(bp, g, panner(rnd() * 1.4 - 0.7), publikum);
    }
    for (let t = 0.1; t < ENDE; t += 0.18 + rnd() * 0.3) kuhglocke(t, 0.5 + 0.6 * rnd(), rnd() < 0.3 ? 1.5 : 1);
    function piep(t, f, dauer, ziel, vol) {
      const o = ctx.createOscillator(); o.type = "square"; o.frequency.value = f;
      const g = ctx.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(vol, t + 0.003); g.gain.setValueAtTime(vol, t + dauer - 0.01); g.gain.linearRampToValueAtTime(0.0001, t + dauer);
      an(o, g, ziel); o.start(t); o.stop(t + dauer + 0.02);
    }
    // Die Ereignisse der Ziel-Shots (Reihenfolge wie im Drehbuch)
    if (Z[1]) kuhglocke(Z[1].von, 1.6, 1.4); // Ziel 2: ein grosser Glockenschlag
    if (Z[2]) piep(Z[2].von + 0.02, 2900, 0.08, publikum, 0.14); // Ziel 3: die Zeitmatte
    if (Z[5]) piep(Z[5].von + 0.08, 2400, 0.12, publikum, 0.12); // Ziel 6: Stopp an der Uhr

    // ── Training (Platzhalter): je Shot der Ton aus dem Drehbuch ──
    // Alles läuft über den Bus «training», der nur in den Trainings-Shots offen ist.
    // Die Ereignisse liegen innerhalb der Shots, damit kein Atemzug am Schnitt hängt.
    function atem(t, dauer, f, vol, rauh = 0) {
      const n = rauschQuelle(t, dauer);
      const bp = ctx.createBiquadFilter(); bp.type = "bandpass"; bp.frequency.value = f; bp.Q.value = 1.1;
      const bp2 = ctx.createBiquadFilter(); bp2.type = "bandpass"; bp2.frequency.value = f * 2.3; bp2.Q.value = 2.2;
      const g = ctx.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(vol, t + dauer * 0.3); g.gain.linearRampToValueAtTime(0.0001, t + dauer);
      const g2 = ctx.createGain(); g2.gain.value = 0.5;
      an(n, bp, g, training); an(n, bp2, g2, g);
      if (rauh > 0) { // ein Stöhnen im Ausatmen (stimmhaft, leise)
        const o = ctx.createOscillator(); o.type = "sawtooth"; o.frequency.setValueAtTime(118, t); o.frequency.linearRampToValueAtTime(96, t + dauer);
        const fm = ctx.createBiquadFilter(); fm.type = "bandpass"; fm.frequency.value = 650; fm.Q.value = 3;
        const gs = ctx.createGain(); gs.gain.setValueAtTime(0.0001, t); gs.gain.linearRampToValueAtTime(rauh, t + dauer * 0.35); gs.gain.linearRampToValueAtTime(0.0001, t + dauer);
        an(o, fm, gs, training); o.start(t); o.stop(t + dauer + 0.02);
      }
    }
    function platsch(t, vol = 1) { // ein Schritt im Matsch: dumpfer Aufsatz, nasses Lösen
      const n = rauschQuelle(t, 0.2);
      const lp = ctx.createBiquadFilter(); lp.type = "lowpass"; lp.frequency.value = 700;
      const g = ctx.createGain(); hk(g, t, 0.004, 0.5 * vol, 0.09); an(n, lp, g, training);
      const n2 = rauschQuelle(t + 0.07, 0.1);
      const bp = ctx.createBiquadFilter(); bp.type = "bandpass"; bp.frequency.value = 1300; bp.Q.value = 2.5;
      const g2 = ctx.createGain(); hk(g2, t + 0.07, 0.01, 0.22 * vol, 0.06); an(n2, bp, g2, training);
    }
    function ticken(t) { // eine Wanduhr
      const o = ctx.createOscillator(); o.type = "sine"; o.frequency.value = 2300;
      const g = ctx.createGain(); hk(g, t, 0.0005, 0.3, 0.018); an(o, g, training); o.start(t); o.stop(t + 0.05);
      const n = rauschQuelle(t, 0.01); const bp = ctx.createBiquadFilter(); bp.type = "bandpass"; bp.frequency.value = 3600; bp.Q.value = 5;
      const gn = ctx.createGain(); hk(gn, t, 0.0003, 0.8, 0.006); an(n, bp, gn, training);
    }
    function klick(t) { // die Stirnlampe: Drücken und Einrasten
      for (const [dt, f, v] of [[0, 4200, 0.9], [0.035, 2600, 0.65]]) {
        const n = rauschQuelle(t + dt, 0.01); const bp = ctx.createBiquadFilter(); bp.type = "bandpass"; bp.frequency.value = f; bp.Q.value = 1.5;
        const g = ctx.createGain(); hk(g, t + dt, 0.0005, v, 0.008); an(n, bp, g, training);
      }
    }
    // Zwei Betten mit eigener Lautstärke je Trainings-Shot: Regen und Wind
    const regen = ctx.createGain(); regen.gain.value = 0; regen.connect(training);
    const wind = ctx.createGain(); wind.gain.value = 0; wind.connect(training);
    {
      const n = rauschQuelle(0, ENDE); const bp = ctx.createBiquadFilter(); bp.type = "bandpass"; bp.frequency.value = 5200; bp.Q.value = 0.5;
      const g = ctx.createGain(); g.gain.value = 0.09; an(n, bp, g, regen);
      for (let t = 0; t < ENDE; t += 0.008 + rnd() * 0.02) { // Tropfen
        const d = rauschQuelle(t, 0.006); const hp = ctx.createBiquadFilter(); hp.type = "bandpass"; hp.frequency.value = 2200 + rnd() * 3500; hp.Q.value = 3;
        const gd = ctx.createGain(); hk(gd, t, 0.0004, 0.12 * rnd(), 0.004); an(d, hp, gd, panner(rnd() * 1.6 - 0.8), regen);
      }
      const nw = rauschQuelle(0, ENDE); const lp = ctx.createBiquadFilter(); lp.type = "lowpass"; lp.Q.value = 2;
      const schritte = Math.ceil(ENDE / 0.1); const kurve = new Float32Array(schritte);
      for (let i = 0; i < schritte; i++) kurve[i] = 380 + 260 * Math.sin(i * 0.37) + 120 * rnd();
      lp.frequency.setValueCurveAtTime(kurve, 0, ENDE);
      const gw = ctx.createGain(); gw.gain.value = 0.32; an(nw, lp, gw, wind);
    }
    // Je Trainings-Shot (Reihenfolge wie im Drehbuch): [Regen, Wind]
    const BETT = [[1, 0], [0.8, 0], [0, 0], [0, 1], [0, 0], [0, 0], [1.6, 0], [0, 0]];
    TR.forEach((x, i) => {
      const [r, wi] = BETT[i] ?? [0, 0];
      regen.gain.setValueAtTime(r, x.von); wind.gain.setValueAtTime(wi, x.von);
    });
    const tr = (i) => TR[i]?.von;
    if (TR[0]) { atem(tr(0) + 0.08, 0.55, 680, 0.3); atem(tr(0) + 0.72, 0.4, 1500, 0.14); } // Training 1: Regen und Atem
    if (TR[1]) { platsch(tr(1) + 0.08); platsch(tr(1) + 0.44, 0.9); platsch(tr(1) + 0.8, 0.95); atem(tr(1) + 0.18, 0.45, 720, 0.22); } // Training 2
    if (TR[2]) { // Training 3: keuchen, sonst nichts
      atem(tr(2) + 0.02, 0.2, 760, 0.42, 0.03); atem(tr(2) + 0.24, 0.13, 1600, 0.2);
      atem(tr(2) + 0.39, 0.21, 740, 0.45, 0.04); atem(tr(2) + 0.61, 0.1, 1600, 0.18);
    }
    if (TR[3]) atem(tr(3) + 0.04, 0.52, 560, 0.5, 0.07); // Training 4: schwerer Atem, Wind
    if (TR[4]) { piep(tr(4) + 0.12, 2400, 0.07, training, 0.18); atem(tr(4) + 0.22, 0.24, 700, 0.3); } // Training 5: Piep der Uhr
    if (TR[5]) ticken(tr(5) + 0.1); // Training 6: Stille, eine Uhr tickt
    if (TR[7]) klick(tr(7) + 0.03); // Training 8: Klick

    // ── Die Zeitlupe: ein Herzschlag in der Stille (über sfx, ungeschnitten) ──
    w.herz(T.stille + 0.06, 1.25);
    // Handylautsprecher geben unter 300 Hz kaum etwas wieder: dazu ein Klopfen in der Mitte
    for (const [dt, v] of [[0.06, 0.5], [0.26, 0.32]]) {
      const n = rauschQuelle(T.stille + dt, 0.08); const bp = ctx.createBiquadFilter(); bp.type = "bandpass"; bp.frequency.value = 420; bp.Q.value = 1.4;
      const g = ctx.createGain(); hk(g, T.stille + dt, 0.002, v, 0.045); an(n, bp, g, master);
    }

    // ── Schriftzug: Schlag, E-Dur, die zwei Glocken ──────
    const slam = T.schriftzug;
    w.kick(slam, 1.15);
    w.becken(slam, 1.1, 3.0);
    w.einschlag(slam, 0.8);
    strum(slam, [40, 47, 52, 56, 59, 64], 1.15, true, 3.0);
    strum(slam + 0.02, [52, 59, 64, 68, 71, 76], 0.75, true, 3.0);
    w.bass(slam, 1.2, 40, 1.0);
    w.glocke(slam + 0.02, mtof(88), 0.75, musik, 0.6);
    w.glocke(slam + 0.15, mtof(95), 0.62, musik, 0.7);
    w.pad(slam + SCHLAG, ENDE - slam - SCHLAG, [52, 59, 64, 68, 71], 0.5, 1800, 900);
    const karte = A.find((x) => x.art === "ende");
    if (karte) { w.glocke(karte.von, mtof(88), 0.45, musik, 0.7); w.glocke(karte.von + 0.13, mtof(95), 0.38, musik, 0.75); }
    // Das Ausblenden der letzten 0.45 s macht synth.js für jedes Arrangement.
  };
})();
