/* Musik für «1. Januar / 15. Januar»: 173 Schläge = 173 Schritte in der Minute (gemessen im Originalton des Waldclips).
 * Zwei Spuren: "vorne" (Schläge 0 bis 7, reisst danach ab) und "wald" (ab Schlag 13, Auflösung auf Schlag 26, Schluss auf Schlag 33). */
(function () {
  window.neujahr = function (w, cues, sekunden, opt) {
    const { SCHLAG, mtof, musik, musikFilter } = w;
    const t = (k) => 0.24 + k * SCHLAG;
    const AK = {
      Dm: { bass: 38, pad: [50, 57, 62, 65], arp: [74, 77, 81, 77] }, Bb: { bass: 34, pad: [46, 53, 58, 62, 65], arp: [70, 74, 77, 81] },
      F: { bass: 41, pad: [53, 57, 60, 65, 69], arp: [77, 81, 84, 81] }, C: { bass: 36, pad: [48, 55, 60, 64, 67], arp: [76, 79, 84, 79] },
    };
    musik.gain.value = 0.62;
    if (opt.spur === "vorne") {
      w.becken(0, 1.1, 1.6); w.bass(0, 0.23, 38, 1); w.pluck(0, 74, 1, -0.4, 0.2); w.pluck(0.12, 77, 0.9, 0.4, 0.2); w.kick(0, 0.5);
      w.pad(0, 3.2, AK.Dm.pad, 1.0, 2600, 4200);
      for (let k = 0; k < 9; k++) {
        w.kick(t(k), 0.62);
        for (let x = 0; x < 2; x++) w.bass(t(k) + (x * SCHLAG) / 2, SCHLAG / 2 - 0.02, k >= 5 ? 36 : 38, x ? 0.95 : 0.6);
        w.hat(t(k) + SCHLAG / 2, 0.9, true, 0.3); w.hat(t(k), 0.45, false, -0.3);
        if (k % 2 === 1) w.klatsch(t(k), 0.55);
        const a = AK[k >= 5 ? "C" : "Dm"]; for (let x = 0; x < 2; x++) w.pluck(t(k) + (x * SCHLAG) / 2, a.arp[(k * 2 + x) % 4], 0.75, x ? 0.4 : -0.4, 0.2);
      }
      return;
    }
    // Der Wald: zuerst nur Fläche, dann Bass, dann ein halb so schneller Schlag
    const akk = [["Bb", 13, 4], ["C", 17, 4], ["Dm", 21, 3], ["C", 24, 2]];
    musikFilter.frequency.setValueAtTime(900, 0); musikFilter.frequency.setValueAtTime(900, t(13)); musikFilter.frequency.exponentialRampToValueAtTime(9000, t(24)); musikFilter.frequency.setValueAtTime(20000, t(26) - 0.01);
    for (const [n, k, l] of akk) {
      w.pad(t(k), l * SCHLAG, AK[n].pad, 0.95 + (k - 13) * 0.03, 1700, 2600);
      for (let x = 0; x < l; x++) { if (k + x >= 15) w.bass(t(k + x), SCHLAG * 0.9, AK[n].bass, 0.4 + (k - 13) * 0.02); if (k + x >= 17) w.pluck(t(k + x) + SCHLAG / 2, AK[n].arp[x % 4], 0.42 + (k + x - 17) * 0.05, x % 2 ? 0.45 : -0.45, 0.45); }
    }
    for (const [k, v] of [[17, 0.5], [21, 0.62]]) w.kick(t(k), v);
    for (const [k, v] of [[19, 0.4], [23, 0.55]]) w.klatsch(t(k), v);
    for (let k = 19; k < 25; k++) w.hat(t(k) + SCHLAG / 2, 0.35 + (k - 19) * 0.07, false, k % 2 ? 0.35 : -0.35);
    w.rueckwaerts(t(24.2), t(26), 0.55); w.riser(t(22.5), t(26), 0.42);
    // Auflösung: der 15. Januar mit Läufer, alles offen und halb so schnell
    w.einschlag(t(26), 0.45); w.becken(t(26), 0.85, 2.6);
    for (const [n, k, l] of [["F", 26, 4], ["C", 30, 1.5], ["Bb", 31.5, 1.5]]) { w.pad(t(k), l * SCHLAG, AK[n].pad, 1.45, 4800, 5600); for (let x = 0; x < l * 2; x++) w.bass(t(k) + (x * SCHLAG) / 2, SCHLAG / 2 - 0.03, AK[n].bass, x % 2 ? 0.55 : 0.85); }
    for (const [k, v] of [[26, 0.85], [29.5, 0.6], [30, 0.8]]) w.kick(t(k), v);
    for (const k of [28, 32]) w.klatsch(t(k), 0.75);
    for (let k = 26; k < 33; k++) { w.hat(t(k) + SCHLAG / 2, 0.7, true, 0.3); w.hat(t(k), 0.4, false, -0.3); }
    [[26, 81], [27, 84], [27.5, 81], [28, 77], [29, 79], [29.5, 81], [30, 79], [31, 76], [31.5, 77], [32, 74], [32.5, 76]].forEach(([k, n], i) => { w.pluck(t(k), n, 0.95, i % 2 ? 0.4 : -0.4, 0.5); w.glocke(t(k), mtof(n), 0.22, musik, 0.5); });
    // Schlusskarte
    w.kick(t(33), 1); w.einschlag(t(33), 0.4); w.becken(t(33), 0.75, 2); w.stab(t(33), [53, 57, 60, 65], 0.9); w.bass(t(33), 1.1, 41, 0.9);
    w.pad(t(33), sekunden - t(33) - 0.5, [53, 60, 65, 69, 72], 1.15, 3600, 1100); w.glocke(t(33), mtof(89), 0.7, musik, 0.6); w.glocke(t(33) + 0.16, mtof(96), 0.5, musik, 0.7);
  };
})();
