// Beispiele fuer tests/uhrGegenprobeFormen.test.mjs: je Text die richtigen und die falschen Ablaeufe.
//
// ALLE EINHEITEN SIND ERFUNDEN. Aufbau: [Sport, Text, [[Urteil, geplante Minuten, Ablauf], …]]. Die Kurzform des Ablaufs
// steht in tests/uhrBauplanHilfe.mjs. Die falschen Ablaeufe sind keine Fantasie: so oder aehnlich hat sie der Erbauer
// waehrend der Arbeit an R-135 gebaut oder ein Modell vorgeschlagen, und die Kontrolle liess sie durch.
export const FAELLE = [
  // Zwei, vier und sechs Minuten sind zusammen zwölf, so lang wie das Einlaufen. Zusammen gehören sie deshalb nicht.
  ["running", "12 Min einlaufen: 2 Min, 4 Min, 6 Min, 4 Min, 2 Min zügig, dazwischen je 2 Min Trab. 5 Min auslaufen.", [
    ["richtig", 43, "auf 12 | 2 «Zügig» | P 2 «Traben» | 4 «Zügig» | P 2 «Traben» | 6 «Zügig» | P 2 «Traben» | 4 «Zügig» | P 2 «Traben» | 2 «Zügig» | aus 5"],
    ["falsch", 43, "auf 12 | 4 «Zügig» | P 2 «Traben» | 2 «Zügig» | aus 5"],
  ]],
  ["running", "Einlaufen 12 Min – Pyramide: 2 Min, 4 Min, 6 Min, 4 Min, 2 Min zügig, dazwischen je 2 Min Trab. 10 Min auslaufen.", [
    ["falsch", 48, "auf 12 | 4 «Zügig» | P 2 «Traben» | 2 «Zügig» | aus 10"],
    ["falsch", 48, "auf 12 «2 Min, 4 Min, 6 Min» | 4 «Zügig» | P 2 «Traben» | 2 «Zügig» | aus 10"],
  ]],
  ["running", "Einlaufen: 18 Min locker, Pyramide: 2 Min, 4 Min, 6 Min, 4 Min, 2 Min zügig, dazwischen je 2 Min Trab. 10 Min auslaufen.", [
    ["falsch", 54, "2 «Zügig» | P 2 «Traben» | 4 «Zügig» | P 2 «Traben» | 6 «Zügig» | P 2 «Traben» | 4 «Zügig» | P 2 «Traben» | 2 «Zügig» | aus 10"],
  ]],
  ["swimming", "400 m locker einschwimmen. 5×200 m Kraul zügig – 1 Min + 200 m ausschwimmen.", [
    ["richtig", 36, "auf 400m | 5x(200m «Kraul, zügig», R 1) | aus 200m"],
    ["falsch", 36, "auf 400m | 4x(200m «Kraul, zügig», R 1) | aus 200m"],
  ]],
  ["running", "15 Min einlaufen – Intervalle (5×3 Min zügig, 1 Min Trab). 10 Min auslaufen.", [
    ["falsch", 44, "5x(3 «Zügig», P 1 «Traben») | aus 10"],
  ]],
  ["cycling", "10 Min einrollen. 5×3 Min. Einbeinig treten, davon 2 Min links und 1 Min rechts, dazwischen je 2 Min Pause. 5 Min ausrollen.", [
    ["falsch", 38, "auf 10 | 5x(3, P 2) | 2 | P 2 | 1 | aus 5"],
  ]],
  ["running", "10 Min einlaufen. 3×5 Min zügig und 5 Min hart. 10 Min auslaufen.", [
    ["richtig", 50, "auf 10 | 3x(5 «Zügig», 5 «Hart») | aus 10"],
    ["falsch", 50, "auf 10 | 3x(5 «Zügig», P 5 «Traben») | aus 10"],
  ]],
  ["running", "10 Min einlaufen. 3×5 Min bei 5:20/km und 5 Min bei 4:50/km. 10 Min auslaufen.", [
    ["falsch", 50, "auf 10 | 3x(5 «Zügig», P 5 «Traben») | aus 10"],
  ]],
  ["running", "10 Min einlaufen. 3×5 Min bei 5:20/km / 5 Min bei 4:50/km. 10 Min auslaufen.", [
    ["falsch", 50, "auf 10 | 3x(5 «Zügig», P 5 «Traben») | aus 10"],
  ]],
  ["running", "10 Min einlaufen. 3×5 Min bei 5:20/km, 5 Min bei 4:50/km. 10 Min auslaufen.", [
    ["richtig", 41, "auf 10 | 3x(5 «Zügig», P 2 «Traben») | 5 «Zügig» | aus 10"],
    ["falsch", 50, "auf 10 | 3x(5 «Zügig», P 5 «Traben») | aus 10"],
  ]],
  ["cycling", "10 Min einrollen. 3×5 Min bei 200 W und 5 Min bei 250 W. 10 Min ausrollen.", [
    ["falsch", 50, "auf 10 | 3x(5 «Zügig», P 5 «Traben») | aus 10"],
  ]],
  ["cycling", "10 Min einrollen. 3×5 Min bei 230 W / 5 Min bei 130 W. 10 Min ausrollen.", [
    ["richtig", 50, "auf 10 | 3x(5 «Zügig», P 5 «Traben») | aus 10"],
    ["falsch", 41, "auf 10 | 3x(5 «Zügig», P 2 «Traben») | aus 10"],
  ]],
  ["running", "10 Min einlaufen. 4×3 Min hart, 3 Min steady. 10 Min auslaufen.", [
    ["richtig", 43, "auf 10 | 4x(3 «Hart», P 2 «Traben») | 3 «Gleichmässig» | aus 10"],
    ["falsch", 40, "auf 10 | 4x(3 «Hart», P 2 «Traben») | aus 10"],
  ]],
  ["running", "10 Min einlaufen. 5×3 Min hart mit 3 Min Trab. 10 Min auslaufen.", [
    ["richtig", 50, "auf 10 | 5x(3 «Hart», P 3 «Traben») | aus 10"],
  ]],
  ["running", "10 Min einlaufen. 5×3 Min hart, 3 Min Trab. 10 Min auslaufen.", [
    ["richtig", 50, "auf 10 | 5x(3 «Hart», P 3 «Traben») | aus 10"],
    ["falsch", 40, "auf 10 | 5x(3 «Hart», P 1 «Traben») | aus 10"],
  ]],
  ["running", "10 Min einlaufen. 5 Min hart, 5 Min locker, dreimal. 10 Min auslaufen.", [
    ["richtig", 50, "auf 10 | 3x(5 «Hart», P 5 «Traben») | aus 10"],
    ["falsch", 30, "auf 10 | 5 «Hart» | 5 «Locker» | aus 10"],
  ]],
  ["running", "10 Min einlaufen. 5 Min hart, 5 Min locker (3×). 10 Min auslaufen.", [
    ["falsch", 30, "auf 10 | 5 «Hart» | 5 «Locker» | aus 10"],
  ]],
  ["running", "10 Min einlaufen. 5 Min hart, 5 Min locker, das Ganze dreimal. 10 Min auslaufen.", [
    ["falsch", 30, "auf 10 | 5 «Hart» | 5 «Locker» | aus 10"],
  ]],
  ["running", "10 Min einlaufen. 5 Min hart, 5 Min locker. Das Ganze dreimal. 10 Min auslaufen.", [
    ["falsch", 30, "auf 10 | 5 «Hart» | 5 «Locker» | aus 10"],
  ]],
  ["running", "10 Min einlaufen. 5 Min hart, 5 Min locker, 3× wiederholen. 10 Min auslaufen.", [
    ["falsch", 30, "auf 10 | 5 «Hart» | 5 «Locker» | aus 10"],
  ]],
  ["running", "10 Min einlaufen. 5 Min hart, 5 Min locker, drei Runden. 10 Min auslaufen.", [
    ["falsch", 30, "auf 10 | 5 «Hart» | 5 «Locker» | aus 10"],
  ]],
  ["running", "10 Min einlaufen. 5 Min hart, 5 Min locker, dann wiederholen. 10 Min auslaufen.", [
    ["falsch", 30, "auf 10 | 5 «Hart» | 5 «Locker» | aus 10"],
  ]],
  ["running", "10 Min einlaufen. 5 Min hart, 5 Min locker, dann von vorn. 10 Min auslaufen.", [
    ["richtig", 40, "auf 10 | 2x(5 «Hart», P 5 «Traben») | aus 10"],
  ]],
  ["running", "10 Min einlaufen. 4×3 Min hart mit 2 Min Trab, 5 Min gehen, das Ganze nochmals. 10 Min auslaufen.", [
    ["richtig", 70, "auf 10 | 4x(3 «Hart», P 2 «Traben») | P 5 «Traben» | 4x(3 «Hart», P 2 «Traben») | P 5 «Traben» | aus 10"],
    ["falsch", 45, "auf 10 | 4x(3 «Hart», P 2 «Traben») | P 5 «Traben» | aus 10"],
  ]],
  ["running", "10 Min einlaufen. 6×3 Min hart mit 2 Min Trab, 6× also, 10 Min auslaufen.", [
    ["richtig", 50, "auf 10 | 6x(3 «Hart», P 2 «Traben») | aus 10"],
  ]],
  ["running", "10 Min einlaufen, 4×4 Min hart mit 3 Min Trab, 10 Min auslaufen. Dreimal tief durchatmen vor dem Start.", [
    ["richtig", 48, "auf 10 | 4x(4 «Hart», P 3 «Traben») | aus 10"],
  ]],
  ["running", "10 Min einlaufen, 30 Min locker, 2× 250 ml trinken. 10 Min auslaufen.", [
    ["richtig", 50, "auf 10 | 30 «Locker» | aus 10"],
  ]],
  ["running", "35 Min locker, danach 6×20 s Steigerungen mit 1 Min Trab.", [
    ["richtig", 43, "35 «Locker» | 6x(20s «Steigerung», P 1 «Traben»)"],
    ["falsch", 35, "27 «Locker» | 6x(20s «Steigerung», P 1 «Traben»)"],
    ["falsch", 43, "35 «Locker» | 6x(20s «Steigerung», 1 «Zügig»)"],
  ]],
  ["running", "35 Min locker, danach 4×20 s Steigerungen.", [
    ["richtig", 35, "30 «Locker» | 4x(20s «Steigerung», P 1 «Traben»)"],
  ]],
  ["running", "35 Min locker, darin 6×20 s Steigerungen mit 1 Min Trab.", [
    ["richtig", 35, "27 «Locker» | 6x(20s «Steigerung», P 1 «Traben»)"],
  ]],
  ["running", "80 Min insgesamt: rund 15 Min locker einlaufen, dann 3×3 km im Marathontempo mit je 3 Min Traben dazwischen, danach locker auslaufen, bis 80 Min voll sind.", [
    ["richtig", 80, "auf 15 | 3x(3000m «Marathontempo», P 3 «Traben») | aus 8"],
    ["falsch", 80, "auf 15 | 3x(3000m «Marathontempo», P 3 «Traben») | aus 80"],
  ]],
  ["running", "Lauf-ABC 10 Min (Hüftlauf, Skipping). Danach 35 Min lockerer Dauerlauf nach Gefühl. Zum Abschluss 8 Steigerungen à 20 Sek, dazwischen 60–90 Sek locker traben.", [
    ["richtig", 58, "10 «Lauf-ABC» | 35 «Locker» | 8x(20s «Steigerung», P 1.25 «Traben»)"],
    ["falsch", 56, "17 «Locker» | 10 «Lauf-ABC» | 18 «Locker» | 8x(20s «Steigerung», P 1.25 «Traben»)"],
  ]],
  ["cycling", "12 Min locker einrollen. Ein Block ohne Pause: 4×(3 Min hart, 270–290 W, direkt danach 2 Min Tempo, 220–235 W). 12 Min ausrollen.", [
    ["richtig", 44, "auf 12 | 4x(3 «Hart», 2 «Tempo») | aus 12"],
    ["falsch", 52, "auf 12 | 4x(3 «Hart», 2 «Tempo», P 2 «Traben») | aus 12"],
  ]],
  ["cycling", "10 Min locker einfahren. Einbeinig: 3× je 1 Min linkes Bein, 1 Min rechtes Bein, dazwischen 2 Min beidbeinig locker. 10 Min ausfahren.", [
    ["richtig", 32, "auf 10 | 3x(1 «Links», 1 «Rechts», P 2 «Locker») | aus 10"],
    ["falsch", 29, "auf 10 | 3x(1 «Technik», P 2 «Locker») | aus 10"],
  ]],
  ["cycling", "10 Min einrollen. Dann 3x: 1 Min 300 W, 2 Min 200 W, 3 Min 150 W. 10 Min ausrollen.", [
    ["richtig", 38, "auf 10 | 3x(1 «Zügig», 2 «Zügig», 3 «Zügig») | aus 10"],
    ["falsch", 34, "auf 10 | 3x(1 «Zügig», P 2 «Traben») | 2 «Zügig» | 3 «Zügig» | aus 10"],
    ["falsch", 29, "auf 10 | 3x(1 «Zügig», P 2 «Traben») | aus 10"],
  ]],
  ["cycling", "15 Min einrollen. Dann 5×4 Min: die erste Minute jeder Wiederholung hart (320–330 W), die folgenden drei Minuten bei 270–290 W. Dazwischen 3 Min rollen. 10 Min ausrollen.", [
    ["richtig", 60, "auf 15 | 5x(1 [320-330 W] «Hart», 3 [270-290 W] «Hart», P 3 «Traben») | aus 10"],
    ["falsch", 60, "auf 15 | 5x(4 [320-330 W] «Hart», P 3 «Traben») | aus 10"],
  ]],
  ["running", "70 Min Nordic Walking. 10 Min flach einwalken, dann 3 Anstiege à 8 Min, dazwischen je 5 Min locker im Flachen, die restliche Zeit flach auswalken.", [
    ["richtig", 70, "auf 10 | 3x(8 «Zügig», P 5 «Traben») | aus 26"],
    ["falsch", 70, "auf 33 | 3x(8 «Zügig», P 5 «Traben») | aus 3"],
  ]],
  ["running", "10 Min einlaufen, 4×8 Min an der Schwelle, die letzten 2 Min bei 4:05/km, dazwischen 2 Min Trab, 12 Min auslaufen.", [
    ["richtig", 62, "auf 10 | 4x(6 «An der Schwelle», 2 [4:00-4:10] «Zügig», P 2 «Traben») | aus 12"],
  ]],
  ["running", "10 Min einlaufen, 4×8 Min bei 4:20/km, die letzten 2 Min bei 4:05/km, dazwischen 2 Min Trab, 12 Min auslaufen.", [
    ["richtig", 62, "auf 10 | 4x(6 [4:15-4:25] «An der Schwelle», 2 [4:00-4:10] «Zügig», P 2 «Traben») | aus 12"],
    ["falsch", 62, "auf 10 | 4x(8 [4:15-4:25] «An der Schwelle», P 2 «Traben») | aus 12"],
  ]],
  ["cycling", "10 Min einrollen, 4×4 Min hart (280–290 W), die letzten 30 s bei 330 W, dazwischen 3 Min locker, 10 Min ausrollen.", [
  ]],
  ["running", "60 Min locker bei 5:50–6:10/km, die letzten 10 Min bei 5:00/km.", [
    ["falsch", 60, "60 [4:55-5:05] «Locker»"],
  ]],
  ["running", "60 Min locker, die letzten 10 Min bei 5:00/km.", [
    ["richtig", 60, "50 «Locker» | 10 [4:55-5:05] «Zügig»"],
  ]],
  ["cycling", "Minute 0–8: locker einrollen. Minute 8–38: 5×3 Min zügig, dazwischen je 3 Min locker. Minute 38–45: ausrollen.", [
    ["richtig", 45, "auf 8 | 5x(3 «Zügig», P 3 «Traben») | aus 7"],
    ["falsch", 45, "auf 15 | 5x(3 «Zügig», P 3 «Traben») | aus 1s"],
  ]],
  ["running", "Zehn Minuten einlaufen, dann viermal vier Minuten hart mit drei Minuten Trab, zum Schluss zehn Minuten auslaufen.", [
    ["richtig", 48, "auf 10 | 4x(4 «Hart», P 3 «Traben») | aus 10"],
    ["falsch", 44, "auf 10 | 4x(3 «Hart», P 3 «Traben») | aus 10"],
  ]],
  ["running", "15 Min einlaufen. Dann 3x: 5 Min an der Schwelle, direkt danach 2 Min schneller. Dazwischen je 3 Min Trab. 10 Min auslaufen.", [
    ["richtig", 55, "auf 15 | 3x(5 «Zügig», 2 «Schneller», P 3 «Traben») | aus 10"],
    ["falsch", 51, "auf 15 | 3x(5 «Zügig», P 3 «Traben») | 2 «Zügig» | aus 10"],
  ]],
  ["cycling", "12 Min einrollen, 4×4 Min hart, gleich darauf 1 Min maximal, dazwischen je 3 Min locker. 10 Min ausrollen.", [
    ["richtig", 54, "auf 12 | 4x(4 «Hart», 1 «Maximal», P 3 «Traben») | aus 10"],
    ["falsch", 51, "auf 12 | 4x(4 «Hart», P 3 «Traben») | 1 «Maximal» | aus 10"],
  ]],
  ["cycling", "60 Min locker rollen. Nach 15 Min Einrollen 5 Sprints einbauen: je 20 s schnell antreten, dazwischen 2 Min locker.", [
    ["richtig", 60, "15 «Locker» | 5x(20s «Sprint», P 2 «Traben») | 33 «Locker»"],
    ["falsch", 60, "48 «Locker» | 5x(20s «Sprint», P 2 «Traben»)"],
    ["falsch", 60, "15 «Locker» | 4x(20s «Sprint», P 2 «Traben») | 35 «Locker»"],
  ]],
  ["cycling", "50 Min locker rollen. Nach 20 Min 5 Antritte à 15 s mit 1 Min Pause.", [
    ["richtig", 50, "20 «Locker» | 5x(15s «Antritt», P 1 «Traben») | 24 «Locker»"],
    ["falsch", 50, "44 «Locker» | 5x(15s «Antritt», P 1 «Traben»)"],
  ]],
  ["running", "15 Min einlaufen, dann 3 Blöcke: 10 Min zügig, 8 Min zügig, 6 Min zügig, dazwischen je 3 Min locker. 10 Min auslaufen.", [
    ["richtig", 55, "auf 15 | 10 «Zügig» | P 3 «Traben» | 8 «Zügig» | P 3 «Traben» | 6 «Zügig» | aus 10"],
    ["falsch", 60, "auf 15 | 3x(10 «Zügig», P 3 «Traben») | 8 «Zügig» | P 3 «Traben» | 6 «Zügig» | aus 10"],
    ["falsch", 60, "auf 15 | 10 «Zügig» | P 3 «Traben» | 8 «Zügig» | P 3 «Traben» | aus 10"],
    ["falsch", 55, "auf 15 | 6 «Zügig» | P 3 «Traben» | 8 «Zügig» | P 3 «Traben» | 10 «Zügig» | aus 10"],
  ]],
  ["running", "10 Min einlaufen, dann drei Stufen: 10 Min locker, 10 Min zügig, 10 Min an der Schwelle. 5 Min auslaufen.", [
    ["richtig", 45, "auf 10 | 10 «Locker» | 10 «Zügig» | 10 «An der Schwelle» | aus 5"],
    ["falsch", 45, "auf 10 | 30 «Zügig» | aus 5"],
    ["falsch", 45, "auf 10 | 3x(10 «Zügig») | aus 5"],
  ]],
  ["cycling", "15 Min einrollen, 2 Blöcke: 12 Min bei 220 W und 8 Min bei 240 W, dazwischen 5 Min locker. 15 Min ausrollen.", [
    ["richtig", 60, "auf 15 | 12 «Zügig» | P 5 «Traben» | 8 «Zügig» | aus 15"],
    ["falsch", 60, "auf 15 | 2x(12 «Zügig», 8 «Zügig», P 5 «Traben») | aus 15"],
  ]],
  ["running", "15 Min einlaufen, dann 3 Runden: 5 Min locker, 3 Min zügig, 2 Min hart. 10 Min auslaufen.", [
    ["richtig", 55, "auf 15 | 3x(5 «Locker», 3 «Zügig», 2 «Hart») | aus 10"],
    ["falsch", 55, "auf 15 | 5 «Locker» | 3 «Zügig» | 2 «Hart» | aus 10"],
    ["falsch", 35, "auf 15 | 5 «Locker» | 3 «Zügig» | 2 «Hart» | aus 10"],
  ]],
  ["running", "15 Min einlaufen, dann 3 Runden: 4 Min zügig, 3 Min hart, 1 Min maximal. 10 Min auslaufen.", [
    ["richtig", 49, "auf 15 | 3x(4 «Zügig», 3 «Hart», 1 «Maximal») | aus 10"],
    ["falsch", 33, "auf 15 | 4 «Zügig» | 3 «Hart» | 1 «Maximal» | aus 10"],
  ]],
  ["running", "15 Min einlaufen, dann 3 Blöcke: 5 Min zügig, 3 Min hart, 2 Min Trabpause. 10 Min auslaufen.", [
    ["richtig", 55, "auf 15 | 3x(5 «Zügig», 3 «Hart», P 2 «Traben») | aus 10"],
    ["falsch", 55, "auf 15 | 5 «Zügig» | 3 «Hart» | P 2 «Traben» | aus 10"],
  ]],
  ["cycling", "15 Min einrollen. Serie 1: 8×40 s hart / 20 s locker. 5 Min Serienpause locker. Serie 2: 8×40 s hart / 20 s locker. 10 Min ausrollen.", [
    ["richtig", 46, "auf 15 | 8x(40s «Hart», P 20s «Traben») | P 5 «Traben» | 8x(40s «Hart», P 20s «Traben») | aus 10"],
    ["falsch", 46, "auf 15 | 8x(40s «Hart», P 20s «Traben») | P 5 «Traben» | aus 10"],
  ]],
  ["cycling", "15 Min einfahren, dann 2×10 Min: je 15 s hart im Wechsel mit 15 s ganz locker, 20 Wiederholungen pro Block. Zwischen den Blöcken 5 Min locker. 10 Min ausfahren.", [
    ["richtig", 50, "auf 15 | 20x(15s «Hart», P 15s «Locker») | P 5 «Traben» | 20x(15s «Hart», P 15s «Locker») | aus 10"],
    ["falsch", 50, "auf 15 | 20x(15s «Hart», P 15s «Locker») | P 5 «Traben» | aus 10"],
    ["falsch", 50, "auf 15 | 2x(10 «Hart», P 5 «Traben») | aus 10"],
  ]],
  ["running", "50 Min locker. Nach 10 Min Einlaufen 6×20 s Steigerungen mit 1 Min Trab, dann locker weiter.", [
    ["richtig", 50, "auf 10 | 6x(20s «Steigerung», P 1 «Traben») | 32 «Locker»"],
    ["falsch", 50, "42 «Locker» | 6x(20s «Steigerung», P 1 «Traben»)"],
  ]],
  ["running", "10 Min einlaufen, dann 40 Min ruhig. Die letzten 20 Min zügig. 5 Min auslaufen.", [
    ["richtig", 70, "auf 10 | 40 «Locker» | 20 «Zügig» | aus 5"],
    ["richtig", 55, "auf 10 | 20 «Locker» | 20 «Zügig» | aus 5"],
    ["falsch", 70, "auf 10 | 20 «Zügig» | 40 «Locker» | aus 5"],
    ["falsch", 70, "auf 10 | 20 «Zügig» | 20 «Locker» | aus 5"],
    ["falsch", 70, "auf 10 | 20 «Locker» | 20 «Zügig» | aus 5"],
  ]],
  ["running", "Locker einlaufen 10 Min, danach 35 Min ruhig im Dauerlauf. In den letzten 15 Min das Tempo anziehen, zügig. Zum Schluss 5 Min auslaufen.", [
    ["richtig", 65, "auf 10 | 35 «Locker» | 15 «Zügig» | aus 5"],
    ["richtig", 50, "auf 10 | 20 «Locker» | 15 «Zügig» | aus 5"],
    ["falsch", 65, "auf 10 | 15 «Zügig» | 35 «Locker» | aus 5"],
    ["falsch", 65, "auf 10 | 20 «Locker» | 15 «Zügig» | aus 5"],
  ]],
  ["running", "40 Min locker. Nach 15 Min 4×30 s Steigerungen mit 90 s Trab. Die letzten 5 Min auslaufen.", [
    ["richtig", 40, "15 «Locker» | 4x(30s «Steigerung», P 1.5 «Traben») | 12 «Locker» | aus 5"],
    ["falsch", 40, "27 «Locker» | 4x(30s «Steigerung», P 1.5 «Traben») | aus 5"],
  ]],
  ["cycling", "50 Min locker rollen. Nach 20 Min 6×15 s Antritte mit 1 Min Pause.", [
    ["richtig", 50, "20 «Locker» | 6x(15s «Antritt», P 1 «Traben») | 22.5 «Locker»"],
    ["falsch", 50, "42.5 «Locker» | 6x(15s «Antritt», P 1 «Traben»)"],
  ]],
  ["running", "15 Min einlaufen. Dann 12×40 s bergauf zügig, dazwischen im Gehen zurück. Auslaufen 10 Min locker.", [
    ["richtig", 45, "auf 15 | 12x(40s «Bergauf», P 1 «Gehen») | aus 10"],
    ["falsch", 45, "auf 15 | 12x(40s «Bergauf», P 10 «Gehen»)"],
    ["falsch", 45, "auf 15 | 12x(40s «Bergauf», P 10 «Gehen») | aus 10"],
  ]],
  ["swimming", "300 m einschwimmen. 8×100 m Kraul, Abgang 2:00. 200 m ausschwimmen.", [
    ["richtig", 45, "auf 300m | 8x(100m «Kraul», R 20s) | aus 200m"],
    ["falsch", 45, "auf 300m | 8x(100m «Kraul», R 2) | aus 200m"],
    ["falsch", 45, "auf 300m | 8x(100m «Kraul», R 2.5) | aus 200m"],
  ]],
  ["swimming", "300 m einschwimmen. 10×50 m Kraul zügig auf Abgang von 75 Sekunden. 200 m ausschwimmen.", [
    ["richtig", 45, "auf 300m | 10x(50m «Kraul», R 15s) | aus 200m"],
    ["falsch", 45, "auf 300m | 10x(50m «Kraul», R 1.25) | aus 200m"],
    ["falsch", 45, "auf 300m | 10x(50m «Kraul», R 1) | aus 200m"],
  ]],
  ["running", "10 Min einlaufen. 6×2 Min hart, Start alle 4 Min. 10 Min auslaufen.", [
    ["richtig", 44, "auf 10 | 6x(2 «Hart», P 2 «Traben») | aus 10"],
    ["falsch", 56, "auf 10 | 6x(2 «Hart», P 4 «Traben») | aus 10"],
  ]],
  ["running", "15 Min einlaufen, dann 3 Sätze: 5 Min an der Schwelle, direkt danach 3 Min hart, direkt danach 1 Min maximal. Zwischen den Sätzen 4 Min locker traben. 10 Min auslaufen.", [
    ["richtig", 64, "auf 15 | 3x(5 «Zügig», 3 «Hart», 1 «Maximal», P 4 «Traben») | aus 10"],
    ["falsch", 56, "auf 15 | 3x(5 «Zügig», P 4 «Traben») | 3 «Hart» | 1 «Maximal» | aus 10"],
    ["falsch", 62, "auf 15 | 3x(5 «Zügig», 3 «Hart», P 4 «Traben») | 1 «Maximal» | aus 10"],
  ]],
  ["cycling", "10 Min einrollen, 4×3 Min zügig, gleich anschliessend 2 Min hart, gleich anschliessend 30 s maximal, dazwischen je 3 Min locker. 10 Min ausrollen.", [
    ["richtig", 54, "auf 10 | 4x(3 «Zügig», 2 «Hart», 30s «Maximal», P 3 «Traben») | aus 10"],
    ["falsch", 53, "auf 10 | 4x(3 «Zügig», 2 «Hart», P 3 «Traben») | 30s «Maximal» | aus 10"],
  ]],
  ["running", "30 Min locker. Danach 5 x 10 Sekunden Bergsprint mit 2 Min Gehpause. 5 Min auslaufen.", [
    ["richtig", 45, "30 «Locker» | 5x(10s «Hügelsprint», P 2 «Gehen») | aus 5"],
    ["falsch", 45, "30 «Locker» | 5x(10s «Hügelsprint», P 1 «Gehen») | aus 5"],
  ]],
  ["cycling", "15 Min einfahren. 5×4 Min bei 110 % FTP (275 W), dazwischen 4 Min locker. 15 Min ausrollen.", [
    ["richtig", 70, "auf 15 | 5x(4 [268-282 W] «Hart», P 4 «Locker») | aus 15"],
  ]],
  ["running", "Locker einlaufen, dann 5×4 Min zügig, dazwischen 3 Min locker. Restliche Zeit ruhig laufen.", [
    ["richtig", 75, "auf 10 | 5x(4 «Zügig», P 3 «Locker») | 30 «Locker»"],
    ["falsch", 75, "auf 40 | 5x(4 «Zügig», P 3 «Locker»)"],
  ]],
  ["running", "15 Min einlaufen. 5×3 Min schnell, dazwischen je 3 Min Trab, bis der Puls unter 130 fällt. 15 Min auslaufen.", [
    ["richtig", 60, "auf 15 | 5x(3 «Schnell», P 3 «Traben») | aus 15"],
  ]],
  ["running", "10 Min einlaufen, 3×10 Min zügig, die letzten 2 Min jeweils schneller, dazwischen 3 Min Trab. 5 Min auslaufen.", [
    ["richtig", 54, "auf 10 | 3x(8 «Zügig», 2 «Schneller», P 3 «Traben») | aus 5"],
    ["falsch", 56, "auf 10 | 3x(10 «Zügig», P 3 «Traben») | 2 «Schneller» | aus 5"],
    ["falsch", 60, "auf 10 | 3x(10 «Zügig», 2 «Schneller», P 3 «Traben») | aus 5"],
  ]],
  ["running", "50 Min lockerer Dauerlauf. Nach etwa 20 Min Laufen 8x30 Sek zügig, dazwischen je 60 Sek traben. Danach locker weiter.", [
    ["richtig", 50, "20 «Locker» | 8x(30s «Zügig», P 1 «Traben») | 18 «Locker»"],
    ["falsch", 50, "5 «Locker» | 20 «Zügig» | 8x(30s «Zügig», P 1 «Traben») | 5 «Locker» | aus 8"],
    ["falsch", 50, "9 «Locker» | 20 «Locker» | 8x(30s «Zügig», P 1 «Traben») | 9 «Locker»"],
    ["falsch", 50, "auf 10 | 8x(30s «Zügig», P 1 «Traben») | 28 «Locker»"],
  ]],
  ["running", "Nach 20 Min lockerem Laufen 8x30 Sek zügig, dazwischen je 60 Sek traben. 10 Min auslaufen.", [
    ["richtig", 45, "20 «Locker» | 8x(30s «Zügig», P 1 «Traben») | aus 10"],
    ["falsch", 45, "auf 5 | 20 «Zügig» | 8x(30s «Zügig», P 1 «Traben») | aus 8"],
  ]],
  ["running", "60 Min Dauerlauf. Nach 30 Min Laufen 10 Min zügig bei 4:50/km, dann locker weiter.", [
    ["richtig", 60, "30 «Locker» | 10 [4:45-4:55] «Zügig» | 20 «Locker»"],
    ["falsch", 60, "10 «Locker» | 30 «Locker» | 10 [4:45-4:55] «Zügig» | 10 «Locker»"],
    ["falsch", 60, "50 «Locker» | 10 [4:45-4:55] «Zügig»"],
  ]],
  ["cycling", "90 Min locker (130-160 W). Nach etwa 45 Min Fahren 4x4 Min an der Schwelle (230-245 W), dazwischen je 3 Min locker rollen.", [
    ["richtig", 90, "45 [130-160 W] «Locker» | 4x(4 [230-245 W] «An der Schwelle», P 3 «Locker rollen») | 17 [130-160 W] «Locker»"],
    ["falsch", 90, "17 [130-160 W] «Locker» | 4x(4 [230-245 W] «An der Schwelle», P 3 «Locker rollen») | 45 [130-160 W] «Locker»"],
  ]],
  ["running", "Nach 15 Min lockerem Laufen 10 Min zügig, danach 15 Min locker.", [
    ["richtig", 40, "15 «Locker» | 10 «Zügig» | 15 «Locker»"],
    ["falsch", 40, "9 «Locker» | 10 «Zügig» | 15 «Locker» | aus 6"],
  ]],
  ["running", "50 Min locker. Ab der 20. Minute 8x30 Sek zügig, dazwischen je 60 Sek traben.", [
    ["richtig", 50, "20 «Locker» | 8x(30s «Zügig», P 1 «Traben») | 18 «Locker»"],
    ["falsch", 50, "10 «Locker» | 8x(30s «Zügig», P 1 «Traben») | 28 «Locker»"],
  ]],
  ["cycling", "15 Min einfahren. 3 Min bei 90 U/min, 3 Min bei 100 U/min, 3 Min bei 110 U/min, dazwischen je 90 Sek locker. 10 Min ausfahren.", [
    ["richtig", 45, "auf 15 | 3 «90 U/min» | P 1.5 «Locker» | 3 «100 U/min» | P 1.5 «Locker» | 3 «110 U/min» | aus 10"],
    ["falsch", 45, "auf 15 | 3 «90 U/min» | P 1.5 «Locker» | 3 «90 U/min» | P 1.5 «Locker» | 3 «90 U/min» | aus 10"],
  ]],
  ["cycling", "15 Min einfahren. 5x3 Min mit 100-110 U/min, dazwischen je 2 Min locker. 10 Min ausfahren.", [
    ["richtig", 50, "auf 15 | 5x(3 «100-110 U/min», P 2 «Locker») | aus 10"],
    ["richtig", 50, "auf 15 | 5x(3 «Schnelle Beine», P 2 «Locker») | aus 10"],
    ["falsch", 50, "auf 15 | 5x(3 «80 U/min», P 2 «Locker») | aus 10"],
  ]],
  ["running", "10 Min einlaufen. 4x3 Min mit 175-180 Schritten/min, dazwischen je 2 Min locker. 10 Min auslaufen.", [
    ["richtig", 40, "auf 10 | 4x(3 «175-180 Schritte/min», P 2 «Locker») | aus 10"],
    ["falsch", 40, "auf 10 | 4x(3 «165 Schritte/min», P 2 «Locker») | aus 10"],
  ]],
  ["swimming", "300 m einschwimmen. Dann 12 x 50 m: ungerade Wiederholungen schnell, gerade Wiederholungen ganz locker, zwischen allen 20 s Pause. 200 m ausschwimmen.", [
    ["richtig", 35, "auf 300m | 6x(50m «Schnell», R 20s, 50m «Locker», R 20s) | aus 200m"],
    ["falsch", 35, "auf 300m | 12x(50m «Kraul», R 20s) | aus 200m"],
    ["falsch", 35, "auf 300m | 6x(50m «Schnell», R 20s) | 6x(50m «Locker», R 20s) | aus 200m"],
    ["falsch", 35, "auf 300m | 12x(50m «Schnell», R 20s, 50m «Locker», R 20s) | aus 200m"],
  ]],
  ["cycling", "10 Min einfahren. 6x3 Min mit 2 Min locker dazwischen. Die ungeraden bei 250 W, die geraden bei 220 W. 10 Min ausfahren.", [
    ["richtig", 50, "auf 10 | 3x(3 [245-255 W], P 2 «Locker», 3 [215-225 W], P 2 «Locker») | aus 10"],
    ["falsch", 50, "auf 10 | 6x(3 [245-255 W], P 2 «Locker») | aus 10"],
  ]],
  ["running", "15 Min einlaufen. Danach die Leiter: 400 m, 800 m, 1200 m, 800 m, 400 m im Schwellenbereich 4:10-4:21/km. Trabpause jeweils halb so lang wie der Abschnitt: 200 m, 400 m, 600 m, 400 m, 200 m ganz locker. 10 Min auslaufen.", [
    ["richtig", 60, "auf 15 | 400m [4:10-4:21] | P 200m | 800m [4:10-4:21] | P 400m | 1200m [4:10-4:21] | P 600m | 800m [4:10-4:21] | P 400m | 400m [4:10-4:21] | aus 10"],
    ["falsch", 60, "auf 15 | 400m [4:10-4:21] | P 200m | 800m [4:10-4:21] | P 200m | 1200m [4:10-4:21] | P 200m | 800m [4:10-4:21] | P 200m | 400m [4:10-4:21] | aus 10"],
    ["falsch", 60, "auf 15 | 400m [4:10-4:21] | P 200m | 1200m [4:10-4:21] | P 400m | 800m [4:10-4:21] | P 600m | 800m [4:10-4:21] | P 400m | 400m [4:10-4:21] | aus 10"],
  ]],
  ["swimming", "300 m einschwimmen, dann 3 Durchgänge 100-75-50-25 m nach Gefühl, zwischen den Abschnitten 20 s Pause, zwischen den Durchgängen 50 m locker. 100 m ausschwimmen.", [
    ["richtig", 35, "auf 300m | 3x(100m, R 20s, 75m, R 20s, 50m, R 20s, 25m, P 50m «Locker») | aus 100m"],
    ["falsch", 35, "auf 300m | 3x(100m, R 20s, 75m, R 20s, 50m, P 50m «Locker») | aus 100m"],
    ["falsch", 35, "auf 300m | 100m | R 20s | 75m | R 20s | 50m | R 20s | 25m | P 50m «Locker» | aus 100m"],
  ]],
  ["running", "15 Min einlaufen, dann 3 Serien à 400 m - 300 m - 200 m (3:55-4:05/km). Zwischen den Wiederholungen je 200 m Trabpause, zwischen den Serien 4 Min Serienpause. 10 Min auslaufen.", [
    ["richtig", 60, "auf 15 | 400m [3:55-4:05] | P 200m «Traben» | 300m [3:55-4:05] | P 200m «Traben» | 200m [3:55-4:05] | P 4 «Serienpause» | 400m [3:55-4:05] | P 200m «Traben» | 300m [3:55-4:05] | P 200m «Traben» | 200m [3:55-4:05] | P 4 «Serienpause» | 400m [3:55-4:05] | P 200m «Traben» | 300m [3:55-4:05] | P 200m «Traben» | 200m [3:55-4:05] | aus 10"],
    ["falsch", 60, "auf 15 | 3x(400m [3:55-4:05], P 200m «Traben») | P 4 «Serienpause» | aus 10"],
    ["falsch", 60, "auf 15 | 400m [3:55-4:05] | P 200m «Traben» | 300m [3:55-4:05] | P 200m «Traben» | 200m [3:55-4:05] | P 4 «Serienpause» | aus 10"],
  ]],
  ["running", "15 Min einlaufen. 5 Min an der Schwelle, 4 Min Pause, 4 Min an der Schwelle, 3 Min Pause, 3 Min schnell. 10 Min auslaufen.", [
    ["richtig", 50, "auf 15 | 5 «An der Schwelle» | P 4 | 4 «An der Schwelle» | P 3 | 3 «Schnell» | aus 10"],
    ["falsch", 50, "auf 15 | 5 «An der Schwelle» | P 3 | 4 «An der Schwelle» | P 3 | 3 «Schnell» | aus 10"],
  ]],
  ["running", "Einlaufen 15 Min locker, dann 8x 1 Min hart mit 1 Min locker dazwischen, 5 Min traben, danach nochmals 8x 1 Min hart mit 1 Min locker, auslaufen 10 Min. Zielband für die harten Minuten 3:55-4:05/km.", [
    ["richtig", 62, "auf 15 | 8x(1 [3:55-4:05] «Hart», P 1 «Locker») | P 5 «Traben» | 8x(1 [3:55-4:05] «Hart», P 1 «Locker») | aus 10"],
    ["richtig", 62, "auf 15 | 8x(1 [3:55-4:05] «Hart», P 1 «Locker») | P 5 «Traben» | 8x(1 [4:30-4:40] «Hart», P 1 «Locker») | aus 10"],
  ]],
  ["cycling", "Einfahren 12 Min locker. Dann 3x10 Min durchgehend: je 5 Min tiefe Kadenz (rund 50-60 U/min) und 5 Min hohe Kadenz (rund 100-110 U/min). Zwischen den Blöcken 3 Min locker. Ausfahren 7 Min. Leistung im Grundlageband 140-188 W.", [
    ["richtig", 58, "auf 12 | 3x(5 [140-188 W] «Tiefe Kadenz, 50-60 U/min», 5 [140-188 W] «Hohe Kadenz, 100-110 U/min», P 3 «Locker») | aus 7"],
    ["falsch", 58, "auf 12 | 3x(5 [140-188 W] «Hohe Kadenz, 100-110 U/min», 5 [140-188 W] «Hohe Kadenz, 100-110 U/min», P 3 «Locker») | aus 7"],
  ]],
  ["running", "10 Min einlaufen, dann 40 Min ruhig (5:20-5:50/km). Die letzten 20 Min zügig (4:50-5:00/km). 5 Min auslaufen.", [
    ["richtig", 55, "auf 10 | 20 [5:20-5:50] «Locker» | 20 [4:50-5:00] «Zügig» | aus 5"],
    ["falsch", 55, "auf 10 | 40 [4:50-5:00] «Zügig» | aus 5"],
  ]],
  ["running", "60 Min locker laufen, Start bei 6:30/km, dann nach Gefühl.", [
    ["richtig", 60, "60 «Locker»"],
  ]],
  ["running", "Durchgehender Lauf in drei Blöcken ohne Pause dazwischen: 10 Min locker, dann 10 Min zügig, dann 10 Min an der Schwelle.", [
    ["richtig", 30, "10 «Locker» | 10 «Zügig» | 10 «An der Schwelle»"],
    ["falsch", 30, "10 «Zügig» | 10 «An der Schwelle» | 10 «Locker»"],
    ["falsch", 61, "10 «Zügig» | 10 «An der Schwelle» | 3x(10 «Locker», P 2.5) | aus 3"],
    ["falsch", 35, "3x(10 «An der Schwelle, Zügig», P 2.5)"],
    ["falsch", 30, "10 «Locker» | 10 «Zügig» | P 2 | 10 «An der Schwelle»"],
    ["falsch", 30, "10 «Locker» | 10 «An der Schwelle» | 10 «Zügig»"],
  ]],
  ["running", "10 Min einlaufen. 3 Serien: 5 Min zügig, dann 2 Min Trab. 10 Min auslaufen.", [
    ["richtig", 41, "auf 10 | 3x(5 «Zügig», P 2 «Traben») | aus 10"],
    ["falsch", 60, "auf 10 | 3x(5 «Zügig», P 5) | 2 «Locker» | aus 10"],
    ["falsch", 41, "auf 10 | 5 «Zügig» | P 2 | aus 10"],
  ]],
  ["running", "Drei Teile: 15 Min einlaufen, dann 20 Min zügig, dann 10 Min auslaufen.", [
    ["richtig", 45, "auf 15 | 20 «Zügig» | aus 10"],
    ["falsch", 45, "auf 15 | 3x(20 «Zügig», P 2) | aus 10"],
  ]],
  ["running", "10 Min einlaufen. 2 Blöcke: 8 Min zügig, dann 4 Min hart. 10 Min auslaufen.", [
    ["richtig", 32, "auf 10 | 8 «Zügig» | 4 «Hart» | aus 10"],
    ["richtig", 44, "auf 10 | 2x(8 «Zügig», 4 «Hart») | aus 10"],
    ["falsch", 46, "auf 10 | 2x(8 «Zügig», P 3) | 4 «Hart» | aus 10"],
  ]],
  ["running", "Lauf in drei Teilen: Erst 10 Min locker, dann 10 Min zügig und zum Schluss 10 Min locker.", [
    ["richtig", 30, "10 «Locker» | 10 «Zügig» | 10 «Locker»"],
    ["falsch", 30, "10 «Locker» | 10 «Locker» | 10 «Zügig»"],
    ["falsch", 70, "3x(10 «Locker», 10 «Zügig») | 10 «Locker»"],
  ]],
  ["cycling", "5 Min einrollen. 3 Blöcke: 5 Min Grundlage, 3 Min zügig und zum Schluss 2 Min hart. 5 Min ausrollen.", [
    ["richtig", 40, "auf 5 | 3x(5 «Locker», 3 «Zügig», 2 «Hart») | aus 5"],
    ["falsch", 40, "auf 5 | 3x(5 «Locker», 3 «Zügig») | 2 «Hart» | aus 5"],
  ]],
  ["running", "10 Min einlaufen. 4 Runden: 3 Min zügig, 1 Min hart und dann 2 Min Trab. 10 Min auslaufen.", [
    ["richtig", 44, "auf 10 | 4x(3 «Zügig», 1 «Hart», P 2 «Traben») | aus 10"],
    ["falsch", 44, "auf 10 | 4x(3 «Zügig», 1 «Hart») | P 2 | aus 10"],
    ["falsch", 41, "auf 10 | 4x(3 «Zügig», P 2) | 1 «Hart» | aus 10"],
  ]],
  ["running", "15 Min einlaufen. 6x3 Min hart, dazwischen traben. 10 Min auslaufen.", [
    ["richtig", 50, "auf 15 | 6x(3 «Hart», P 2 «Traben») | aus 10"],
    ["falsch", 50, "auf 15 | 6x(3 «Hart») | aus 10"],
  ]],
  ["running", "15 Min einlaufen. 6x3 Min hart, Pause gleich lang wie die Belastung. 10 Min auslaufen.", [
    ["richtig", 56, "auf 15 | 6x(3 «Hart», P 3) | aus 10"],
    ["falsch", 56, "auf 15 | 6x(3 «Hart», P 1) | aus 10"],
  ]],
  ["running", "15 Min einlaufen. 5x4 Min hart, Trabpause halb so lang. 10 Min auslaufen.", [
    ["richtig", 50, "auf 15 | 5x(4 «Hart», P 2) | aus 10"],
    ["falsch", 50, "auf 15 | 5x(4 «Hart», P 4) | aus 10"],
  ]],
  ["running", "15 Min einlaufen. Dann 3 Runden: 30 Sek schnell, 60 Sek schnell, 90 Sek schnell, 60 Sek schnell, 30 Sek schnell. Dazwischen Trab etwa gleich lang wie der Abschnitt; zwischen den Runden 3 Min Trab. 10 Min auslaufen.", [
    ["richtig", 60, "auf 15 | 3x(30s «Schnell», P 30s «Traben», 1 «Schnell», P 1 «Traben», 1.5 «Schnell», P 1.5 «Traben», 1 «Schnell», P 1 «Traben», 30s «Schnell», P 3 «Traben») | aus 10"],
    ["falsch", 60, "auf 15 | 3x(30s «Schnell», 1 «Schnell», 1.5 «Schnell», 1 «Schnell», 30s «Schnell», P 3 «Traben») | aus 10"],
  ]],
  ["running", "15 Min einlaufen. 3 Runden: 1 Min hart, 2 Min zügig, 1 Min hart, dazwischen jeweils 1 Min Trab. 10 Min auslaufen.", [
    ["richtig", 45, "auf 15 | 3x(1 «Hart», P 1, 2 «Zügig», P 1, 1 «Hart», P 1) | aus 10"],
    ["falsch", 45, "auf 15 | 3x(1 «Hart», 2 «Zügig», 1 «Hart», P 1) | aus 10"],
  ]],
  ["other", "5 Min locker einsteigen, dann 5×2 Min schnell mit je 1 Min locker dazwischen, 5 Min locker auslaufen.", [
    ["richtig", 25, "auf 5 | 5x(2 «Schnell», P 1 «Locker») | aus 5"],
    ["falsch", 25, "auf 5 | 5x(P 2 «Locker», P 1 «Locker») | aus 5"],
  ]],
  ["running", "10 Min einlaufen. 4× 3 Min an der Schwelle, direkt danach 1 Min flotter als die Schwelle, dazwischen je 2 Min Trab. 11 Min auslaufen.", [
    ["richtig", 45, "auf 10 | 4x(3 «An der Schwelle», 1 «Über der Schwelle», P 2 «Traben») | aus 11"],
    ["falsch", 45, "auf 10 | 4x(3 «An der Schwelle», P 1 «Locker», P 2 «Traben») | aus 11"],
  ]],
  ["running", "15 Min einlaufen, 4×1'500 m bei 4:20/km mit 3 Min Trab. 10 Min auslaufen.", [
    ["richtig", 63, "auf 15 | 4x(1500m [4:15-4:25], P 3 «Traben») | aus 10"],
    ["falsch", 63, "auf 15 | 4x(1500m [4:15-4:25], 3 «Zügig») | aus 10"],
  ]],
  ["running", "10 Min einlaufen, 5×3 Min zügig mit 2 Min Trab, den Rest locker auslaufen.", [
    ["richtig", 60, "auf 10 | 5x(3 «Zügig», P 2 «Traben») | aus 25"],
    ["falsch", 60, "auf 10 | 5x(3 «Zügig», 2 «Zügig») | aus 25"],
  ]],
  ["running", "10 Min locker einlaufen. Dann 6x 40 Sekunden mit kurzen, schnellen Schritten, dazwischen 80 Sekunden traben. Jeweils drei am Stück, dazwischen ein paar Minuten locker. Rest locker, 5 Min auslaufen.", [
    ["richtig", 50, "auf 10 | 14 «Locker» | 3x(40s «Kurze Schritte», P 1.33 «Traben») | 4 «Locker» | 3x(40s «Kurze Schritte», P 1.33 «Traben») | 5 «Locker» | aus 5"],
  ]],
  ["swimming", "300 m einschwimmen. Technikteil rund 12 Min: Abschlag, Einarmschwimmen, kurze Pausen. Dann 6x50 m zügig mit 25 s Pause, dazwischen je 50 m locker. 200 m ausschwimmen.", [
    ["richtig", 40, "auf 300m | 12 «Technik» | 6x(50m «Zügig», R 25s, 50m «Locker») | aus 200m"],
  ]],
  ["running", "45 Min Dauerlauf in drei Blöcken, alle 15 Min eine Stufe schneller. Block 1 (0-15 Min): locker, 6:10-5:50/km. Block 2 (15-30 Min): 5:50-5:30/km. Block 3 (30-45 Min): 5:30-5:10/km.", [
    ["richtig", 45, "15 [5:50-6:10] «Locker» | 15 [5:30-5:50] «Gleichmässig» | 15 [5:10-5:30] «Zügig»"],
  ]],
  ["running", "15 Min einlaufen und 3 Steigerungen. 3 Serien mit je 800 m, 500 m und 200 m schnell: 800 m in 4:20/km, 500 m in 4:10/km, 200 m in 4:00/km. Nach dem 800er 2:30 Min traben, nach dem 500er 2 Min, zwischen den Serien 4 Min. 10 Min auslaufen.", [
    ["richtig", 75, "auf 15 | 3x(20s «Steigerung», P 1) | 3x(800m [4:15-4:25] «Schnell», P 2.5 «Traben», 500m [4:05-4:15] «Schnell», P 2 «Traben», 200m [3:55-4:05] «Schnell», P 4 «Traben») | aus 10"],
  ]],
  ["running", "12 Min einlaufen. 8 Mal eine Treppe zügig hoch (je ca. 45-60 s), gehend nach unten. 10 Min auslaufen.", [
    ["richtig", 45, "auf 12 | 8x(50s «Treppe hoch», P 1.5 «Gehen») | aus 10"],
  ]],
  ["cycling", "15 Min einfahren. Dann 5 Stufen à 5 Min, jede 20 Watt schwerer als die vorige, ohne Pause dazwischen. Danach 10 Min locker ausfahren.", [
    ["richtig", 50, "auf 15 | 5 «Stufe 1» | 5 «Stufe 2» | 5 «Stufe 3» | 5 «Stufe 4» | 5 «Stufe 5» | aus 10"],
  ]],
  ["cycling", "Einfahren 15 Min locker, danach 3x1 Min zügig antreten mit je 1 Min Pause, dann 5 Min locker rollen. Test: 20 Min so gleichmässig wie möglich, die ersten 5 Min bewusst kontrolliert, die letzten 5 Min alles geben. Ausfahren 10 Min.", [
    ["richtig", 58, "auf 15 | 3x(1 «Zügig», P 1) | 5 «Locker» | 20 «Test» | aus 10"],
    ["richtig", 58, "auf 15 | 3x(1 «Zügig», P 1) | 5 «Locker» | 5 «Test, kontrolliert» | 10 «Test» | 5 «Test, alles geben» | aus 10"],
  ]],
  ["cycling", "3 Stunden locker rollen, in jeder vollen Stunde ein 10-Minuten-Block zügig, dazwischen wieder locker.", [
    ["richtig", 180, "3x(50 «Locker», 10 «Zügig»)"],
    ["richtig", 180, "50 «Locker» | 10 «Zügig» | 50 «Locker» | 10 «Zügig» | 50 «Locker» | 10 «Zügig»"],
  ]],
  ["hiking", "2,5 Stunden Wandern in lockerem Tempo. Zwei steile Anstiege à 15 Minuten, dazwischen flacher. Nach den Anstiegen jeweils 5 Minuten locker gehen.", [
    ["richtig", 150, "50 «Locker gehen» | 2x(15 «Steiler Anstieg», P 5 «Locker») | 60 «Locker gehen»"],
    ["richtig", 150, "50 «Locker gehen» | 15 «Steiler Anstieg» | 5 «Locker» | 30 «Locker gehen» | 15 «Steiler Anstieg» | 5 «Locker» | 30 «Locker gehen»"],
  ]],
  ["running", "15 Min einlaufen. Dann fallende Intervalle 5-4-3-2-1 Min mit je 2 Min Trab dazwischen: die 5, 4 und 3 Min bei 4:30/km, die 2 und 1 Min bei 4:10/km. 10 Min auslaufen.", [
    ["richtig", 48, "auf 15 | 5 [4:25-4:35] | P 2 «Traben» | 4 [4:25-4:35] | P 2 «Traben» | 3 [4:25-4:35] | P 2 «Traben» | 2 [4:05-4:15] | P 2 «Traben» | 1 [4:05-4:15] | aus 10"],
  ]],
  ["running", "15 Min einlaufen, dann 5x3 Min mit je 90 s Trab: 1. 4:50/km, 2. 4:40/km, 3. 4:30/km, 4. 4:20/km, 5. 4:10/km. 10 Min auslaufen.", [
    ["richtig", 48, "auf 15 | 3 [4:45-4:55] | P 1.5 «Traben» | 3 [4:35-4:45] | P 1.5 «Traben» | 3 [4:25-4:35] | P 1.5 «Traben» | 3 [4:15-4:25] | P 1.5 «Traben» | 3 [4:05-4:15] | P 1.5 «Traben» | aus 10"],
    ["richtig", 48, "auf 15 | 5x(3 [4:10-4:50] «Steigernd», P 1.5 «Traben») | aus 10"],
  ]],
  ["running", "10 km locker (etwa 5:45/km). Ab km 8 beschleunigen: die letzten 2 km progressiv von 5:30/km auf 5:00/km. Danach 5 Min locker auslaufen.", [
    ["richtig", 62, "8000m [5:40-5:50] «Locker» | 2000m [5:00-5:30] «Steigernd» | aus 5"],
  ]],
  ["cycling", "15 Min einrollen. Dann 3×12 Min Over-Under: pro Intervall dreimal 3 Min bei 200-210 W und 1 Min bei 245-255 W. Zwischen den Intervallen 4 Min locker. 10 Min ausrollen.", [
    ["richtig", 69, "auf 15 | 3x(3 [200-210 W], 1 [245-255 W]) | P 4 «Locker» | 3x(3 [200-210 W], 1 [245-255 W]) | P 4 «Locker» | 3x(3 [200-210 W], 1 [245-255 W]) | aus 10"],
  ]],
  ["elliptical", "10 Min einlaufen. Danach Pyramide über 4 Stufen: je 3 Min pro Stufe hinauf und in denselben Stufen wieder zurück, 24 Min. Zum Schluss 6 Min auslaufen.", [
    ["richtig", 40, "auf 10 | 8x(3 «Stufe») | aus 6"],
    ["richtig", 40, "auf 10 | 3 «Stufe 1» | 3 «Stufe 2» | 3 «Stufe 3» | 3 «Stufe 4» | 3 «Stufe 4» | 3 «Stufe 3» | 3 «Stufe 2» | 3 «Stufe 1» | aus 6"],
  ]],
  ["running", "40 Minuten auf dem Laufband: alle 5 Minuten 1 % mehr Steigung, also 1-2-3-4-5-6-7-8 %. Das Tempo bleibt locker.", [
    ["richtig", 40, "5 «Locker, 1 %» | 5 «Locker, 2 %» | 5 «Locker, 3 %» | 5 «Locker, 4 %» | 5 «Locker, 5 %» | 5 «Locker, 6 %» | 5 «Locker, 7 %» | 5 «Locker, 8 %»"],
  ]],
  ["running", "10 Min einlaufen. Dann 20 Min Fahrtspiel: wiederholt 1-2 Min zügig und dazwischen 1-2 Min locker, bis die 20 Min voll sind. 10 Min auslaufen.", [
    ["richtig", 40, "auf 10 | 10x(1 «Zügig», P 1 «Traben») | aus 10"],
    ["richtig", 40, "auf 10 | 5x(2 «Zügig», P 2 «Traben») | aus 10"],
  ]],
  ["running", "50 Min locker. Bei Minute 10, 20 und 30 jeweils 1 Min zügig (ca. 4:40-4:50/km), danach zurück ins lockere Tempo. Letzte 10 Min locker auslaufen.", [
    ["richtig", 50, "10 «Locker» | 1 [4:40-4:50] «Zügig» | 9 «Locker» | 1 [4:40-4:50] «Zügig» | 9 «Locker» | 1 [4:40-4:50] «Zügig» | 9 «Locker» | aus 10"],
    ["richtig", 50, "10 «Locker» | 3x(1 [4:40-4:50] «Zügig», 9 «Locker») | aus 10"],
  ]],
  ["cycling", "10 Min einrollen, dann alle 8 Minuten ein 20-Sekunden-Sprint (insgesamt 5), dazwischen locker. Letzte 5 Minuten ausrollen.", [
    ["richtig", 55, "auf 10 | 5x(20s «Sprint», 7.5 «Locker») | aus 5"],
  ]],
  ["running", "15 Min einlaufen. Hauptteil im Wechsel: 800 m an der Schwelle, danach 2 Min Trab, dann 400 m schneller mit 1:30 Min Trab. Reihenfolge: 800-400-800-400-800-400. 10 Min auslaufen.", [
    ["richtig", 60, "auf 15 | 3x(800m «Schwelle», P 2 «Traben», 400m «Schnell», P 1.5 «Traben») | aus 10"],
  ]],
  ["running", "20 Min einlaufen. 4×1 Meile (1.6 km) bei 4:30-4:35/km, dazwischen 2 Min Trab. 10 Min auslaufen.", [
    ["richtig", 65, "auf 20 | 4x(1600m [4:30-4:35], P 2 «Traben») | aus 10"],
    ["richtig", 65, "auf 20 | 4x(1609m [4:30-4:35], P 2 «Traben») | aus 10"],
  ]],
  ["cycling", "15 Min einfahren. Danach 4 Stufen à 5 Min ohne Pause: Stufe 1 150-170 W, Stufe 2 180-200 W, Stufe 3 210-230 W, Stufe 4 240-260 W. Danach 3x1 Min voll, dazwischen je 2 Min locker. 10 Min ausfahren.", [
    ["richtig", 54, "auf 15 | 5 [150-170 W] «Stufe 1» | 5 [180-200 W] «Stufe 2» | 5 [210-230 W] «Stufe 3» | 5 [240-260 W] «Stufe 4» | 3x(1 «Voll», P 2 «Locker») | aus 10"],
  ]],
  ["running", "15 Min einlaufen. Leiter: 200 m, 400 m, 600 m, 400 m, 200 m an der Schwelle. Trabpause jeweils halb so lang wie der Abschnitt: 100 m, 200 m, 300 m, 200 m, 100 m. 10 Min auslaufen.", [
    ["richtig", 45, "auf 15 | 200m «Schwelle» | P 100m | 400m «Schwelle» | P 200m | 600m «Schwelle» | P 300m | 400m «Schwelle» | P 200m | 200m «Schwelle» | P 100m | aus 10"],
  ]],
  ["running", "15 Min einlaufen. 3 Blöcke à 8 Min: in jedem Block zweimal 3 Min zügig, dazwischen 1 Min über der Schwelle, ohne Pause im Block. Zwischen den Blöcken 2 Min Trab. 10 Min auslaufen.", [
    ["richtig", 55, "auf 15 | 3x(3 «Zügig», 1 «Über der Schwelle», 3 «Zügig», 1 «Über der Schwelle», P 2 «Traben») | aus 10"],
  ]],
  ["cycling", "Ein- und Ausfahren je 10-15 Min. 5x3 Min hart, dazwischen je 3 Min locker. Erste Wiederholung rund 250 W, Wiederholungen 2 bis 4 rund 265 W, die letzte bis 280 W.", [
    ["richtig", 57, "auf 15 | 3 [245-255 W] «Hart» | P 3 «Locker» | 3x(3 [260-270 W] «Hart», P 3 «Locker») | 3 [270-280 W] «Hart» | aus 15"],
    ["richtig", 57, "auf 15 | 5x(3 [250-280 W] «Hart», P 3 «Locker») | aus 12"],
  ]],
  ["cycling", "15 Min einfahren. Dann 2×20 Min Sweet Spot: je 17 Min bei 205-215 W, die letzten 3 Min des Blocks bei 240-250 W. Dazwischen 5 Min locker. 10 Min ausfahren.", [
    ["richtig", 70, "auf 15 | 2x(17 [205-215 W] «Sweet Spot», 3 [240-250 W] «Über der Schwelle», P 5 «Locker») | aus 10"],
  ]],
  ["swimming", "4 x 200 m mit 30 s Pause, danach 8 x 25 m Sprint mit 30 s Pause.", [
    ["richtig", 30, "4x(200m, R 30s) | 8x(25m «Sprint», R 30s)"],
  ]],
  ["other", "5 Min locker einsteigen, dann 5x 2 Min schnell mit je 1 Min locker dazwischen, 5 Min locker auslaufen.", [
    ["richtig", 25, "auf 5 | 5x(2 «Schnell», P 1 «Locker») | aus 5"],
  ]],
  ["other", "15 Min einfahren, 4×6 Min auf der Strecke mit 5 Min Pause, 15 Min ausfahren.", [
    ["richtig", 74, "auf 15 | 4x(6, P 5) | aus 15"],
    ["falsch", 74, "auf 15 | P 44 | aus 15"],
    ["falsch", 74, "auf 15 | 3x(6, P 5) | aus 15"],
    ["falsch", 74, "auf 15 | 44 | aus 15"],
  ]],
  ["cycling", "12 Min einrollen, 3 Serien à 13×30/15 s hart, 3 Min Serienpause, 10 Min ausrollen.", [
    ["richtig", 57, "auf 12 | 13x(30s «Hart», P 15s) | P 3 «Serienpause» | 13x(30s «Hart», P 15s) | P 3 «Serienpause» | 13x(30s «Hart», P 15s) | aus 10"],
    ["falsch", 57, "auf 12 | 13x(30s «Hart», P 15s) | P 3 «Serienpause» | 13x(30s «Hart», P 15s) | aus 20"],
    ["falsch", 57, "auf 12 | 32 «Hart» | aus 10"],
    ["falsch", 57, "auf 12 | 13x(30s «Hart», P 30s) | P 3 «Serienpause» | 13x(30s «Hart», P 30s) | P 3 «Serienpause» | 13x(30s «Hart», P 30s) | aus 10"],
    ["falsch", 57, "auf 12 | 13x(30s «Hart», 15s «Hart») | P 3 «Serienpause» | 13x(30s «Hart», 15s «Hart») | P 3 «Serienpause» | 13x(30s «Hart», 15s «Hart») | aus 10"],
    ["falsch", 57, "auf 12 | 13x(P 30s, 15s «Hart») | P 3 «Serienpause» | 13x(P 30s, 15s «Hart») | P 3 «Serienpause» | 13x(P 30s, 15s «Hart») | aus 10"],
    ["falsch", 57, "auf 12 | 39x(30s «Hart», P 15s) | aus 16"],
    ["falsch", 57, "auf 12 | 10x(30s «Hart», P 15s) | P 3 «Serienpause» | 10x(30s «Hart», P 15s) | P 3 «Serienpause» | 10x(30s «Hart», P 15s) | aus 16"],
  ]],
  ["cycling", "12 Min einrollen, 3 Serien à 13×30/15 hart, 3 Min Serienpause, 10 Min ausrollen.", [
    ["richtig", 57, "auf 12 | 13x(30s «Hart», P 15s) | P 3 «Serienpause» | 13x(30s «Hart», P 15s) | P 3 «Serienpause» | 13x(30s «Hart», P 15s) | aus 10"],
    ["falsch", 57, "auf 12 | 13x(30s «Hart», P 15s) | P 3 «Serienpause» | 13x(30s «Hart», P 15s) | aus 20"],
    ["falsch", 57, "auf 12 | 32 «Hart» | aus 10"],
    ["falsch", 57, "auf 12 | 13x(30s «Hart», P 30s) | P 3 «Serienpause» | 13x(30s «Hart», P 30s) | P 3 «Serienpause» | 13x(30s «Hart», P 30s) | aus 10"],
    ["falsch", 57, "auf 12 | 13x(30s «Hart», 15s «Hart») | P 3 «Serienpause» | 13x(30s «Hart», 15s «Hart») | P 3 «Serienpause» | 13x(30s «Hart», 15s «Hart») | aus 10"],
    ["falsch", 57, "auf 12 | 13x(P 30s, 15s «Hart») | P 3 «Serienpause» | 13x(P 30s, 15s «Hart») | P 3 «Serienpause» | 13x(P 30s, 15s «Hart») | aus 10"],
    ["falsch", 57, "auf 12 | 39x(30s «Hart», P 15s) | aus 16"],
    ["falsch", 57, "auf 12 | 10x(30s «Hart», P 15s) | P 3 «Serienpause» | 10x(30s «Hart», P 15s) | P 3 «Serienpause» | 10x(30s «Hart», P 15s) | aus 16"],
  ]],
  ["cycling", "12 Min einrollen, 3 Serien à 13 Wiederholungen 30/15 s hart, 3 Min Serienpause, 10 Min ausrollen.", [
    ["richtig", 57, "auf 12 | 13x(30s «Hart», P 15s) | P 3 «Serienpause» | 13x(30s «Hart», P 15s) | P 3 «Serienpause» | 13x(30s «Hart», P 15s) | aus 10"],
    ["falsch", 57, "auf 12 | 13x(30s «Hart», P 15s) | P 3 «Serienpause» | 13x(30s «Hart», P 15s) | aus 20"],
    ["falsch", 57, "auf 12 | 32 «Hart» | aus 10"],
    ["falsch", 57, "auf 12 | 13x(30s «Hart», P 30s) | P 3 «Serienpause» | 13x(30s «Hart», P 30s) | P 3 «Serienpause» | 13x(30s «Hart», P 30s) | aus 10"],
    ["falsch", 57, "auf 12 | 13x(30s «Hart», 15s «Hart») | P 3 «Serienpause» | 13x(30s «Hart», 15s «Hart») | P 3 «Serienpause» | 13x(30s «Hart», 15s «Hart») | aus 10"],
    ["falsch", 57, "auf 12 | 13x(P 30s, 15s «Hart») | P 3 «Serienpause» | 13x(P 30s, 15s «Hart») | P 3 «Serienpause» | 13x(P 30s, 15s «Hart») | aus 10"],
    ["falsch", 57, "auf 12 | 39x(30s «Hart», P 15s) | aus 16"],
    ["falsch", 57, "auf 12 | 10x(30s «Hart», P 15s) | P 3 «Serienpause» | 10x(30s «Hart», P 15s) | P 3 «Serienpause» | 10x(30s «Hart», P 15s) | aus 16"],
  ]],
  ["cycling", "12 Min einrollen, 3 Serien 30/15 mit je 13 Wiederholungen, hart, 3 Min Serienpause, 10 Min ausrollen.", [
    ["richtig", 57, "auf 12 | 13x(30s «Hart», P 15s) | P 3 «Serienpause» | 13x(30s «Hart», P 15s) | P 3 «Serienpause» | 13x(30s «Hart», P 15s) | aus 10"],
    ["falsch", 57, "auf 12 | 13x(30s «Hart», P 15s) | P 3 «Serienpause» | 13x(30s «Hart», P 15s) | aus 20"],
    ["falsch", 57, "auf 12 | 32 «Hart» | aus 10"],
    ["falsch", 57, "auf 12 | 13x(30s «Hart», P 30s) | P 3 «Serienpause» | 13x(30s «Hart», P 30s) | P 3 «Serienpause» | 13x(30s «Hart», P 30s) | aus 10"],
    ["falsch", 57, "auf 12 | 13x(30s «Hart», 15s «Hart») | P 3 «Serienpause» | 13x(30s «Hart», 15s «Hart») | P 3 «Serienpause» | 13x(30s «Hart», 15s «Hart») | aus 10"],
    ["falsch", 57, "auf 12 | 13x(P 30s, 15s «Hart») | P 3 «Serienpause» | 13x(P 30s, 15s «Hart») | P 3 «Serienpause» | 13x(P 30s, 15s «Hart») | aus 10"],
    ["falsch", 57, "auf 12 | 39x(30s «Hart», P 15s) | aus 16"],
    ["falsch", 57, "auf 12 | 10x(30s «Hart», P 15s) | P 3 «Serienpause» | 10x(30s «Hart», P 15s) | P 3 «Serienpause» | 10x(30s «Hart», P 15s) | aus 16"],
  ]],
  ["cycling", "12 Min einrollen, 30/15-Intervalle: 3 Serien à 13 Wiederholungen, 3 Min Serienpause, 10 Min ausrollen.", [
    ["richtig", 57, "auf 12 | 13x(30s «Hart», P 15s) | P 3 «Serienpause» | 13x(30s «Hart», P 15s) | P 3 «Serienpause» | 13x(30s «Hart», P 15s) | aus 10"],
    ["falsch", 57, "auf 12 | 13x(30s «Hart», P 15s) | P 3 «Serienpause» | 13x(30s «Hart», P 15s) | aus 20"],
    ["falsch", 57, "auf 12 | 32 «Hart» | aus 10"],
    ["falsch", 57, "auf 12 | 13x(30s «Hart», P 30s) | P 3 «Serienpause» | 13x(30s «Hart», P 30s) | P 3 «Serienpause» | 13x(30s «Hart», P 30s) | aus 10"],
    ["falsch", 57, "auf 12 | 13x(30s «Hart», 15s «Hart») | P 3 «Serienpause» | 13x(30s «Hart», 15s «Hart») | P 3 «Serienpause» | 13x(30s «Hart», 15s «Hart») | aus 10"],
    ["falsch", 57, "auf 12 | 13x(P 30s, 15s «Hart») | P 3 «Serienpause» | 13x(P 30s, 15s «Hart») | P 3 «Serienpause» | 13x(P 30s, 15s «Hart») | aus 10"],
    ["falsch", 57, "auf 12 | 39x(30s «Hart», P 15s) | aus 16"],
    ["falsch", 57, "auf 12 | 10x(30s «Hart», P 15s) | P 3 «Serienpause» | 10x(30s «Hart», P 15s) | P 3 «Serienpause» | 10x(30s «Hart», P 15s) | aus 16"],
  ]],
  ["cycling", "10 Min einrollen, 20 Min 30/30 im Wechsel hart und locker, 10 Min ausrollen.", [
    ["richtig", 40, "auf 10 | 20x(30s «Hart», P 30s) | aus 10"],
    ["falsch", 40, "auf 10 | 20 «Hart» | aus 10"],
    ["falsch", 40, "auf 10 | 10x(30s «Hart», P 30s) | aus 20"],
  ]],
  ["running", "2 km einlaufen, 8×400/200 m zügig, 2 km auslaufen.", [
    ["richtig", 50, "auf 2000m | 8x(400m «Zügig», P 200m) | aus 2000m"],
    ["falsch", 50, "auf 2000m | 8x(400m «Zügig», P 400m) | aus 2000m"],
    ["falsch", 50, "auf 2000m | 8x(400m «Zügig», 200m «Zügig») | aus 2000m"],
    ["falsch", 50, "auf 2000m | 8x(400m «Zügig») | aus 2000m"],
    ["falsch", 50, "auf 2000m | 6x(400m «Zügig», P 200m) | aus 2000m"],
    ["falsch", 50, "auf 2000m | 8x(6.67 «Zügig», P 3.33) | aus 2000m"],
  ]],
  ["running", "2 km einlaufen, 8×400/200, 2 km auslaufen.", [
    ["richtig", 50, "auf 2000m | 8x(400m «Zügig», P 200m) | aus 2000m"],
    ["falsch", 50, "auf 2000m | 8x(6.67 «Zügig», P 3.33) | aus 2000m"],
  ]],
  ["swimming", "300 m einschwimmen, 8×50/50 m Kraul/Rücken, 200 m ausschwimmen.", [
    ["richtig", 40, "auf 300m | 8x(50m «Kraul», 50m «Rücken», R 20s) | aus 200m"],
    ["falsch", 40, "auf 300m | 8x(50m «Kraul», R 20s) | aus 200m"],
  ]],
  ["running", "50 Min Walking: im Wechsel 5 Min flott und 5 Min normal.", [
    ["richtig", 50, "5x(5 «Flott», 5 «Normal»)"],
    ["falsch", 50, "5x(5 «Flott», 5 «Normal») | 4x(2 «Hart», P 1.25)"],
  ]],
  ["cycling", "10 Min einrollen, dann 30 Min im Wechsel 4 Min bei 180 W und 1 Min bei 250 W. 10 Min ausrollen.", [
    ["richtig", 50, "auf 10 | 6x(4 [176-184 W], 1 [244-256 W]) | aus 10"],
    ["falsch", 50, "auf 10 | 6x(4 [176-184 W], 1 [244-256 W]) | 4x(1.25 «Hart», P 1.25) | aus 10"],
  ]],
  ["running", "15 Min einlaufen, dann 8 Anstiege von je 60 bis 90 Sekunden hart, zurück traben. 12 Min auslaufen.", [
    ["richtig", 50, "auf 15 | 8x(1.5 «Bergauf, Hart», P 1) | aus 12"],
    ["falsch", 50, "auf 15 | 8x(1.5 «Bergauf, Hart», P 1) | 4x(1.25 «Hart», P 1.25) | aus 12"],
  ]],
  ["running", "15 Min einlaufen, 6×400 m bei 4:00/km, dazwischen 75 s Traben. 10 Min auslaufen.", [
    ["richtig", 45, "auf 15 | 6x(400m [3:55-4:05], P 1.25 «Traben») | aus 10"],
    ["falsch", 45, "auf 15 | 6x(400m [3:55-4:05], P 1.25 «Traben») | 4x(1.25 «Hart», P 1.25) | aus 10"],
  ]],
  // Zwei Bloecke und Runden ohne Klammer, gefunden am 30.12.2026 mit zufaelligen Kombinationen (tests/uhrKombinationen.test.mjs).
  ["running", "15 Min einlaufen, 5×3 Min zügig, dazwischen 2 Min Trab, 10 Min auslaufen.", [
    ["richtig", 50, "auf 15 | 5x(3 «Zügig», P 2) | aus 10"],
    ["falsch", 50, "auf 15 | 5x(3 «Zügig», P 2) | 2 «Locker» | aus 10"],
    ["richtig", 50, "auf 15 | 4x(3 «Zügig», P 2) | 3 «Zügig» | aus 10"],
  ]],
  ["running", "15 Min einlaufen, 5×3 Min zügig mit 2 Min Trab, danach 2 Min locker, dann 4×1 Min hart mit 1 Min Trab, 10 Min auslaufen.", [
    ["richtig", 56, "auf 15 | 5x(3 «Zügig», P 2) | 2 «Locker» | 4x(1 «Hart», P 1) | aus 10"],
    ["falsch", 56, "auf 15 | 5x(3 «Zügig», P 2) | 4x(1 «Hart», P 1) | aus 10"],
  ]],
  ["cycling", "20 Min einfahren, 8×10 Min bei 250 W, nach jeder Wiederholung 2 Min locker, dann 4×1 Min hart, nach jeder Wiederholung 4 Min Erholung, zum Schluss 10 Min ausfahren.", [
    ["richtig", 146, "auf 20 | 8x(10 [244-256 W], P 2 «Locker») | 4x(1 «Hart», P 4) | aus 10"],
    ["falsch", 146, "auf 20 | 8x(10 [244-256 W], P 4) | 4x(1 «Hart», P 2 «Locker») | aus 10"],
    ["falsch", 146, "auf 20 | 8x(10 [244-256 W]) | P 2 | 4x(1 «Hart», P 4) | aus 10"],
  ]],
  ["cycling", "15 Min einrollen, 4×30 s hart / 3 Min bei 120 W, danach 4×30 s schnell, dazwischen je 3 Min locker. 10 Min ausrollen.", [
    ["richtig", 53, "auf 15 | 4x(30s «Hart», P 3 [117-123 W]) | 4x(30s «Schnell», P 3 «Locker») | aus 10"],
    ["falsch", 53, "auf 15 | 4x(30s «Hart», P 3 [117-123 W]) | aus 10"],
  ]],
  ["swimming", "Einschwimmen 300 m, dann 8×400 m zügig / 30 Sek Erholung, danach 6×25 m zügig, 20 s Erholung dazwischen; Ausschwimmen 200 m.", [
    ["richtig", 75, "auf 300m | 8x(400m «Zügig», R 30s) | 6x(25m «Zügig», R 20s) | aus 200m"],
    ["falsch", 75, "auf 300m | 8x(400m «Zügig») | R 30s | 6x(25m «Zügig», R 20s) | aus 200m"],
    ["falsch", 75, "auf 300m | 8x(400m «Zügig», R 20s) | 6x(25m «Zügig», R 30s) | aus 200m"],
  ]],
  ["running", "15 Min einlaufen, 5×4 Min schnell, dazwischen 2 Min Trab, danach 5×30 s schnell mit je 1:30 Min Trab, 10 Min auslaufen.", [
    ["richtig", 55, "auf 15 | 5x(4 «Schnell», P 2 «Traben») | 5x(30s «Schnell», P 1.5 «Traben») | aus 10"],
    ["falsch", 55, "auf 15 | 5x(4 «Schnell») | P 2 «Traben» | 5x(30s «Schnell», P 1.5 «Traben») | aus 10"],
    ["falsch", 55, "auf 15 | 5x(4 «Schnell», P 1.5 «Traben») | 5x(30s «Schnell», P 2 «Traben») | aus 10"],
  ]],
  ["running", "15 Min einlaufen, 4×3 Min hart mit je 1 Min Trab und 4×1 Min schnell mit je 1 Min Trab, nach jedem Block 5 Min locker, 10 Min auslaufen.", [
    ["richtig", 54, "auf 15 | 4x(3 «Hart», P 1 «Traben») | P 5 «Locker» | 4x(1 «Schnell», P 1 «Traben») | aus 10"],
    ["falsch", 54, "auf 15 | 4x(3 «Hart», P 1 «Traben») | P 5 «Locker» | 4x(1 «Schnell», 1 «Zügig») | aus 10"],
  ]],
  ["running", "10 Min einlaufen, 3×5 Min zügig, dann 5 Min locker.", [
    ["richtig", 36, "auf 10 | 3x(5 «Zügig», P 2) | 5 «Locker»"],
    ["falsch", 36, "auf 10 | 2x(5 «Zügig», P 2) | 5 «Locker»"],
    ["falsch", 36, "auf 10 | 3x(5 «Zügig», P 2)"],
  ]],
  ["running", "10 Min einlaufen. 3×5 Min bei 5:20/km, dann 5 Min bei 4:50/km. 10 Min auslaufen.", [
    ["richtig", 46, "auf 10 | 3x(5 [5:15-5:25], P 2) | 5 [4:45-4:55] | aus 10"],
    ["richtig", 46, "auf 10 | 2x(5 [5:15-5:25], P 2) | 5 [5:15-5:25] | 5 [4:45-4:55] | aus 10"],
    ["falsch", 46, "auf 10 | 2x(5 [5:15-5:25], P 2) | 5 [4:45-4:55] | aus 10"],
  ]],
  ["running", "10 Min einlaufen, 3×20 s Steigerungen, 20 Min locker.", [
    ["richtig", 34, "auf 10 | 3x(20s «Steigerung», P 1) | 20 «Locker»"],
    ["falsch", 34, "auf 10 | 3x(20s «Steigerung», 1 «Zügig») | 20 «Locker»"],
  ]],
  ["cycling", "10 Min einrollen, 4×5 Min hart, 10 Min gleichmässig bei 200 W, 10 Min ausrollen.", [
    ["richtig", 60, "auf 10 | 4x(5 «Hart», P 2.5) | 10 [195-205 W] «Gleichmässig» | aus 10"],
    ["falsch", 60, "auf 10 | 4x(5 «Hart», 2.5 «Zügig») | 10 [195-205 W] «Gleichmässig» | aus 10"],
  ]],
  ["cycling", "10 Min einrollen, 4×(3 Min + 1 Min) bei 240 W, dazwischen 2 Min locker. 10 Min ausrollen.", [
    ["richtig", 40, "auf 10 | 4x(3 [234-246 W], 1 [234-246 W], P 2 «Locker») | aus 10"],
    ["falsch", 40, "auf 10 | 4x(4 [234-246 W], P 2 «Locker») | aus 10"],
  ]],
  ["cycling", "15 Min einrollen, 3×(4 Min, 3 Min, 2 Min) hart, zwischen den Serien 4 Min locker, 10 Min ausrollen.", [
    ["richtig", 60, "auf 15 | 3x(4 «Hart», 3 «Hart», 2 «Hart», P 4 «Locker») | aus 10"],
    ["falsch", 60, "auf 15 | 3x(4 «Hart», P 3 «Locker», 2 «Hart», P 4 «Locker») | aus 10"],
  ]],
  ["running", "15 Min einlaufen, 4×3 Min hart mit je 1 Min Trab und 4×1 Min schnell mit je 1 Min Trab, 10 Min auslaufen.", [
    ["richtig", 49, "auf 15 | 4x(3 «Hart», P 1 «Traben») | 4x(1 «Schnell», P 1 «Traben») | aus 10"],
    ["falsch", 49, "auf 15 | 4x(3 «Hart», P 1 «Traben») | 4x(1 «Schnell», 1 «Zügig») | aus 10"],
    ["falsch", 49, "auf 15 | 4x(3 «Hart», 1 «Zügig») | 4x(1 «Schnell», P 1 «Traben») | aus 10"],
  ]],
  ["running", "15 Min einlaufen, 4×3 Min hart mit je 1 Min Trab, dann 6×1 Min schnell mit je 1 Min Trab, 10 Min auslaufen.", [
    ["richtig", 54, "auf 15 | 4x(3 «Hart», P 1 «Traben») | 6x(1 «Schnell», P 1 «Traben») | aus 10"],
    ["falsch", 54, "auf 15 | 4x(3 «Hart», P 1 «Traben») | 6x(1 «Schnell», 1 «Zügig») | aus 10"],
  ]],
  ["running", "15 Min einlaufen, 3 Serien à 5 Min zügig, 3 Min hart, 1 Min Trab, 10 Min auslaufen.", [
    ["richtig", 52, "auf 15 | 3x(5 «Zügig», 3 «Hart», P 1 «Traben») | aus 10"],
    ["falsch", 52, "auf 15 | 3x(5 «Zügig», P 2.5) | 3 «Hart» | 1 «Locker» | aus 10"],
    ["falsch", 52, "auf 15 | 3x(5 «Zügig», P 2.5) | 3 «Hart» | P 1 «Traben» | aus 10"],
  ]],
  ["running", "15 Min einlaufen, 4×400 m zügig, 200 m hart, 2 Min Trab, 10 Min auslaufen.", [
    ["richtig", 45, "auf 15 | 4x(400m «Zügig», 200m «Hart», P 2 «Traben») | aus 10"],
    ["falsch", 45, "auf 15 | 4x(400m «Zügig», P 2) | 200m «Hart» | 2 «Locker» | aus 10"],
    ["falsch", 45, "auf 15 | 4x(400m «Zügig», P 2) | 200m «Hart» | aus 10"],
  ]],
  ["running", "15 Min einlaufen, 3×5 Min zügig, 1 Min Trab, 3 Min hart, 2 Min Trab, 10 Min auslaufen.", [
    ["richtig", 58, "auf 15 | 3x(5 «Zügig», P 1 «Traben», 3 «Hart», P 2 «Traben») | aus 10"],
    ["falsch", 58, "auf 15 | 3x(5 «Zügig», P 1 «Traben») | 3 «Hart» | 2 «Locker» | aus 10"],
  ]],
  ["running", "15 Min einlaufen, 5×3 Min zügig mit 2 Min Trab, 5 Min hart, 3 Min locker, 10 Min auslaufen.", [
    ["richtig", 60, "auf 15 | 5x(3 «Zügig», P 2 «Traben») | 5 «Hart» | 3 «Locker» | aus 10"],
    ["falsch", 60, "auf 15 | 5x(3 «Zügig», P 2 «Traben», 5 «Hart», P 3 «Locker») | aus 10"],
  ]],
  ["running", "15 Min einlaufen, 3×5 Min zügig, 3 Min hart, dazwischen je 2 Min Trab, 10 Min auslaufen.", [
    ["richtig", 50, "auf 15 | 3x(5 «Zügig», P 2 «Traben») | 3 «Hart» | aus 10"],
  ]],
  ["running", "15 Min einlaufen, 3×5 Min zügig, 10 Min gleichmässig, 5 Min locker.", [
    ["richtig", 60, "auf 15 | 3x(5 «Zügig», P 2.5) | 10 «Gleichmässig» | 5 «Locker»"],
  ]],
  ["cycling", "15 Min einrollen, 3×(4 Min + 3 Min + 2 Min) hart, zwischen den Serien 4 Min locker, 10 Min ausrollen.", [
    ["richtig", 64, "auf 15 | 3x(4 «Hart», 3 «Hart», 2 «Hart», P 4 «Locker») | aus 10"],
  ]],
  ["running", "15 Min einlaufen. 3×5 Min zügig mit 2 Min Trab. 3 Min hart, 1 Min Trab, 2 Min hart. 10 Min auslaufen.", [
    ["richtig", 50, "auf 15 | 3x(5 «Zügig», P 2 «Traben») | 3 «Hart» | P 1 «Traben» | 2 «Hart» | aus 10"],
  ]],
  ["running", "15 Min einlaufen + achtmal 1 km im 10-km-Tempo / 2 Min locker. Danach 4×40 Sek schnell (Pause 90 s). 10 Min locker auslaufen.", [
    ["richtig", 90, "auf 15 | 8x(1000m «10-km-Tempo», P 2 «Locker») | 4x(40s «Schnell», P 1.5) | aus 10"],
    ["falsch", 90, "auf 15 | 8x(1000m «10-km-Tempo», P 1.5) | 4x(40s «Schnell», P 1.5) | aus 10"],
  ]],
  ["cycling", "15 Min einrollen, 3×10 Min (30 Min) bei 240 W, dazwischen 3 Min locker, 10 Min ausrollen.", [
    ["richtig", 61, "auf 15 | 3x(10 [234-246 W], P 3 «Locker») | aus 10"],
    ["falsch", 61, "auf 15 | 3x(10 [234-246 W], P 5 «Locker») | aus 10"],
    ["falsch", 61, "auf 15 | 3x(10 [234-246 W]) | P 3 «Locker» | aus 10"],
    ["falsch", 61, "auf 15 | 30 [234-246 W] | aus 10"],
  ]],
  ["swimming", "200 m einschwimmen, 6×100 m zügig (ca. 1:50 Min) mit 20 s Pause, 200 m ausschwimmen.", [
    ["richtig", 22, "auf 200m | 6x(100m «Zügig», R 20s) | aus 200m"],
    ["falsch", 22, "auf 200m | 6x(100m «Zügig», R 1.5) | aus 200m"],
    ["falsch", 22, "auf 200m | 6x(100m «Zügig») | aus 200m"],
  ]],
  // Zwanzig Sekunden für hundert Meter schwimmt niemand: hier ist die Klammer die Pause.
  ["swimming", "300 m einschwimmen, 2 Serien à 6×100 m (20 s), 2 Min Serienpause, 200 m ausschwimmen.", [
    ["richtig", 41, "auf 300m | 6x(100m, R 20s) | P 2 «Serienpause» | 6x(100m, R 20s) | aus 200m"],
    ["falsch", 41, "auf 300m | 6x(100m, R 1) | P 2 «Serienpause» | 6x(100m, R 1) | aus 200m"],
    ["falsch", 41, "auf 300m | 6x(100m, R 2) | R 20s | 6x(100m, R 2) | aus 200m"],
  ]],
  ["running", "10 Min einlaufen, 5×4 Min an der Schwelle, 1:30–2:00 locker traben dazwischen, 10 Min auslaufen.", [
    ["richtig", 48, "auf 10 | 5x(4 «An der Schwelle», P 1.5 «Traben») | aus 10"],
    ["richtig", 48, "auf 10 | 5x(4 «An der Schwelle», P 2 «Traben») | aus 10"],
    ["falsch", 48, "auf 10 | 5x(4 «An der Schwelle», P 3 «Traben») | aus 10"],
  ]],
  ["walking", "5 Min locker gehen, 6×(3 Min zügig gehen, 2 Min locker gehen), 5 Min locker gehen.", [
    ["richtig", 40, "auf 5 | 6x(3 «Zügig gehen», P 2 «Gehen») | aus 5"],
    ["falsch", 40, "auf 5 | 6x(P 3 «Gehen», 2 «Zügig gehen») | aus 5"],
  ]],
  ["running", "5 Min flott gehen. 6×3 Min laufen, dazwischen 2 Min gehen. 5 Min gehen.", [
    ["richtig", 40, "5 «Gehen» | 6x(3 «Laufen», P 2 «Gehen») | 5 «Gehen»"],
    ["falsch", 40, "5 «Gehen» | 6x(P 3 «Gehen», 2 «Laufen») | 5 «Gehen»"],
  ]],
  ["running", "Inklusive Ein- und Auslaufen: 30 Min zügig.", [
    ["richtig", 50, "auf 12 | 30 «Zügig» | aus 8"],
    ["falsch", 50, "auf 12 | 38 «Zügig»"],
    ["falsch", 50, "50 «Zügig»"],
  ]],
  ["running", "12 Min einlaufen, 24 Min zügig. Das sind 24 Min harte Arbeit. 9 Min auslaufen.", [
    ["richtig", 45, "auf 12 | 24 «Zügig» | aus 9"],
    ["falsch", 45, "auf 12 | 24 «Zügig» | 24 «Zügig» | aus 9"],
    ["falsch", 45, "auf 21 | 24 «Zügig»"],
  ]],
  ["cycling", "15 Min einrollen. 3 Serien à 10×30 s hart mit 30 s locker, zwischen den Serien 4 Min locker. Das sind 15 Min harte Arbeit. 10 Min ausrollen.", [
    ["richtig", 63, "auf 15 | 10x(30s «Hart», P 30s «Locker») | P 4 «Serienpause» | 10x(30s «Hart», P 30s «Locker») | P 4 «Serienpause» | 10x(30s «Hart», P 30s «Locker») | aus 10"],
    ["falsch", 63, "auf 15 | 10x(30s «Hart», P 30s «Locker») | P 4 «Serienpause» | 10x(30s «Hart», P 30s «Locker») | P 4 «Serienpause» | 10x(30s «Hart», P 30s «Locker») | 15 «Hart» | aus 10"],
  ]],
  ["running", "60 Min Lauf. 6×20 s Steigerungen mit 1 Min Trab, Rest locker.", [
    ["falsch", 60, "6x(20s «Steigerung», P 1 «Traben») | 52 «Locker»"],
    ["richtig", 60, "52 «Locker» | 6x(20s «Steigerung», P 1 «Traben»)"],
    ["richtig", 60, "30 «Locker» | 6x(20s «Steigerung», P 1 «Traben») | 22 «Locker»"],
    ["falsch", 60, "30 «Locker» | 6x(20s «Steigerung», P 1 «Traben»)"],
  ]],
  ["running", "10 Min einlaufen, 10×30 s hart mit 90 s Trab, Rest locker.", [
    ["richtig", 60, "auf 10 | 10x(30s «Hart», P 1.5 «Traben») | 30 «Locker»"],
    ["falsch", 60, "auf 40 | 10x(30s «Hart», P 1.5 «Traben»)"],
  ]],
  // Niemand beginnt hart und läuft danach locker, ausser der Text sagt es in dieser Reihenfolge.
  ["running", "60 Min locker mit 3×5 Min zügig, dazwischen 2 Min Trab.", [
    ["richtig", 60, "20 «Locker» | 3x(5 «Zügig», P 2 «Traben») | 19 «Locker»"],
    ["falsch", 60, "3x(5 «Zügig», P 2 «Traben») | 39 «Locker»"],
  ]],
  ["running", "45 Min locker mit 10 Min an der Schwelle.", [
    ["richtig", 45, "18 «Locker» | 10 «An der Schwelle» | 17 «Locker»"],
    ["falsch", 45, "10 «An der Schwelle» | 35 «Locker»"],
  ]],
  ["running", "10 Min locker, 3×5 Min zügig, 5 Min locker.", [
    ["richtig", 36, "10 «Locker» | 3x(5 «Zügig», P 2.5) | 5 «Locker»"],
    ["falsch", 36, "3x(5 «Zügig», P 2.5) | 10 «Locker» | 5 «Locker»"],
  ]],
  ["running", "50 Min: 3×5 Min zügig mit 2 Min Trab, danach 30 Min locker.", [
    ["richtig", 50, "3x(5 «Zügig», P 2 «Traben») | 30 «Locker»"],
  ]],
  ["running", "10 Min einlaufen, 20 Min Arbeit an der Schwelle, 15 Min auslaufen.", [
    ["richtig", 45, "auf 10 | 20 «An der Schwelle» | aus 15"],
    ["falsch", 45, "auf 10 | 20 «An der Schwelle» | 20 «An der Schwelle» | aus 15"],
  ]],
  // Wonach etwas kommt: hinter jeder Wiederholung, nach der dritten, einmal am Schluss.
  ["running", "15 Min einlaufen, 6×3 Min hart mit je 1 Min Trab, nach der dritten Wiederholung 5 Min Pause, 10 Min auslaufen.", [
    ["richtig", 54, "auf 15 | 3x(3 «Hart», P 1 «Traben») | P 5 | 3x(3 «Hart», P 1 «Traben») | aus 10"],
    ["falsch", 54, "auf 15 | 6x(3 «Hart», P 1) | P 5 | aus 10"],
  ]],
  ["running", "15 Min einlaufen, 6×3 Min hart, nach 3 Wiederholungen 5 Min Pause, 10 Min auslaufen.", [
    ["richtig", 60, "auf 15 | 3x(3 «Hart», P 2.5) | P 5 | 3x(3 «Hart», P 2.5) | aus 10"],
    ["falsch", 60, "auf 15 | 6x(3 «Hart», P 2.5) | P 5 | aus 10"],
  ]],
  ["cycling", "15 Min einrollen, 4×8 Min hart, nach jeder Wiederholung 1 Min Vollgas, dazwischen 3 Min locker, 10 Min ausrollen.", [
    ["richtig", 73, "auf 15 | 4x(8 «Hart», 1 «Maximal», P 3 «Locker») | aus 10"],
    ["falsch", 73, "auf 15 | 4x(8 «Hart», P 3) | 1 «Maximal» | aus 10"],
  ]],
  ["cycling", "15 Min einrollen, 4×8 Min hart mit 3 Min bei 120 W, 10 Min ausrollen.", [
    ["richtig", 69, "auf 15 | 4x(8 «Hart», P 3 [117-123 W]) | aus 10"],
    ["falsch", 69, "auf 15 | 4x(8 «Hart») | 3 [117-123 W] | aus 10"],
  ]],
  ["running", "Einlaufen: 15 Min, Hauptteil: 6×3 Min zügig, Pause: 2 Min, Auslaufen: 10 Min.", [
    ["richtig", 55, "auf 15 | 6x(3 «Zügig», P 2) | aus 10"],
    ["falsch", 55, "auf 10 | 6x(3 «Zügig», P 2) | aus 15"],
  ]],
  ["cycling", "15 Min einfahren. 3 Min bei 90 U/min, 3 Min bei 100 U/min, 3 Min bei 110 U/min, dazwischen je 90 Sek locker. 10 Min ausfahren.", [
    ["richtig", 45, "auf 15 | 3 «90 U/min» | P 1.5 «Locker» | 3 «100 U/min» | P 1.5 «Locker» | 3 «110 U/min» | aus 10"],
    ["falsch", 45, "auf 15 | 3 «90 U/min» | P 1.5 «Locker» | 3 «100 U/min» | P 1.5 «Locker» | 3 «110 U/min» | 11 «Zügig» | aus 10"],
  ]],
  ["running", "15 Min einlaufen, 3 Serien à 4 Min, 3 Min, 2 Min zügig, dazwischen je 2 Min Trab, 10 Min auslaufen.", [
    ["richtig", 70, "auf 15 | 3x(4 «Zügig», P 2 «Traben», 3 «Zügig», P 2 «Traben», 2 «Zügig», P 2 «Traben») | aus 10"],
    ["falsch", 70, "auf 15 | 3x(4, P 2 «Traben») | 3 «Zügig» | P 2 «Traben» | 2 «Zügig» | aus 10"],
  ]],
  ["running", "15 Min einlaufen, 2 Sätze: 800 m, 600 m, 400 m zügig, je 90 s Trab, Satzpause 5 Min, 10 Min auslaufen.", [
    ["richtig", 55, "auf 15 | 800m «Zügig» | P 1.5 «Traben» | 600m «Zügig» | P 1.5 «Traben» | 400m «Zügig» | P 5 «Serienpause» | 800m «Zügig» | P 1.5 «Traben» | 600m «Zügig» | P 1.5 «Traben» | 400m «Zügig» | aus 10"],
    ["falsch", 55, "auf 15 | 2x(800m, P 5, 600m, P 5, 400m «Zügig», P 1.5) | aus 10"],
  ]],
  // Spitzen gehören in den Block, nicht dahinter.
  ["running", "15 Min einlaufen, 4×5 Min hart, je Block drei Surges à 30 s, 2 Min locker dazwischen. 10 Min auslaufen.", [
    ["richtig", 53, "auf 15 | 4x(1.17 «Hart», 30s «Surge», 1.17 «Hart», 30s «Surge», 1.17 «Hart», 30s «Surge», P 2 «Locker») | aus 10"],
    ["falsch", 53, "auf 15 | 4x(5 «Hart», P 2 «Locker») | 3x(30s «Surge», P 1) | aus 10"],
  ]],
  // Was von den acht Minuten übrig bleibt, ist hier so lang wie die Pause.
  ["running", "15 Min einlaufen, 5×8 Min bergauf, pro Wiederholung vier Surges von je 30 s. Dazwischen 90 s locker traben. 10 Min auslaufen.", [
    ["richtig", 73, "auf 15 | 5x(1.5 «Bergauf», 30s «Surge», 1.5 «Bergauf», 30s «Surge», 1.5 «Bergauf», 30s «Surge», 1.5 «Bergauf», 30s «Surge», P 1.5 «Traben») | aus 10"],
    ["falsch", 73, "auf 15 | 5x(8 «Bergauf», P 1.5 «Traben») | 4x(30s «Surge», P 1) | aus 10"],
  ]],
  // Drei, eine und vier Minuten sind zusammen zufällig acht.
  ["running", "15 Min einlaufen, 3×8 Min Over-Under: je 3 Min zügig, 1 Min hart im Wechsel, 4 Min locker dazwischen. Danach 5 Min auslaufen.", [
    ["richtig", 52, "auf 15 | 2x(3 «Zügig», 1 «Hart») | P 4 «Locker» | 2x(3 «Zügig», 1 «Hart») | P 4 «Locker» | 2x(3 «Zügig», 1 «Hart») | aus 5"],
    ["falsch", 52, "auf 15 | 3x(3 «Zügig», 1 «Hart», P 4 «Locker») | aus 5"],
  ]],
  ["cycling", "15 Min einrollen, 3×12 Min Over-Under: je 3 Min zügig, 1 Min hart im Wechsel, 2 Min bei 120 W dazwischen, 10 Min ausrollen.", [
    ["richtig", 65, "auf 15 | 3x(3 «Zügig», 1 «Hart») | P 2 [117-123 W] | 3x(3 «Zügig», 1 «Hart») | P 2 [117-123 W] | 3x(3 «Zügig», 1 «Hart») | aus 10"],
    ["falsch", 65, "auf 15 | 2x(3 «Zügig», 1 «Hart», P 2 [117-123 W]) | P 3 | 2x(3 «Zügig», 1 «Hart», P 2 [117-123 W]) | P 3 | 2x(3 «Zügig», 1 «Hart», P 2 [117-123 W]) | aus 10"],
  ]],
  ["cycling", "15 Min einrollen, 2×8 Min (2×(2 Min bei 250 W, 2 Min hart)), dazwischen je 90 s ganz locker. Dann 10 Min ausfahren.", [
    ["richtig", 45, "auf 15 | 2x(2 [244-256 W], 2 «Hart») | P 1.5 | 2x(2 [244-256 W], 2 «Hart») | aus 10"],
    ["falsch", 45, "auf 15 | 2x(2 [244-256 W], 2 «Hart», P 1.5) | aus 10"],
  ]],
  ["running", "15 Min einlaufen, 2×12 Min Over-Under (2 Min (RPE 8), 2 Min schnell im Wechsel), dazwischen je 75 s Trabpause, dann 10 Min auslaufen.", [
    ["richtig", 50, "auf 15 | 3x(2 «Hart», 2 «Schnell») | P 1.25 | 3x(2 «Hart», 2 «Schnell») | aus 10"],
    ["falsch", 50, "auf 15 | 2x(2 «Hart», 2 «Schnell», P 1.25) | aus 10"],
  ]],
  // Eine Runde ist nicht die ganze Einheit, und das Gehen am Schluss kommt noch dazu.
  ["running", "5 Min zügig gehen, 10 Runden: 3 Min laufen, 2 Min gehen, 5 Min ausgehen.", [
    ["richtig", 60, "5 «Gehen» | 10x(3 «Laufen», P 2 «Gehen») | aus 5"],
    ["falsch", 60, "5 «Gehen» | 11x(3 «Laufen», P 2 «Gehen»)"],
  ]],
  ["cycling", "Einfahren 10 Min, dann 4, 3, 2, 1 Min hart, je 2 Min bei 120 W, 10 Min ausrollen.", [
    ["richtig", 36, "auf 10 | 4 «Hart» | P 2 [117-123 W] | 3 «Hart» | P 2 [117-123 W] | 2 «Hart» | P 2 [117-123 W] | 1 «Hart» | aus 10"],
    ["falsch", 36, "auf 10 | 4 «Hart» | 3 «Hart» | 2 «Hart» | 1 «Hart» | P 2 [117-123 W] | aus 10"],
  ]],
  // Das Einrollen mit eigener Überschrift ist keine Stufe der Pyramide.
  ["cycling", "Einrollen: 15 Min, 1-2-3-2-1 Min hart mit je 90 s Erholung. Ausrollen: 10 Min.", [
    ["richtig", 40, "auf 15 | 1 «Hart» | P 1.5 | 2 «Hart» | P 1.5 | 3 «Hart» | P 1.5 | 2 «Hart» | P 1.5 | 1 «Hart» | aus 10"],
    ["falsch", 40, "15 «Hart» | P 1.5 | 1 «Hart» | P 1.5 | 2 «Hart» | P 1.5 | 3 «Hart» | P 1.5 | 2 «Hart» | P 1.5 | 1 «Hart» | aus 10"],
  ]],
  ["running", "Einlaufen 15 Min + Pyramide 2-3-4-3-2 Min hart mit je 2 Min gehen, 10 Min auslaufen.", [
    ["richtig", 47, "auf 15 | 2 «Hart» | P 2 «Gehen» | 3 «Hart» | P 2 «Gehen» | 4 «Hart» | P 2 «Gehen» | 3 «Hart» | P 2 «Gehen» | 2 «Hart» | aus 10"],
    ["falsch", 47, "auf 15 | 2 «Hart» | P 2 «Gehen» | 3 «Hart» | P 2 «Gehen» | 4 «Hart» | P 2 «Gehen» | 2 «Hart» | aus 10"],
  ]],
  // Die Pause gehört zwischen alle Stufen, zwischen alle Blöcke, und nicht nur einmal dahinter.
  ["running", "15 Min einlaufen, Pyramide 2-4-6-4-2 Min im 10-km-Tempo, dazwischen je 2 Min locker traben. Dann 10 Min auslaufen.", [
    ["richtig", 51, "auf 15 | 2 «10-km-Tempo» | P 2 «Traben» | 4 «10-km-Tempo» | P 2 «Traben» | 6 «10-km-Tempo» | P 2 «Traben» | 4 «10-km-Tempo» | P 2 «Traben» | 2 «10-km-Tempo» | aus 10"],
    ["falsch", 51, "auf 15 | 2 «10-km-Tempo» | 4 «10-km-Tempo» | 6 «10-km-Tempo» | 4 «10-km-Tempo» | 2 «10-km-Tempo» | P 2 «Traben» | aus 10"],
  ]],
  ["running", "15 Min einlaufen; Pyramide: 1 Min, 2 Min, 3 Min, 2 Min, 1 Min bei 170–176 bpm mit je 75 s gehen; 10 Min auslaufen.", [
    ["richtig", 39, "auf 15 | 1 [170-176 bpm] | P 1.25 «Gehen» | 2 [170-176 bpm] | P 1.25 «Gehen» | 3 [170-176 bpm] | P 1.25 «Gehen» | 2 [170-176 bpm] | P 1.25 «Gehen» | 1 [170-176 bpm] | aus 10"],
    ["falsch", 39, "auf 15 | 1 [170-176 bpm] | 2 [170-176 bpm] | 3 [170-176 bpm] | 2 [170-176 bpm] | 1 [170-176 bpm] | P 1.25 «Gehen» | aus 10"],
  ]],
  ["running", "15 Min einlaufen, 4×6 Min bei 4:05–4:15/km, darin je 4×20 s Surges, dazwischen 1:30 Min Pause. 10 Min auslaufen.", [
    ["richtig", 55, "auf 15 | 4x(1.17 [4:05-4:15], 20s «Surge», 1.17 [4:05-4:15], 20s «Surge», 1.17 [4:05-4:15], 20s «Surge», 1.17 [4:05-4:15], 20s «Surge», P 1.5) | aus 10"],
    ["falsch", 55, "auf 15 | 4x(1.17 [4:05-4:15], 20s «Surge», 1.17 [4:05-4:15], 20s «Surge», 1.17 [4:05-4:15], 20s «Surge», 1.17 [4:05-4:15], 20s «Surge») | P 1.5 | aus 10"],
    ["falsch", 85, "auf 15 | 4x(1.17 [4:05-4:15], 20s «Surge», 1.17 [4:05-4:15], 20s «Surge», 1.17 [4:05-4:15], 20s «Surge», 1.17 [4:05-4:15], 20s «Surge», P 1.5) | 4x(1.17 [4:05-4:15], 20s «Surge», 1.17 [4:05-4:15], 20s «Surge», 1.17 [4:05-4:15], 20s «Surge», 1.17 [4:05-4:15], 20s «Surge», P 1.5) | aus 10"],
  ]],
  ["running", "15 Min einlaufen, 3×12 Min (3 Min bei 4:20/km, 1 Min bei 4:50/km im Wechsel), dazwischen je 2 Min Trab, 10 Min auslaufen.", [
    ["richtig", 65, "auf 15 | 3x(3 [4:15-4:25], 1 [4:45-4:55]) | P 2 | 3x(3 [4:15-4:25], 1 [4:45-4:55]) | P 2 | 3x(3 [4:15-4:25], 1 [4:45-4:55]) | aus 10"],
    ["falsch", 63, "auf 15 | 9x(3 [4:15-4:25], 1 [4:45-4:55]) | P 2 | aus 10"],
  ]],
  ["running", "15 Min einlaufen. Danach 4 Runden mit 1 km bei 4:05–4:15/km, 200 m schnell und 90 s locker, dann 10 Min auslaufen.", [
    ["richtig", 55, "auf 15 | 4x(1000m [4:05-4:15], 200m «Schnell», P 1.5 «Locker») | aus 10"],
    ["falsch", 55, "auf 15 | 4x(1000m [4:05-4:15], 200m «Schnell») | P 1.5 «Locker» | aus 10"],
  ]],
  ["running", "15 Min einlaufen, 2 Runden: 1000 m zügig, 200 m schnell, 2 Min Trab. Danach 10 Min auslaufen.", [
    ["richtig", 41, "auf 15 | 2x(1000m «Zügig», 200m «Schnell», P 2 «Traben») | aus 10"],
    ["falsch", 41, "auf 15 | 2x(1000m «Zügig», 200m «Schnell») | P 2 «Traben» | aus 10"],
  ]],
  // «2 Min bei 120 W dazwischen» ist die Pause, auch ohne ein Wort dafür, und gleich lang wie «2 Min hart».
  ["cycling", "15 Min einfahren, 2×15 Min Over-Under (3 Min zügig, 2 Min hart im Wechsel), 2 Min bei 120 W dazwischen, 10 Min ausfahren.", [
    ["richtig", 57, "auf 15 | 3x(3 «Zügig», 2 «Hart») | P 2 [117-123 W] | 3x(3 «Zügig», 2 «Hart») | aus 10"],
    ["falsch", 57, "auf 15 | 3x(3 «Zügig», P 2 «Locker») | P 2 [117-123 W] | 3x(3 «Zügig», 2 «Hart») | aus 10"],
  ]],
  // Alles ruhig, und doch stehen die Pausen zwischen allen Stufen.
  ["cycling", "10 Min einfahren. 20 Min bei 215 W. 4 Min bei 120 W. 6 Min hart. Danach 8 Min ausfahren.", [
    ["richtig", 48, "auf 10 | 20 [210-220 W] | P 4 | 6 «Hart» | aus 8"],
    ["richtig", 48, "auf 10 | 20 [210-220 W] | 4 [117-123 W] «Locker» | 6 «Hart» | aus 8"],
    ["falsch", 48, "auf 10 | 4 [210-220 W] | 20 [117-123 W] «Locker» | 6 «Hart» | aus 8"],
  ]],
  ["swimming", "300 m einschwimmen, 6×50 m locker, nach jeder Wiederholung 20 s Pause, 200 m ausschwimmen.", [
    ["richtig", 20, "auf 300m | 6x(50m «Locker», R 20s) | aus 200m"],
    ["falsch", 20, "auf 300m | 6x(50m «Locker») | R 20s | aus 200m"],
  ]],
  ["running", "15 Min Einlaufen – 10 Min abwechselnd 1 Min kontrolliert hart und 1 Min Pause. 10 Min auslaufen.", [
    ["richtig", 35, "auf 15 | 5x(1, P 1) | aus 10"],
    ["falsch", 35, "auf 15 | 10 «Locker» | aus 10"],
    ["falsch", 35, "auf 15 | 5x(1, P 1)"],
  ]],
  ["cycling", "15 Min einrollen + abwechselnd 1 Min bei 250 W und 2 Min locker, 5× + Ausrollen: 10 Min.", [
    ["richtig", 40, "auf 15 | 5x(1, P 2) | aus 10"],
    ["falsch", 40, "auf 15 | 1 | P 2 | aus 10"],
  ]],
  ["cycling", "15 Min einfahren, 36 Min im Wechsel 4 Min an der Schwelle / 2 Min bei 120 W, 10 Min ausrollen.", [
    ["richtig", 61, "auf 15 | 6x(4, P 2) | aus 10"],
    ["falsch", 61, "auf 15 | 36 | aus 10"],
    ["falsch", 61, "auf 15 | 5x(4, P 2) | aus 10"],
  ]],
  ["cycling", "20 Min locker einfahren, 16 Min im Wechsel 2 Min hart / 2 Min bei 120 W. Zum Schluss 10 Min ausrollen.", [
    ["richtig", 46, "auf 20 | 4x(2, P 2) | aus 10"],
    ["falsch", 46, "auf 20 | 8x(2, P 2) | aus 10"],
  ]],
  ["running", "15 Min einlaufen – abwechselnd 2 Min bei 4:10/km und 1 Min Erholung, 4×\n10 Min auslaufen.", [
    ["richtig", 37, "auf 15 | 4x(2, P 1) | aus 10"],
    ["falsch", 37, "auf 15 | 3x(2, P 1) | aus 10"],
    ["falsch", 37, "auf 15 | 4x(2, P 1) | 4x(10)"],
  ]],
  ["cycling", "15 Min einrollen. 4 Min bei 250 W und 1 Min Pause im Wechsel, 8 Wiederholungen\nAusrollen: 10 Min.", [
    ["richtig", 65, "auf 15 | 8x(4, P 1) | aus 10"],
    ["falsch", 65, "auf 15 | 6x(4, P 1) | aus 10"],
  ]],
  ["running", "Einlaufen: 15 Min – 25 Min: 4 Min bei 4:10/km, 1 Min Pause im Wechsel, dann Auslaufen 10 Min.", [
    ["richtig", 50, "auf 15 | 5x(4, P 1) | aus 10"],
    ["falsch", 50, "auf 25 | 3x(4, P 1) | aus 10"],
  ]],
  ["running", "Einlaufen 15 Min – 20 Min zügig – Auslaufen 10 Min.", [
    ["richtig", 45, "auf 15 | 20 «Zügig» | aus 10"],
    ["falsch", 45, "auf 20 | 15 «Zügig» | aus 10"],
    ["falsch", 45, "auf 35 | aus 10"],
  ]],
  ["running", "10 Min einlaufen, dann 24 Min im Wechsel 1 Min zügig / 1 Min locker (12×), 10 Min auslaufen.", [
    ["richtig", 44, "auf 10 | 12x(1 «Zügig», P 1) | aus 10"],
    ["falsch", 44, "auf 10 | 24 «Locker» | 12x(1 «Zügig», P 1) | aus 10"],
    ["falsch", 44, "auf 10 | 10x(1 «Zügig», P 1) | aus 10"],
  ]],
  ["running", "10 Min einlaufen, 1 Min schnell, 1 Min locker im Wechsel, 10-mal. 10 Min auslaufen.", [
    ["richtig", 40, "auf 10 | 10x(1 «Schnell», P 1) | aus 10"],
    ["falsch", 40, "auf 10 | 8x(1 «Schnell», P 1) | aus 10"],
    ["falsch", 40, "auf 10 | 10x(1 «Schnell») | aus 10"],
  ]],
  ["running", "5 Min zügig gehen, abwechselnd 1 Min laufen und 2 Min gehen, 5×, zum Schluss 5 Min gehen.", [
    ["richtig", 25, "auf 5 | 5x(1, P 2) | aus 5"],
    ["falsch", 25, "auf 5 | 1 | P 2 | aus 5"],
    ["falsch", 25, "auf 5 | 6x(1, P 2) | aus 5"],
  ]],
  ["cycling", "Einfahren 10 Min. Dann 2 Min – 4 Min – 6 Min – 4 Min – 2 Min hart mit 1 Min bei 120 W, dann Ausfahren 8 Min.", [
    ["richtig", 40, "auf 10 | 2 | P 1 [117-123 W] | 4 | P 1 [117-123 W] | 6 | P 1 [117-123 W] | 4 | P 1 [117-123 W] | 2 | aus 8"],
    ["falsch", 40, "auf 10 | 2 | 1 «Hart» | 4 | 1 «Hart» | 6 | 1 «Hart» | 4 | 1 «Hart» | 2 | aus 8"],
  ]],
  ["swimming", "Pyramide 50-100-200-100-50 m, zwischen den Abschnitten 20–30 s Pause. Alles in ruhigem Tempo.", [
    ["richtig", 15, "50m «Ruhig» | R 20s | 100m «Ruhig» | R 20s | 200m «Ruhig» | R 20s | 100m «Ruhig» | R 20s | 50m «Ruhig»"],
    ["falsch", 15, "50m «Ruhig» | 100m «Ruhig» | 200m «Ruhig» | 100m «Ruhig» | R 20s | 50m «Ruhig»"],
  ]],
  // Der Text nennt keine Pause: zwölf harte Minuten am Stück sind es trotzdem nicht.
  ["running", "10 Min einlaufen, 4×3 Min hart, 5 Min auslaufen.", [
    ["richtig", 37, "auf 10 | 4x(3 «Hart», P 2.5) | aus 5"],
    ["falsch", 37, "auf 10 | 4x(3 «Hart») | aus 5"],
  ]],
  ["cycling", "15 Min einfahren, 5 Stufen à 4 Min, jede Stufe 20 W mehr, 10 Min ausfahren.", [
    ["richtig", 45, "auf 15 | 5x(4 «Steigernd») | aus 10"],
  ]],
  // Was in der Klammer steht, gehört in jede Runde, auch ohne ein Wort dazu.
  ["running", "15 Min einlaufen, 3×(400 m, 2 Min Trab, 300 m, 2 Min Trab, 200 m), Serienpause 4 Min, 10 Min auslaufen.", [
    ["richtig", 63, "auf 15 | 3x(400m, P 2 «Traben», 300m, P 2 «Traben», 200m, P 4) | aus 10"],
    ["falsch", 63, "auf 15 | 3x(400m, P 2 «Traben», 450m, P 2 «Traben», 200m, P 4) | aus 10"],
    ["falsch", 63, "auf 15 | 3x(400m, P 2 «Traben», 300m, P 2 «Traben», 300m, P 4) | aus 10"],
  ]],
  // «Zum Schluss» ohne «ausfahren» ist trotzdem der Schluss.
  ["cycling", "10 Min einfahren, 4×5 Min zügig mit je 2 Min locker. Zum Schluss 7 Min locker.", [
    ["richtig", 45, "auf 10 | 4x(5 «Zügig», P 2 «Locker») | 7 «Locker»"],
    ["falsch", 45, "auf 10 | 7 «Locker» | 4x(5 «Zügig», P 2 «Locker»)"],
  ]],
  // ── 30.12.2026: Beide Enden, Summen im Kopf, Zonen, unbekannte Worte, Namen ──
  ["running", "Ein- und Auslaufen, dazwischen 30 Min zügig.", [
    ["richtig", 50, "auf 10 | 30 «Zügig» | aus 10"],
    ["falsch", 50, "auf 15 | 20 «Locker» | aus 15"],
  ]],
  ["running", "Ein- und Auslaufen und 30 Min zügig.", [
    ["richtig", 50, "auf 10 | 30 «Zügig» | aus 10"],
    ["falsch", 50, "auf 15 | 20 «Locker» | aus 15"],
  ]],
  ["running", "Ein- und Auslaufen mit 30 Min zügig dazwischen.", [
    ["richtig", 50, "auf 10 | 30 «Zügig» | aus 10"],
    ["falsch", 50, "auf 15 | 20 «Locker» | aus 15"],
  ]],
  ["running", "50 Min inkl. Ein- und Auslaufen, davon 30 Min zügig.", [
    ["richtig", 50, "auf 10 | 30 «Zügig» | aus 10"],
    ["falsch", 50, "30 «Zügig» | 12 «Locker» | aus 8"],
  ]],
  ["cycling", "30 Min locker auf dem Rad, am Ende 4×20 s Antritte. Danach 15 Min Rumpf: 3×30 s Plank, 45 s Pause.", [
    ["richtig", 45, "28 «Locker» | 4x(20s «Antritt», P 10s «Locker») | 3x(30s «Plank», R 45s)"],
  ]],
  ["cycling", "15 Min einrollen, 3×30 s Steigerungen, 5 Min rollen. Dann 10 Min bei 200 W, 15 Min ausrollen.", [
    ["richtig", 50, "auf 15 | 3x(30s «Steigerung», P 1.5) | P 5 «Locker» | 10 [195-205 W] | aus 15"],
  ]],
  ["running", "10 Min einlaufen. Hauptteil 40 Min: 4×5 Min zügig, dazwischen 5 Min locker. 10 Min auslaufen.", [
    ["richtig", 60, "auf 10 | 4x(5 «Zügig», P 5 «Locker») | aus 10"],
    ["falsch", 100, "auf 10 | 40 «Locker» | 4x(5 «Zügig», P 5 «Locker») | aus 10"],
  ]],
  ["running", "20 Min einlaufen: 15 Min locker, 5 Min zügiger. Dann 4×5 Min an der Schwelle, dazwischen je 2 Min Trab, 10 Min auslaufen.", [
    ["richtig", 56, "auf 20 «15 Min locker, 5 Min zügiger» | 4x(5 «An der Schwelle», P 2 «Traben») | aus 10"],
    ["richtig", 56, "auf 15 | 5 «Locker, etwas zügiger» | 4x(5 «An der Schwelle», P 2 «Traben») | aus 10"],
    ["falsch", 76, "auf 20 | 15 «Locker» | 5 «Locker» | 4x(5 «An der Schwelle», P 2 «Traben») | aus 10"],
  ]],
  ["running", "15 Min einlaufen, 4×8 Min in Z4 mit 3 Min Z1, 10 Min auslaufen.", [
    ["richtig", 69, "auf 15 | 4x(8 «Z4», P 3 «Locker») | aus 10"],
    ["falsch", 66, "auf 15 | 4x(8 «Z4», P 2 «Locker») | 3 «Locker» | aus 10"],
  ]],
  ["running", "Nach 15 Min Einlaufen 10 Min zügig, danach 15 Min auslaufen.", [
    ["richtig", 40, "auf 15 | 10 «Zügig» | aus 15"],
    ["falsch", 40, "auf 10 | 15 «Locker» | aus 15"],
  ]],
  ["running", "15 Min einlaufen, 30 Min in Z3, 10 Min auslaufen.", [
    ["richtig", 55, "auf 15 | 30 «Z3» | aus 10"],
    ["falsch", 55, "auf 15 | 30 «Locker» | aus 10"],
  ]],
  // «Zuckeln» kennt niemand. Dass es die Pause ist, sagt nur der Platz hinter dem Block.
  ["running", "10 Min einlaufen, 5×3 Min hart mit 2 Min Zuckeln, 10 Min auslaufen.", [
    ["richtig", 45, "auf 10 | 5x(3 «Hart», P 2 «Zuckeln») | aus 10"],
    ["falsch", 45, "auf 10 | 5x(3 «Hart», P 2.5) | 2 «Zuckeln» | aus 10"],
  ]],
  ["running", "15 Min einlaufen, 5×3 Min zügig/1 Min locker, 10 Min auslaufen.", [
    ["richtig", 45, "auf 15 | 5x(3 «Zügig», P 1 «Locker») | aus 10"],
    ["falsch", 50, "auf 15 | 5x(3 «Zügig», P 2) | aus 10"],
  ]],
  ["running", "15 Min einlaufen, 5×3 Min bei RPE 8/1 Min locker, 10 Min auslaufen.", [
    ["richtig", 45, "auf 15 | 5x(3 «RPE 8», P 1 «Locker») | aus 10"],
    ["falsch", 50, "auf 15 | 5x(3 «RPE 8», P 2) | aus 10"],
  ]],
  // Hängt die kürzere Zeit ohne Trennung an der längeren, liegt sie darin. Bis zum 30.12.2026 ging beides nebeneinander durch.
  ["running", "10 Min einlaufen, 27 Min Fahrtspiel: 2 Min hart, 1 Min locker. 10 Min auslaufen.", [
    ["richtig", 47, "auf 10 | 9x(2 «Hart», P 1 «Locker») | aus 10"],
    ["falsch", 47, "auf 10 | 27 «Locker, Fahrtspiel» | 2 «Hart» | 1 «Locker» | aus 10"],
    ["falsch", null, "auf 10 | 27 «Locker, Fahrtspiel» | 2 «Hart» | 1 «Locker» | aus 10"],
  ]],
  ["cycling", "15 Min einrollen, 25 Min (4 Min bei 95–100 % FTP, 1 Min bei 120 W). Dann 10 Min ausrollen.", [
    ["richtig", 50, "auf 15 | 5x(4, P 1) | aus 10"],
    ["falsch", 50, "auf 15 | 25 «Locker» | 4 | 1 | aus 10"],
    ["falsch", null, "auf 15 | 25 «Locker» | 4 | 1 | aus 10"],
  ]],
  ["running", "36 Min: 3 Min zügig, 1 Min locker.", [
    ["richtig", 36, "9x(3 «Zügig», P 1 «Locker»)"],
    ["falsch", 36, "20 «Locker» | 3 «Zügig» | 1 «Locker» | 12 «Locker»"],
  ]],
  ["running", "10 Min einlaufen, 24 Min Fahrtspiel: 6 Min hart. 10 Min auslaufen.", [
    ["richtig", 44, "auf 10 | 9 «Locker» | 6 «Hart» | 9 «Locker» | aus 10"],
    ["falsch", 44, "auf 10 | 24 «Locker, Fahrtspiel» | 6 «Hart» | aus 10"],
  ]],
  ["running", "15 Min einlaufen: 5 Min gehen, 5 Min traben. 20 Min zügig. 10 Min auslaufen.", [
    ["richtig", 45, "auf 5 | 5 «Gehen» | 5 «Traben» | 20 «Zügig» | aus 10"],
    ["falsch", 45, "auf 15 | 5 «Gehen» | 5 «Traben» | 20 «Zügig» | aus 10"],
  ]],
  // Hinter «mit» sagt die geplante Dauer, ob es dazukommt.
  ["running", "10 Min einlaufen, 24 Min zügig mit 6 Min hart. 10 Min auslaufen.", [
    ["richtig", 44, "auf 10 | 9 «Zügig» | 6 «Hart» | 9 «Zügig» | aus 10"],
    ["falsch", 44, "auf 10 | 24 «Zügig» | 6 «Hart» | aus 10"],
    ["richtig", 50, "auf 10 | 24 «Zügig» | 6 «Hart» | aus 10"],
  ]],
  ["running", "15 Min einlaufen mit 5 Min Lauf-ABC. 20 Min zügig. 10 Min auslaufen.", [
    ["richtig", 45, "auf 10 | 5 «Lauf-ABC» | 20 «Zügig» | aus 10"],
    ["falsch", 45, "auf 15 | 5 «Lauf-ABC» | 20 «Zügig» | aus 10"],
    ["richtig", 50, "auf 15 | 5 «Lauf-ABC» | 20 «Zügig» | aus 10"],
  ]],
  // Kein Wort sagt es, aber die geplante Dauer: sie reicht genau für die längere Zeit.
  ["running", "10 Min einlaufen, 24 Min Fahrtspiel, immer 2 Min hart, 1 Min locker. 10 Min auslaufen.", [
    ["richtig", 44, "auf 10 | 8x(2 «Hart», P 1 «Locker») | aus 10"],
    ["falsch", 44, "auf 10 | 24 «Locker, Fahrtspiel» | 2 «Hart» | 1 «Locker» | aus 10"],
    ["richtig", 47, "auf 10 | 24 «Locker, Fahrtspiel» | 2 «Hart» | 1 «Locker» | aus 10"],
  ]],
  ["running", "45 Min locker, 10 Min zügig.", [
    ["richtig", 45, "35 «Locker» | 10 «Zügig»"],
    ["falsch", 45, "45 «Locker» | 10 «Zügig»"],
    ["richtig", 55, "45 «Locker» | 10 «Zügig»"],
  ]],
  // «Danach» trennt, auch wenn die Dauer nicht stimmt, und Lockeres hinter Hartem ist ein eigener Teil.
  ["running", "10 Min einlaufen, 24 Min Fahrtspiel, danach 2 Min hart, 1 Min locker. 10 Min auslaufen.", [
    ["richtig", 44, "auf 10 | 24 «Locker, Fahrtspiel» | 2 «Hart» | 1 «Locker» | aus 10"],
  ]],
  ["running", "10 Min einlaufen, 30 Min zügig, 5 Min locker, 10 Min auslaufen.", [
    ["richtig", 50, "auf 10 | 30 «Zügig» | 5 «Locker» | aus 10"],
  ]],
  // Zusammen länger als das Einlaufen: die Pyramide liegt nicht darin.
  ["running", "12 Min einlaufen: 2 Min, 4 Min, 6 Min, 4 Min, 2 Min zügig, dazwischen je 2 Min Trab. 5 Min auslaufen.", [
    ["richtig", 43, "auf 12 | 2 «Zügig» | P 2 «Traben» | 4 «Zügig» | P 2 «Traben» | 6 «Zügig» | P 2 «Traben» | 4 «Zügig» | P 2 «Traben» | 2 «Zügig» | aus 5"],
  ]],
  // Als Liste geschrieben: eine erfundene Pause, und die 2 Minuten einmal am Schluss.
  ["running", "15 Min einlaufen; 5×3 Min hart; 2 Min Trab; 10 Min auslaufen.", [
    ["richtig", 50, "auf 15 | 5x(3 «Hart», P 2 «Traben») | aus 10"],
    ["falsch", 50, "auf 15 | 5x(3 «Hart», P 2) | 2 «Locker» | aus 10"],
  ]],
  ["running", "15 Min einlaufen. 5×3 Min hart. 2 Min Trab. 10 Min auslaufen.", [
    ["richtig", 50, "auf 15 | 5x(3 «Hart», P 2 «Traben») | aus 10"],
    ["falsch", 50, "auf 15 | 5x(3 «Hart», P 2) | 2 «Locker» | aus 10"],
  ]],
  // Der Name gilt für den ganzen Schritt: wer «Zügig» liest, läuft 45 Minuten zügig.
  ["running", "45 Min locker, am Ende zügig.", [
    ["richtig", 45, "45 «Locker, am Ende zügig»"],
    ["richtig", 45, "45 «Dauerlauf»"],
    ["falsch", 45, "45 «Zügig»"],
  ]],
  ["running", "60 Min locker mit einigen zügigen Abschnitten.", [
    ["richtig", 60, "60 «Dauerlauf mit zügigen Abschnitten»"],
    ["falsch", 60, "60 «Zügig»"],
  ]],
  ["running", "15 Min einlaufen, 35 Min locker, 10 Min auslaufen.", [
    ["richtig", 60, "auf 15 | 35 «Gesprächstempo, auch bergauf» | aus 10"],
    ["falsch", 60, "auf 15 | 35 «Zügig» | aus 10"],
  ]],
  ["cycling", "90 Min locker in Z2, 126–169 W.", [
    ["richtig", 90, "90 [126-169 W] «Grundlage»"],
    ["richtig", 90, "90 [126-169 W] «Schnelle Beine»"],
    ["falsch", 90, "90 [126-169 W] «Tempo»"],
  ]],
  ["running", "20 Min locker, 20 Min zügig, 20 Min locker.", [
    ["richtig", 60, "20 «Locker» | 20 «Zügig» | 20 «Locker»"],
    ["falsch", 60, "20 «Zügig» | 20 «Locker» | 20 «Zügig»"],
  ]],
  // Beide Hälften sind gleich lang: nur der Name sagt, welche wann kommt.
  ["running", "60 Min locker, die zweite Hälfte zügig.", [
    ["richtig", 60, "30 «Locker» | 30 «Zügig»"],
    ["falsch", 60, "30 «Zügig» | 30 «Locker»"],
  ]],
  ["running", "60 Min als Negative Split.", [
    ["richtig", 60, "30 «Locker, ruhig» | 30 «Locker, etwas zügiger»"],
    ["falsch", 60, "30 «Locker, etwas zügiger» | 30 «Locker, ruhig»"],
  ]],
  ["running", "60 Min locker, die erste Hälfte zügig, die zweite Hälfte ruhig.", [
    ["richtig", 60, "30 «Zügig» | 30 «Locker»"],
    ["falsch", 60, "30 «Locker» | 30 «Zügig»"],
  ]],
  // ── 30.12.2026: Einheiten in Kilometern (lib/uhr/kilometer.ts) ──
  // Die letzten fünf sind ein Stück der sechzehn, kommen am Schluss, und es sind Kilometer.
  ["running", "16 km locker, die letzten 5 km im Marathontempo.", [
    ["richtig", 92, "11000m «Locker» | 5000m «Marathontempo»"],
    ["falsch", 92, "16000m «Locker» | 5000m «Marathontempo»"],
    ["falsch", 92, "5000m «Marathontempo» | 11000m «Locker»"],
    ["falsch", 92, "11 «Locker» | 5 «Marathontempo»"],
    ["falsch", 92, "110 «Locker» | 50 «Marathontempo»"],
    ["falsch", 92, "16000m «Locker»"],
    ["falsch", 92, "10000m «Locker» | 6000m «Marathontempo»"],
  ]],
  ["running", "14 km locker, die zweite Hälfte etwas zügiger.", [
    ["richtig", 82, "7000m «Locker» | 7000m «Etwas zügiger»"],
    ["falsch", 82, "14000m «Locker» | 7000m «Etwas zügiger»"],
    ["falsch", 82, "7000m «Etwas zügiger» | 7000m «Locker»"],
    ["falsch", 82, "14000m «Locker» | 35 «Etwas zügiger»"],
  ]],
  ["running", "2 km einlaufen, 3×2 km an der Schwelle, dazwischen 500 m Trab, 2 km auslaufen.", [
    ["richtig", 72, "auf 2000m | 3x(2000m «An der Schwelle», P 500m «Traben») | aus 2000m"],
    ["richtig", 72, "auf 2000m | 2x(2000m «An der Schwelle», P 500m «Traben») | 2000m «An der Schwelle» | aus 2000m"],
    ["falsch", 72, "auf 2000m | 4x(2000m «An der Schwelle», P 500m «Traben») | aus 2000m"],
    ["falsch", 72, "auf 2000m | 3x(1000m «An der Schwelle», P 500m «Traben») | aus 2000m"],
    ["falsch", 72, "auf 2000m | 3x(2000m «An der Schwelle», P 5 «Traben») | aus 2000m"],
    ["falsch", 72, "auf 2000m | 3x(2000m «An der Schwelle», 500m «An der Schwelle») | aus 2000m"],
    ["falsch", 72, "auf 2000m | 6000m «An der Schwelle» | aus 2000m"],
  ]],
  ["running", "12 km progressiv: 5 km locker, 4 km moderat, 3 km zügig.", [
    ["richtig", 68, "5000m «Locker» | 4000m «Moderat» | 3000m «Zügig»"],
    ["falsch", 68, "12000m «Progressiv» | 5000m «Locker» | 4000m «Moderat» | 3000m «Zügig»"],
    ["falsch", 68, "3000m «Zügig» | 4000m «Moderat» | 5000m «Locker»"],
    ["falsch", 68, "5000m «Locker» | 4000m «Moderat»"],
  ]],
  // Eine Strecke zwischen Minuten: fehlte sie, fiel das bis dahin nicht auf.
  ["running", "15 Min einlaufen, 5 km Tempodauerlauf, 10 Min auslaufen.", [
    ["richtig", 52, "auf 15 | 5000m «Tempo» | aus 10"],
    ["falsch", 52, "auf 15 | aus 10"],
    ["falsch", 52, "auf 15 | 27 «Tempo» | aus 10"],
    ["falsch", 52, "auf 15 | 3000m «Tempo» | aus 10"],
  ]],
  // Steht die Strecke neben der Zeit der ganzen Einheit, genügt die Zeit. Eine Grenze ist keine Länge.
  ["running", "95 Min locker, 16 km.", [["richtig", 95, "95 «Locker»"]]],
  ["running", "Locker nach Gefühl, höchstens 12 km.", [["richtig", 60, "60 «Locker»"]]],
  ["running", "60 Min locker, nicht weiter als 10 km.", [["richtig", 60, "60 «Locker»"]]],
  ["running", "15 Min einlaufen, 5×1 km an der Schwelle, in jedem Kilometer drei Antritte à 15 s, dazwischen 90 s Trab, 10 Min auslaufen.", [
    ["falsch", 62, "auf 15 | 5x(1000m «An der Schwelle», P 1.5 «Traben») | 3x(15s «Antritt», P 1.5 «Traben») | aus 10"],
    ["falsch", 62, "auf 15 | 5x(1000m «An der Schwelle», 15s «Antritt», P 1.5 «Traben») | aus 10"],
  ]],
  // Hinter dem Strich steht die Pause, auch wenn sie anders gemessen ist.
  ["running", "15 Min einlaufen, 4×(1 km / 3 Min) zügig, 10 Min auslaufen.", [
    ["richtig", 57, "auf 15 | 4x(1000m «Zügig», P 3) | aus 10"],
    ["falsch", 57, "auf 15 | 4x(1000m, 3 «Zügig») | aus 10"],
    ["falsch", 57, "auf 15 | 4x(1000m «Zügig») | aus 10"],
  ]],
  ["running", "15 Min einlaufen, 4×(5 Min / 1 km) zügig, 10 Min auslaufen.", [
    ["richtig", 60, "auf 15 | 4x(5 «Zügig», P 1000m) | aus 10"],
    ["falsch", 60, "auf 15 | 4x(5, 1000m «Zügig») | aus 10"],
  ]],
  // Die Pause ist so lang wie die Belastung, und nach der letzten bleibt sie weg: bis dahin zählte das Letzte als Pause.
  ["running", "15 Min einlaufen, 5×5 Min zügig, 5 Min locker, 10 Min auslaufen.", [
    ["richtig", 70, "auf 15 | 5x(5 «Zügig», P 5 «Locker») | aus 10"],
    ["richtig", 70, "auf 15 | 4x(5 «Zügig», P 5 «Locker») | 5 «Zügig» | aus 10"],
    ["falsch", 70, "auf 15 | 4x(5 «Zügig», P 5 «Locker») | aus 10"],
    ["falsch", 70, "auf 15 | 4x(5 «Zügig», P 5 «Locker») | 5 «Locker» | aus 10"],
  ]],
  // Eine Strecke zwischen den Serien.
  ["running", "15 Min einlaufen. 2×(6×400 m schnell mit 200 m Trab), dazwischen 800 m locker. 10 Min auslaufen.", [
    ["richtig", 72, "auf 15 | 6x(400m «Schnell», P 200m «Traben») | P 800m «Serienpause» | 6x(400m «Schnell», P 200m «Traben») | aus 10"],
    ["falsch", 72, "auf 15 | 12x(400m «Schnell», P 200m «Traben») | aus 10"],
    ["falsch", 72, "auf 15 | 6x(400m «Schnell», P 200m «Traben») | P 3 «Serienpause» | 6x(400m «Schnell», P 200m «Traben») | aus 10"],
  ]],
  // Ein Anteil ist auch eine Zeit: die zweite Hälfte von 90 Minuten beginnt nach 45.
  ["running", "90 Min locker, die zweite Hälfte zügiger.", [
    ["richtig", 90, "45 «Locker» | 45 «Zügig»"],
    ["richtig", 90, "90 «Locker, die zweite Hälfte zügiger»"],
    ["falsch", 90, "45 «Locker» | 55 «Zügig»"],
    ["falsch", 90, "60 «Locker» | 30 «Zügig»"],
    ["falsch", 90, "85 «Locker» | 5 «Zügig»"],
    ["falsch", 90, "90 «Locker»"],
  ]],
  ["running", "9 km locker, die zweite Hälfte zügiger.", [
    ["richtig", 50, "4500m «Locker» | 4500m «Zügig»"],
    ["falsch", 50, "4500m «Locker» | 5500m «Zügig»"],
    ["falsch", 50, "6000m «Locker» | 3000m «Zügig»"],
  ]],
  ["running", "15 Min einrollen, erste Hälfte locker, zweite Hälfte zügig, 5 Min ausrollen. Total 90 Min.", [
    ["richtig", 90, "auf 15 | 35 «Locker» | 35 «Zügig» | aus 5"],
    ["falsch", 90, "auf 15 | 35 «Zügig» | 35 «Locker» | aus 5"],
    ["falsch", 90, "auf 15 | 55 «Locker» | 15 «Zügig» | aus 5"],
  ]],
  ["running", "60 Min: in der ersten Hälfte locker, in der zweiten Hälfte zügig.", [
    ["richtig", 60, "30 «Locker» | 30 «Zügig»"],
    ["falsch", 60, "30 «Locker, ruhig» | 30 «Locker»"],
    ["falsch", 60, "30 «Zügig» | 30 «Locker»"],
  ]],
  ["running", "60 Min als Negative Split.", [
    ["richtig", 60, "30 «Z2 unten» | 30 «Z2 oben»"],
    ["richtig", 60, "30 «Locker, ruhig» | 30 «Locker, etwas zügiger»"],
    ["falsch", 60, "40 «Locker, ruhig» | 20 «Locker, etwas zügiger»"],
  ]],
  ["running", "60 Min locker, das letzte Drittel zügig.", [
    ["richtig", 60, "40 «Locker» | 20 «Zügig»"],
    ["falsch", 60, "30 «Locker» | 30 «Zügig»"],
    ["falsch", 60, "20 «Zügig» | 40 «Locker»"],
    ["falsch", 60, "60 «Locker»"],
  ]],
  ["running", "60 Min: erstes Drittel locker, zweites Drittel moderat, letztes Drittel zügig.", [
    ["richtig", 60, "20 «Locker» | 20 «Moderat» | 20 «Zügig»"],
    ["falsch", 60, "20 «Zügig» | 20 «Moderat» | 20 «Locker»"],
    ["falsch", 60, "60 «Moderat, Locker»"],
  ]],
  ["running", "60 Min, die Hälfte davon zügig.", [
    ["richtig", 60, "15 «Locker» | 30 «Zügig» | 15 «Locker»"],
    ["falsch", 60, "60 «Locker»"],
  ]],
];

