/*
 * Die Ton-Signatur der Reels «Gleiche Frage» ab Folge 1 (GLEICHE-FRAGE.md).
 *
 * Kein Song: Die Recherche vom 02.11.2026 fand die viralen KI-Vergleiche (bis
 * 9.9 Mio. Views) alle ohne Musik, und Trend-Songs darf ein Firmenkonto nicht
 * nutzen. Was dort trägt, ist der Ton-Schnitt: unter dem Chatbot ein ruhiger,
 * gedämpfter Puls, die Wendung bremst das Band ab, und mit
 * Sniixx kommt ein harter Wechsel auf die eigene Signatur (zwei Glocken eine
 * Quinte auseinander) und einen warmen Groove. Im Fazit fällt alles weg, am
 * Ende kommt die Signatur noch einmal: dieselbe in jeder Folge, damit die
 * Serie am Ton erkannt wird.
 *
 * Alles eigene Klänge aus ton/synth.js, also auf Instagram und TikTok frei.
 * Die Klänge der Bild-Ereignisse (Stempel, Markierungen, Wendung) kommen aus
 * ton/gleiche-frage.js (ohneMusik), wie bei den anderen Fassungen.
 */
(function () {
  window.gleicheFrageSignatur = function (w, cues, sekunden, opt) {
    window.gleicheFrageArrangement(w, cues, sekunden, { ...opt, ohneMusik: true });
    const { T, mtof, musik, musikFilter } = w;
    const S = (b) => b * w.SCHLAG;
    const X = S(0.25);
    const SZ = Object.fromEntries(Object.entries(opt.szenen).map(([n, [a]]) => [n, a]));
    const zeiten = (art) => cues.filter((c) => c.art === art).map((c) => T(c.bild));
    const fakten = zeiten("fakt");
    const stempel = zeiten("stempel");
    /** Liegt t in der Stille nach einer Wendung? Dann schweigt auch die Uhr. */
    const still = (t) => fakten.some((f) => t > f - 0.02 && t < f + 0.62);

    /** Die Signatur: E6 und H6, dazu ein leiser heller Akkord. */
    function signatur(t, vel = 1) {
      w.glocke(t, mtof(88), 0.8 * vel, musik, 0.5);
      w.glocke(t + 0.13, mtof(95), 0.7 * vel, musik, 0.6);
      w.pad(t, 1.3, [64, 71, 76, 83], 0.32 * vel, 3600, 1600);
    }

    // ── Haken: nur ein tiefer Grund und eine Uhr, die schneller wird; der Einschlag («VS») kommt aus dem Bild
    w.pad(0, S(SZ.chatbot), [45, 46, 52], 0.45, 700, 1200);
    for (let b = 0; b < SZ.chatbot; b++) w.klick(S(b), 0.22 + 0.04 * b, 5200);
    w.riser(S(SZ.chatbot - 2), S(SZ.chatbot) - 0.03, 0.6);

    // ── Chatbot: ein ruhiger, gedämpfter Puls ohne Wertung. Eine tickende Uhr sagte «er braucht lange», und in
    //    Folge 4 antwortete der Chatbot schneller als Sniixx (Prüfer 02.11.)
    for (let b = SZ.chatbot; b < SZ.sniixx; b++) {
      const t = S(b);
      if (still(t)) continue;
      const it = (b - SZ.chatbot) % 4;
      if (it === 0 || it === 2) w.kick(t, it === 0 ? 0.75 : 0.6);
      w.hat(t, 0.25, false, -0.2);
      if (!still(t + S(0.5))) w.hat(t + S(0.5), 0.5, false, 0.25);
      if (it === 1 || it === 3) w.klatsch(t, 0.42);
      if (it === 0) w.bass(t, S(1.8), 33, 0.8);
      if (it === 2) w.bass(t, S(0.9), 36, 0.6);
    }
    for (let b = SZ.chatbot; b < SZ.sniixx; b += 4) w.pad(S(b), S(4), [45, 52, 57, 60], 1.0, 1800);

    // ── Sniixx: harter Wechsel. Die Signatur, dann ein warmer Groove (a-Moll, a F C G)
    signatur(S(SZ.sniixx) - 0.12, 1);
    const GRUND = [33, 29, 36, 31];
    const AKKORDE = [[57, 60, 64, 69], [53, 57, 60, 65], [52, 55, 60, 64], [55, 59, 62, 67]];
    const ARP = [[69, 72, 76, 81], [65, 69, 72, 77], [64, 67, 72, 76], [67, 71, 74, 79]];
    for (let b = SZ.sniixx; b < SZ.fazit; b++) {
      const t = S(b);
      const it = (b - SZ.sniixx) % 4;
      const k = Math.floor((b - SZ.sniixx) / 4) % 4;
      const voll = b >= SZ.plan;
      w.kick(t, it === 0 ? 1 : 0.85);
      if (it === 3) w.kick(t + 2 * X + X, 0.55);
      if (it === 1 || it === 3) w.klatsch(t, 0.62);
      for (let e = 0; e < 2; e++) w.hat(t + e * S(0.5), e ? 0.75 : 0.35, false, e ? 0.3 : -0.2);
      if (voll) for (let x = 0; x < 4; x++) w.hat(t + x * X + X / 2, 0.18, false, 0.5);
      if (it === 0) w.bass(t, S(1.4), GRUND[k], 0.9);
      if (it === 1) w.bass(t + S(0.5), S(0.45), GRUND[k] + 12, 0.55);
      if (it === 2) w.bass(t, S(0.9), GRUND[k], 0.75);
      if (it === 0) w.pad(t, S(4), AKKORDE[k], 0.62, voll ? 3200 : 2200);
      for (let e = 0; e < 2; e++) w.pluck(t + e * S(0.5), ARP[k][(it * 2 + e) % 4] + (voll ? 12 : 0), 0.42, e ? 0.35 : -0.35, 0.3);
    }
    w.becken(S(SZ.sniixx), 0.5);
    w.becken(S(SZ.plan), 0.6);

    // ── Fazit: alles fällt weg, nur ein tiefer Grund; die Sätze tragen
    w.pad(S(SZ.fazit), S(SZ.ende - SZ.fazit), [45, 52, 57, 60], 0.55, 1200);
    w.bass(S(SZ.fazit), S(2), 33, 0.6);

    // ── Ende: dieselbe Signatur, ein tiefer Schlag, dann ist Schluss
    signatur(S(SZ.ende), 1.1);
    w.bass(S(SZ.ende), S(2), 33, 0.7);

    // Filter: der Chatbot etwas weicher (nicht dumpfer: gleich laut wie Sniixx, Prüfer 02.11.), Sniixx offen, das Fazit dunkel
    musikFilter.frequency.setValueAtTime(2600, 0);
    musikFilter.frequency.setValueAtTime(2600, S(SZ.sniixx) - 0.15);
    musikFilter.frequency.exponentialRampToValueAtTime(20000, S(SZ.sniixx));
    musikFilter.frequency.setValueAtTime(20000, S(SZ.fazit) - 0.05);
    musikFilter.frequency.exponentialRampToValueAtTime(1600, S(SZ.fazit) + 0.25);
    musikFilter.frequency.setValueAtTime(1600, S(SZ.ende) - 0.3);
    musikFilter.frequency.exponentialRampToValueAtTime(20000, S(SZ.ende));

    // Pegel: der Chatbot leise, Sniixx voller; die Wendung schneidet alles weg, die Stempel ducken
    const BASIS = 0.52;
    musik.gain.setValueAtTime(BASIS, 0);
    for (const f of fakten) {
      musik.gain.setValueAtTime(BASIS, f - 0.01);
      musik.gain.linearRampToValueAtTime(0.03, f + 0.05);
      musik.gain.setValueAtTime(0.03, f + 0.55);
      musik.gain.linearRampToValueAtTime(BASIS, f + 0.7);
    }
    // Unter dem Groove gingen die Stempel unter (gemessen 02.11.: der erste Sniixx-Stempel ohne eigenen Einsatz):
    // tiefer ducken und einen hellen Anschlag dazugeben, wie beim Phonk-Song
    for (const t of stempel) {
      const basis = BASIS;
      musik.gain.setValueAtTime(basis, t - 0.01); musik.gain.linearRampToValueAtTime(0.16, t + 0.03);
      musik.gain.setValueAtTime(0.16, t + 0.2); musik.gain.linearRampToValueAtTime(basis, t + 0.4);
      w.klick(t, 1, 2200); w.stempel(t, 1, 0.6);
    }
  };
})();
