// Der gemeinsame Pruef-Kontext (lib/planPruefKontext.ts): EIN Soll je Kalenderwoche
// fuer /plan, den Nachtlauf und den Chat — mit Ausnahmen aus STRUKTUR.
//
// Anlass (Audit 10.11.2026, P-1): drei Aufrufer bauten dasselbe Objekt nach, und der
// wechselGrund kam aus dem Wortlaut des Phasen-Labels, das das Modell frei schreibt.
// Schon "Kraft-Retest" schaltete sechs Pruefungen fuer bis zu 21 Tage ab.
import { test } from "node:test";
import assert from "node:assert/strict";
import { ausnahmenAus, baueWochenKontext, kraftSollFuer } from "../lib/planPruefKontext.ts";
import { SPORT_PROFILE } from "../lib/sportProfil.ts";
import { STARTWERTE } from "../lib/startwerte.ts";
import { istBlockwoche } from "../lib/zyklus.ts";
import { shiftIsoDate } from "../lib/time.ts";

const MEMBER = new Date("2026-01-05T00:00:00Z"); // ein Montag
const PROFIL = (o = {}) => ({ sport: "laufsport", level: "amateur", memberSince: MEMBER, birthYear: 1990, weeklyGoalHours: 8.5, trainingSkeleton: null, ...o });
const baue = (o = {}) => baueWochenKontext({ profile: PROFIL(o.profile), races: o.races ?? [], heute: o.heute ?? "2026-11-16", aktivitaeten: o.aktivitaeten ?? [], ...o.rest });

test("die Kraft-Untergrenze gilt fuer dieselben Sportarten wie der bisherige Check 7", () => {
  for (const sport of ["laufsport", "radsport", "triathlon", "mtb", "ski", "fussball", "hyrox", "mx"]) {
    assert.deepEqual({ min: kraftSollFuer(sport, "maximalkraft").min, ziel: kraftSollFuer(sport, "maximalkraft").ziel }, { min: 1, ziel: 2 }, sport);
  }
  assert.equal(kraftSollFuer(null, "maximalkraft"), null);
  const erhalt = kraftSollFuer("laufsport", "erhalt");
  assert.equal(erhalt.ziel, 1, "in der Wettkampfphase reicht die Erhaltungsdosis");
  assert.match(erhalt.grund, /R-66/);
});

test("Fitness: mindestens zwei Krafteinheiten je Woche, in jeder Phase (R-157, Fynn 26.12.2026)", () => {
  for (const phase of ["anatomisch", "maximalkraft", "umwandlung", "erhalt", null]) {
    const k = kraftSollFuer("fitness", phase);
    assert.deepEqual({ min: k.min, ziel: k.ziel }, { min: 2, ziel: 2 }, String(phase));
  }
  // Die Zahl steht im Sportprofil und kommt aus den Startwerten. Nur Fitness hat eine eigene.
  const eigene = Object.values(SPORT_PROFILE).filter((p) => p.bausteine.kraftJeWoche);
  assert.deepEqual(eigene.map((p) => p.id), ["fitness"]);
  assert.equal(eigene[0].bausteine.kraftJeWoche.wert, STARTWERTE.sportProfil.fitnessKraftJeWoche);
  // Im Wochenvertrag: jede Woche verlangt zwei. Was er vereinbart, geht vor, auch nach unten.
  const woche = (wochenregeln) =>
    baue({ profile: { sport: "fitness", ...(wochenregeln ? { trainingSkeleton: { eintraege: [], wochenregeln, gesetztAm: "2026-11-01T00:00:00Z", quelle: "chat" } } : {}) } }).kontext.wochen.soll("2026-11-16", "2026-11-22");
  assert.equal(woche(null).kraft.min, 2);
  assert.equal(woche([{ typ: "kraft", min: 1, bis: "2026-11-30" }]).kraft.min, 1);
  assert.equal(woche([{ typ: "kraft", min: 1, bis: "2026-11-15" }]).kraft.min, 2, "eine abgelaufene Abmachung zaehlt nicht mehr");
});

