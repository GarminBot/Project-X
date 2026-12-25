// Eine Krankheit bleibt offen, bis der Athlet sich gesund meldet (22.12.2026).
//
// Der Fall: Husten seit Wochen, zuletzt am 19.12. eingetragen. Der Coach strich
// jedes Training bis zur Abklaerung — und am 22.12. stand wieder ein langer Lauf
// im Plan, weil ein Symptom ohne neuen Eintrag nach drei Tagen verfiel und jede
// Stelle nur drei Tage lud. Geprueft: offen bleibt, Entwarnung schliesst, ein neues
// Symptom oeffnet, Kopfschmerz verfaellt, vor dem Stichtag gilt die alte Regel —
// und dass Werkzeug, Kontext und Lader dasselbe sagen.
import { test, after } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { randomUUID } from "node:crypto";

const ENV = readFileSync(new URL("../.env.local", import.meta.url), "utf8");
for (const zeile of ENV.split(String.fromCharCode(10))) {
  if (zeile.startsWith("DATABASE_URL=")) {
    process.env.DATABASE_URL = zeile.slice("DATABASE_URL=".length).trim().replace(/^"|"$/g, "");
  }
}
if (!(process.env.DATABASE_URL ?? "").match(/@(localhost|127\.0\.0\.1)/)) {
  throw new Error("Dieser Test legt Konten an — nur gegen eine lokale Datenbank.");
}

const { db } = await import("../db/index.ts");
const { users, athleteProfiles, healthMetrics } = await import("../db/schema.ts");
const { eq, and } = await import("drizzle-orm");
const { krankheitAus, krankheitsNachfrage, ARZT_SYMPTOME, KRANKHEITS_SYMPTOME, OBERHALB_NAMEN, OFFEN_AB, KRANKHEIT_FENSTER_TAGE } = await import("../lib/krankheit.ts");
const { ladeKrankheitsLage } = await import("../lib/krankheitLaden.ts");
const { executeHealthLogTool, HEALTH_LOG_TOOL } = await import("../lib/healthLogTool.ts");
const { tagesDetailAus } = await import("../lib/healthMerge.ts");
const { renderTagesDetail } = await import("../lib/tagesDetailText.ts");
const { getHealthMetrics, getAthleteProfile, getPlannedWorkouts, setPlannedWorkout } = await import("../lib/repo.ts");
const { executePlanEditTool } = await import("../lib/planEditTool.ts");
const { buildAthleteContext, HEALTH_CONTEXT_DAYS } = await import("../lib/coach.ts");
const { todayIsoZurich, shiftIsoDate } = await import("../lib/time.ts");

const tag = (date, tagesDetail) => ({ date, tagesDetail });
const krank = (date, ...namen) => tag(date, { symptome: Object.fromEntries(namen.map((n) => [n, 2])) });
const gesund = (date) => tag(date, { symptomfrei: true });

// ── Die Regel ───────────────────────────────────────────────────────────────

test("der Fall vom 22.12.: Husten am 19.12., seither nichts — offen, Trainingsstopp, und die Freigabe wandert mit", () => {
  const tage = [krank("2026-12-19", "Husten", "Halsschmerzen")];
  for (const [heute, freiAb] of [["2026-12-19", "2026-12-22"], ["2026-12-22", "2026-12-24"], ["2027-01-15", "2027-01-17"]]) {
    const k = krankheitAus(tage, heute);
    assert.equal(k.lage, "unterhalb", heute);
    assert.equal(k.offenSeit, "2026-12-19", heute);
    assert.equal(k.freiAb, freiAb, heute);
    assert.equal(k.heuteEingetragen, heute === "2026-12-19", heute);
  }
  const k = krankheitAus(tage, "2026-12-22");
  assert.match(k.text, /Trainingsstopp/);
  assert.match(k.text, /Offen seit 2026-12-19, letzter Eintrag 2026-12-19/);
});

