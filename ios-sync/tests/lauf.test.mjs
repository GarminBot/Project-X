// Der Sync-Lauf (src/lauf.ts) gegen Attrappen fuer HealthKit und Server.
// Die eine Regel, die hier festgehalten wird: ein Anker rueckt erst vor, wenn
// der Server den Upload bestaetigt hat.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const { GESPERRT, freigabeTypen, lauf, leererZustand, letzterLesenderLauf, nachNeuerKopplung, seitFuer } = await import("../src/lauf.ts");

const KOPPLUNG = { token: "abcdefghijklmnopqrstuvwx", url: "https://coach.example" };
const APP = { version: "0.1.0", build: "1", ios: "18.0" };
const DEVICE = { tzOffsetMin: 120, model: null, name: null };

const antwort = (extra = {}) => ({
  ok: true, accepted: 0, neu: 0, aktualisiert: 0, uebersprungen: 0, deleted: 0, rejected: [],
  abgebildet: { tage: 0, einheiten: 0, bilanzen: 0 }, verworfen: [],
  typesWanted: ["HKQuantityTypeIdentifierHeartRate", "HKCategoryTypeIdentifierSleepAnalysis", "HKWorkoutTypeIdentifier", "HKCharacteristicTypeIdentifierBiologicalSex"],
  typeUnits: { HKQuantityTypeIdentifierHeartRate: "count/min" },
  consent: { cycle: false }, serverTime: "2026-09-05T10:00:00Z", dauerMs: 5, ...extra,
});

const q = (i, type = "HKQuantityTypeIdentifierHeartRate") => ({ uuid: `Q${i}`, type, start: "2026-09-05T06:00:00.000Z", end: `2026-09-05T06:0${i % 10}:00.000Z`, value: 60 + i, unit: "count/min" });

/** HealthKit-Attrappe: liefert je Typ eine feste Liste, merkt sich Anker und Aufrufe. */
function hkFake(daten = {}, opt = {}) {
  const aufrufe = [];
  const abfrage = (type) => async (anker, limit, extra = {}) => {
    aufrufe.push({ type, anker, limit, ...extra });
    const alle = daten[type] ?? [];
    // Anker = Index, ab dem noch nichts geliefert wurde.
    const ab = anker ? Number(anker.replace("A", "")) : 0;
    const samples = alle.slice(ab, ab + limit);
    return { samples, deleted: [], anker: `A${ab + samples.length}` };
  };
  return {
    aufrufe,
    freigaben: [],
    verfuegbar: () => opt.verfuegbar ?? true,
    async freigabe(types) { this.freigaben.push(types); return true; },
    quantity: (type, anker, limit, _unit, seit) => abfrage(type)(anker, limit, { seit: seit instanceof Date ? seit.toISOString() : null }),
    category: (type, anker, limit) => abfrage(type)(anker, limit),
    correlation: (type, anker, limit) => abfrage(type)(anker, limit),
    workouts: (anker, limit) => abfrage("HKWorkoutTypeIdentifier")(anker, limit),
    async merkmale(types) { return types.map((t) => ({ uuid: `char:${t}`, type: t, start: "2026-09-05T00:00:00Z", end: "2026-09-05T00:00:00Z", value: 2 })); },
  };
}

function uploadFake(plan = []) {
  const batches = [];
  const fn = async (_k, batch) => {
    batches.push(batch);
    const schritt = plan.shift();
    if (schritt && schritt.fehler) return { ok: false, fehler: schritt.fehler, status: schritt.status };
    return { ok: true, antwort: antwort({ accepted: batch.samples.length, ...(schritt?.antwort ?? {}) }) };
  };
  fn.batches = batches;
  return fn;
}

test("ohne Kopplung passiert nichts — kein Upload, kein HealthKit-Zugriff", async () => {
  const hk = hkFake();
  const up = uploadFake();
  const r = await lauf({ trigger: "manuell", kopplung: null, zustand: leererZustand(), hk, upload: up, app: APP, device: DEVICE });
  assert.equal(r.eintrag.ergebnis, "nicht gekoppelt");
  assert.equal(up.batches.length, 0);
  assert.equal(hk.aufrufe.length, 0);
  assert.equal(r.zustand.protokoll.length, 1);
});

