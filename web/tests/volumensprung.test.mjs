// Der Wochenvolumen-Sprung (5.4 / 15.4).
//
// Diese Kennzahl lag dreimal im Code, dreimal unterschiedlich — und ist
// deshalb an 31 % der geprueften Wochen zu einem ANDEREN Urteil gekommen, je
// nachdem, wer fragte. Morgennachricht und Chat konnten sich am selben Tag
// widersprechen. Es gab dafuer keinen einzigen Test.
//
// Die beiden wichtigsten Tests hier sind:
//   - "identische Minuten, haertere Einheiten" — er trennt die gewaehlte
//     Definition (Minuten x MSK-Faktor) von der naheliegenden, aber falschen
//     (activityLoadMsk, also intensitaetsgetrieben).
//   - "nur EINE Umsetzung im Repo" — genau der Test, der die Divergenz
//     verhindert haette.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { wochenVolumenSprung } from "../lib/trainingLoad.ts";

const HEUTE = "2026-08-19";

/** n Tage vor HEUTE. */
function tag(vor) {
  const d = new Date(`${HEUTE}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() - vor);
  return d.toISOString().slice(0, 10);
}

const lauf = (vor, min, avgHr = 150) => ({ date: tag(vor), type: "Laufen", durationMin: min, avgHr });
const rad = (vor, min, avgHr = 130) => ({ date: tag(vor), type: "Radfahren", durationMin: min, avgHr });

test("Wochenvolumen-Sprung", async (t) => {
  await t.test("gleiche Minuten in beiden Wochen ergeben 0 %", () => {
    const a = [lauf(1, 60), lauf(3, 60), lauf(8, 60), lauf(10, 60)];
    assert.equal(wochenVolumenSprung(a, HEUTE), 0);
  });

  await t.test("eine Verdopplung ergibt +100 %", () => {
    const a = [lauf(1, 60), lauf(3, 60), lauf(9, 60)];
    assert.equal(wochenVolumenSprung(a, HEUTE), 100);
  });

  await t.test("IDENTISCHE MINUTEN BEI HAERTEREN EINHEITEN ergeben KEINEN Sprung", () => {
    // Der Test, der die Definition festnagelt. Mit `activityLoadMsk`
    // (Stunden x (Puls/Schwelle)² x 100) haette dieselbe Woche einen
    // zweistelligen "Volumensprung" gemeldet — als Aussage ueber VOLUMEN
    // schlicht unwahr, und sie haette das Kriterium mit ACWR korreliert, das
    // aus derselben Groesse gebaut ist. Die 2-von-3-Regel aus 5.4 verliert
    // damit ihre Begruendung ("Kombination aus mehreren Signalen").
    const vorwoche = [lauf(8, 60, 130), lauf(10, 60, 130)];
    const dieseWoche = [lauf(1, 60, 175), lauf(3, 60, 175)];
    assert.equal(wochenVolumenSprung([...dieseWoche, ...vorwoche], HEUTE), 0);
  });

  await t.test("Rad zaehlt muskuloskelettal weniger als Laufen", () => {
    // 15.4: "nach muskuloskelettaler Last, nicht nach Gesamtstunden — sonst
    // wird eine Woche mit viel Rad-Ergaenzung faelschlich als Risiko geflaggt".
    // 60 Min Laufen in der Vorwoche, 60 Min Rad in dieser: nach Minuten waere
    // das 0 %, muskuloskelettal ist es ein Rueckgang.
    const a = [rad(1, 60), lauf(8, 60)];
    const pct = wochenVolumenSprung(a, HEUTE);
    assert.ok(pct !== null && pct < 0, `Rad statt Laufen muss ein Minus ergeben (war ${pct})`);
  });

  await t.test("ein reiner Radfahrer bekommt denselben Wert wie ein reiner Laeufer", () => {
    // Ein konstanter Faktor kuerzt sich im Verhaeltnis heraus — wichtig, damit
    // die Gewichtung Ein-Sport-Athleten nicht systematisch anders behandelt.
    const nurLauf = [lauf(1, 120), lauf(8, 60)];
    const nurRad = [rad(1, 120), rad(8, 60)];
    assert.equal(wochenVolumenSprung(nurLauf, HEUTE), wochenVolumenSprung(nurRad, HEUTE));
  });

  await t.test("das Fenster ist 7 gegen 7 Tage, nicht 8 gegen 7", () => {
    // Der konkrete Fehler in lib/engines/state.ts: `today-7 .. today+1` sind
    // ACHT Tage, verglichen gegen sieben. Der Wert lag dadurch systematisch zu
    // hoch. Tag 7 gehoert in die VORwoche.
    const a = [lauf(0, 60), lauf(7, 60), lauf(13, 60)];
    // diese Woche: nur Tag 0 = 60. Vorwoche: Tag 7 und 13 = 120. -> -50 %
    assert.equal(wochenVolumenSprung(a, HEUTE), -50);
  });

  await t.test("Tag 13 zaehlt noch, Tag 14 nicht mehr", () => {
    const drin = [lauf(1, 60), lauf(13, 60)];
    const draussen = [lauf(1, 60), lauf(14, 60)];
    assert.equal(wochenVolumenSprung(drin, HEUTE), 0);
    assert.equal(wochenVolumenSprung(draussen, HEUTE), null, "leere Vorwoche ist nicht definiert");
  });

  await t.test("leere Vorwoche ergibt null, nicht unendlich", () => {
    // Ein Wiedereinstieg ist kein Risiko im Sinne von 5.4 — dafuer ist
    // Abschnitt 11 zustaendig.
    assert.equal(wochenVolumenSprung([lauf(1, 90)], HEUTE), null);
    assert.equal(wochenVolumenSprung([], HEUTE), null);
  });

  await t.test("Einheiten ohne Puls veraendern den Wert nicht", () => {
    // Folgt aus der Definition: es gehen nur Minuten und Sportart ein. Damit
    // bewegt sich die Kennzahl NICHT, bloss weil eine Woche von gemessenen auf
    // ungemessene Einheiten wechselt — bei einer intensitaetsbasierten
    // Definition waere genau das passiert.
    const mit = [lauf(1, 60, 150), lauf(8, 60, 150)];
    const ohne = [lauf(1, 60, null), lauf(8, 60, null)];
    assert.equal(wochenVolumenSprung(mit, HEUTE), wochenVolumenSprung(ohne, HEUTE));
  });
});

test("es gibt nur EINE Umsetzung im Repo", () => {
  // Der Test, der die Divergenz verhindert haette. Frueher rechneten
  // lib/coach.ts, lib/engines/state.ts und lib/overload.ts (zweimal) jeweils
  // ihre eigene Variante — mit drei verschiedenen Fenstern und zwei
  // verschiedenen Massstaeben.
  //
  // Geprueft wird namentlich, nicht per Textmuster ueber den Rechenweg: eine
  // erste Fassung suchte nach "Minutensumme plus Vorwochen-Offset" und meldete
  // prompt drei Fehlalarme — Wochensummen fuer die Anzeige, Minuten je
  // Sportart, und Kommentar-Prosa wie "Tage 8-14" und "R-14". Ein Test, der
  // bei jeder Umformulierung anschlaegt, wird abgeschaltet statt gelesen.
  const wurzel = new URL("../lib/", import.meta.url);
  const treffer = [];
  const scan = (unterordner) => {
    for (const e of readdirSync(new URL(unterordner, wurzel), { withFileTypes: true })) {
      if (e.isDirectory()) {
        scan(`${unterordner}${e.name}/`);
        continue;
      }
      if (!e.name.endsWith(".ts")) continue;
      const text = readFileSync(new URL(`${unterordner}${e.name}`, wurzel), "utf8");
      // Die drei Namen, unter denen die Kopien liefen.
      if (/\bfunction\s+(weeklyVolumeJump|weeklyVolumeJumpPct)\b/.test(text)) {
        treffer.push(`lib/${unterordner}${e.name}`);
      }
    }
  };
  scan("");
  assert.deepEqual(treffer, [], `eigene Wochenvolumen-Rechnung gefunden in: ${treffer.join(", ")}`);
});