// Modellprobe vom 22.12.: auf "Fuer heute ist noch nichts eingetragen." hin trug das Chat-Modell
// den alten Husten ungefragt fuer heute ein. Der Satz verlangt die Frage, nicht den Eintrag.
test("offen und heute nichts gesagt: der Kontext verlangt die Frage und verbietet das Fortschreiben", () => {
  for (const name of ["Husten", "Halsschmerzen"]) {
    const { text } = krankheitAus([krank("2026-12-19", name)], "2026-12-22");
    assert.match(text, /im Chat fragst du ihn das kurz in dieser Antwort/, name);
    assert.match(text, /nur eingetragen, was er heute selbst sagt, nie ein alter Eintrag fortgeschrieben/, name);
    assert.doesNotMatch(text, /noch nichts eingetragen/, name);
  }
  const heute = krankheitAus([krank("2026-12-22", "Husten")], "2026-12-22").text;
  assert.doesNotMatch(heute, /fragst du/, "heute gesagt: keine Frage");
  assert.match(HEALTH_LOG_TOOL.input_schema.properties.symptome.description, /nur, was er HEUTE selbst sagt: schreib nie einen frueheren Eintrag fort/);
});

test("oberhalb des Halses bleibt ebenso offen, nur ohne Stopp", () => {
  const k = krankheitAus([krank("2026-12-28", "Halsschmerzen")], "2027-01-05");
  assert.equal(k.lage, "oberhalb");
  assert.equal(k.offenSeit, "2026-12-28");
  assert.equal(k.freiAb, null);
  assert.match(k.text, /Intensitaet meiden/);
  assert.match(k.text, /Offen seit 2026-12-28/);
});

// Seit dem 23.12.2026 (R-122) gibt eine Entwarnung ab dem 24.12. allein nicht mehr frei: nach 48 h
// braucht es sein Ja. Die Entwarnungen davor laufen wie frueher von selbst ab.
test("die Entwarnung startet die 48 h, ober- wie unterhalb des Halses; frei wird er erst mit seinem Ja", () => {
  const tage = [krank("2026-12-21", "Husten"), gesund("2026-12-28")];
  const am = (h) => krankheitAus(tage, h);
  assert.equal(am("2026-12-27").offenSeit, "2026-12-21", "vor der Entwarnung ist sie offen");
  for (const h of ["2026-12-28", "2026-12-29"]) {
    assert.equal(am(h).lage, "unterhalb", h);
    assert.equal(am(h).freiAb, "2026-12-30", h);
    assert.equal(am(h).offenSeit, null, "abgeschlossen: niemand fragt mehr nach");
    assert.match(am(h).text, /Gesund gemeldet am 2026-12-28/);
  }
  assert.equal(am("2026-12-30").lage, "unterhalb", "die 48 h allein geben nicht frei");
  assert.equal(krankheitAus([...tage, gesund("2026-12-30")], "2026-12-30").lage, "keine", "sein Ja gibt frei");
  assert.equal(krankheitAus([krank("2026-12-27", "Halsschmerzen"), gesund("2026-12-28")], "2026-12-28").lage, "oberhalb");
  const alt = [krank("2026-12-20", "Husten"), gesund("2026-12-22")];
  assert.equal(krankheitAus(alt, "2026-12-24").lage, "keine", "vor dem Stichtag gesund gemeldet: nie danach gefragt, also frei");
});