test("erster Lauf: leerer Handshake holt die Typenliste, dann Freigabe, Abfragen, Upload, Anker", async () => {
  const hk = hkFake({ HKQuantityTypeIdentifierHeartRate: [q(1), q(2)], HKCategoryTypeIdentifierSleepAnalysis: [{ ...q(3, "HKCategoryTypeIdentifierSleepAnalysis"), categoryValue: 1 }] });
  const up = uploadFake();
  const r = await lauf({ trigger: "vordergrund", kopplung: KOPPLUNG, zustand: leererZustand(), hk, upload: up, app: APP, device: DEVICE, jetzt: () => new Date("2026-09-05T10:00:00Z") });
  // Handshake (leer) + ein Daten-Upload.
  assert.equal(up.batches.length, 2);
  assert.equal(up.batches[0].samples.length, 0, "Handshake ist leer");
  assert.equal(up.batches[1].samples.length, 4, "2 Puls + 1 Schlaf + 1 Merkmal");
  assert.deepEqual(hk.freigaben[0], antwort().typesWanted, "Freigabe fuer alles, was der Server will");
  // Einheit aus typeUnits kam bei der Puls-Abfrage an.
  const puls = hk.aufrufe.find((a) => a.type === "HKQuantityTypeIdentifierHeartRate");
  assert.ok(puls);
  // Die Nacht zuerst (klein, am Morgen das Wichtigste), dann die Workouts,
  // weil ihr Verlauf am meisten Zeit braucht (IMMER_VORN).
  assert.deepEqual(hk.aufrufe.slice(0, 2).map((a) => a.type), ["HKCategoryTypeIdentifierSleepAnalysis", "HKWorkoutTypeIdentifier"]);
  assert.equal(r.zustand.anker.HKQuantityTypeIdentifierHeartRate, "A2");
  assert.equal(r.zustand.anker.HKCategoryTypeIdentifierSleepAnalysis, "A1");
  assert.equal(r.zustand.gesamtSamples, 4);
  assert.equal(r.zustand.merkmaleGesendetAt, "2026-09-05T10:00:00.000Z");
  assert.equal(r.zustand.zuletztGesehen.quantity, "2026-09-05T06:02:00.000Z", "das spaeteste Ende je Familie");
  assert.match(r.eintrag.ergebnis, /^4 angenommen/);
  assert.equal(r.zustand.consentCycle, false);
});

test("DIE REGEL: scheitert der Upload, bleibt der Anker stehen — nichts geht verloren", async () => {
  const hk = hkFake({ HKQuantityTypeIdentifierHeartRate: [q(1), q(2)] });
  const z0 = { ...leererZustand(), typesWanted: antwort().typesWanted, typesAktualisiertAt: "2026-09-05T09:00:00Z", freigabeGefragt: antwort().typesWanted, anker: { HKQuantityTypeIdentifierHeartRate: "A0" } };
  const up = uploadFake([{ fehler: "Netz weg" }]);
  const r = await lauf({ trigger: "vordergrund", kopplung: KOPPLUNG, zustand: z0, hk, upload: up, app: APP, device: DEVICE, jetzt: () => new Date("2026-09-05T10:00:00Z") });
  assert.match(r.eintrag.ergebnis, /Upload fehlgeschlagen/);
  assert.equal(r.zustand.anker.HKQuantityTypeIdentifierHeartRate, "A0", "Anker NICHT fortgeschrieben");
  assert.equal(r.zustand.gesamtSamples, 0);
  assert.equal(r.zustand.letzterErfolgAt, null);
  // Zweiter Lauf liest dieselben Samples nochmals und liefert sie ab.
  const up2 = uploadFake();
  const r2 = await lauf({ trigger: "vordergrund", kopplung: KOPPLUNG, zustand: r.zustand, hk, upload: up2, app: APP, device: DEVICE, jetzt: () => new Date("2026-09-05T10:01:00Z") });
  assert.deepEqual(up2.batches[0].samples.map((s) => s.uuid).filter((u) => u.startsWith("Q")), ["Q1", "Q2"]);
  assert.equal(r2.zustand.anker.HKQuantityTypeIdentifierHeartRate, "A2");
});

