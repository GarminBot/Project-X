/**
 * Der Trainingsbogen (lib/trainingsbogen.ts): gemessene Fitness, Prognose
 * aus dem Plan, Wochenlast mit den Einheiten dahinter.
 *
 * Geprueft wird vor allem, dass NUR VORHANDENE DATEN gezeichnet werden: der
 * Bogen endet am Planende, es gibt keine fortgeschriebene Woche, eine
 * geplante Einheit ohne Dauer ist als geschaetzt markiert — und dass die
 * Vergangenheit exakt die Reihe ist, die auch /analytics rechnet.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { baueTrainingsbogen, geplanteLast, kalenderwoche, wocheMitHeute, wochenstart } from "../lib/trainingsbogen.ts";
import { activityLoad, computeLoadSeries } from "../lib/trainingLoad.ts";

const heute = "2026-09-02"; // Mittwoch

function einheiten(tage, dauer = 60) {
  const liste = [];
  for (let i = 0; i < tage; i++) {
    const d = new Date(Date.UTC(2026, 8, 2));
    d.setUTCDate(d.getUTCDate() - i);
    if (i % 2 === 0) liste.push({ date: d.toISOString().slice(0, 10), type: "running", durationMin: dauer, avgHr: 140, title: "Lauf" });
  }
  return liste;
}

function planTage(anzahl, extra = {}) {
  const plan = [];
  for (let i = 1; i <= anzahl; i++) {
    const d = new Date(Date.UTC(2026, 8, 2 + i)).toISOString().slice(0, 10);
    plan.push({ date: d, title: `Einheit ${i}`, durationMin: 60, sessionTyp: "z1z2", ...extra });
  }
  return plan;
}

test("wochenstart ist der Montag, auch am Sonntag", () => {
  assert.equal(wochenstart("2026-09-02"), "2026-08-31");
  assert.equal(wochenstart("2026-09-06"), "2026-08-31");
  assert.equal(wochenstart("2026-08-31"), "2026-08-31");
});

test("geplanteLast: Stunden x IF² x 100, Ruhetag null, unbekannter Typ mittel", () => {
  assert.equal(geplanteLast(60, "z1z2"), Math.round(0.68 * 0.68 * 100));
  assert.equal(geplanteLast(60, "hit"), Math.round(0.98 * 0.98 * 100));
  assert.equal(geplanteLast(60, "ruhe"), 0);
  assert.equal(geplanteLast(0, "hit"), 0);
  assert.equal(geplanteLast(null, "hit"), 0);
  assert.equal(geplanteLast(60, undefined), 49);
});

test("die Vergangenheit ist exakt die Reihe aus computeLoadSeries — inklusive Ermuedung und Form", () => {
  const e = einheiten(70);
  const bogen = baueTrainingsbogen({ einheiten: e, settings: null, heute, plan: [], rennen: null });
  assert.ok(bogen);
  const daily = new Map();
  for (const a of e) daily.set(a.date, (daily.get(a.date) ?? 0) + activityLoad(a, null));
  const reihe = computeLoadSeries(daily, bogen.von, heute, "voll");
  assert.deepEqual(
    bogen.vergangen.map((p) => [p.ctl, p.atl, p.tsb]),
    reihe.map((d) => [d.ctl, d.atl, d.tsb]),
    "keine zweite Fitness-Rechnung",
  );
  assert.equal(bogen.ctlHeute, reihe[reihe.length - 1].ctl);
});

test("ohne Einheiten kein Bogen", () => {
  assert.equal(baueTrainingsbogen({ einheiten: [], settings: null, heute, plan: [], rennen: null }), null);
});

test("ohne Plan endet der Bogen heute: keine Prognose, keine Woche danach", () => {
  const bogen = baueTrainingsbogen({ einheiten: einheiten(70), settings: null, heute, plan: [], rennen: null });
  assert.equal(bogen.bis, heute);
  assert.equal(bogen.planBis, null);
  assert.equal(bogen.prognose.length, 0);
  assert.equal(bogen.spitze, null);
  const letzte = bogen.wochen[bogen.wochen.length - 1];
  assert.equal(letzte.start, "2026-08-31");
  assert.equal(letzte.art, "laufend");
  assert.equal(letzte.bisTag, heute, "die laufende Woche reicht nur bis heute");
  assert.equal(letzte.tage, 3, "Mo, Di, Mi");
});

test("der Bogen endet am Planende — keine fortgeschriebene Woche mehr", () => {
  const plan = planTage(14); // bis 16.09.
  const bogen = baueTrainingsbogen({ einheiten: einheiten(70), settings: null, heute, plan, rennen: null });
  assert.equal(bogen.planBis, "2026-09-16");
  assert.equal(bogen.bis, "2026-09-16");
  assert.equal(bogen.prognose[0].date, "2026-09-03");
  assert.equal(bogen.prognose[bogen.prognose.length - 1].date, "2026-09-16");
  const arten = bogen.wochen.map((w) => w.art);
  assert.ok(!arten.includes("angenommen"), "es gibt keine angenommene Woche");
  const letzte = bogen.wochen[bogen.wochen.length - 1];
  assert.equal(letzte.start, "2026-09-14");
  assert.equal(letzte.art, "geplant");
  assert.equal(letzte.tage, 3, "die letzte Planwoche ist angeschnitten: 14., 15., 16.");
  assert.equal(letzte.bisTag, "2026-09-16");
  assert.equal(letzte.erholung, false, "eine angeschnittene Woche ist keine Entlastung");
  const voll = bogen.wochen.find((w) => w.start === "2026-09-07");
  assert.equal(voll.art, "geplant");
  assert.equal(voll.tage, 7);
});

test("jede Woche traegt ihre Einheiten mit Dauer und Last — gemessen und geplant", () => {
  const plan = planTage(14);
  const bogen = baueTrainingsbogen({ einheiten: einheiten(70), settings: null, heute, plan, rennen: null });
  const laufend = bogen.wochen.find((w) => w.start === "2026-08-31");
  assert.equal(laufend.art, "laufend");
  const gemessen = laufend.einheiten.filter((e) => e.art === "gemessen");
  const geplant = laufend.einheiten.filter((e) => e.art === "geplant");
  assert.equal(gemessen.length, 2, "Mo und Mi gemessen (jeder zweite Tag)");
  assert.equal(geplant.length, 4, "Do bis So geplant");
  assert.equal(gemessen[0].titel, "Lauf");
  assert.equal(gemessen[0].dauerMin, 60);
  assert.ok(gemessen[0].last > 0);
  assert.equal(geplant[0].titel, "Einheit 1");
  assert.equal(geplant[0].last, geplanteLast(60, "z1z2"));
  // Die Wochenlast ist die Summe ihrer Einheiten.
  assert.equal(laufend.last, Math.round(laufend.einheiten.reduce((s, e) => s + e.last, 0)));
  const voll = bogen.wochen.find((w) => w.start === "2026-09-07");
  assert.equal(voll.einheiten.length, 7);
  assert.equal(voll.last, 7 * geplanteLast(60, "z1z2"));
});

test("Ermuedung und Form laufen in der Prognose weiter; die Spitze liegt im Plan", () => {
  const plan = planTage(14, { durationMin: 120 });
  const bogen = baueTrainingsbogen({ einheiten: einheiten(70), settings: null, heute, plan, rennen: null });
  const erster = bogen.prognose[0];
  assert.ok(erster.atl > 0 && typeof erster.tsb === "number");
  assert.equal(erster.tsb, Math.round((erster.ctl - erster.atl) * 10) / 10);
  assert.ok(bogen.spitze, "bei taeglich 120 Min steigt die Fitness");
  assert.ok(bogen.spitze.ctl > bogen.ctlHeute);
  assert.ok(bogen.spitze.date <= bogen.planBis, "die Spitze liegt nie hinter dem Plan");
});

test("Rennen im Plan ist eine Linie, Rennen danach ein Satz mit Abstand", () => {
  const plan = planTage(14);
  const drin = baueTrainingsbogen({ einheiten: einheiten(70), settings: null, heute, plan, rennen: { name: "Stadtlauf", date: "2026-09-12", priority: "B" } });
  assert.ok(drin.rennen, "im Plan: Linie");
  assert.equal(drin.rennen.date, "2026-09-12");
  assert.equal(drin.rennenDanach, null);
  const danach = baueTrainingsbogen({ einheiten: einheiten(70), settings: null, heute, plan, rennen: { name: "Marathon", date: "2026-10-31", priority: "A" } });
  assert.equal(danach.rennen, null, "nach dem Planende: keine Linie in einem Bereich ohne Daten");
  assert.ok(danach.rennenDanach);
  assert.equal(danach.rennenDanach.tageNachPlan, 45, "16.09. bis 31.10.");
  assert.equal(danach.bis, "2026-09-16", "der Bogen reicht NICHT bis zum Rennen");
  // Ein Rennen in der Vergangenheit ist keins von beiden.
  const vorbei = baueTrainingsbogen({ einheiten: einheiten(70), settings: null, heute, plan, rennen: { name: "Alt", date: "2026-08-20", priority: "A" } });
  assert.equal(vorbei.rennen, null);
  assert.equal(vorbei.rennenDanach, null);
});

test("Plan ohne Dauerangaben (Standardplan): Einheiten sind als geschaetzt markiert, die Prognose faellt nicht auf null", () => {
  const plan = planTage(14, { durationMin: null }).map((t, i) => ((i + 1) % 7 === 0 ? { ...t, sessionTyp: "ruhe", title: "Ruhetag" } : t));
  const bogen = baueTrainingsbogen({ einheiten: einheiten(70), settings: null, heute, plan, rennen: null });
  assert.equal(bogen.unbeziffertTage, 12, "zwei Ruhetage zaehlen nicht als unbeziffert");
  const voll = bogen.wochen.find((w) => w.start === "2026-09-07");
  assert.equal(voll.geschaetzt, 6, "sechs Trainingstage ohne Dauer, ein Ruhetag");
  assert.ok(voll.last > 0, `geplante Woche traegt Last, nicht null (${voll.last})`);
  const geschaetzt = voll.einheiten.filter((e) => e.art === "geschaetzt");
  assert.equal(geschaetzt.length, 6);
  assert.equal(geschaetzt[0].dauerMin, null);
  const ruhe = voll.einheiten.find((e) => e.sessionTyp === "ruhe");
  assert.equal(ruhe.art, "geplant");
  assert.equal(ruhe.last, 0);
  const ende = bogen.prognose[bogen.prognose.length - 1].ctl;
  assert.ok(ende > bogen.ctlHeute * 0.5, `die Prognose faellt nicht gegen null (${ende} vs heute ${bogen.ctlHeute})`);
});

test("Plan mit Dauerangaben zaehlt keinen Tag als unbeziffert; ein Ruhetag ohne Dauer auch nicht", () => {
  const plan = [
    { date: "2026-09-03", title: "Lauf", durationMin: 60, sessionTyp: "z1z2" },
    { date: "2026-09-04", title: "Ruhetag", durationMin: null, sessionTyp: "ruhe" },
  ];
  const bogen = baueTrainingsbogen({ einheiten: einheiten(70), settings: null, heute, plan, rennen: null });
  assert.equal(bogen.unbeziffertTage, 0);
  assert.equal(bogen.wochen[bogen.wochen.length - 1].geschaetzt, 0);
});

test("Entlastungswoche: nur eine VOLLE Planwoche deutlich unter den anderen", () => {
  const plan = [];
  for (let i = 1; i <= 21; i++) {
    const d = new Date(Date.UTC(2026, 8, 2 + i)).toISOString().slice(0, 10);
    const woche2 = d >= "2026-09-14" && d <= "2026-09-20";
    plan.push({ date: d, title: "Lauf", durationMin: woche2 ? 20 : 60, sessionTyp: "z1z2" });
  }
  const bogen = baueTrainingsbogen({ einheiten: einheiten(70), settings: null, heute, plan, rennen: null });
  const leicht = bogen.wochen.find((w) => w.start === "2026-09-14");
  assert.equal(leicht.tage, 7);
  assert.equal(leicht.erholung, true);
  const angeschnitten = bogen.wochen[bogen.wochen.length - 1];
  assert.equal(angeschnitten.start, "2026-09-21");
  assert.equal(angeschnitten.tage, 3);
  assert.equal(angeschnitten.erholung, false, "angeschnitten ist keine Entlastung");
});

test("kalenderwoche nach ISO 8601: Montag beginnt, der Donnerstag entscheidet ueber das Jahr", () => {
  assert.deepEqual(kalenderwoche("2026-09-07"), { kw: 37, jahr: 2026 });
  assert.deepEqual(kalenderwoche("2026-09-13"), { kw: 37, jahr: 2026 }, "der Sonntag gehoert noch zu KW 37");
  assert.deepEqual(kalenderwoche("2026-09-14"), { kw: 38, jahr: 2026 });
  assert.deepEqual(kalenderwoche("2026-01-01"), { kw: 1, jahr: 2026 }, "1. Januar 2026 ist ein Donnerstag: KW 1");
  assert.deepEqual(kalenderwoche("2027-01-01"), { kw: 53, jahr: 2026 }, "1. Januar 2027 ist ein Freitag: noch KW 53 von 2026");
  assert.deepEqual(kalenderwoche("2024-12-30"), { kw: 1, jahr: 2025 }, "30. Dezember 2024 ist ein Montag: schon KW 1 von 2025");
  assert.deepEqual(kalenderwoche("2026-12-28"), { kw: 53, jahr: 2026 });
});

test("die Achse laeuft bis zum Sonntag der Planende-Woche; die Tage danach sind offen, nicht null", () => {
  const plan = planTage(14); // bis Mi 16.09.
  const bogen = baueTrainingsbogen({ einheiten: einheiten(70), settings: null, heute, plan, rennen: null });
  assert.equal(bogen.bis, "2026-09-16");
  assert.equal(bogen.bisAchse, "2026-09-20", "Sonntag der KW 38");
  const letzte = bogen.wochen[bogen.wochen.length - 1];
  assert.equal(letzte.kw, 38);
  assert.equal(letzte.tage, 3);
  assert.equal(letzte.offeneTage, 4, "Do bis So sind offen");
  assert.equal(letzte.tageDetail.length, 7, "immer sieben Tage, auch die offenen");
  assert.deepEqual(
    letzte.tageDetail.map((t) => t.art),
    ["geplant", "geplant", "geplant", "offen", "offen", "offen", "offen"],
  );
  const offen = letzte.tageDetail[3];
  assert.equal(offen.ctl, null, "ueber einen offenen Tag ist nichts bekannt — auch keine Fitness");
  assert.equal(offen.last, 0);
  // Volle Wochen haben keine offenen Tage.
  for (const w of bogen.wochen.slice(0, -1)) assert.equal(w.offeneTage, 0, `${w.start} ist vollstaendig`);
});

test("die genaue Ansicht: jeder Tag traegt seine Einheiten, seine Last und die Wirkung auf die Fitness", () => {
  const plan = planTage(14, { durationMin: 120, sessionTyp: "hit" });
  const bogen = baueTrainingsbogen({ einheiten: einheiten(70), settings: null, heute, plan, rennen: null });
  const laufend = bogen.wochen.find((w) => w.start === "2026-08-31");
  assert.equal(laufend.kw, 36);
  const mo = laufend.tageDetail[0];
  assert.equal(mo.date, "2026-08-31");
  assert.equal(mo.art, "gemessen");
  assert.equal(mo.einheiten.length, 1, "Montag gemessen (jeder zweite Tag)");
  assert.ok(mo.last > 0);
  assert.ok(mo.ctl != null && mo.deltaCtl != null);
  const di = laufend.tageDetail[1];
  assert.equal(di.einheiten.length, 0, "Dienstag ohne Einheit");
  assert.ok(di.deltaCtl < 0, "ein Tag ohne Last laesst die Fitness sinken");
  const doTag = laufend.tageDetail[3];
  assert.equal(doTag.art, "geplant");
  assert.equal(doTag.last, geplanteLast(120, "hit"));
  assert.ok(doTag.deltaCtl > 0, "eine harte Einheit hebt die Fitness");
  // Die Wirkung der Woche: Fitness am Vorabend gegen den letzten bekannten Tag.
  assert.equal(laufend.ctlBis, laufend.tageDetail[6].ctl);
  const vortag = bogen.vergangen.find((t) => t.date === "2026-08-30");
  assert.equal(laufend.ctlVon, vortag.ctl);
  // Die erste Woche hat keinen Vorabend im Bogen und nimmt ihren Montag.
  assert.equal(bogen.wochen[0].ctlVon, bogen.vergangen[0].ctl);
});

test("ein Wettkampf in den offenen Tagen der letzten Woche liegt noch auf der Achse", () => {
  const plan = planTage(14); // bis Mi 16.09., Achse bis So 20.09.
  const drin = baueTrainingsbogen({ einheiten: einheiten(70), settings: null, heute, plan, rennen: { name: "Match", date: "2026-09-19", priority: "C" } });
  assert.ok(drin.rennen, "der Samstag liegt auf der Achse");
  assert.equal(drin.rennenDanach, null);
  const danach = baueTrainingsbogen({ einheiten: einheiten(70), settings: null, heute, plan, rennen: { name: "Match", date: "2026-09-21", priority: "C" } });
  assert.equal(danach.rennen, null, "der Montag danach nicht mehr");
  assert.equal(danach.rennenDanach.tageNachPlan, 5, "gerechnet ab dem Planende, nicht ab der Achse");
});

test("die Woche mit heute ist auch am SONNTAG die laufende — nicht die letzte Planwoche", () => {
  // Der gemeldete Fall (06.09.2026, ein Sonntag): die Woche war komplett
  // gemessen und hiess deshalb "ist", nicht "laufend". Der Bogen fiel auf
  // wochen[letzte] zurueck und markierte den letzten Tag des PLANS.
  const sonntag = "2026-09-06";
  const akt = [];
  for (let i = 0; i < 21; i++) {
    const d = new Date(Date.UTC(2026, 8, 6));
    d.setUTCDate(d.getUTCDate() - i);
    if (i % 2 === 0) akt.push({ date: d.toISOString().slice(0, 10), type: "running", durationMin: 60, avgHr: 140, title: "Lauf" });
  }
  // Plan bis weit in die uebernaechste Woche — genau das war die falsche Auswahl.
  const plan = [];
  for (let i = 1; i <= 13; i++) {
    plan.push({ date: new Date(Date.UTC(2026, 8, 6 + i)).toISOString().slice(0, 10), title: `Einheit ${i}`, durationMin: 60, sessionTyp: "z1z2" });
  }
  const bogen = baueTrainingsbogen({ einheiten: akt, settings: null, heute: sonntag, plan, rennen: null });

  const woche = wocheMitHeute(bogen);
  assert.ok(woche, "keine Woche gefunden");
  assert.equal(woche.start, "2026-08-31", "nicht die Woche, in der heute liegt");
  assert.notEqual(woche.start, bogen.wochen[bogen.wochen.length - 1].start, "es ist die LETZTE Woche — der alte Rueckfall");
  // Der Tag, den der Bogen ohne Zeiger markiert, muss heute sein.
  assert.ok(
    woche.tageDetail.some((t) => t.date === sonntag && t.ctl != null),
    "heute hat in dieser Woche keinen Wert — der Marker faende ihn nicht",
  );
  // Gegenprobe: an einem Mittwoch derselben Woche kommt dieselbe Woche heraus.
  const mittwoch = baueTrainingsbogen({ einheiten: akt, settings: null, heute: "2026-09-02", plan, rennen: null });
  assert.equal(wocheMitHeute(mittwoch).start, "2026-08-31");
});
