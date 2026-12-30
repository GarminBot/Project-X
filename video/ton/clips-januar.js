/* Musik für «15. Januar: du fehlst»: 173 Schläge = 173 Schritte in der Minute (gemessen im Originalton des Waldclips).
 * Zwei Spuren: "vorne" (reisst beim Einrasten des Datums ab, Schlag 2) und "wald" (ab Schlag 6, Auflösung auf Schlag 15, Schlusskarte auf Schlag 22).
 * Zwischen Schlag 2 und 6 ist Stille: «Du fehlst.» */
(function () {
  window.neujahr = function (w, cues, sekunden, opt) {
    const { SCHLAG, mtof, musik, musikFilter } = w;
    const t = (k) => 0.4 + k * SCHLAG;
    const AK = {
      Dm: { bass: 38, pad: [50, 57, 62, 65], arp: [74, 77, 81, 77] }, Bb: { bass: 34, pad: [46, 53, 58, 62, 65], arp: [70, 74, 77, 81] },
      F: { bass: 41, pad: [53, 57, 60, 65, 69], arp: [77, 81, 84, 81] }, C: { bass: 36, pad: [48, 55, 60, 64, 67], arp: [76, 79, 84, 79] },
    };
    musik.gain.value = 0.62;
    if (opt.spur === "vorne") {
      w.kick(0, 0.95); w.becken(0, 1.0, 1.4); w.stab(0, AK.Dm.pad, 0.9); w.bass(0, 0.2, 38, 1); w.bass(0.226, 0.15, 38, 0.8);
      w.pad(0, 1.8, AK.Dm.pad, 1.0, 2600, 4200);
      for (let k = 0; k < 5; k++) {
        w.kick(t(k), 0.66);
        for (let x = 0; x < 2; x++) w.bass(t(k) + (x * SCHLAG) / 2, SCHLAG / 2 - 0.02, k >= 1 ? 36 : 38, x ? 0.95 : 0.65);
        w.hat(t(k) + SCHLAG / 2, 0.9, true, 0.3); w.hat(t(k), 0.45, false, -0.3);
        if (k % 2 === 1) w.klatsch(t(k), 0.55);
        const a = AK[k >= 1 ? "C" : "Dm"]; for (let x = 0; x < 2; x++) w.pluck(t(k) + (x * SCHLAG) / 2, a.arp[(k * 2 + x) % 4], 0.75, x ? 0.4 : -0.4, 0.2);
      }
      return;
    }
    const lage = (liste, vol, von, bis) => { for (const [n, k, l] of liste) w.pad(t(k), l * SCHLAG, AK[n].pad, vol, von, bis); };
    // Der Wald: Fläche und Bass, halb so schnell wie die Schritte
    musikFilter.frequency.setValueAtTime(1500, 0); musikFilter.frequency.setValueAtTime(1500, t(6)); musikFilter.frequency.exponentialRampToValueAtTime(7000, t(10.4)); musikFilter.frequency.setValueAtTime(4200, t(10.5)); musikFilter.frequency.exponentialRampToValueAtTime(11000, t(14.9)); musikFilter.frequency.setValueAtTime(20000, t(15) - 0.01);
    lage([["Bb", 6, 2], ["C", 8, 2.5]], 1.05, 1900, 2800);
    for (const [k, n, v] of [[6, 34, 0.6], [7, 34, 0.45], [8, 36, 0.6], [9, 36, 0.5], [10, 36, 0.55]]) w.bass(t(k), SCHLAG * 0.85, n, v);
    [[6.5, 70], [7.5, 74], [8.5, 76], [9.5, 79], [10, 84]].forEach(([k, n], i) => w.pluck(t(k), n, 0.5 + i * 0.05, i % 2 ? 0.45 : -0.45, 0.45));
    w.kick(t(6), 0.75); w.klatsch(t(8), 0.45); w.kick(t(9.5), 0.5); w.rueckwaerts(t(9.4), t(10.5), 0.6); w.riser(t(9.2), t(10.5), 0.4);
    // «So, dass du noch reden kannst»: alles wird langsam und weit
    w.einschlag(t(10.5), 0.3); lage([["Dm", 10.5, 2.5], ["C", 13, 2]], 1.15, 2400, 3400);
    w.bass(t(10.5), 1.3 * SCHLAG, 38, 0.6); w.bass(t(12), 0.9 * SCHLAG, 38, 0.5); w.bass(t(13), 1.8 * SCHLAG, 36, 0.6);
    [[11.25, 74], [12, 77], [12.75, 81], [13.5, 79], [14.25, 84]].forEach(([k, n], i) => { w.pluck(t(k), n, 0.5, i % 2 ? 0.45 : -0.45, 0.55); w.glocke(t(k), mtof(n), 0.12, musik, 0.6); });
    w.klatsch(t(12), 0.4); w.kick(t(13), 0.55); w.rueckwaerts(t(13.4), t(15), 0.7); w.riser(t(12.6), t(15), 0.5);
    // Auflösung: derselbe Tag, dieselbe Strasse, diesmal mit Läufer
    w.kick(t(15), 0.9); w.becken(t(15), 0.85, 2.4); w.stab(t(15), AK.F.pad, 0.6); w.einschlag(t(16), 0.32);
    for (const [n, k, l] of [["F", 15, 2], ["C", 17, 2.5], ["Bb", 19.5, 2.5]]) { w.pad(t(k), l * SCHLAG, AK[n].pad, 1.45, 4800, 5600); for (let x = 0; x < l * 2; x++) w.bass(t(k) + (x * SCHLAG) / 2, SCHLAG / 2 - 0.03, AK[n].bass, x % 2 ? 0.55 : 0.85); }
    for (const [k, v] of [[16, 0.8], [17, 0.6], [18.5, 0.55], [19, 0.75], [20.5, 0.55], [21, 0.7]]) w.kick(t(k), v);
    for (const k of [16, 18, 20]) w.klatsch(t(k), 0.65);
    for (let k = 15; k < 22; k++) { w.hat(t(k) + SCHLAG / 2, 0.7, true, 0.3); w.hat(t(k), 0.4, false, -0.3); }
    [[15, 81], [16, 84], [16.5, 81], [17, 79], [18, 76], [18.5, 79], [19.5, 77], [20, 81], [20.5, 84], [21, 82], [21.5, 84]].forEach(([k, n], i) => { w.pluck(t(k), n, 0.9, i % 2 ? 0.4 : -0.4, 0.5); w.glocke(t(k), mtof(n), 0.22, musik, 0.5); });
    w.rueckwaerts(t(20.8), t(22), 0.55);
    // Schlusskarte: Logo auf 22, danach jede Zeile auf ihrem halben Schlag
    w.kick(t(22), 1); w.einschlag(t(22), 0.4); w.becken(t(22), 0.75, 2); w.stab(t(22), [53, 57, 60, 65], 0.9); w.bass(t(22), 0.9 * SCHLAG, 41, 0.9);
    w.pad(t(22), sekunden - t(22) + 0.2, [53, 60, 65, 69, 72], 1.15, 3600, 1100); w.glocke(t(22), mtof(89), 0.7, musik, 0.6); w.glocke(t(22) + 0.16, mtof(96), 0.5, musik, 0.7);
    [[22.5, 77], [23, 81], [23.5, 84], [24, 89], [25, 84], [26, 89]].forEach(([k, n], i) => { w.pluck(t(k), n, 0.8, i % 2 ? 0.4 : -0.4, 0.5); w.glocke(t(k), mtof(n), 0.3, musik, 0.6); w.bass(t(k), SCHLAG * 0.8, 41, 0.6); });
    for (const [k, v] of [[23, 0.45], [24, 0.6], [26, 0.6]]) w.kick(t(k), v); w.klatsch(t(25), 0.45);
  };
})();