test("401 vom Server sperrt bis zur Neukopplung — kein weiterer Versuch mit dem alten Token", async () => {
  const hk = hkFake({ HKQuantityTypeIdentifierHeartRate: [q(1)] });
  const z0 = { ...leererZustand(), typesWanted: antwort().typesWanted, typesAktualisiertAt: "2026-09-05T09:00:00Z", freigabeGefragt: antwort().typesWanted };
  const up = uploadFake([{ fehler: "401", status: 401 }]);
  const r = await lauf({ trigger: "vordergrund", kopplung: KOPPLUNG, zustand: z0, hk, upload: up, app: APP, device: DEVICE, jetzt: () => new Date("2026-09-05T10:00:00Z") });
  assert.equal(r.zustand.tokenUngueltig, true);
  const up2 = uploadFake();
  const r2 = await lauf({ trigger: "vordergrund", kopplung: KOPPLUNG, zustand: r.zustand, hk, upload: up2, app: APP, device: DEVICE });
  assert.equal(up2.batches.length, 0);
  assert.match(r2.eintrag.ergebnis, /neu koppeln/);
});

test("eine neue Kopplung hebt die Sperre auf und behaelt die Anker — der Umzug auf app.sniixx.com braucht kein Entkoppeln", async () => {
  const hk = hkFake({ HKQuantityTypeIdentifierHeartRate: [q(1)] });
  const z0 = { ...leererZustand(), typesWanted: antwort().typesWanted, typesAktualisiertAt: "2026-09-05T09:00:00Z", freigabeGefragt: antwort().typesWanted, anker: { HKQuantityTypeIdentifierHeartRate: "A1" } };
  const gesperrt = (await lauf({ trigger: "vordergrund", kopplung: KOPPLUNG, zustand: z0, hk, upload: uploadFake([{ fehler: "401", status: 401 }]), app: APP, device: DEVICE, jetzt: () => new Date("2026-09-05T10:00:00Z") })).zustand;
  assert.equal(gesperrt.tokenUngueltig, true);
  const neu = nachNeuerKopplung(gesperrt);
  assert.equal(neu.tokenUngueltig, false);
  assert.equal(neu.anker.HKQuantityTypeIdentifierHeartRate, gesperrt.anker.HKQuantityTypeIdentifierHeartRate, "die Anker gingen verloren — dann laedt das iPhone alles nochmals");
  const up = uploadFake();
  await lauf({ trigger: "vordergrund", kopplung: KOPPLUNG, zustand: neu, hk, upload: up, app: APP, device: DEVICE, jetzt: () => new Date("2026-09-05T10:05:00Z") });
  assert.ok(up.batches.length > 0, "nach der neuen Kopplung wird wieder hochgeladen");
  // Und die App ruft es beim Koppeln auf, bevor der erste Lauf startet.
  const app = readFileSync(new URL("../App.tsx", import.meta.url), "utf8");
  const k = app.slice(app.indexOf("async function koppeln("));
  const reset = k.indexOf("await speichereZustand(nachNeuerKopplung(await ladeZustand()));");
  const start = k.indexOf('await starte("manuell");');
  assert.ok(reset > 0 && start > reset, "koppeln() hebt die Sperre nicht vor dem ersten Lauf auf");
});

test("Erst-Sync ueber Jahre: innerhalb eines Typs wird weitergelesen, bis die Abfrage nicht mehr voll ist", async () => {
  const viele = Array.from({ length: 4500 }, (_, i) => q(i));
  const hk = hkFake({ HKQuantityTypeIdentifierHeartRate: viele });
  const z0 = { ...leererZustand(), typesWanted: ["HKQuantityTypeIdentifierHeartRate"], typesAktualisiertAt: "2026-09-05T09:00:00Z", freigabeGefragt: ["HKQuantityTypeIdentifierHeartRate"] };
  const up = uploadFake();
  const r = await lauf({ trigger: "vordergrund", kopplung: KOPPLUNG, zustand: z0, hk, upload: up, app: APP, device: DEVICE, jetzt: () => new Date("2026-09-05T10:00:00Z") });
  assert.equal(hk.aufrufe.length, 3, "2000 + 2000 + 500");
  assert.equal(r.zustand.anker.HKQuantityTypeIdentifierHeartRate, "A4500");
  // 4500 Samples werden in Stuecke von 2000 geteilt: 3 Uploads.
  assert.equal(up.batches.length, 3);
  assert.equal(up.batches.reduce((a, b) => a + b.samples.length, 0), 4500);
  assert.equal(r.mehrDa, false);
});