test("Ausnahmen kommen aus Struktur: der Deload aus dem Zyklus — die Testwoche ist KEINE Ausnahme", () => {
  // memberSince 05.01.2026: Woche 12 (Index 11) ist die Deload-Woche (Amateur: 12er-Periode), Montag 23.03.2026.
  const a = ausnahmenAus({ memberSince: MEMBER, level: "amateur", races: [], heute: "2026-03-23" });
  const deload = a.find((x) => x.art === "deload");
  assert.equal(deload.von, "2026-03-23");
  assert.equal(deload.bis, "2026-03-29");
  assert.deepEqual([...deload.gilt], ["qualitaet"], "R-66: die Kraft bleibt auch im Deload");
  // Der Feldtest alle 5 Wochen (Amateur, Index 14 => Montag 13.04.2026) ersetzt EINE Einheit
  // und ist selbst ein Qualitaetsreiz. Als Ausnahme haette er das Qualitaetsfenster jede
  // fuenfte Woche abgeschaltet — die ungeprueften Testwochen aus dem Audit vom 10.11.2026 (F4).
  const t = ausnahmenAus({ memberSince: MEMBER, level: "amateur", races: [], heute: "2026-04-13" });
  assert.deepEqual(t.filter((x) => x.von <= "2026-04-19" && x.bis >= "2026-04-13"), [], "die Testwoche hat keine Ausnahme");
  assert.ok(!t.some((x) => x.art === "test"));
  // Eine normale Woche hat keine Ausnahme.
  assert.deepEqual(ausnahmenAus({ memberSince: MEMBER, level: "amateur", races: [], heute: "2026-02-09" }), []);
});

test("Ausnahmen: Taper, Wettkampfwoche und Lager", () => {
  const rennen = { name: "Greifenseelauf", date: "2026-11-29", priority: "A", kind: "wettkampf" };
  const a = ausnahmenAus({ memberSince: MEMBER, level: "amateur", races: [rennen], heute: "2026-11-16" });
  assert.ok(a.some((x) => x.art === "taper" && x.von === "2026-11-16" && /Greifenseelauf/.test(x.grund)), "A-Rennen in 13 Tagen: die Woche liegt im Taper-Fenster");
  const taper = a.find((x) => x.art === "taper");
  assert.deepEqual([...taper.gilt], ["qualitaet"], "Taper hebt nur das Qualitaetsfenster auf");
  const wettkampf = ausnahmenAus({ memberSince: MEMBER, level: "amateur", races: [rennen], heute: "2026-11-23" }).find((x) => x.art === "wettkampf");
  assert.equal(wettkampf.von, "2026-11-23");
  assert.deepEqual([...wettkampf.gilt], ["qualitaet"]);

  const lager = { name: "Mallorca", date: "2026-11-17", endDate: "2026-11-21", priority: "C", kind: "trainingslager" };
  const l = ausnahmenAus({ memberSince: MEMBER, level: "amateur", races: [lager], heute: "2026-11-16" });
  assert.deepEqual([...l.find((x) => x.art === "lager" && /Mallorca/.test(x.grund)).gilt].sort(), ["kraft", "qualitaet"]);
  // Die Woche DANACH ist die Abklingwoche: Qualitaet entfaellt, Kraft nicht.
  const danach = ausnahmenAus({ memberSince: MEMBER, level: "amateur", races: [lager], heute: "2026-11-23" }).find((x) => x.art === "lager");
  assert.match(danach.grund, /Abkling/);
  assert.deepEqual([...danach.gilt], ["qualitaet"]);
});

test("Ausnahmen: Krankheit gilt fuer die laufende Woche, der Wiedereinstieg nur fuers Qualitaetsfenster", () => {
  const k = ausnahmenAus({ memberSince: MEMBER, level: "amateur", races: [], heute: "2026-11-18", krank: true }).find((x) => x.art === "krank");
  assert.equal(k.von, "2026-11-18");
  assert.equal(k.bis, "2026-11-22");
  assert.deepEqual([...k.gilt].sort(), ["kraft", "qualitaet"]);
  const w = ausnahmenAus({ memberSince: MEMBER, level: "amateur", races: [], heute: "2026-11-18", wiedereinstiegBis: "2026-12-01" }).find((x) => x.art === "wiedereinstieg");
  assert.equal(w.bis, "2026-12-01");
  assert.deepEqual([...w.gilt], ["qualitaet"], "Kraft ist Teil des Wiedereinstiegs, kein Grund, sie zu streichen");
  // Ein Wiedereinstieg, der gestern endete, ist keine Ausnahme mehr.
  assert.equal(ausnahmenAus({ memberSince: MEMBER, level: "amateur", races: [], heute: "2026-11-18", wiedereinstiegBis: "2026-11-17" }).some((x) => x.art === "wiedereinstieg"), false);
});