test("die 48 h: nie frueher als nach dem letzten Symptomtag, und ein zweites «immer noch gesund» verlaengert nichts", () => {
  // Morgens Husten, abends gesund gemeldet: zwei volle Tage OHNE Symptom, also wie bisher am dritten Tag danach.
  const selberTag = [tag("2026-12-28", { symptome: { Husten: 2 }, symptomfrei: true })];
  assert.equal(krankheitAus(selberTag, "2026-12-28").freiAb, "2026-12-31");
  assert.equal(krankheitAus(selberTag, "2026-12-28").offenSeit, null);
  assert.equal(krankheitAus([...selberTag, gesund("2026-12-30")], "2026-12-30").lage, "unterhalb", "das Ja kam einen Tag zu frueh fuer die zwei vollen Tage");
  assert.equal(krankheitAus([...selberTag, gesund("2026-12-30")], "2026-12-31").lage, "keine");
  const zweimal = [krank("2026-12-21", "Husten"), gesund("2026-12-28"), gesund("2026-12-30")];
  assert.equal(krankheitAus(zweimal, "2026-12-30").lage, "keine");
});

test("eine Entwarnung VOR dem letzten Symptomtag schliesst nicht, ein neues Symptom danach oeffnet wieder", () => {
  assert.equal(krankheitAus([gesund("2026-12-21"), krank("2026-12-22", "Husten")], "2026-12-29").offenSeit, "2026-12-22");
  const wieder = krankheitAus([krank("2026-12-20", "Husten"), gesund("2026-12-24"), krank("2027-01-03", "Fieber")], "2027-01-08");
  assert.equal(wieder.lage, "unterhalb");
  assert.equal(wieder.offenSeit, "2027-01-03", "die abgeschlossene Krankheit davor zaehlt nicht mit");
  assert.doesNotMatch(wieder.text, /Husten/);
});

test("Kopfschmerzen allein sind kein Infekt: sie verfallen nach einem Tag wie bisher", () => {
  assert.ok(OBERHALB_NAMEN.has("Kopfschmerzen"), "der Name muss der Tabelle entsprechen, sonst greift die Ausnahme nie");
  const tage = [krank("2027-01-04", "Kopfschmerzen")];
  assert.equal(krankheitAus(tage, "2027-01-05").lage, "oberhalb");
  assert.equal(krankheitAus(tage, "2027-01-05").offenSeit, null);
  assert.equal(krankheitAus(tage, "2027-01-06").lage, "keine");
  // Neben einem offenen Husten beantwortet Kopfweh die Frage nach dem Husten nicht.
  const beides = krankheitAus([krank("2027-01-02", "Husten"), krank("2027-01-05", "Kopfschmerzen")], "2027-01-05");
  assert.equal(beides.heuteEingetragen, false);
});

test("Stichtag: was davor eingetragen wurde, verfaellt nach der alten Regel, sonst waeren alte Faelle ploetzlich gesperrt", () => {
  const davor = shiftIsoDate(OFFEN_AB, -1);
  assert.equal(krankheitAus([krank(davor, "Husten")], shiftIsoDate(davor, 2)).lage, "unterhalb");
  assert.equal(krankheitAus([krank(davor, "Husten")], shiftIsoDate(davor, 3)).lage, "keine");
  assert.equal(krankheitAus([krank(OFFEN_AB, "Husten")], shiftIsoDate(OFFEN_AB, 3)).lage, "unterhalb");
});

test("verstrichene Zeit gibt nicht frei: auch nach 60 Tagen ohne ein Wort bleibt es offen (R-122)", () => {
  // Bis zum 23.12.2026 endete eine Krankheit nach 60 Tagen von selbst; der Auftrag «Stabilisierung» schliesst das aus.
  const tage = [krank("2027-01-04", "Husten")];
  for (const n of [KRANKHEIT_FENSTER_TAGE, KRANKHEIT_FENSTER_TAGE + 1, 120]) assert.equal(krankheitAus(tage, shiftIsoDate("2027-01-04", n)).lage, "unterhalb", String(n));
  assert.ok(HEALTH_CONTEXT_DAYS >= KRANKHEIT_FENSTER_TAGE, "zwischen Kontext und Vorgeschichte darf kein Tag fehlen");
});