test("Zeitbudget: bricht ab, merkt sich den Typ und meldet 'mehr da' — Anker der fertigen Typen ruecken vor", async () => {
  const typen = ["HKQuantityTypeIdentifierHeartRate", "HKQuantityTypeIdentifierStepCount", "HKQuantityTypeIdentifierActiveEnergyBurned"];
  const hk = hkFake({ [typen[0]]: [q(1)], [typen[1]]: [q(2, typen[1])], [typen[2]]: [q(3, typen[2])] });
  const z0 = { ...leererZustand(), typesWanted: typen, typesAktualisiertAt: "2026-09-05T09:00:00Z", freigabeGefragt: typen };
  // Die Uhr springt bei jedem Blick um 400 ms — nach zwei Typen ist das Budget von 1 s weg.
  let t = new Date("2026-09-05T10:00:00Z").getTime();
  const jetzt = () => new Date((t += 400));
  const up = uploadFake();
  const r = await lauf({ trigger: "hintergrund", kopplung: KOPPLUNG, zustand: z0, hk, upload: up, app: APP, device: DEVICE, jetzt, zeitbudgetMs: 1000 });
  assert.equal(r.mehrDa, true);
  assert.match(r.eintrag.ergebnis, /mehr da/);
  assert.ok(hk.aufrufe.length < 3, "nicht alle Typen kamen dran");
  assert.ok(r.zustand.naechsterTypIndex > 0, "der naechste Lauf faengt dort an, wo dieser aufgehoert hat");
  // Was abgefragt wurde, ist auch hochgeladen und angekert.
  for (const a of hk.aufrufe) assert.equal(r.zustand.anker[a.type], "A1");
});

test("nichts Neues und Lebenszeichen frisch: kein Upload", async () => {
  const hk = hkFake({});
  const z0 = { ...leererZustand(), typesWanted: ["HKQuantityTypeIdentifierHeartRate"], typesAktualisiertAt: "2026-09-05T09:00:00Z", freigabeGefragt: ["HKQuantityTypeIdentifierHeartRate"], letzterErfolgAt: "2026-09-05T09:30:00Z", merkmaleGesendetAt: "2026-09-05T09:30:00Z" };
  const up = uploadFake();
  const r = await lauf({ trigger: "vordergrund", kopplung: KOPPLUNG, zustand: z0, hk, upload: up, app: APP, device: DEVICE, jetzt: () => new Date("2026-09-05T10:00:00Z") });
  assert.equal(up.batches.length, 0);
  assert.equal(r.eintrag.ergebnis, "nichts Neues");
});

test("Merkmale nur einmal am Tag, geloeschte Samples gehen mit dem ersten Stueck", async () => {
  const hk = hkFake({});
  hk.quantity = async () => ({ samples: [], deleted: ["ALT1", "ALT2"], anker: "A9" });
  const z0 = { ...leererZustand(), typesWanted: ["HKQuantityTypeIdentifierHeartRate", "HKCharacteristicTypeIdentifierBiologicalSex"], typesAktualisiertAt: "2026-09-05T09:00:00Z", freigabeGefragt: ["x"], merkmaleGesendetAt: "2026-09-05T09:00:00Z" };
  const up = uploadFake();
  const r = await lauf({ trigger: "vordergrund", kopplung: KOPPLUNG, zustand: z0, hk, upload: up, app: APP, device: DEVICE, jetzt: () => new Date("2026-09-05T10:00:00Z") });
  assert.deepEqual(up.batches[0].deleted, ["ALT1", "ALT2"]);
  assert.equal(up.batches[0].samples.length, 0, "Merkmale sind frisch — nicht nochmals");
  assert.match(r.eintrag.ergebnis, /2 gelöscht/);
  assert.equal(r.zustand.anker.HKQuantityTypeIdentifierHeartRate, "A9");
});

test("HealthKit nicht verfuegbar: kein Upload, Eintrag im Protokoll", async () => {
  const hk = hkFake({}, { verfuegbar: false });
  const up = uploadFake();
  const r = await lauf({ trigger: "vordergrund", kopplung: KOPPLUNG, zustand: leererZustand(), hk, upload: up, app: APP, device: DEVICE });
  assert.equal(up.batches.length, 0);
  assert.match(r.eintrag.ergebnis, /nicht verfügbar/);
});