test("das Soll wird je WOCHE gerechnet — Mindestkatalog, Blockwoche ohne Ausdauerkern, und R-83 fuer Masters (Audit F7)", () => {
  // Eine Woche, die im Zyklus ohne Ausdauerkern (Hyrox) kein Block ist, und eine, die einer ist.
  let lit = null;
  let block = null;
  for (let i = 0; i < 12 && (!lit || !block); i++) {
    const m = shiftIsoDate("2026-02-09", i * 7);
    if (istBlockwoche(MEMBER, m, "amateur", "hyrox")) block ??= m;
    else lit ??= m;
  }
  const soll = (k, mo) => k.soll(mo, shiftIsoDate(mo, 6)).qualitaet;
  // Laufen (8.5 h) plant kontinuierlich (lib/grundmodell.ts): jede Woche 2-3 Reize, auch in der
  // Kalenderwoche, die bei Hyrox eine Blockwoche ist. Masters hoechstens zwei harte Tage.
  const lauf = baue({ profile: { birthYear: 1990 } });
  const laufMasters = baue({ profile: { birthYear: 1974 } }); // 52 Jahre
  for (const mo of [lit, block]) {
    assert.deepEqual(soll(lauf, mo), { min: 2, max: 3 }, mo);
    assert.deepEqual(soll(laufMasters, mo), { min: 2, max: 2 }, `${mo}: Masters`);
  }
  // Hyrox behaelt den Zyklus: eine harte Einheit in der LIT-Woche, bis drei in der Blockwoche.
  const hyrox = baue({ profile: { sport: "hyrox", birthYear: 1990 } });
  const hyroxMasters = baue({ profile: { sport: "hyrox", birthYear: 1974 } });
  assert.deepEqual(soll(hyrox, lit), { min: 1, max: 1 });
  assert.deepEqual(soll(hyroxMasters, lit), { min: 1, max: 2 }, "Ceiling 1-2/Woche: zwei harte Tage in einer LIT-Woche sind erlaubt");
  assert.equal(soll(hyrox, block).max, 3);
  assert.equal(soll(hyroxMasters, block).max, 3);
  // Erichs Zusage vom 10.11. war damit nie ein Verstoss.
  assert.equal(laufMasters.soll(lit, shiftIsoDate(lit, 6)).kraft.min, 1);
});

test("vor dem Beitritt und ohne Beitrittsdatum wird nichts verlangt", () => {
  const frueh = baue({ profile: { memberSince: new Date("2026-11-20T00:00:00Z") } });
  assert.equal(frueh.soll("2026-11-09", "2026-11-15").kraft, null, "diese Woche lag vor der Anmeldung");
  assert.ok(frueh.soll("2026-11-16", "2026-11-22").kraft, "die Anmeldewoche zaehlt");
  const ohne = baue({ profile: { memberSince: null } });
  assert.equal(ohne.soll("2026-11-16", "2026-11-22").qualitaet, null);
});

test("vereinbarte Wochenzahlen im Skelett gewinnen gegen die Standardwerte", () => {
  const skelett = { eintraege: [{ tag: "Mo", rolle: "ruhe" }], wochenregeln: [{ typ: "qualitaet", min: 2, max: 2 }, { typ: "kraft", min: 2 }], gesetztAm: "2026-11-10T00:00:00Z", quelle: "chat" };
  const k = baue({ profile: { trainingSkeleton: skelett } });
  const s = k.soll("2026-11-16", "2026-11-22");
  assert.deepEqual(s.qualitaet, { min: 2, max: 2, vereinbart: true });
  assert.equal(s.kraft.min, 2);
  // Und der Wochentag mit Ruhe im Skelett nimmt keine Kraft auf.
  assert.ok(k.kontext.wochen.gesperrteWochentage.has("Mo"));
});

test("Tage mit einem gemeinsamen Termin sind fuer das Netz gesperrt, wie Wettkampftage", () => {
  const rennen = { name: "Lauf", date: "2026-11-21", priority: "C", kind: "wettkampf" };
  const k = baue({ races: [rennen], rest: { terminTage: ["2026-11-22"] } }).kontext.wochen;
  assert.ok(k.gesperrteTage.has("2026-11-21"), "der Wettkampftag");
  assert.ok(k.gesperrteTage.has("2026-11-22"), "der Tag der Verabredung");
  assert.ok(!baue().kontext.wochen.gesperrteTage.has("2026-11-22"));
});

test("erledigte Kraft kommt aus den Aktivitaeten — nur ab 10 Minuten und nur Kraft", () => {
  const k = baue({
    aktivitaeten: [
      { date: "2026-11-17", type: "strength_training", title: "Krafttraining", durationMin: 40 },
      { date: "2026-11-18", type: "strength_training", title: "Dehnen", durationMin: 5 },
      { date: "2026-11-19", type: "running", title: "Lauf", durationMin: 50 },
    ],
  });
  assert.deepEqual([...k.kontext.wochen.kraftErledigt], ["2026-11-17"]);
});

test("der Kontext traegt dieselben Felder wie die drei alten Nachbauten", () => {
  const k = baue({ rest: { vergangen: [{ date: "2026-11-16", title: "Lauf", detail: "x", sessionTyp: "z1z2", durationMin: 50, pinned: false, outcome: null }] } });
  assert.equal(k.kontext.sport, "laufsport");
  assert.ok(k.kontext.plyo);
  assert.deepEqual(k.kontext.varianten, { level: "amateur" });
  assert.ok(k.kontext.wettkampfDaten instanceof Set);
  assert.equal(k.kontext.vorwoche.length, 1, "die vergangenen Zeilen gehen als vorwoche durch");
  assert.equal(k.kontext.wochen.vergangenesGeliefert, true);
  // Der Chat liefert keine: dann kein vorwoche, und der Wochenvertrag weiss es.
  const chat = baue({});
  assert.equal(chat.kontext.vorwoche, undefined);
  assert.equal(chat.kontext.wochen.vergangenesGeliefert, false);
});