test("Brust, Atem, Herz: der Rat zum Arzt bleibt bis zur Abklaerung oder Entwarnung — und kommt bei einem neuen Zeichen wieder", () => {
  for (const n of ARZT_SYMPTOME) assert.ok(KRANKHEITS_SYMPTOME.includes(n), n);
  const atem = krank("2027-01-04", "Atemnot");
  assert.deepEqual(krankheitAus([atem], "2027-01-12").arztOffen, ["Atemnot"]);
  assert.match(krankheitAus([atem], "2027-01-12").text, /aerztlichen Abklaerung bleibt/);
  const beimArzt = tag("2027-01-10", { arztAbgeklaert: true });
  const danach = krankheitAus([atem, beimArzt], "2027-01-12");
  assert.deepEqual(danach.arztOffen, []);
  assert.equal(danach.offenSeit, "2027-01-04", "abgeklaert heisst nicht gesund");
  // Dasselbe Zeichen am Folgetag ist abgeklaert, ein anderes nicht.
  assert.deepEqual(krankheitAus([atem, beimArzt, krank("2027-01-11", "Atemnot")], "2027-01-12").arztOffen, []);
  assert.deepEqual(krankheitAus([atem, beimArzt, krank("2027-01-11", "Herzrasen/-stolpern")], "2027-01-12").arztOffen, ["Herzrasen/-stolpern"]);
  assert.deepEqual(krankheitAus([atem, gesund("2027-01-11")], "2027-01-11").arztOffen, []);
});

test("die Nachfrage der Morgennachricht: nur wenn etwas offen ist und er heute noch nichts gesagt hat", () => {
  const offen = krankheitsNachfrage(krankheitAus([krank("2027-01-04", "Atemnot")], "2027-01-06"));
  assert.match(offen, /Krankheit offen seit 2027-01-04/);
  assert.match(offen, /ob es noch da ist/);
  assert.match(offen, /Trainingspause/);
  assert.match(offen, /aerztlich abklaeren/);
  assert.equal(krankheitsNachfrage(krankheitAus([krank("2027-01-04", "Husten"), krank("2027-01-06", "Husten")], "2027-01-06")), null, "heute schon gesagt");
  assert.equal(krankheitsNachfrage(krankheitAus([krank("2027-01-04", "Husten"), gesund("2027-01-06")], "2027-01-06")), null, "gesund gemeldet");
  assert.equal(krankheitsNachfrage(krankheitAus([krank("2027-01-05", "Kopfschmerzen")], "2027-01-06")), null);
  assert.equal(krankheitsNachfrage(krankheitAus([], "2027-01-06")), null);
  // Und sie steht im Zahlenblock, den die Anweisung unter genau diesem Namen erwartet.
  const briefing = readFileSync(new URL("../lib/briefing.ts", import.meta.url), "utf8");
  assert.match(briefing, /krankheitsNachfrage\(krankheitAus\(\[\.\.\.engineState\.healthDays, \.\.\.engineState\.krankheitsVorher\], engineState\.today\), engineState\.today\)/);
  assert.match(briefing, /AUSNAHME: steht unter \[zahlen\] "Krankheit offen"/);
});

test("die Entwarnung ueberlebt das Zusammenfuehren mit dem Geraet und steht im Klartext des Tages", () => {
  const { detail } = tagesDetailAus([
    { source: "Manuell", date: "2027-01-06", tagesDetail: { symptomfrei: true, arztAbgeklaert: true } },
    { source: "Apple Health", date: "2027-01-06", tagesDetail: { koerpertempC: 36.6, stehstunden: 9 } },
  ]);
  assert.deepEqual(detail, { koerpertempC: 36.6, stehstunden: 9, symptomfrei: true, arztAbgeklaert: true });
  assert.match(renderTagesDetail(detail), /gesund gemeldet, Beschwerden aerztlich abgeklaert/);
});

