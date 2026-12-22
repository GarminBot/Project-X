/*
 * Musik für die Anzeige «Irgendwas ist immer» (IMMER.md): 120 BPM, d-Moll,
 * mit den Instrumenten aus ton/synth.js. Die Zeiten kommen aus der Taktkarte
 * des Bildes (src/immer/daten.ts), nicht aus einer Kopie.
 *
 *   0 – immer      treibend, vom ersten Bild an voll (Bassdrum auf jedem Schlag)
 *   immer – stopp  enger: Klatscher, offene Hats, Wirbel in den Stopp
 *   stopp – antwort Stille: nur ein tiefer Nachhall und zwei Herzschläge
 *   antwort – krete  der Plan ordnet sich: Zupfer, Fläche, Anstieg
 *   krete – schluss  Auflösung nach F-Dur, alles offen
 *   schluss        Schlag, Akkord, zwei Glocken, ausklingen
 */
(function () {
  window.immerArrangement = function (w, cues, sekunden, opt) {
    const { SCHLAG, mtof, musik, musikFilter, sfx } = w;
    const S = (bild) => bild / opt.fps;
    const Z = Object.fromEntries(Object.entries(opt.zeiten).filter(([, v]) => typeof v === "number").map(([n, v]) => [n, S(v)]));
    const AK = {
      Dm: { bass: 38, pad: [50, 57, 62, 65], arp: [74, 77, 81, 77] },
      Bb: { bass: 34, pad: [46, 53, 58, 62], arp: [70, 74, 77, 74] },
      F: { bass: 41, pad: [53, 57, 60, 65, 69], arp: [77, 81, 84, 81] },
      C: { bass: 36, pad: [48, 55, 60, 64], arp: [76, 79, 84, 79] },
    };
    if (!opt.ohneMusik) {
      const G = 0.62;
      musik.gain.setValueAtTime(G, 0);
      // ── Die Störung: voll ab Bild 0 ──
      const folge = ["Dm", "Dm", "Bb", "Bb", "C", "Dm", "Dm", "Bb", "C"];
      w.becken(0, 0.9, 1.6); w.einschlag(0, 0.55);
      for (let b = 0; b * SCHLAG < Z.stopp - 1e-6; b++) {
        const t = b * SCHLAG, a = AK[folge[b]], eng = t >= Z.immer - 1e-6;
        w.kick(t, b === 0 ? 1.15 : 1);
        for (let x = 0; x < 4; x++) w.bass(t + (x * SCHLAG) / 4, SCHLAG / 4 - 0.015, a.bass, x === 0 ? 0.55 : 0.95);
        w.hat(t + SCHLAG / 2, 1, true, 0.3);
        for (let x = 0; x < 4; x++) w.hat(t + (x * SCHLAG) / 4, x % 2 ? 0.75 : 0.5, false, x % 2 ? 0.35 : -0.3);
        if (b % 2 === 1) w.klatsch(t, 0.95);
        if (eng) { w.stab(t, a.pad.slice(1), 0.75); w.klatsch(t + SCHLAG / 2, 0.45); }
        else for (let x = 0; x < 4; x++) w.pluck(t + (x * SCHLAG) / 4, a.arp[x], 0.8 - 0.1 * x, x % 2 ? 0.4 : -0.4, 0.2);
      }
      w.becken(Z.immer, 1, 1.4); w.kick(Z.wechsel + SCHLAG / 2, 0.9);
      w.wirbel(Z.wechsel, Z.stopp - 0.02);
      w.rueckwaerts(Z.wechsel + 0.25, Z.stopp, 0.8);
      // ── Stopp: die Musik reisst ab ──
      musik.gain.setValueAtTime(G, Z.stopp - 0.006);
      musik.gain.linearRampToValueAtTime(0.0001, Z.stopp + 0.004);
      musik.gain.setValueAtTime(0.0001, Z.stopp + 0.3);
      musik.gain.linearRampToValueAtTime(G, Z.stopp + 0.32);
      // ── Der Plan ordnet sich ──
      musikFilter.frequency.setValueAtTime(20000, Z.stopp);
      musikFilter.frequency.setValueAtTime(1400, Z.stopp + 0.31);
      musikFilter.frequency.exponentialRampToValueAtTime(18000, Z.krete - 0.05);
      musikFilter.frequency.setValueAtTime(20000, Z.krete);
      const auf = [["Bb", 4], ["C", 4]];
      let t0 = 6.0;
      for (const [n, anzahl] of auf) { w.pad(t0, anzahl * SCHLAG, AK[n].pad, 1.1, 1500, 4200); t0 += anzahl * SCHLAG; }
      for (let b = 0; b < 8; b++) {
        const t = 6.0 + b * SCHLAG, a = AK[auf[Math.floor(b / 4)][0]];
        for (let x = 0; x < 2 + 2 * (b >= 4); x++) w.pluck(t + (x * SCHLAG) / (b >= 4 ? 4 : 2), a.arp[(x + b) % 4], 0.6 + 0.05 * b, x % 2 ? 0.45 : -0.45, 0.45);
        w.bass(t, SCHLAG - 0.04, a.bass, 0.5);
        if (b >= 2) w.kick(t, 0.55 + 0.05 * b);
        if (b >= 4) w.hat(t + SCHLAG / 2, 0.8, false, 0.3);
      }
      w.riser(8.0, Z.krete, 0.75); w.wirbel(9.0, Z.krete - 0.02); w.rueckwaerts(9.2, Z.krete, 0.9);
      // ── Die Krete: F-Dur, offen ──
      w.einschlag(Z.krete, 0.8); w.becken(Z.krete, 1.1, 2.6);
      const oben = ["F", "F", "C", "C", "Bb"];
      w.pad(Z.krete, 2 * SCHLAG, AK.F.pad, 1.5, 5200); w.pad(Z.krete + 2 * SCHLAG, 2 * SCHLAG, AK.C.pad, 1.5, 5600); w.pad(Z.krete + 4 * SCHLAG, SCHLAG, AK.Bb.pad, 1.5, 6000);
      for (let b = 0; Z.krete + b * SCHLAG < Z.schluss - 1e-6; b++) {
        const t = Z.krete + b * SCHLAG, a = AK[oben[b]];
        w.kick(t, 1); if (b % 2 === 1) w.klatsch(t, 0.9);
        w.hat(t + SCHLAG / 2, 1, true, 0.3);
        for (let x = 0; x < 2; x++) w.bass(t + (x * SCHLAG) / 2, SCHLAG / 2 - 0.02, a.bass, 0.95);
        for (let x = 0; x < 4; x++) w.pluck(t + (x * SCHLAG) / 4, a.arp[x] + (b % 2 && x === 2 ? 12 : 0), 0.95, x % 2 ? 0.5 : -0.5, 0.35);
      }
      // ── Schlusskarte ──
      w.kick(Z.schluss, 1.2); w.einschlag(Z.schluss, 0.7); w.becken(Z.schluss, 1, 2.4);
      w.stab(Z.schluss, [53, 57, 60, 65], 1.1); w.bass(Z.schluss, 1.1, 41, 0.95);
      w.pad(Z.schluss, sekunden - Z.schluss - 0.3, [53, 60, 65, 69, 72], 1.1, 3600, 900);
      w.glocke(Z.schluss + 0.02, mtof(89), 0.8, musik, 0.6); w.glocke(Z.schluss + 0.15, mtof(96), 0.65, musik, 0.7);
      w.glocke(Z.schluss + 1.0, mtof(89), 0.4, musik, 0.7); w.glocke(Z.schluss + 1.13, mtof(96), 0.35, musik, 0.75);
    }
    // ── Klänge ──
    w.einschlag(Z.stopp, 0.3);
    if (opt.fassung === "b") w.herz(Z.stopp + 0.45, 0.9);
    for (const c of cues) {
      const t = S(c.bild);
      if (c.art === "zeichnen") w.zeichnen(t, S(c.i));
      else if (c.art === "whoosh") w.whoosh(t, 0.42, 0.9);
      else w[c.art](t, c.i);
    }
    // Die Bälle rollen zurück: ein langer Sog den Hang hinauf
    w.rueckwaerts(Z.antwort, Z.antwort + 1.1, 0.35); w.whoosh(Z.antwort, 1.0, 0.7, -1);
    w.whoosh(Z.krete - 0.3, 0.45, 1); // die Karte fällt weg
    w.pop(Z.schluss + 0.2, 2, 0.8); // der Knopf
  };
})();