test("Hintergrund-Budget: alte Typenliste wird NICHT aufgefrischt, Merkmale bleiben weg — genau ein Upload", async () => {
  const hk = hkFake({ HKQuantityTypeIdentifierHeartRate: [q(1)] });
  // Typenliste 3 Tage alt, Merkmale nie gesendet — im Vordergrund waeren das zwei zusaetzliche Uploads.
  const z0 = { ...leererZustand(), typesWanted: ["HKQuantityTypeIdentifierHeartRate", "HKCharacteristicTypeIdentifierBiologicalSex"], typesAktualisiertAt: "2026-09-02T09:00:00Z", freigabeGefragt: ["x"] };
  const up = uploadFake();
  const r = await lauf({ trigger: "hintergrund", kopplung: KOPPLUNG, zustand: z0, hk, upload: up, app: APP, device: DEVICE, typenAuffrischen: false, merkmale: false, jetzt: () => new Date("2026-09-05T10:00:00Z") });
  assert.equal(up.batches.length, 1, "kein Handshake, nur der Daten-Upload");
  assert.deepEqual(up.batches[0].samples.map((s) => s.uuid), ["Q1"], "kein Merkmal dabei");
  assert.equal(r.zustand.merkmaleGesendetAt, null);
  // Die Antwort des Daten-Uploads traegt typesWanted mit — die Liste ist damit
  // schon frisch. Der Vordergrund holt nur noch die Merkmale nach, ohne Handshake.
  assert.equal(r.zustand.typesAktualisiertAt, "2026-09-05T10:00:00.000Z");
  const up2 = uploadFake();
  const r2 = await lauf({ trigger: "vordergrund", kopplung: KOPPLUNG, zustand: r.zustand, hk, upload: up2, app: APP, device: DEVICE, jetzt: () => new Date("2026-09-05T10:05:00Z") });
  assert.equal(up2.batches.length, 1, "kein Handshake noetig, nur der Merkmal-Upload");
  assert.ok(up2.batches[0].samples.some((s) => s.uuid.startsWith("char:")), "das Merkmal ist dabei");
  assert.ok(r2.zustand.merkmaleGesendetAt);
  // Ohne jede Typenliste wird sie auch im Hintergrund geholt — sonst gaebe es nichts zu lesen.
  const up3 = uploadFake();
  await lauf({ trigger: "hintergrund", kopplung: KOPPLUNG, zustand: leererZustand(), hk, upload: up3, app: APP, device: DEVICE, typenAuffrischen: false, merkmale: false });
  assert.ok(up3.batches.length >= 1);
  assert.equal(up3.batches[0].samples.length, 0, "der erste ist der Handshake");
});

test("Hintergrund: die Upload-Frist kommt beim Upload an, der Zusatz im Protokoll", async () => {
  const hk = hkFake({ HKQuantityTypeIdentifierHeartRate: [q(1)] });
  const z0 = { ...leererZustand(), typesWanted: ["HKQuantityTypeIdentifierHeartRate"], typesAktualisiertAt: "2026-09-05T09:00:00Z", freigabeGefragt: ["x"], merkmaleGesendetAt: "2026-09-05T09:00:00Z" };
  const fristen = [];
  const up = async (_k, batch, frist) => {
    fristen.push(frist);
    return { ok: true, antwort: antwort({ accepted: batch.samples.length }) };
  };
  const r = await lauf({ trigger: "hintergrund", kopplung: KOPPLUNG, zustand: z0, hk, upload: up, app: APP, device: DEVICE, uploadFristMs: 7000, zusatz: "Wecker nach 1.8 s Start, 12 Typen", jetzt: () => new Date("2026-09-05T10:00:00Z") });
  assert.deepEqual(fristen, [7000]);
  assert.equal(r.eintrag.trigger, "hintergrund");
  assert.match(r.eintrag.ergebnis, /^1 angenommen · Wecker nach 1\.8 s Start, 12 Typen$/);
  assert.equal(r.zustand.hintergrundTypen.length, 0, "die Typenliste des Hintergrunds pflegt nicht der Lauf, sondern hintergrund.ts");
});

