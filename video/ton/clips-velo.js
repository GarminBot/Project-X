/* Musik für «Laufen oder Velo?»: 167 Schläge = 167 Schritte in der Minute (am Schuh gemessen). Bis Schlag 8 nur Klänge, dann beides zusammen. */
(function () {
  window.velo = function (w, cues, sekunden) {
    const { SCHLAG, mtof, musik, musikFilter } = w; const t = (k) => 2.8 / 30 + k * SCHLAG;
    const AK = {
      Dm: { bass: 38, pad: [50, 57, 62, 65], arp: [74, 77, 81, 77] }, Bb: { bass: 34, pad: [46, 53, 58, 62, 65], arp: [70, 74, 77, 81] },
      F: { bass: 41, pad: [53, 57, 60, 65, 69], arp: [77, 81, 84, 81] }, C: { bass: 36, pad: [48, 55, 60, 64, 67], arp: [76, 79, 84, 79] },
    };
    musik.gain.value = 0.62;
    // leiser Puls unter der Frage, damit der Anfang nicht leer ist
    w.pad(0, t(8) - 0.1, [38, 50, 57], 0.7, 420, 1100);
    for (const k of [4, 5, 6, 6.5, 7, 7.5]) w.bass(t(k), 0.16, 38, 0.35 + (k - 4) * 0.12);
    w.rueckwaerts(t(6.4), t(8), 0.7); w.riser(t(5), t(8), 0.35);
    // «Ja.»: Schritt und Freilauf werden ein Rhythmus
    w.einschlag(t(8), 0.4); w.becken(t(8), 0.8, 1.8); w.stab(t(8), AK.Dm.pad, 0.9);
    const folge = [["Dm", 8, 4], ["Bb", 12, 2], ["C", 14, 2]];
    for (const [n, k, l] of folge) {
      w.pad(t(k), l * SCHLAG, AK[n].pad, 0.95, 2200, 3400);
      for (let x = 0; x < l * 2; x++) w.bass(t(k + x / 2), SCHLAG / 2 - 0.03, AK[n].bass + (x % 4 === 3 ? 12 : 0), x % 2 ? 0.95 : 0.65);
      for (let x = 0; x < l * 2; x++) w.pluck(t(k + x / 2), AK[n].arp[x % 4], 0.6 + 0.04 * (k - 8), x % 2 ? 0.4 : -0.4, 0.3);
    }
    for (const [k, v] of [[8, 0.8], [10, 0.7], [11.5, 0.5], [12, 0.75], [14, 0.75], [15.5, 0.5]]) w.kick(t(k), v);
    for (const k of [9, 11, 13, 15]) w.klatsch(t(k), 0.6);
    w.riser(t(12), t(16), 0.55); w.rueckwaerts(t(14.6), t(16), 0.7);
    // Ankommen: die zwei Horizonte sind einer
    w.einschlag(t(16), 0.5); w.becken(t(16), 0.9, 3);
    w.pad(t(16), 4 * SCHLAG, AK.F.pad, 1.45, 4600, 5400); w.pad(t(20), 2 * SCHLAG, AK.C.pad, 1.35, 5000, 5600);
    w.bass(t(16), 3.8 * SCHLAG, 41, 0.75); w.bass(t(20), 1.9 * SCHLAG, 36, 0.75);
    w.kick(t(16), 0.8); w.klatsch(t(18), 0.6); w.kick(t(19.5), 0.45); w.kick(t(20), 0.65);
    [[16, 81], [16.5, 84], [17, 89], [18, 88], [18.5, 84], [19, 81], [20, 79], [20.5, 84], [21, 88], [21.5, 86]].forEach(([k, n], i) => { w.pluck(t(k), n, 0.9, i % 2 ? 0.4 : -0.4, 0.5); w.glocke(t(k), mtof(n), 0.2, musik, 0.5); });
    for (let k = 16; k < 22; k += 0.5) w.hat(t(k), k % 1 ? 0.55 : 0.3, false, k % 1 ? 0.35 : -0.35);
    // Schlusskarte
    w.kick(t(22), 1); w.einschlag(t(22), 0.4); w.becken(t(22), 0.75, 2); w.stab(t(22), [53, 57, 60, 65], 0.9); w.bass(t(22), 1.1, 41, 0.9);
    w.pad(t(22), sekunden - t(22) - 0.5, [53, 60, 65, 69, 72], 1.15, 3600, 1100); w.glocke(t(22), mtof(89), 0.7, musik, 0.6); w.glocke(t(22) + 0.16, mtof(96), 0.5, musik, 0.7);
  };
})();