test("krankheitAus rechnet nur, wer weit genug laedt — alle anderen gehen ueber ladeKrankheitsLage", () => {
  // Jede Stelle lud frueher drei Tage selbst. Mit drei Tagen ist alles Offene weg, und niemand merkt es.
  const erlaubt = new Set(["lib/krankheit.ts", "lib/krankheitLaden.ts", "lib/coach.ts", "lib/plan.ts", "lib/briefing.ts"]);
  const treffer = [];
  for (const ordner of ["lib", "app"]) {
    for (const f of readdirSync(new URL(`../${ordner}/`, import.meta.url), { recursive: true })) {
      const pfad = `${ordner}/${String(f).replaceAll("\\", "/")}`;
      if (!/\.tsx?$/.test(pfad)) continue;
      if (/\bkrankheitAus\(/.test(readFileSync(new URL(`../${pfad}`, import.meta.url), "utf8")) && !erlaubt.has(pfad)) treffer.push(pfad);
    }
  }
  assert.deepEqual(treffer, []);
  const plan = readFileSync(new URL("../lib/plan.ts", import.meta.url), "utf8");
  assert.match(plan, /getHealthMetrics\(userId, HEALTH_CONTEXT_DAYS\)/);
  // Und was VOR dem Fenster liegt, kommt dazu: sonst waere eine offene Krankheit nach 60 Tagen hier vorbei.
  assert.match(plan, /krankheitAus\(\[\.\.\.healthDays, \.\.\.krankheitsVorher\], today\)/);
  assert.match(readFileSync(new URL("../lib/coach.ts", import.meta.url), "utf8"), /krankheitAus\(\[\.\.\.healthDays, \.\.\.\(params\.krankheitsVorher \?\? \[\]\)\], today\)/);
});

// ── Werkzeug, Lader, Kontext gegen die lokale Datenbank ─────────────────────

const HEUTE = todayIsoZurich();
const VOR3 = shiftIsoDate(HEUTE, -3);
const konten = [];
after(async () => {
  for (const id of konten) await db.delete(users).where(eq(users.id, id));
});
async function konto() {
  const id = randomUUID();
  konten.push(id);
  await db.insert(users).values({ id, email: `krank-offen-${id}@test.invalid`, name: "Krank Test" });
  await db.insert(athleteProfiles).values({ userId: id, sport: "laufsport", level: "amateur", coachIntroCompleted: true });
  return id;
}
const detailAm = async (id, datum) =>
  (await db.select().from(healthMetrics).where(and(eq(healthMetrics.userId, id), eq(healthMetrics.source, "Manuell"), eq(healthMetrics.date, datum))))[0]?.tagesDetail;

test("vor drei Tagen Husten: Lader, Kontext und Plan-Werkzeug halten ihn offen; die Entwarnung schliesst ueberall", async () => {
  const id = await konto();
  await executeHealthLogTool(id, { action: "add", date: VOR3, symptome: [{ name: "Husten", stufe: 2 }] });
  // Zwei Tage mit Geraetedaten dazwischen: drei Zeilen zu laden haette gereicht, um den Husten zu verlieren.
  for (const t of [HEUTE, shiftIsoDate(HEUTE, -1), shiftIsoDate(HEUTE, -2)]) {
    await db.insert(healthMetrics).values({ userId: id, date: t, source: "Garmin", sleepHours: 7, tagesDetail: { stehstunden: 8 } });
  }
  const lage = await ladeKrankheitsLage(id, HEUTE);
  assert.equal(lage.lage, "unterhalb");
  assert.equal(lage.offenSeit, VOR3);
  assert.deepEqual(lage, krankheitAus(await getHealthMetrics(id, HEALTH_CONTEXT_DAYS), HEUTE), "Lader und Kontext rechnen dasselbe");
  assert.equal((await ladeKrankheitsLage(id, HEUTE, { bis: shiftIsoDate(VOR3, -1) })).lage, "keine", "nur bis zum sichtbaren Tag");

  const kontext = async () =>
    buildAthleteContext({
      profile: await getAthleteProfile(id), memory: [], activities: [], healthDays: await getHealthMetrics(id, HEALTH_CONTEXT_DAYS),
      zyklusTage: [], races: [], plan: [], compact: true, mahlzeitenFenster: [],
    });
  assert.match(await kontext(), new RegExp(`## Krankheitszeichen[\\s\\S]{0,600}Offen seit ${VOR3}`));

  const lauf = { action: "set", date: HEUTE, title: "Lockerer Lauf", detail: "40 Min locker", durationMin: 40, sessionTyp: "z1z2" };
  // Seit dem 23.12.2026 eine Sperre statt einer Warnung: Sicherheit hebt auch sein Wunsch nicht auf.
  const sperre = await executePlanEditTool(id, { operations: [{ ...lauf, aufWunsch: "ich will aber laufen gehen" }] }, "ich will aber laufen gehen");
  assert.match(sperre, /^Nichts geändert/, sperre);
  assert.match(sperre, /er ist krank gemeldet, kein Training vor dem/, sperre);
  assert.match(sperre, /frag, ob es noch da ist/, sperre);

  // Gesund seit vorgestern: die 48 h sind um.
  const zu = await executeHealthLogTool(id, { action: "add", date: shiftIsoDate(HEUTE, -2), symptomfrei: true });
  assert.match(zu, /wieder gesund/, zu);
  assert.match(zu, /Freigegeben\. Wiedereinstieg nach der Krankheit/, zu);
  assert.doesNotMatch(zu, /Readiness/, "eine Entwarnung ist kein Messwert");
  const danach = await ladeKrankheitsLage(id, HEUTE);
  assert.deepEqual([danach.lage, danach.zustand], ["keine", "wiedereinstieg"]);
  assert.match(await kontext(), /## Krankheitszeichen[^\n]*\nWiedereinstieg nach der Krankheit/, "der Coach kennt die Tage des Einstiegs");
  assert.doesNotMatch(await executePlanEditTool(id, { operations: [{ ...lauf, title: "Lockerer Dauerlauf" }] }), /Krankheitszeichen/);
});

test("log_health_metric: Entwarnung heute nennt die Freigabe; ein Symptom danach am selben Tag nimmt sie zurueck", async () => {
  const id = await konto();
  await executeHealthLogTool(id, { action: "add", date: VOR3, symptome: [{ name: "Husten" }] });
  const zu = await executeHealthLogTool(id, { action: "add", symptomfrei: "true" });
  assert.ok(zu.includes(`noch NICHT freigegeben`) && zu.includes(`Frag ihn am ${shiftIsoDate(HEUTE, 2)}`), zu);
  const { gesundGemeldetAm, ...rest } = await detailAm(id, HEUTE);
  assert.deepEqual(rest, { symptomfrei: true });
  assert.ok(Math.abs(Date.parse(gesundGemeldetAm) - Date.now()) < 60_000, "wann er es gesagt hat");

  const wieder = await executeHealthLogTool(id, { action: "add", symptome: [{ name: "Husten" }] });
  assert.match(wieder, /bleibt offen, bis er sagt/, wieder);
  assert.deepEqual(await detailAm(id, HEUTE), { symptome: { Husten: 1 } });
  assert.equal((await ladeKrankheitsLage(id, HEUTE)).offenSeit, VOR3, "ohne Entwarnung ist es dieselbe Krankheit");
});

// Seit R-129 fragt der Coach selbst «warst du zuletzt krank?» (lib/langzeitBasis.ts). Die Antwort beschreibt
// meist etwas, das vorbei ist, und darf den Plan von heute nicht stilllegen.
const vorTagen = (n) => shiftIsoDate(HEUTE, -n);
async function mitHarterEinheit() {
  const id = await konto();
  const morgen = shiftIsoDate(HEUTE, 1);
  await setPlannedWorkout(id, morgen, { day: "Mo", title: "Schwelle 3×10", detail: "15 Min einlaufen, 3×10 Min, 10 Min auslaufen.", sessionTyp: "schwelle", durationMin: 65, arbeitMin: 30 });
  return { id, plan: async () => (await getPlannedWorkouts(id)).filter((w) => w.date === morgen).map((w) => w.title) };
}
const nenne = (id, vorWieViel, mehr) => executeHealthLogTool(id, { action: "add", date: vorTagen(vorWieViel), ...mehr });
const HUSTEN2 = { symptome: [{ name: "Husten", stufe: 2 }] };

test("eine Krankheit, die vorbei ist: zuerst das Ende, dann die Symptome, und der Plan bleibt", async () => {
  const { id, plan } = await mitHarterEinheit();
  const erst = await nenne(id, 6, HUSTEN2);
  assert.match(erst, /^NICHTS eingetragen: der \d{4}-\d{2}-\d{2} liegt 6 Tage zurueck/, erst);
  assert.match(erst, /ZUERST symptomfrei mit dem ersten Tag ohne Beschwerden .* frag ihn, seit wann er wieder gesund ist/);
  assert.match(erst, /Ist es noch da, trag sie zuerst fuer heute ein/);
  assert.equal(await detailAm(id, vorTagen(6)), undefined);
  assert.deepEqual(await plan(), ["Schwelle 3×10"], "der Plan stand sonst still, bevor jemand nach dem Ende gefragt hat");

  assert.match(await nenne(id, 5, { symptomfrei: true }), /nichts mehr offen/);
  assert.equal(await detailAm(id, HEUTE), undefined, "bestaetigt sind die 48 Stunden von damals, nicht ab heute");
  assert.ok((await detailAm(id, vorTagen(3))).gesundGemeldetAm);
  const dann = await nenne(id, 6, HUSTEN2);
  assert.match(dann, /Husten \(leicht\).*Das ist vorbei: am Plan aendert es nichts\./, dann);
  assert.deepEqual(await detailAm(id, vorTagen(6)), { symptome: { Husten: 2 } });
  const lage = await ladeKrankheitsLage(id, HEUTE);
  assert.deepEqual([lage.lage, lage.zustand, lage.offenSeit], ["keine", "frei", null]);
  assert.deepEqual(await plan(), ["Schwelle 3×10"]);
});

test("eben erst vorbei: der Wiedereinstieg zaehlt ab damals, nicht ab dem Tag der Erzaehlung", async () => {
  const { id, plan } = await mitHarterEinheit();
  await nenne(id, 3, { symptomfrei: true });
  const text = await nenne(id, 6, HUSTEN2);
  const lage = await ladeKrankheitsLage(id, HEUTE);
  assert.deepEqual([lage.zustand, lage.einstieg.ab, lage.einstieg.ende], ["wiedereinstieg", vorTagen(1), shiftIsoDate(HEUTE, 2)]);
  assert.match(text, /Wiedereinstieg nach der Krankheit \(3 Tage krank/, text);
  assert.notDeepEqual(await plan(), ["Schwelle 3×10"], "die zwei Tage, die davon uebrig sind, bleibt es locker");
});

test("gestern gesund geworden: die 48 Stunden laufen noch, sein Ja fehlt", async () => {
  const { id } = await mitHarterEinheit();
  await nenne(id, 1, { symptomfrei: true });
  await nenne(id, 6, HUSTEN2);
  const lage = await ladeKrankheitsLage(id, HEUTE);
  assert.deepEqual([lage.zustand, lage.einstieg.ab], ["freigabeOffen", shiftIsoDate(HEUTE, 1)]);
  assert.equal(await detailAm(id, shiftIsoDate(HEUTE, 1)), undefined, "fuer morgen hat er noch nichts bestaetigt");
});

test("war die Krankheit bekannt und der Plan gesperrt, gibt erst sein Wort von heute frei", async () => {
  const id = await konto();
  await db.insert(healthMetrics).values({ userId: id, date: vorTagen(5), source: "Manuell", tagesDetail: { symptome: { Husten: 2 } } });
  await nenne(id, 4, { symptomfrei: true });
  // Der Stempel und nicht der Zustand: eine Entwarnung vor FREIGABE_AB gilt ohne sein Ja, der Zustand
  // hinge hier also am Kalender.
  assert.ok((await detailAm(id, HEUTE))?.gesundGemeldetAm);
  assert.equal((await detailAm(id, vorTagen(2)))?.gesundGemeldetAm, undefined);
});

test("noch da: heute eingetragen, darf der fruehere Tag dazu, und die Krankheit beginnt dort", async () => {
  const id = await konto();
  await nenne(id, 0, HUSTEN2);
  assert.match(await nenne(id, 6, HUSTEN2), /kein Training, bis er 48 Stunden beschwerdefrei ist/);
  assert.equal((await ladeKrankheitsLage(id, HEUTE)).offenSeit, vorTagen(6));
  // Und was damals schon bekannt war, gibt weiterhin erst am Tag seiner Meldung frei.
  await nenne(id, 0, { symptomfrei: true });
  assert.ok((await detailAm(id, HEUTE)).gesundGemeldetAm);
});

test("log_health_metric: Widerspruch, Voraus und zu fruehes Datum tragen keine falsche Entwarnung ein", async () => {
  const id = await konto();
  await executeHealthLogTool(id, { action: "add", symptome: [{ name: "Atemnot" }] });
  assert.match(await executeHealthLogTool(id, { action: "add", symptomfrei: true, symptome: [{ name: "Halsschmerzen" }] }), /NICHTS eingetragen/);
  assert.match(await executeHealthLogTool(id, { action: "add", symptomfrei: true, date: shiftIsoDate(HEUTE, 1) }), /NICHTS eingetragen/);
  assert.deepEqual(await detailAm(id, HEUTE), { symptome: { Atemnot: 1 } });
  assert.match(await executeHealthLogTool(id, { action: "add", symptomfrei: false }), /nichts einzutragen/);
  // Ein Tag vor dem letzten Symptom: gespeichert, aber die Antwort sagt, dass es offen bleibt.
  const zuFrueh = await executeHealthLogTool(id, { action: "add", symptomfrei: true, date: shiftIsoDate(HEUTE, -1) });
  assert.match(zuFrueh, /bleibt offen/, zuFrueh);
  assert.equal((await ladeKrankheitsLage(id, HEUTE)).lage, "unterhalb");
  // Abgeklaert beim Arzt: der Rat faellt weg, die Krankheit bleibt.
  const arzt = await executeHealthLogTool(id, { action: "add", arztAbgeklaert: true });
  assert.match(arzt, /Rat zur Abklaerung faellt weg/, arzt);
  assert.doesNotMatch(arzt, /rate ihm ausdruecklich/, arzt);
  const lage = await ladeKrankheitsLage(id, HEUTE);
  assert.deepEqual([lage.lage, lage.arztOffen], ["unterhalb", []]);
  assert.deepEqual(await detailAm(id, HEUTE), { symptome: { Atemnot: 1 }, arztAbgeklaert: true });
});

test("Schema und Prompt nennen die Entwarnung und verlangen, dass der Athlet sie ausspricht", () => {
  const felder = HEALTH_LOG_TOOL.input_schema.properties;
  assert.match(felder.symptomfrei.description, /wenn er SAGT/);
  assert.match(felder.arztAbgeklaert.description, /wenn er SAGT/);
  const coach = readFileSync(new URL("../lib/coach.ts", import.meta.url), "utf8");
  const regel = coach.split("\n").find((z) => z.startsWith("- KRANK:"));
  assert.match(regel, /bleibt OFFEN, bis er SAGT/);
  assert.match(regel, /hoechstens einmal am Tag/);
  assert.match(regel, /'symptomfrei'/);
});