test("Korrelationen gehen ueber den eigenen Adapter, nicht als Quantity", async () => {
  const typ = "HKCorrelationTypeIdentifierBloodPressure";
  const hk = hkFake({ [typ]: [{ uuid: "BP1", type: typ, start: "2026-09-05T07:00:00.000Z", end: "2026-09-05T07:00:00.000Z", value: null, metadata: { objekte: [{ type: "HKQuantityTypeIdentifierBloodPressureSystolic", value: 118, unit: "mmHg" }] } }] });
  const z0 = { ...leererZustand(), typesWanted: [typ], typesAktualisiertAt: "2026-09-05T09:00:00Z", freigabeGefragt: [typ] };
  const up = uploadFake();
  const r = await lauf({ trigger: "vordergrund", kopplung: KOPPLUNG, zustand: z0, hk, upload: up, app: APP, device: DEVICE, jetzt: () => new Date("2026-09-05T10:00:00Z") });
  assert.deepEqual(hk.aufrufe.map((a) => a.type), [typ]);
  assert.equal(up.batches[0].samples[0].metadata.objekte[0].value, 118);
  assert.equal(r.zustand.anker[typ], "A1");
  assert.equal(r.zustand.zuletztGesehen.correlation, "2026-09-05T07:00:00.000Z");
});

test("Freigabe fragt nie einen Korrelationstyp an — HealthKit wirft dafuer eine Exception, die die App beendet", async () => {
  const bp = "HKCorrelationTypeIdentifierBloodPressure";
  const typen = ["HKQuantityTypeIdentifierBloodPressureSystolic", "HKQuantityTypeIdentifierBloodPressureDiastolic", bp, "HKQuantityTypeIdentifierHeartRate"];
  assert.deepEqual(freigabeTypen(typen), typen.filter((t) => t !== bp));
  const hk = hkFake({ [bp]: [{ uuid: "BP1", type: bp, start: "2026-09-05T07:00:00.000Z", end: "2026-09-05T07:00:00.000Z", value: null, metadata: { objekte: [] } }] });
  const z0 = { ...leererZustand(), typesWanted: typen, typesAktualisiertAt: "2026-09-05T09:00:00Z" };
  const r = await lauf({ trigger: "vordergrund", kopplung: KOPPLUNG, zustand: z0, hk, upload: uploadFake(), app: APP, device: DEVICE, jetzt: () => new Date("2026-09-05T10:00:00Z") });
  assert.equal(hk.freigaben.length, 1);
  assert.ok(!hk.freigaben[0].includes(bp), "Korrelation nicht in der Freigabe");
  assert.ok(hk.freigaben[0].includes("HKQuantityTypeIdentifierBloodPressureSystolic"), "die Bestandteile schon");
  // Gefragt gilt trotzdem als gefragt — sonst fragt jeder Lauf erneut.
  assert.ok(r.zustand.freigabeGefragt.includes(bp));
  // Und abgefragt wird die Korrelation weiterhin, ueber ihren eigenen Adapter.
  assert.ok(hk.aufrufe.some((a) => a.type === bp));
});

test("Erst-Sync-Fenster: ein Hochfrequenz-Typ bekommt den Startdatum-Filter vom Server, ein Tageswert nicht", async () => {
  const HR = "HKQuantityTypeIdentifierHeartRate";
  const RHR = "HKQuantityTypeIdentifierRestingHeartRate";
  const hk = hkFake({ [HR]: [q(1)], [RHR]: [q(2, RHR)] });
  // Handshake bringt das Fenster; die Daten-Antwort danach traegt keines —
  // der Zustand behaelt es trotzdem.
  const up = uploadFake([{ antwort: { typesWanted: [HR, RHR], typeLookbackDays: { [HR]: 90 } } }]);
  const jetzt = new Date("2026-09-05T10:00:00Z");
  const r = await lauf({ trigger: "vordergrund", kopplung: KOPPLUNG, zustand: leererZustand(), hk, upload: up, app: APP, device: DEVICE, jetzt: () => jetzt });
  const hr = hk.aufrufe.find((a) => a.type === HR);
  const rhr = hk.aufrufe.find((a) => a.type === RHR);
  assert.equal(hr.seit, "2026-06-07T10:00:00.000Z", "90 Tage vor jetzt");
  assert.equal(rhr.seit, null, "Tageswert: volle Historie");
  assert.deepEqual(r.zustand.typeLookbackDays, { [HR]: 90 });
  // Reine Funktion: ohne Eintrag null, 0 oder Unsinn ebenfalls null, alter Zustand ohne Feld stuerzt nicht.
  assert.equal(seitFuer({ typeLookbackDays: {} }, HR, jetzt), null);
  assert.equal(seitFuer({ typeLookbackDays: { [HR]: 0 } }, HR, jetzt), null);
  assert.equal(seitFuer({ typeLookbackDays: { [HR]: "x" } }, HR, jetzt), null);
  assert.equal(seitFuer({}, HR, jetzt), null);
  assert.equal(seitFuer({ typeLookbackDays: { [HR]: 1 } }, HR, jetzt).toISOString(), "2026-09-04T10:00:00.000Z");
});

