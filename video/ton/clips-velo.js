/* Musik für «Velo oder Laufen? Mach beides.»: 167 Schläge = 167 Schritte in der Minute (am Schuh gemessen).
 * Aufprall auf Bild 26, ab Schlag 3 ein Rhythmus, auf Schlag 9 und 10 «beides zählen», Schlag 12 bis 15 hart, danach locker, Schlusskarte auf Schlag 19. */
(function () {
  window.velo = function (w, cues, sekunden) {
    const { SCHLAG, mtof, musik, musikFilter } = w; const t = (k) => 2.8 / 30 + k * SCHLAG; const PRALL = 26 / 30;
    const AK = {
      Dm: { bass: 38, pad: [50, 57, 62, 65], arp: [74, 77, 81, 77] }, Bb: { bass: 34, pad: [46, 53, 58, 62, 65], arp: [70, 74, 77, 81] },
      F: { bass: 41, pad: [53, 57, 60, 65, 69], arp: [77, 81, 84, 81] }, C: { bass: 36, pad: [48, 55, 60, 64, 67], arp: [76, 79, 84, 79] },
    };
    musik.gain.value = 0.62;
    const lage = (n, k, l, vol, von, bis) => w.pad(t(k), l * SCHLAG, AK[n].pad, vol, von, bis);
    const achtel = (n, k, l, oktave) => { for (let x = 0; x < l * 2; x++) w.bass(t(k + x / 2), SCHLAG / 2 - 0.03, AK[n].bass + (oktave && x % 4 === 3 ? 12 : 0), x % 2 ? 0.95 : 0.65); };
    const lauf = (n, k, l, v) => { for (let x = 0; x < l * 2; x++) w.pluck(t(k + x / 2), AK[n].arp[x % 4], v, x % 2 ? 0.4 : -0.4, 0.3); };
    // Die Frage: ein Puls, der auf den Aufprall zuläuft
    w.kick(0, 0.9); w.becken(0, 0.9, 1.0); w.stab(0, AK.Dm.pad, 0.8); w.pad(0, PRALL - 0.05, [38, 50, 57], 0.9, 600, 3000);
    [0, 0.5, 1, 1.5, 1.75, 2].forEach((k, i) => w.bass(t(k), 0.15, 38, 0.6 + i * 0.07));
    w.kick(t(1), 0.6); w.riser(0.12, PRALL, 0.55); w.rueckwaerts(0.42, PRALL, 0.6); w.einschlag(PRALL, 0.5);
    // «Mach beides. Dein Plan …»: Schritt und Freilauf werden ein Rhythmus
    w.stab(t(3), AK.Dm.pad, 0.8); w.becken(t(3), 0.7, 1.6);
    for (const [n, k, l] of [["Dm", 3, 3], ["Bb", 6, 3]]) { lage(n, k, l, 0.95, 2200, 3400); achtel(n, k, l, true); lauf(n, k, l, 0.6); }
    for (const [k, v] of [[3, 0.85], [5, 0.7], [6.5, 0.5], [7, 0.75], [8.5, 0.5]]) w.kick(t(k), v);
    for (const k of [4, 6, 8]) w.klatsch(t(k), 0.6);
    w.riser(t(6.5), t(9), 0.45); w.rueckwaerts(t(7.8), t(9), 0.6);
    // «beides»: das Plus zwischen Lauf und Rennrad. «zählen»: Die Anzeige rastet bei 1 Std 55 Min ein
    w.kick(t(10), 0.8); w.stab(t(10), AK.F.pad, 0.6); w.einschlag(t(9), 0.3); w.becken(t(9), 0.8, 2.4); lage("F", 9, 3, 1.45, 4400, 5400); achtel("F", 9, 3, false); w.kick(t(9), 0.8); w.klatsch(t(10), 0.55); w.kick(t(11), 0.65);
    [[9, 81], [9.5, 84], [10, 89], [10.75, 88], [11.25, 84], [11.5, 81]].forEach(([k, n], i) => { w.pluck(t(k), n, 0.85, i % 2 ? 0.4 : -0.4, 0.45); w.glocke(t(k), mtof(n), 0.2, musik, 0.5); });
    // «Heute hart laufen»: jeder Schritt ein Schlag
    w.becken(t(12), 0.7, 1.2); lage("Dm", 12, 1.5, 1.1, 3800, 4600); lage("C", 13.5, 1.5, 1.1, 4600, 5600);
    for (let k = 12; k < 15; k += 0.5) w.bass(t(k), SCHLAG / 2 - 0.03, (k < 13.5 ? 38 : 36) + (k % 1 ? 12 : 0), 1.0);
    for (const k of [12, 13, 14]) { w.kick(t(k), 0.95); w.klatsch(t(k + 0.5), 0.55); for (let x = 0; x < 4; x++) w.hat(t(k + x / 4), x % 2 ? 0.55 : 0.8, false, x % 2 ? 0.35 : -0.35); }
    lauf("Dm", 12, 1.5, 0.75); lauf("C", 13.5, 1.5, 0.8); w.rueckwaerts(t(14), t(15), 0.6);
    // «morgen locker Velo»: der Schlag fällt weg, es rollt
    lage("Bb", 15, 2, 1.5, 2600, 3200); lage("C", 17, 2, 1.4, 3000, 4200); w.bass(t(15), 1.7 * SCHLAG, 34, 0.6); w.bass(t(17), 1.7 * SCHLAG, 36, 0.6); w.kick(t(15), 0.6); w.kick(t(17), 0.4);
    [[15.5, 77], [16.25, 81], [17, 79], [17.75, 84], [18.5, 88]].forEach(([k, n], i) => { w.pluck(t(k), n, 0.6, i % 2 ? 0.4 : -0.4, 0.6); w.glocke(t(k), mtof(n), 0.22, musik, 0.6); });
    w.rueckwaerts(t(17.6), t(19), 0.6);
    // Schlusskarte: Logo auf 19, danach jede Zeile auf ihrem halben Schlag
    w.kick(t(19), 1); w.einschlag(t(19), 0.4); w.becken(t(19), 0.75, 2); w.stab(t(19), [53, 57, 60, 65], 0.9); w.bass(t(19), 0.9 * SCHLAG, 41, 0.9);
    w.pad(t(19), sekunden - t(19) + 0.2, [53, 60, 65, 69, 72], 1.15, 3600, 1100); w.glocke(t(19), mtof(89), 0.7, musik, 0.6); w.glocke(t(19) + 0.16, mtof(96), 0.5, musik, 0.7);
    [[19.5, 77], [20, 81], [20.5, 84], [21, 89], [22, 84], [23, 89]].forEach(([k, n], i) => { w.pluck(t(k), n, 0.8, i % 2 ? 0.4 : -0.4, 0.5); w.glocke(t(k), mtof(n), 0.3, musik, 0.6); w.bass(t(k), SCHLAG * 0.8, 41, 0.6); });
    for (const [k, v] of [[20, 0.45], [21, 0.6], [23, 0.6]]) w.kick(t(k), v); w.klatsch(t(22), 0.45);
  };
})();