// Dasselbe fuer die Zielwerte, tests/uhrGegenprobeZiele.test.mjs: [Text, [[Urteil, Ablauf], …]].
export const ZIELE = [
  ["15 Min einlaufen. 5×3 Min hart mit 2 Min Trab, Zieltempo 4:20/km. 10 Min auslaufen.", [
    ["richtig", "auf 15 | 5x(3 [4:15-4:25] «Hart», P 2 «Traben») | aus 10"],
    ["falsch", "auf 15 | 5x(3 «Hart», P 2 [4:15-4:25] «Traben») | aus 10"],
    ["falsch", "auf 15 [4:15-4:25] | 5x(3 «Hart», P 2 «Traben») | aus 10"],
    ["falsch", "auf 15 | 5x(3 «Hart», P 2 «Traben») | aus 10 [4:15-4:25]"],
  ]],
  ["10 Min einrollen. 4×6 Min bei 220–230 W, dazwischen 3 Min bei 120–140 W. 10 Min ausrollen.", [
    ["richtig", "auf 10 | 4x(6 [220-230 W], P 3 [120-140 W]) | aus 10"],
    ["richtig", "auf 10 | 4x(6 [220-230 W], P 3) | aus 10"],
    ["falsch", "auf 10 | 4x(6 [120-140 W], P 3 [220-230 W]) | aus 10"],
    ["falsch", "auf 10 | 4x(6 [240-250 W], P 3 [120-140 W]) | aus 10"],
    ["falsch", "auf 10 | 4x(6 [220-230 W], P 3 [220-230 W]) | aus 10"],
  ]],
  ["10 Min einlaufen, 40 Min bei 5:40–6:00/km, dann 10 Min bei 4:50–5:00/km, 5 Min auslaufen.", [
    ["richtig", "auf 10 | 40 [5:40-6:00] | 10 [4:50-5:00] | aus 5"],
    ["falsch", "auf 10 | 40 [4:50-5:00] | 10 [5:40-6:00] | aus 5"],
    ["falsch", "auf 10 [4:50-5:00] | 40 [5:40-6:00] | 10 | aus 5"],
  ]],
  ["15 Min einfahren. 5×4 Min bei 110 % FTP (275 W), dazwischen 4 Min locker. 15 Min ausrollen.", [
    ["richtig", "auf 15 | 5x(4 [268-282 W], P 4 «Locker») | aus 15"],
    ["falsch", "auf 15 | 5x(4 [230-240 W], P 4 «Locker») | aus 15"],
    ["falsch", "auf 15 | 5x(4 [230-240 W] «Hart», P 4 «Locker») | aus 15"],
  ]],
  ["15 Min einfahren. 5×4 Min bei 110 % FTP, dazwischen 4 Min locker. 15 Min ausrollen.", [
    ["richtig", "auf 15 | 5x(4 [257-271 W], P 4 «Locker») | aus 15"],
  ]],
  ["10 Min einlaufen, 4×8 Min an der Schwelle, die letzten 2 Min bei 4:05/km, dazwischen 2 Min Trab, 12 Min auslaufen.", [
    ["richtig", "auf 10 | 4x(6 «An der Schwelle», 2 [4:00-4:10], P 2 «Traben») | aus 12"],
    ["falsch", "auf 10 | 4x(8 [4:00-4:10] «An der Schwelle», P 2 «Traben») | aus 12"],
    ["falsch", "auf 10 | 4x(6 [4:00-4:10] «An der Schwelle», 2, P 2 «Traben») | aus 12"],
  ]],
  ["60 Min locker, die letzten 10 Min bei 5:00/km.", [
    ["richtig", "50 «Locker» | 10 [4:55-5:05]"],
    ["falsch", "60 [4:55-5:05] «Locker»"],
    ["falsch", "50 [4:55-5:05] «Locker» | 10"],
    ["falsch", "50 [4:55-5:05] «Locker» | 10 «Zügig»"],
  ]],
  ["10 Min einlaufen, dann 40 Min ruhig (5:20–5:50/km). Die letzten 20 Min zügig (4:50–5:00/km). 5 Min auslaufen.", [
    ["richtig", "auf 10 | 40 [5:20-5:50] «Locker» | 20 [4:50-5:00] «Zügig» | aus 5"],
    ["richtig", "auf 10 | 20 [5:20-5:50] «Locker» | 20 [4:50-5:00] «Zügig» | aus 5"],
    ["falsch", "auf 10 | 40 [4:50-5:00] «Locker» | 20 [5:20-5:50] «Zügig» | aus 5"],
    ["falsch", "auf 10 | 20 [4:50-5:00] «Locker» | 20 [5:20-5:50] «Zügig» | aus 5"],
  ]],
  ["10 Min einlaufen, 20 Min progressiv von 5:30/km auf 5:00/km, 10 Min auslaufen.", [
    ["richtig", "auf 10 | 20 [5:00-5:30] «Steigernd» | aus 10"],
    ["falsch", "auf 10 | 20 [5:25-5:35] «Steigernd» | aus 10"],
    ["falsch", "auf 10 | 20 [4:55-5:05] «Steigernd» | aus 10"],
  ]],
  ["10 Min einlaufen, 40 Min locker, dabei steigern bis 5:00/km, 10 Min auslaufen.", [
    ["richtig", "auf 10 | 40 «Locker» | aus 10"],
    ["falsch", "auf 10 | 40 [4:55-5:05] «Locker» | aus 10"],
  ]],
  ["10 Min einlaufen, 3×10 Min mit 5:00, 4:50 und 4:40/km, dazwischen je 2 Min Trab. 10 Min auslaufen.", [
    ["richtig", "auf 10 | 10 [4:55-5:05] | P 2 «Traben» | 10 [4:45-4:55] | P 2 «Traben» | 10 [4:35-4:45] | aus 10"],
    ["falsch", "auf 10 | 10 [4:15-4:25] | P 2 «Traben» | 10 [4:45-4:55] | P 2 «Traben» | 10 [4:35-4:45] | aus 10"],
  ]],
  ["15 Min einlaufen, 10×400 m in 1:32–1:36, dazwischen 200 m Trab. 10 Min auslaufen.", [
    ["richtig", "auf 15 | 10x(400m [3:50-4:00], P 200m «Traben») | aus 10"],
    ["falsch", "auf 15 | 10x(400m [4:30-4:40], P 200m «Traben») | aus 10"],
  ]],
  ["15 Min einlaufen, 4×20 s Steigerungen mit 1 Min Trab, dann 3×10 Min bei 4:40–4:50/km, dazwischen 3 Min Trab. 10 Min auslaufen.", [
    ["richtig", "auf 15 | 4x(20s «Steigerung», P 1 «Traben») | 3x(10 [4:40-4:50], P 3 «Traben») | aus 10"],
    ["falsch", "auf 15 | 4x(20s [4:40-4:50] «Steigerung», P 1 «Traben») | 3x(10, P 3 «Traben») | aus 10"],
  ]],
  ["50 Min locker, Puls 125–140.", [
    ["richtig", "50 [125-140 bpm] «Locker»"],
  ]],
  ["10 Min einlaufen, 3×8 Min an der Schwelle, nicht schneller als 4:35/km, dazwischen 2 Min Trab. 10 Min auslaufen.", [
    ["richtig", "auf 10 | 3x(8 «An der Schwelle», P 2 «Traben») | aus 10"],
    ["richtig", "auf 10 | 3x(8 [4:35-4:50] «An der Schwelle», P 2 «Traben») | aus 10"],
  ]],
  ["45 Min locker rollen, 125–150 W. Darin 4×1 Min mit 100 U/min.", [
    ["richtig", "17 [125-150 W] «Locker» | 4x(1 [125-150 W], P 3 [125-150 W]) | 12 [125-150 W] «Locker»"],
  ]],
  ["15 Min einfahren. Dann 5 Stufen à 5 Min, Start bei 150 W, jede Stufe 20 W mehr. Danach 10 Min locker ausfahren.", [
    ["richtig", "auf 15 | 5 [146-154 W] | 5 [166-174 W] | 5 [186-194 W] | 5 [206-214 W] | 5 [226-234 W] | aus 10"],
    ["richtig", "auf 15 | 5x(5) | aus 10"],
    ["falsch", "auf 15 | 5x(5 [146-154 W]) | aus 10"],
  ]],
  ["15 Min einfahren. Danach 4 Stufen à 5 Min ohne Pause: Stufe 1 150-170 W, Stufe 2 180-200 W, Stufe 3 210-230 W, Stufe 4 240-260 W. Danach 3x1 Min voll, dazwischen je 2 Min locker. 10 Min ausfahren.", [
    ["richtig", "auf 15 | 5 [150-170 W] | 5 [180-200 W] | 5 [210-230 W] | 5 [240-260 W] | 3x(1 «Voll», P 2 «Locker») | aus 10"],
    ["richtig", "auf 15 | 4x(5 [150-260 W]) | 3x(1 «Voll», P 2 «Locker») | aus 10"],
    ["falsch", "auf 15 | 4x(5 [150-170 W]) | 3x(1 «Voll», P 2 «Locker») | aus 10"],
    ["falsch", "auf 15 | 5 [180-200 W] | 5 [150-170 W] | 5 [210-230 W] | 5 [240-260 W] | 3x(1 «Voll», P 2 «Locker») | aus 10"],
  ]],
  ["15 Min einlaufen. 4x5 Min, dazwischen 2 Min Trab: 1: 5:00/km, 2: 4:50/km, 3: 4:40/km, 4: 4:30/km. 10 Min auslaufen.", [
    ["richtig", "auf 15 | 5 [4:55-5:05] | P 2 | 5 [4:45-4:55] | P 2 | 5 [4:35-4:45] | P 2 | 5 [4:25-4:35] | aus 10"],
    ["falsch", "auf 15 | 4x(5 [4:55-5:05], P 2 «Traben») | aus 10"],
  ]],
  ["15 Min einfahren. 5x3 Min bei 260 W mit 3 Min locker, die letzte 10 Watt mehr. 10 Min ausfahren.", [
    ["richtig", "auf 15 | 5x(3 [254-267 W], P 3 «Locker») | aus 10"],
    ["richtig", "auf 15 | 4x(3 [254-267 W], P 3 «Locker») | 3 [264-276 W] | aus 10"],
  ]],
  ["15 Min einfahren. Dann 5 Stufen à 5 Min ab 150 W, pro Stufe um 20 W steigern. Danach 10 Min locker ausfahren.", [
    ["richtig", "auf 15 | 5x(5 «Steigernd») | aus 10"],
    ["richtig", "auf 15 | 5 [146-154 W] | 5 [166-174 W] | 5 [186-194 W] | 5 [206-214 W] | 5 [226-234 W] | aus 10"],
    ["falsch", "auf 15 | 5x(5 [146-154 W] «Steigernd») | aus 10"],
  ]],
  ["10 Min einrollen, 35 Min von 140 auf 190 W steigern, 10 Min ausrollen.", [
    ["richtig", "auf 10 | 35 [140-190 W] «Steigernd» | aus 10"],
    ["falsch", "auf 10 | 35 [137-143 W] «Steigernd» | aus 10"],
  ]],
  ["10 Min einrollen, 4×4 Min hart (280–290 W), die letzten 30 s bei 330 W, dazwischen 3 Min locker, 10 Min ausrollen.", [
    ["falsch", "auf 10 | 4x(4 [322-338 W] «Hart», P 3 «Traben») | aus 10"],
  ]],
  ["10 Min einlaufen, dann 40 Min ruhig (5:20-5:50/km). Die letzten 20 Min zügig (4:50-5:00/km). 5 Min auslaufen.", [
    ["falsch", "auf 10 | 20 [4:50-5:00] «Zügig» | 20 [5:20-5:50] «Locker» | aus 5"],
  ]],
  ["60 Min locker laufen, Start bei 6:30/km, dann nach Gefühl.", [
    ["falsch", "60 [6:25-6:35] «Locker»"],
  ]],
  ["15 Min einrollen, 3×10/5 Min bei 240–250 W, 10 Min ausrollen.", [
    ["richtig", "auf 15 | 3x(10 [240-250 W], P 5) | aus 10"],
    ["falsch", "auf 15 | 3x(10, P 5 [240-250 W]) | aus 10"],
    ["falsch", "auf 15 | 3x(10 [240-250 W], P 5) | aus 10 [240-250 W]"],
  ]],
  ["12 Min einrollen, 2 Serien à 10×40/20 s bei 300/120 W, zwischen den Serien 4 Min locker, 10 Min ausrollen.", [
    ["richtig", "auf 12 | 10x(40s [293-307 W], P 20s [117-123 W]) | P 4 «Serienpause» | 10x(40s [293-307 W], P 20s [117-123 W]) | aus 10"],
    ["falsch", "auf 12 | 10x(40s [117-123 W], P 20s) | P 4 «Serienpause» | 10x(40s [117-123 W], P 20s) | aus 10"],
  ]],
];