test("Protokoll bleibt bei 50 Eintraegen, der Handshake traegt die letzten 20 mit", async () => {
  const hk = hkFake({});
  let z = { ...leererZustand(), typesWanted: ["HKQuantityTypeIdentifierHeartRate"], typesAktualisiertAt: "2026-09-05T09:00:00Z", freigabeGefragt: ["x"], letzterErfolgAt: "2026-09-05T09:59:00Z", merkmaleGesendetAt: "2026-09-05T09:00:00Z" };
  for (let i = 0; i < 60; i++) z = (await lauf({ trigger: "t", kopplung: KOPPLUNG, zustand: z, hk, upload: uploadFake(), app: APP, device: DEVICE, jetzt: () => new Date("2026-09-05T10:00:00Z") })).zustand;
  assert.equal(z.protokoll.length, 50);
  const up = uploadFake();
  await lauf({ trigger: "t", kopplung: KOPPLUNG, zustand: { ...z, typesAktualisiertAt: null }, hk, upload: up, app: APP, device: DEVICE });
  assert.equal(up.batches[0].protokoll.length, 20);
});

// ── 01.10.2026: die Nacht kam erst beim Oeffnen der App ─────────────────────
//
// Nachts lief die Aufgabe alle 30 Minuten bei GESPERRTEM iPhone — jede Abfrage
// scheiterte, der Lauf hiess "nichts Neues", und die App zeigte morgens
// "Letzter Lauf 05:53". Und im Lauf beim ersten Entsperren kam die Nacht nur
// dran, wenn der Rundlauf zufaellig bei ihr stand.

test("gesperrtes iPhone: keine Abfrage, kein Upload, kein Erfolg — und die Anker bleiben", async () => {
  const hk = { ...hkFake({ HKQuantityTypeIdentifierHeartRate: [q(1)] }), lesbar: () => false };
  const z0 = {
    ...leererZustand(),
    typesWanted: ["HKQuantityTypeIdentifierHeartRate"],
    typesAktualisiertAt: "2026-09-30T20:00:00Z",
    freigabeGefragt: ["HKQuantityTypeIdentifierHeartRate"],
    anker: { HKQuantityTypeIdentifierHeartRate: "A0" },
    // Laenger als 6 h her: frueher ging hier ein leerer "Lebenszeichen"-Upload
    // raus, und "zuletzt bestaetigt" rueckte auf 05:53 vor.
    letzterErfolgAt: "2026-09-30T20:00:00Z",
  };
  const up = uploadFake();
  const r = await lauf({ trigger: "aufgabe", kopplung: KOPPLUNG, zustand: z0, hk, upload: up, app: APP, device: DEVICE, jetzt: () => new Date("2026-10-01T03:53:00Z") });
  assert.equal(r.eintrag.ergebnis, GESPERRT);
  assert.equal(hk.aufrufe.length, 0, "nichts abgefragt");
  assert.equal(up.batches.length, 0, "nichts hochgeladen, auch kein Lebenszeichen");
  assert.equal(r.zustand.letzterErfolgAt, "2026-09-30T20:00:00Z");
  assert.deepEqual(r.zustand.anker, z0.anker);
  // Entsperrt: derselbe Zustand liest normal.
  const offen = await lauf({ trigger: "hintergrund", kopplung: KOPPLUNG, zustand: r.zustand, hk: { ...hkFake({ HKQuantityTypeIdentifierHeartRate: [q(1)] }), lesbar: () => true }, upload: uploadFake(), app: APP, device: DEVICE, jetzt: () => new Date("2026-10-01T04:02:00Z") });
  assert.match(offen.eintrag.ergebnis, /1 angenommen/);
});

