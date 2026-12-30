/*
 * Musik für die Produkt-Anzeige (ANZEIGE.md): 120 BPM, d-Moll nach F-Dur, eigene
 * Synthese mit den Instrumenten aus ton/synth.js. Zeiten aus src/anzeige/daten.ts.
 *
 *   0 – schon             die starre Woche: treibend ab Bild 0, jeder Strich ein Akkord
 *   schon                 die Musik reisst ab, ein tiefer Schlag
 *   nacht – dazwischen    warm und ruhig: Fläche, Zupfer, weicher Takt
 *   dazwischen – antwort  nur Tippen, Fläche und Anstieg
 *   antwort – neu         der Takt kommt zurück
 *   neu – schluss         alles offen
 *   schluss               Akkord, Glocken, ausklingen
 */
(function () {
  window.anzeigeArrangement = function (w, cues, sekunden, opt) {
    const { SCHLAG, mtof, musik, musikFilter } = w;
    const S = (bild) => bild / opt.fps;
    const Z = Object.fromEntries(Object.entries(opt.zeiten).filter(([, v]) => typeof v === "number").map(([n, v]) => [n, S(v)]));
    const striche = opt.zeiten.striche.map(S);
    const AK = {
      Dm: { bass: 38, pad: [50, 57, 62, 65], arp: [74, 77, 81, 77] },
      Bb: { bass: 34, pad: [46, 53, 58, 62], arp: [70, 74, 77, 74] },
      F: { bass: 41, pad: [53, 57, 60, 65], arp: [77, 81, 84, 81] },
      C: { bass: 36, pad: [48, 55, 60, 64], arp: [76, 79, 84, 79] },
    };
    const G = 0.62;
    musik.gain.setValueAtTime(G, 0);
    // ── Die starre Woche ──
    const vorn = ["Dm", "Dm", "Bb", "Bb", "C", "C"];
    w.becken(0, 0.8, 1.4); w.einschlag(0, 0.5);
    for (let b = 0; b * SCHLAG < Z.schon - 1e-6; b++) {
      const t = b * SCHLAG, a = AK[vorn[b]];
      w.kick(t, b === 0 ? 1.1 : 0.95);
      for (let x = 0; x < 4; x++) { w.bass(t + (x * SCHLAG) / 4, SCHLAG / 4 - 0.015, a.bass, x === 0 ? 0.5 : 0.85); w.hat(t + (x * SCHLAG) / 4, x % 2 ? 0.7 : 0.45, false, x % 2 ? 0.35 : -0.3); }
      w.hat(t + SCHLAG / 2, 0.9, true, 0.3);
      if (striche.some((s) => Math.abs(s - t) < 0.01)) { w.stab(t, a.pad.slice(1), 0.95); w.klatsch(t, 0.9); }
      else for (let x = 0; x < 4; x++) w.pluck(t + (x * SCHLAG) / 4, a.arp[x], 0.7 - 0.1 * x, x % 2 ? 0.4 : -0.4, 0.2);
    }
    w.wirbel(striche[2], Z.schon - 0.02); w.rueckwaerts(Z.schon - 0.7, Z.schon, 0.8);
    // ── Abriss ──
    musik.gain.setValueAtTime(G, Z.schon - 0.006);
    musik.gain.linearRampToValueAtTime(0.0001, Z.schon + 0.004);
    musik.gain.setValueAtTime(0.0001, Z.schon + 0.26);
    musik.gain.linearRampToValueAtTime(G, Z.schon + 0.3);
    w.einschlag(Z.schon, 0.85);
    // ── Der Coach: warm ──
    musikFilter.frequency.setValueAtTime(20000, Z.schon);
    musikFilter.frequency.setValueAtTime(1800, Z.schon + 0.27);
    musikFilter.frequency.exponentialRampToValueAtTime(9000, Z.dazwischen);
    const gang = ["F", "F", "F", "F", "C", "C", "Dm", "Dm", "Bb", "Bb", "Bb", "C", "C", "C", "F", "F", "C", "C", "F", "F", "C", "C", "Dm", "Dm", "Bb", "C", "C", "F", "F", "C"]; // die drei letzten Schläge braucht nur «Lea»
    const b0 = Math.round(Z.schon / SCHLAG);
    for (let i = 0; i < gang.length; ) { let n = 1; while (gang[i + n] === gang[i]) n++; const t = (b0 + i) * SCHLAG; if (t >= Z.schluss - 1e-6) break; w.pad(t + (i ? 0 : 0.27), n * SCHLAG - (i ? 0 : 0.27), AK[gang[i]].pad, t >= Z.neu - 0.01 ? 1.35 : 1.05, t >= Z.neu - 0.01 ? 5000 : 2200); i += n; }
    for (let i = 0; i < gang.length; i++) {
      const b = b0 + i, t = b * SCHLAG, a = AK[gang[i]];
      if (t >= Z.schluss - 1e-6) break;
      const tippt = t >= Z.dazwischen - 1e-6 && t < Z.antwort - 1e-6, offen = t >= Z.neu - 1e-6, takt = t >= Z.nacht - 1e-6 && !tippt;
      const n = tippt ? 2 : 4;
      for (let x = i === 0 ? 1 : 0; x < n; x++) w.pluck(t + (x * SCHLAG) / n, a.arp[(x + (tippt ? b : 0)) % 4] + (offen && b % 2 && x === 2 ? 12 : 0), offen ? 0.95 : tippt ? 0.5 : 0.7, x % 2 ? 0.45 : -0.45, 0.4);
      if (takt) {
        w.kick(t, offen ? 1 : 0.7);
        w.hat(t + SCHLAG / 2, offen ? 1 : 0.6, offen, 0.3);
        if (b % 2 === 1 && (offen || t >= Z.antwort - 1e-6)) w.klatsch(t, offen ? 0.9 : 0.6);
        for (let x = 0; x < 2; x++) w.bass(t + (x * SCHLAG) / 2, SCHLAG / 2 - 0.02, a.bass, offen ? 0.95 : 0.65);
      } else if (i > 0) w.bass(t, SCHLAG - 0.05, a.bass, 0.4);
    }
    musikFilter.frequency.setValueAtTime(9000, Z.dazwischen);
    musikFilter.frequency.exponentialRampToValueAtTime(3000, Z.senden);
    musikFilter.frequency.exponentialRampToValueAtTime(20000, Z.antwort);
    w.riser(Z.dazwischen + 0.5, Z.antwort, 0.45); w.rueckwaerts(Z.neu - 0.7, Z.neu, 0.9); w.riser(Z.antwort + 0.8, Z.neu, 0.6);
    w.einschlag(Z.neu, 0.8); w.becken(Z.neu, 1, 2.4);
    w.wirbel(Z.schluss - 0.5, Z.schluss - 0.02);
    // ── Schlusskarte ──
    w.kick(Z.schluss, 1.15); w.einschlag(Z.schluss, 0.7); w.becken(Z.schluss, 1, 2.6);
    w.stab(Z.schluss, [53, 57, 60, 65], 1.05); w.bass(Z.schluss, 1.2, 41, 0.9);
    w.pad(Z.schluss, sekunden - Z.schluss - 0.3, [53, 60, 65, 69, 72], 1.1, 3600, 800);
    [[0.02, 89, 0.75], [0.52, 96, 0.55], [0.77, 93, 0.5], [2.0, 89, 0.35], [2.13, 96, 0.3]].forEach(([d, n, v]) => w.glocke(Z.schluss + d, mtof(n), v, musik, 0.65));
    w.pop(Z.schluss + 0.76, 2, 0.8); // der Knopf
    // ── Klänge ──
    for (const c of cues) { const t = S(c.bild); if (c.art === "whoosh") w.whoosh(t, 0.42, 0.75); else w[c.art](t, c.i); }
  };
})();