test("wechselGrund fuer die uebrigen Wochenvergleiche kommt aus der laufenden Woche, nie aus einem Label", () => {
  const rennen = { name: "Greifenseelauf", date: "2026-11-29", priority: "A", kind: "wettkampf" };
  const taper = baue({ races: [rennen] });
  assert.match(taper.kontext.wechselGrund, /Taper vor Greifenseelauf/);
  const normal = baue({ heute: "2026-02-09" });
  assert.equal(normal.kontext.wechselGrund, null);
  // Je Tag gefragt, ob ein fehlendes Paar begruendet ist (Taper, Deload, Test, Lager).
  assert.equal(taper.wenigerBegruendetAm("2026-11-20"), true);
  assert.equal(normal.wenigerBegruendetAm("2026-02-11"), false);
  // Krankheit macht eine Woche zur Ausnahme, aber "weniger" begruendet sie nicht automatisch.
  assert.equal(baue({ heute: "2026-02-09", rest: { krank: true } }).wenigerBegruendetAm("2026-02-11"), false);
});

test("der Tag VOR einem Wettkampf ist fuer das Netz gesperrt — Wettkaempfe stehen in races, nicht als Planzeile", () => {
  // Das Netz haette den Shakeout am Freitag vor dem Rennen durch Kraft ersetzt (Pruefer-Befund 11.11.2026).
  const rennen = { name: "Lauf", date: "2026-11-21", priority: "B", kind: "wettkampf" };
  const k = baue({ races: [rennen] }).kontext.wochen;
  assert.ok(k.gesperrteTage.has("2026-11-21"));
  assert.ok(k.gesperrteTage.has("2026-11-20"), "der Tag davor");
  assert.ok(!k.gesperrteTage.has("2026-11-19"));
  // Die Wettkampftage gehen auch einzeln mit: die Erholung DANACH schuetzt das Netz selbst
  // (der Tag danach und die anschliessenden Ruhetage — dafuer braucht es die Planzeilen).
  assert.deepEqual([...k.renntage], ["2026-11-21"]);
  assert.equal(baue().kontext.wochen.renntage.size, 0);
});

test("Krankheit: die Ausnahme reicht bis zum Sonntag der Woche, in der er fruehestens wieder trainiert", () => {
  const krank = (heute) => ausnahmenAus({ memberSince: MEMBER, level: "amateur", races: [], heute, krank: true }).find((x) => x.art === "krank");
  // Mittwoch 18.11.: fruehestens Freitag — dieselbe Woche.
  assert.equal(krank("2026-11-18").bis, "2026-11-22");
  // Samstag 21.11.: fruehestens Montag — also auch die Folgewoche. Vorher endete die Ausnahme am
  // Sonntag, und das Netz trug fuer den Montag eine Kraft ein.
  assert.equal(krank("2026-11-21").bis, "2026-11-29");
  assert.equal(krank("2026-11-21").von, "2026-11-21");
});

test("ein Tag mit vereinbarter Mindestdauer ueber der Erhaltungseinheit nimmt keine Kraft vom Netz", () => {
  const skelett = (minuten) => ({ eintraege: [], ausschluesse: [{ tag: "Sa", was: "kuerzer", minuten }], gesetztAm: "2026-11-10T00:00:00Z", quelle: "chat" });
  assert.ok(baue({ profile: { trainingSkeleton: skelett(60) } }).kontext.wochen.gesperrteWochentage.has("Sa"), "Samstag immer 60 Min: 30 Min Kraft an Stelle der Einheit braeche die Abmachung");
  assert.ok(!baue({ profile: { trainingSkeleton: skelett(30) } }).kontext.wochen.gesperrteWochentage.has("Sa"));
});

test("der Kontext gibt den gerechneten Wiedereinstieg mit zurueck — und kippt nicht, wenn ein Aufrufer Eingaben weglaesst", () => {
  const ohne = baueWochenKontext({ profile: PROFIL(), races: [], heute: "2026-11-16", aktivitaeten: [] });
  assert.equal(ohne.wiedereinstieg.lage, "keiner");
  assert.equal(ohne.wiedereinstieg.datenKurz, true, "ohne Einheiten ist nichts zu rechnen");
  assert.equal(ohne.ausnahmen.find((x) => x.art === "krank"), undefined);
});