test("Reihenfolge: die Nacht, die Workouts, dann was geweckt hat — erst danach der Rundlauf", async () => {
  const T = {
    hr: "HKQuantityTypeIdentifierHeartRate",
    steps: "HKQuantityTypeIdentifierStepCount",
    energie: "HKQuantityTypeIdentifierActiveEnergyBurned",
    schlaf: "HKCategoryTypeIdentifierSleepAnalysis",
    workout: "HKWorkoutTypeIdentifier",
  };
  const typen = [T.hr, T.steps, T.schlaf, T.energie, T.workout];
  const hk = hkFake({});
  // Der Rundlauf steht NICHT bei 0 — frueher kamen Workouts dann nicht zuerst
  // und die Nacht irgendwann.
  const z0 = { ...leererZustand(), typesWanted: typen, typesAktualisiertAt: "2026-10-01T03:00:00Z", freigabeGefragt: typen, naechsterTypIndex: 1, letzterErfolgAt: "2026-10-01T03:59:00Z" };
  await lauf({ trigger: "hintergrund", kopplung: KOPPLUNG, zustand: z0, hk, upload: uploadFake(), app: APP, device: DEVICE, vorrang: [T.steps], jetzt: () => new Date("2026-10-01T04:02:00Z") });
  // Rundlauf ueber [hr, energie] ab Index 1: energie, dann hr.
  assert.deepEqual(hk.aufrufe.map((a) => a.type), [T.schlaf, T.workout, T.steps, T.energie, T.hr]);
});

test("Rundlauf: bricht das Budget schon bei den Vorn-Typen, beginnt der naechste Rundlauf an derselben Stelle", async () => {
  const typen = ["HKCategoryTypeIdentifierSleepAnalysis", "HKWorkoutTypeIdentifier", "HKQuantityTypeIdentifierHeartRate", "HKQuantityTypeIdentifierStepCount"];
  const hk = hkFake({ HKCategoryTypeIdentifierSleepAnalysis: [{ ...q(1, "HKCategoryTypeIdentifierSleepAnalysis"), categoryValue: 3 }] });
  const z0 = { ...leererZustand(), typesWanted: typen, typesAktualisiertAt: "2026-10-01T03:00:00Z", freigabeGefragt: typen, naechsterTypIndex: 1 };
  // Jeder Blick auf die Uhr kostet 400 ms, das Budget ist 500: die Nacht kommt
  // noch dran, vor den Workouts ist es vorbei.
  let t = new Date("2026-10-01T04:02:00Z").getTime();
  const r = await lauf({ trigger: "hintergrund", kopplung: KOPPLUNG, zustand: z0, hk, upload: uploadFake(), app: APP, device: DEVICE, zeitbudgetMs: 500, jetzt: () => new Date((t += 400)) });
  assert.deepEqual(hk.aufrufe.map((a) => a.type), ["HKCategoryTypeIdentifierSleepAnalysis"], "die Nacht schafft es noch");
  assert.equal(r.mehrDa, true);
  assert.equal(r.zustand.naechsterTypIndex, 1, "der Rundlauf hat nicht begonnen — er bleibt, wo er war");
});

test("letzter lesender Lauf: gesperrte Versuche zaehlen nicht, werden aber genannt", () => {
  const e = (at, ergebnis) => ({ at, trigger: "aufgabe", dauerMs: 1300, samples: 0, ergebnis });
  const z = { protokoll: [e("2026-10-01T04:02:00Z", "131 angenommen"), e("2026-10-01T04:23:00Z", GESPERRT), e("2026-10-01T04:53:00Z", GESPERRT)] };
  const r = letzterLesenderLauf(z);
  assert.equal(r.eintrag.at, "2026-10-01T04:02:00Z");
  assert.equal(r.danachGesperrt, 2);
  assert.deepEqual(letzterLesenderLauf({ protokoll: [] }), { eintrag: null, danachGesperrt: 0 });
  assert.deepEqual(letzterLesenderLauf({ protokoll: [e("x", GESPERRT)] }), { eintrag: null, danachGesperrt: 1 });
});
