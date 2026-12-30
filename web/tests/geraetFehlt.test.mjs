// Ihm fehlt ein Geraet, oder er ist unterwegs (R-159, lib/engines/geraetFehlt.ts).
//
// Der Anlass (27.12.2026): «kein Rad da» stand als Notiz im Gedaechtnis, die Wochenzahl «Rad
// mindestens 1» verlangte trotzdem eines, und der Planer stellte einen Lauf auf Rad um. Aufhalten
// kann das nur eine feste Regel. Der Code erkennt den Satz, schickt den Coach in die Nachfass-Runde,
// und steht die Regel, verlangt der Wochenvertrag das Rad nicht mehr. Beispiele frei erfunden.
import { test, after } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { randomUUID } from "node:crypto";

const ENV = readFileSync(new URL("../.env.local", import.meta.url), "utf8");
for (const zeile of ENV.split(String.fromCharCode(10))) {
  if (zeile.startsWith("DATABASE_URL=")) process.env.DATABASE_URL = zeile.slice("DATABASE_URL=".length).trim().replace(/^"|"$/g, "");
}
const LOKAL = /@(localhost|127\.0\.0\.1)/.test(process.env.DATABASE_URL ?? "");

const { geraetFehlt, geraetLuecke, geraetNachfassHinweis, sperrHinweis } = await import("../lib/engines/geraetFehlt.ts");
const { regelArt, schonAlsRegel } = await import("../lib/engines/regelErkennung.ts");
const N = await import("../lib/engines/nachfassen.ts");
const S = await import("../lib/engines/speicherBehauptung.ts");
const { mergeRegeln, normalisiereRegeln } = await import("../lib/festeRegeln.ts");
const { immerGesperrt } = await import("../lib/festeRegelnPruefung.ts");
const { baueWochenKontext } = await import("../lib/planPruefKontext.ts");
const { normalisiereSkelett } = await import("../lib/skeleton.ts");
const { pruefePlan, wochenBilanzenFuer } = await import("../lib/planSanity.ts");
const { wochenvertragAuftrag } = await import("../lib/wochenvertrag.ts");
const { shiftIsoDate, todayIsoZurich, weekdayShortZurich } = await import("../lib/time.ts");

// ── DEN SATZ ERKENNEN ───────────────────────────────────────────────────────

const kurzform = (s) => {
  const g = geraetFehlt(s);
  return g ? `${g.art} ${g.einheiten.join("+")}${g.mit ? ` (${g.mit})` : ""}${g.kurz ? " kurz" : ""}` : null;
};

test("Er sagt, dass ihm ein Geraet fehlt", () => {
  for (const [satz, soll] of [
    ["Zu morgen: ich hab gerade kein Rad und keine Rolle da, geht auch ein Ruhetag?", "fehlt rad"],
    ["Hat zurzeit kein Rad verfügbar, der Rollentag vom 3. wurde zum Ruhetag.", "fehlt rad"],
    ["Hier habe ich kein Velo", "fehlt rad"],
    ["Im Hotel hat es keine Rolle", "fehlt rad"],
    ["Das Rad ist in der Reparatur", "fehlt rad"],
    ["Meine Rolle ist kaputt", "fehlt rad"],
    ["Mein Velo wurde gestohlen", "fehlt rad"],
    ["Hab mein Rennrad verkauft", "fehlt rad"],
    ["Ich habe leider kein Fahrrad mehr", "fehlt rad"],
    ["Die Rolle steht noch zu Hause", "fehlt rad"],
    ["Weil ich kein Rad habe, geht das nicht", "fehlt rad"],
    ["Bin ohne Rad in den Ferien", "fehlt rad"],
    ["Bin in Lissabon in den Ferien. Diese Woche nur Lauf und Kraft, kein Rad", "fehlt rad"],
    ["Fliege morgen nach Mallorca ohne Rad", "fehlt rad"],
    ["Mein Bike ist schon wieder kaputt", "fehlt rad+mx"],
    ["Mein Töff ist beim Mechaniker", "fehlt mx"],
    ["Laufband defekt, also draussen", "fehlt lauf (laufband)"],
    ["Habe meine Laufschuhe zu Hause gelassen", "fehlt lauf"],
    ["Wir haben hier keinen Pool", "fehlt schwimmen"],
    ["Habe heute kein Rad dabei", "fehlt rad kurz"],
    ["Das Peloton ist bis Freitag nicht verfügbar", "fehlt rad"],
    // Er nennt nur den Ort, ohne «hier» und ohne «habe».
    ["War ein guter Lauf. Leider kein Velo im Fitnessraum!", "fehlt rad"],
    ["Im Studio leider kein Rad", "fehlt rad"],
    ["Im Hotelgym steht aktuell kein Rad", "fehlt rad"],
    ["Kein Rad und keine Rolle im Hotelgym", "fehlt rad"],
    ["Kein Laufband in der Ferienwohnung", "fehlt lauf (laufband)"],
    ["Auf Kreta kein Rad", "fehlt rad"],
    ["Kein Velo in unserem Apartment, ich laufe also", "fehlt rad"],
    // Dort steht auch morgen keines, ausser er sagt «heute» vom Rad selbst.
    ["Leider kein Velo im Fitnessraum, bin heute gelaufen", "fehlt rad"],
    ["Im Hotel gibt es keine Rolle, morgen laufe ich also", "fehlt rad"],
    ["Kein Velo im Fitnessraum heute", "fehlt rad kurz"],
    ["Bin heute gelaufen, hab kein Velo dabei", "fehlt rad kurz"],
  ]) {
    assert.equal(kurzform(satz), soll, satz);
  }
});

test("Er ist unterwegs und sagt vom Rad nichts", () => {
  for (const satz of ["Ich bin jetzt in Portugal und erhole mich, trainieren geht gut.", "Ab Samstag fliege ich nach Teneriffa", "Bin bis Sonntag in den Ferien", "Ich bin diese Woche auf Geschäftsreise"]) {
    assert.equal(kurzform(satz), "unterwegs rad", satz);
  }
  assert.equal(geraetFehlt("Ich bin jetzt in Portugal. Schön hier!").satz, "Ich bin jetzt in Portugal.");
});

test("Was so aehnlich klingt, ist kein fehlendes Geraet", () => {
  for (const satz of [
    "Morgen kein Lauf", "Heute kein Rad", "Kein Rad heute, ich habe Halsweh", "Ich habe heute kein Rad gemacht", "Im Plan hat es diese Woche kein Rad", "Diese Woche nur Lauf + Kraft, kein Rad",
    "Das spielt hier keine Rolle", "Das hat keine Rolle gespielt", "Ich habe keine Lust auf Rad", "Hab kein Bike-Fitting gemacht", "Kein Problem, ich habe das Velo genommen",
    "Hatte letzte Woche kein Rad", "Mein Rad ist wieder da, war in der Werkstatt", "Das Rad ist nicht mehr kaputt", "Was mache ich, wenn ich kein Rad habe?", "Kann ich statt Rad auch laufen, ich habe keine Zeit?",
    "Ich habe kein Rennrad, nur einen Ergometer", "Ich habe kein Mountainbike, aber ein Rennrad", "Bin in Spanien und habe das Rad dabei", "Ich war in Italien und habe das Rad genossen",
    "Ich bin in Zone 2 geblieben", "bin unterwegs, melde mich später", "Bist du in Italien?", "Meine Schuhe kommen aus Italien", "Ich habe bis zum 22.3. Ferien",
    // Am Arbeitsplatz keines zu haben ist ein Zeitfenster: den Rest des Tages hat er eines.
    "Bei der Arbeit habe ich kein Rad", "Hab im Büro kein Velo",
    // Der Ort gehoert zu etwas anderem, oder es geht um das Training.
    "Diese Woche Kraft im Gym und kein Rad", "Diese Woche kein Rad und Kraft im Gym", "Bin im Gym, kein Rad", "Kein Rad, sondern Fitness", "Diese Woche nur Fitness kein Rad", "Kein Rad im Studio gemacht", "Diese Woche kein Rad in Zone 3",
  ]) {
    assert.equal(kurzform(satz), null, satz);
  }
});

// ── STEHT ES IM PLAN, UND HAELT ES NICHTS AUF? ──────────────────────────────

const MO = "2027-02-01"; // ein Montag
const d = (n) => shiftIsoDate(MO, n);
const z = (n, title, sessionTyp = "z1z2", o = {}) => ({ date: d(n), title, detail: "", sessionTyp, durationMin: 45, slot: "ganztags", startTime: null, ...o });
const sperre = (o = {}) => normalisiereRegeln([{ art: "fenster", einheit: "rad", wann: [], ...o }]);
const stand = (plan, regeln = []) => ({ heute: MO, regeln, plan });
const KEIN_RAD = geraetFehlt("Ich hab gerade kein Rad da");
const REISE = geraetFehlt("Ich bin jetzt in Portugal");

test("Nachgefasst wird nur, wenn der Plan es in den naechsten 14 Tagen verlangt und keine Regel es sperrt", () => {
  const plan = [z(0, "Lockerer Lauf"), z(2, "Rad locker"), z(4, "Rolle Sweet Spot", "schwelle")];
  assert.deepEqual(geraetLuecke(KEIN_RAD, stand(plan)).tage, ['Mi 03.02. "Rad locker"', 'Fr 05.02. "Rolle Sweet Spot"']);
  assert.deepEqual(geraetLuecke(REISE, stand(plan)).tage.length, 2);
  assert.equal(geraetLuecke(KEIN_RAD, stand([z(0, "Lockerer Lauf"), z(1, "Krafttraining", "kraft")])), null);
  assert.equal(geraetLuecke(KEIN_RAD, stand([z(14, "Rad locker")])), null, "erst in zwei Wochen");
  assert.ok(geraetLuecke(KEIN_RAD, stand([z(13, "Rad locker")])));
  // Der fremde Termin bleibt auch mit der Regel stehen, das Rennen ebenso, und was vorbei ist, erst recht.
  assert.equal(geraetLuecke(KEIN_RAD, stand([z(3, "Social Ride", "fix"), z(5, "Radrennen", "wettkampf"), z(0, "Rad locker", "z1z2", { outcome: "gemacht" }), z(-1, "Rad locker")])), null);
  assert.equal(geraetLuecke(geraetFehlt("Habe heute kein Rad dabei"), stand(plan)), null, "nur heute: das ist eine Planaenderung, keine Regel");
  // Fuenf Tage: vier stehen da, der Rest als Zahl.
  const viele = geraetLuecke(KEIN_RAD, stand([1, 2, 3, 4, 5].map((n) => z(n, "Rad locker"))));
  assert.deepEqual([viele.tage.length, viele.mehr], [4, 1]);

  assert.equal(geraetLuecke(KEIN_RAD, stand(plan, sperre({ bis: d(9) }))), null, "die Regel steht schon");
  assert.equal(geraetLuecke(KEIN_RAD, stand(plan, sperre())), null, "auch ohne Ende");
  assert.ok(geraetLuecke(KEIN_RAD, stand(plan, sperre({ ab: d(-20), bis: d(-1) }))), "die Regel ist abgelaufen");
  assert.ok(geraetLuecke(KEIN_RAD, stand(plan, normalisiereRegeln([{ art: "fenster", einheit: "rad", wann: [{ abUhr: "17:00" }] }]))), "nur abends ist nicht gar nicht");
  assert.ok(geraetLuecke(KEIN_RAD, stand(plan, normalisiereRegeln([{ art: "fenster", einheit: "schwimmen", wann: [], bis: d(9) }]))));
});

test("«Bike» ist, was im Plan steht, und das Laufband sperrt nicht jeden Lauf", () => {
  const bike = geraetFehlt("Mein Bike ist kaputt");
  assert.equal(geraetLuecke(bike, stand([z(2, "Rad locker"), z(3, "Motocross Fahrtraining", "hit")])).einheit, "rad");
  const mx = geraetLuecke(bike, stand([z(3, "Motocross Fahrtraining", "hit")]));
  assert.equal(mx.einheit, "mx");
  assert.match(geraetNachfassHinweis(mx), /einheit:'mx', wann:\[\]/);
  const band = geraetFehlt("Laufband defekt");
  assert.equal(geraetLuecke(band, stand([z(2, "Lockerer Lauf")])), null);
  const luecke = geraetLuecke(band, stand([z(2, "Lauf auf dem Laufband")]));
  assert.match(geraetNachfassHinweis(luecke), /einheit:'lauf', wann:\[\], mit:\['laufband'\]/);
});

test("Der Nachsatz nennt die Regel zum Setzen, mit Ende, und verlangt die Frage in derselben Antwort", () => {
  const plan = [z(2, "Rad locker")];
  const fehlt = geraetNachfassHinweis(geraetLuecke(KEIN_RAD, stand(plan)));
  assert.match(fehlt, /«Ich hab gerade kein Rad da»/);
  assert.match(fehlt, /Mi 03\.02\. "Rad locker"/);
  // Nennt er kein Ende, gilt sie zwei Wochen: gesperrt bis zum 14. Tag, heute mitgezaehlt.
  assert.match(fehlt, /festeRegeln \[\{art:'fenster', einheit:'rad', wann:\[\], ab:'2027-02-01', bis:'2027-02-14'/);
  assert.match(fehlt, /in derselben Antwort, wann er es wieder hat/);
  const weg = geraetNachfassHinweis(geraetLuecke(REISE, stand(plan)));
  assert.match(weg, /bis:'2027-02-07'/, "auf Reisen eine Woche");
  assert.match(weg, /Eine Frage allein genuegt nicht/);
  assert.match(weg, /ob er dort eines hat und wie lange er bleibt/);
  assert.match(weg, /Weisst du schon, dass er dort eines hat, .* stimmt die Antwort so/);
});

// ── DIE NACHFASS-RUNDE ──────────────────────────────────────────────────────

const jetzt = new Date(`${MO}T09:00:00Z`);
const zug = (athletenText, werkzeuge = []) => ({ athletenText, werkzeuge, beginn: new Date(jetzt.getTime() - 20_000), jetzt });
const quelle = (planUndRegeln) => ({
  gedaechtnisSeit: async () => 1,
  offeneNachrichten: async () => [],
  profil: async () => ({ zone: "Europe/Zurich", morgengruss: null }),
  einheiten: async () => [],
  planUndRegeln,
});

test("Im Chat: sein Satz zaehlt, nicht die Antwort, und nur er kostet eine Abfrage", async () => {
  const plan = [z(2, "Rad locker")];
  const antwort = "Alles klar, dann erhol dich gut.";
  const w = await N.pruefeSpeicherBehauptung(antwort, zug("Ich hab gerade kein Rad da"), quelle(async () => stand(plan)));
  assert.deepEqual(w.geraet.tage, ['Mi 03.02. "Rad locker"']);
  assert.equal(S.speicherGrund(w), "geraet");
  const notiz = N.nachfassNotiz({ planOffen: false, essGrund: null, speicher: w });
  assert.match(notiz, /update_athlete_settings mit festeRegeln/);
  assert.equal(notiz.split(N.UNVERAENDERT).length - 1, 1, "der Ausweg steht genau einmal");
  // Die Werkzeuge liefen vorher: steht die Regel, ist nichts nachzufassen.
  assert.equal(await N.pruefeSpeicherBehauptung(antwort, zug("Ich hab gerade kein Rad da"), quelle(async () => stand(plan, sperre({ bis: d(9) })))), null);
  let gelesen = 0;
  const gezaehlt = quelle(async () => (gelesen++, stand(plan)));
  assert.equal(await N.pruefeSpeicherBehauptung(antwort, zug("Heute kein Rad, ich bin müde"), gezaehlt), null);
  assert.equal(await N.pruefeSpeicherBehauptung(antwort, zug("Habe heute kein Rad dabei"), gezaehlt), null);
  assert.equal(await N.pruefeSpeicherBehauptung("Du hast ja gerade kein Rad da.", zug("Ok"), gezaehlt), null, "der Satz des Coachs ist keiner von ihm");
  assert.equal(gelesen, 0, "ohne fehlendes Geraet wird nichts gelesen");
  // Nicht lesbar: dann wird nichts behauptet.
  assert.equal(await N.pruefeSpeicherBehauptung(antwort, zug("Ich hab gerade kein Rad da"), quelle(async () => Promise.reject(new Error("weg")))), null);
});

test("Steht es nur im Gedaechtnis, bekommt der Eintrag den Vermerk, bis die Regel da ist", () => {
  const notiz = "Hat zurzeit kein Rad verfügbar, der Rollentag wurde zum Ruhetag.";
  assert.equal(regelArt(notiz), "festeRegeln");
  assert.equal(regelArt("Habe heute kein Rad dabei"), null, "fuer einen Tag braucht es keine Regel");
  assert.equal(regelArt("Ist im Februar in Portugal"), null);
  assert.equal(schonAlsRegel(notiz, []), false);
  assert.equal(schonAlsRegel(notiz, sperre({ bis: d(9) })), true);
  assert.equal(schonAlsRegel(notiz, normalisiereRegeln([{ art: "fenster", einheit: "schwimmen", wann: [] }])), false);
  assert.equal(schonAlsRegel("Keine Unterarm-Übungen mehr", sperre({ bis: d(9) })), false, "sie erledigt nur den Satz zum Rad");
});

// ── STEHT DIE REGEL, VERLANGT ES NIEMAND MEHR ───────────────────────────────

const LEER = { tage: 0, einheiten: 0, minutenProWoche: 0, laengsteEinheitMin: 0, gruppen: [], hardware: { radPowermeter: false, laufLeistung: false } };
const profil = (festeRegeln, wochenregeln, o = {}) => ({
  sport: "laufsport", secondarySports: ["radsport"], level: "amateur", memberSince: new Date("2026-01-05T00:00:00Z"), birthYear: 1990, weeklyGoalHours: 5, beschwerden: null, performanceSettings: null,
  trainingSkeleton: normalisiereSkelett({ eintraege: [], ausschluesse: [], festeRegeln, wochenregeln, gesetztAm: "2027-01-10T00:00:00Z", quelle: "chat" }),
  ...o,
});
const kontext = (festeRegeln, wochenregeln = [{ typ: "sport", sport: "radsport", min: 1, grund: "Erhaltung" }], heute = MO, o = {}) =>
  baueWochenKontext({ profile: profil(festeRegeln, wochenregeln, o), races: [], heute, aktivitaeten: [], krank: false, terminTage: [], rennserien: [] }).kontext;
const sollDerWoche = (k, n) => k.wochen.soll(d(n), d(n + 6));
const radBefunde = (k) => pruefePlan(Array.from({ length: 14 }, (_, n) => z(n, "Lockerer Lauf")), LEER, k).filter((b) => b.wochenregel === "sport").map((b) => b.woche);

test("Eine gesperrte Sportart verlangt der Wochenvertrag nicht, danach wieder", () => {
  const ohne = kontext([]);
  assert.deepEqual(radBefunde(ohne), [d(0), d(7)], "sonst fehlt das Rad in beiden Wochen");
  const mit = kontext(sperre({ bis: d(6), wortlaut: "hab gerade kein Rad" }));
  assert.deepEqual(radBefunde(mit), [d(7)]);
  assert.match(sollDerWoche(mit, 0).sportarten[0].ruht, /^Keine Radfahrt \(bis 2027-02-07\)/);
  assert.equal(sollDerWoche(mit, 7).sportarten[0].ruht, undefined);
  const auftrag = wochenvertragAuftrag({ soll: mit.wochen.soll, heute: MO, tage: 14 });
  assert.match(auftrag, /Rad nicht verlangt \(Keine Radfahrt/);
  assert.match(auftrag, /Rad mindestens 1 \(vereinbart: Erhaltung/, "die zweite Woche verlangt es wieder");
  // Hat er es am Wochenende wieder, bleibt Platz fuer die eine Einheit.
  assert.deepEqual(radBefunde(kontext(sperre({ bis: d(4) }))), [d(0), d(7)]);
  // Mitten in der Woche zaehlt, was noch kommt: ab Donnerstag ist jeder Tag gesperrt.
  assert.match(kontext(sperre({ ab: d(3), bis: d(6) }), undefined, d(3)).wochen.soll(d(0), d(6)).sportarten[0].ruht, /Keine Radfahrt/);
  assert.equal(kontext(sperre({ ab: d(3), bis: d(6) }), undefined, d(2)).wochen.soll(d(0), d(6)).sportarten[0].ruht, undefined);
  // «Kein Rad ausser der Rolle» laesst die Rolle offen.
  assert.equal(sollDerWoche(kontext(sperre({ ausser: ["rolle"], bis: d(6) })), 0).sportarten[0].ruht, undefined);
  assert.equal(sollDerWoche(kontext(normalisiereRegeln([{ art: "fenster", einheit: "schwimmen", wann: [], bis: d(6) }])), 0).sportarten[0].ruht, undefined);
});

test("Bleibt nach der Sperre nur sein Ruhetag oder der Tag des langen Laufs, verlangt der Vertrag sie auch nicht", () => {
  const mit = (eintraege, festeRegeln, wochenregeln) =>
    kontext(festeRegeln, wochenregeln, MO, {
      trainingSkeleton: normalisiereSkelett({
        eintraege, ausschluesse: [], festeRegeln, wochenregeln: wochenregeln ?? [{ typ: "sport", sport: "radsport", min: 1, grund: "Erhaltung" }], gesetztAm: "2027-01-10T00:00:00Z", quelle: "chat",
      }),
    });
  const RUHE = { tag: "So", rolle: "ruhe" };
  const LANG = { tag: "Sa", rolle: "grundlage", sport: "laufsport", anker: true, hinweis: "Longrun" };
  const ruht = (eintraege, regel) => sollDerWoche(mit(eintraege, regel), 0).sportarten[0].ruht;
  // Bis Samstag gesperrt, der Sonntag ist frei: dort hat die eine Einheit Platz, ausser er ruht dann.
  assert.equal(ruht([], sperre({ bis: d(5) })), undefined);
  assert.match(ruht([RUHE], sperre({ bis: d(5) })), /^Keine Radfahrt \(bis 2027-02-06\)/);
  assert.deepEqual(radBefunde(mit([RUHE], sperre({ bis: d(5) }))), [d(7)], "die Woche danach verlangt es wieder");
  // Bis Freitag: am Samstag steht der lange Lauf, und der weicht nie. Der Anker auf dem Rad ist ja selbst das Rad.
  assert.match(ruht([LANG, RUHE], sperre({ bis: d(4) })), /^Keine Radfahrt/);
  assert.equal(ruht([{ ...LANG, anker: undefined }, RUHE], sperre({ bis: d(4) })), undefined, "eine gewoehnliche Einheit kann weichen");
  assert.equal(ruht([{ ...LANG, sport: "radsport", hinweis: "Ausfahrt" }, RUHE], sperre({ bis: d(4) })), undefined);
  assert.match(ruht([{ tag: "So", rolle: "fix", hinweis: "Match" }], sperre({ bis: d(5) })), /^Keine Radfahrt/);
  // «Rad nur am Wochenende» ist keine Sperre: so hat er es abgemacht, auch neben langem Lauf und Ruhetag.
  assert.equal(ruht([LANG, RUHE], normalisiereRegeln([{ art: "fenster", einheit: "rad", wann: [{ tage: ["Sa", "So"] }] }])), undefined);
  // Fuer Kraft gilt der Ruhetag auch, der Tag des langen Laufs nicht.
  const kraft = (eintraege, bis) => sollDerWoche(mit(eintraege, normalisiereRegeln([{ art: "fenster", einheit: "kraft", wann: [], bis }]), [{ typ: "kraft", min: 2 }]), 0).ausnahmen.filter((x) => x.art === "regel").flatMap((x) => x.gilt);
  assert.deepEqual([kraft([RUHE], d(5)), kraft([], d(5)), kraft([LANG, RUHE], d(4))], [["kraft"], [], []]);
});

test("Die Regel haelt auch, wo der Titel kein Rad nennt: im Vorschlag, im Plan und am Vortag", async () => {
  const { regelVerstoesseImVorschlag } = await import("../lib/plan.ts");
  const ausfahrt = { title: "Lockere Ausfahrt mit Antritten", detail: "60 Min locker.", durationMin: 60, sessionTyp: "z1z2", watchEligible: true, watchSport: "cycling", slot: "ganztags" };
  const lauf = { ...ausfahrt, title: "Grundlage locker", watchSport: "running" };
  const zeilen = (zweite) => [0, 1, 2, 3, 4, 5, 6].map((n) => ({ date: d(n), ...(n === 1 ? ausfahrt : n === 2 ? zweite : { ...lauf, title: "Lockerer Lauf" }) }));
  const festeRegeln = sperre({ bis: d(6) });
  const ctx = kontext(festeRegeln);
  const imVorschlag = (zs, c) => regelVerstoesseImVorschlag(zs, [], c.skelett, "amateur", { von: MO, tage: 7 }, c).filter((t) => /feste Regel des Athleten/.test(t));
  const funde = imVorschlag(zeilen(lauf), ctx);
  assert.equal(funde.length, 1, funde.join("\n"));
  assert.match(funde[0], /"Lockere Ausfahrt mit Antritten"\) liegt ausserhalb seiner Moeglichkeiten/);
  // Dieselbe Pruefung auf /plan: sie liest den gespeicherten Plan.
  assert.equal(pruefePlan(zeilen(lauf), LEER, ctx).filter((b) => /ausserhalb seiner Moeglichkeiten/.test(b.text)).length, 1);
  // «VO2max auf dem Peloton» ist auch ohne die Sportart der Uhr ein Rad.
  assert.equal(imVorschlag(zeilen({ ...lauf, title: "VO2max auf dem Peloton", watchSport: null }), ctx).length, 2);
  assert.deepEqual(imVorschlag(zeilen(lauf), kontext([])), []);
  // Was gestern war, zaehlt mit: «nie zwei Lauftage hintereinander», und der Titel von gestern nennt keinen Lauf.
  const folge = normalisiereRegeln([{ art: "folge", einheit: "lauf", hoechstens: 1, danach: "locker" }]);
  assert.equal(folge.length, 1);
  const gestern = { ...kontext(folge), vorwoche: [{ date: d(-1), title: "Grundlage locker", detail: "", sessionTyp: "z1z2", durationMin: 45, watchSport: "running" }] };
  const nurHeute = [{ date: d(0), ...lauf }, ...[1, 2, 3, 4, 5, 6].map((n) => ({ date: d(n), title: "Ruhetag", detail: "", durationMin: 0, sessionTyp: "ruhe", watchEligible: false, slot: "ganztags" }))];
  assert.equal(imVorschlag(nurHeute, gestern).length, 1);
  assert.equal(imVorschlag(nurHeute, { ...gestern, vorwoche: [] }).length, 0);
  const vergangen = [{ date: d(-1), title: "Grundlage locker", sessionTyp: "z1z2", watchPlan: { sport: "running" } }];
  assert.equal(baueWochenKontext({ profile: profil([], []), races: [], heute: MO, vergangen, aktivitaeten: [], krank: false, terminTage: [], rennserien: [] }).kontext.vorwoche[0].watchSport, "running");
  // Und die Bilanz der Woche: gestern und heute gelaufen, der dritte Lauftag geht erst uebermorgen.
  const zwei = normalisiereRegeln([{ art: "folge", einheit: "lauf", hoechstens: 2, danach: "locker" }]);
  const platz = (watchSport) => {
    const k = kontext(zwei, [{ typ: "sport", sport: "laufsport", min: 4, weich: true }], d(2), { sport: "radsport", secondarySports: ["laufsport"] });
    const plan = [2, 3, 4, 5, 6].map((n) => (n === 2 ? z(n, "Lockerer Lauf") : z(n, "Ruhetag", "ruhe", { durationMin: 0 })));
    return wochenBilanzenFuer(plan, { ...k, vorwoche: [{ ...gestern.vorwoche[0], date: d(1), watchSport }] })[0].sportarten[0].platz;
  };
  assert.deepEqual([platz(null), platz("running")], [d(3), d(4)]);
});

test("Dasselbe fuer Kraft, harte Einheiten und den langen Lauf", () => {
  const regeln = [{ typ: "kraft", min: 2 }, { typ: "qualitaet", min: 2, max: 2 }];
  const gilt = (r) => sollDerWoche(kontext(normalisiereRegeln([r]), regeln), 0).ausnahmen.filter((x) => x.art === "regel").flatMap((x) => x.gilt);
  assert.deepEqual(gilt({ art: "fenster", einheit: "kraft", wann: [], bis: d(6) }), ["kraft"]);
  assert.deepEqual(gilt({ art: "fenster", einheit: "hart", wann: [], bis: d(6) }), ["qualitaet"]);
  assert.deepEqual(gilt({ art: "fenster", einheit: "kraft", wann: [{ tage: ["Mi"] }] }), []);
  const lauf = immerGesperrt({ title: "Langer Lauf", detail: "", sessionTyp: "z1z2", durationMin: 90 }, [d(0), d(1)], normalisiereRegeln([{ art: "fenster", einheit: "lauf", wann: [], bis: d(1) }]));
  assert.match(lauf, /Lauf/);
  assert.equal(immerGesperrt({ title: "Langer Lauf", detail: "", sessionTyp: "z1z2" }, [d(0), d(1)], []), null);
  assert.equal(immerGesperrt({ title: "Rad", detail: "", sessionTyp: "z1z2" }, [], sperre()), null, "ohne Tage kein Urteil");
  // Der lange Lauf, sobald seine Laeufe einen verlangen.
  const laeufe = [7, 14, 21, 28].map((n) => ({ date: d(-n), type: "running", title: "Lauf", source: "Garmin", durationMin: 60, distanceKm: 10 }));
  const mitLaeufen = (festeRegeln) => baueWochenKontext({ profile: profil(festeRegeln, []), races: [], heute: MO, aktivitaeten: laeufe, krank: false, terminTage: [], rennserien: [] }).kontext;
  const lang = (k) => pruefePlan([0, 1, 2, 3, 4, 5, 6].map((n) => z(n, "Rad locker")), LEER, k).filter((b) => b.wochenregel === "langerLauf").length;
  const auftrag = (k) => wochenvertragAuftrag({ soll: k.wochen.soll, heute: MO, tage: 7 });
  const gesperrt = mitLaeufen(normalisiereRegeln([{ art: "fenster", einheit: "lauf", wann: [], bis: d(6) }]));
  assert.deepEqual([lang(mitLaeufen([])), lang(gesperrt)], [1, 0]);
  assert.match(auftrag(mitLaeufen([])), /Langer Lauf: einer ab \d+ Min/);
  assert.match(auftrag(gesperrt), /Langer Lauf nicht verlangt \(Kein Lauf/);
});

test("Die Rueckmeldung zur Sperre: bis wann, und die Wochenzahl ruht von selbst", () => {
  const satz = (o, zahlen = []) => sperrHinweis(sperre(o)[0], zahlen, MO).join(" ");
  assert.match(satz({}), /gilt jetzt ohne Ende\. .*frag ihn in derselben Antwort, wann er es wieder hat/);
  // In der Probe wurde aus «ist in der Werkstatt» ein Ende am naechsten Tag.
  assert.match(satz({ bis: d(1) }), new RegExp(`endet schon am ${d(1)}, .*Hat er dieses Ende selbst genannt, stimmt es so\\. .*bis:'${d(13)}'`));
  assert.match(satz({ bis: d(5) }), /endet schon am/);
  assert.equal(satz({ bis: d(6) }), "", "eine Woche wie auf Reisen");
  assert.equal(satz({ ab: d(2), bis: d(4) }), "", "was erst noch beginnt, hat er datiert");
  const zahl = ["Rad: mindestens 1 Einheit pro Woche"];
  for (const o of [{}, { bis: d(1) }, { bis: d(9) }]) assert.match(satz(o, zahl), /«Rad: mindestens 1 Einheit pro Woche» ruht so lange von selbst: lass es stehen/);
  assert.equal(satz({ mit: ["rolle"], bis: d(9) }, zahl), "", "ohne die Rolle faehrt er draussen weiter");
});

test("Nennt er spaeter das Ende, ersetzt es die Sperre ohne Ende, und nur die", () => {
  const danach = (alt) => mergeRegeln(alt, sperre({ bis: d(9), wortlaut: "ab dem 11. hab ich es wieder" }), [], MO).map((r) => r.id);
  assert.deepEqual(danach(sperre({ wortlaut: "hab kein Rad" })), ["fenster-rad-bis-2027-02-10"]);
  const abends = normalisiereRegeln([{ art: "fenster", einheit: "rad", wann: [{ abUhr: "17:00" }] }]);
  assert.deepEqual(danach(abends), ["fenster-rad", "fenster-rad-bis-2027-02-10"], "sein Zeitfenster gilt nach der Reise weiter");
  assert.deepEqual(danach(sperre({ mit: ["rolle"] })), ["fenster-rad-rolle", "fenster-rad-bis-2027-02-10"], "«hat keine Rolle» bleibt, wenn das Rad zurueck ist");
});

// ── AN DER DATENBANK ────────────────────────────────────────────────────────

const konten = [];
let db, users, athleteProfiles, eq, repo, settings, speicherStandFuer;
if (LOKAL) {
  ({ db } = await import("../db/index.ts"));
  ({ users, athleteProfiles } = await import("../db/schema.ts"));
  ({ eq } = await import("drizzle-orm"));
  repo = await import("../lib/repo.ts");
  settings = await import("../lib/settingsTool.ts");
  ({ speicherStandFuer } = await import("../lib/speicherStand.ts"));
}
after(async () => {
  if (!LOKAL) return;
  for (const id of konten) await db.delete(users).where(eq(users.id, id));
});

const HEUTE = todayIsoZurich();
const tag = (n) => shiftIsoDate(HEUTE, n);
async function konto(o = {}) {
  const id = randomUUID();
  konten.push(id);
  await db.insert(users).values({ id, email: `geraet-${id}@test.invalid`, name: "Geraet", createdAt: new Date("2026-01-05T00:00:00Z") });
  await db.insert(athleteProfiles).values({ userId: id, sport: "laufsport", secondarySports: ["radsport"], level: "amateur", weeklyGoalHours: 5, birthYear: 1998, coachIntroCompleted: true, ...o });
  return id;
}

test("Der Mehrsport-Block verlangt die gesperrte Sportart nicht, der Planer liest sonst beides", { skip: !LOKAL }, async () => {
  const { buildAthleteContext } = await import("../lib/coach.ts");
  const plan = [0, 1, 2, 3, 4, 5, 6].map((n) => ({ date: tag(n), day: weekdayShortZurich(tag(n)), title: "Lockerer Lauf", detail: "45 Min locker.", sessionTyp: "z1z2", durationMin: 45, watchSport: "running" }));
  const block = async (festeRegeln, o = {}) => {
    const trainingSkeleton = festeRegeln.length > 0 ? normalisiereSkelett({ eintraege: [], ausschluesse: [], festeRegeln, gesetztAm: "2026-06-01T00:00:00Z", quelle: "chat" }) : null;
    const profile = await repo.getAthleteProfile(await konto({ trainingSkeleton, ...o }));
    const text = buildAthleteContext({ profile, memory: [], activities: [], healthDays: [], zyklusTage: [], races: [], plan, compact: false, mahlzeitenFenster: [] });
    return /## Mehrsport[\s\S]*?(?=\n## |$)/.exec(text)?.[0] ?? null;
  };
  const kein = (o) => normalisiereRegeln([{ art: "fenster", einheit: "rad", wann: [], ...o }]);
  assert.match(await block([]), /Disziplinen: running, cycling\.[\s\S]*Keine Einheit fuer cycling in dieser Woche/);
  assert.equal(await block(kein({ bis: tag(8) })), null, "bleibt nur das Laufen, gibt es nichts zu koordinieren");
  assert.match(await block(kein({ bis: tag(3) })), /Keine Einheit fuer cycling/, "am vierten Tag geht es wieder");
  const tri = await block(kein({ bis: tag(8) }), { sport: "triathlon", secondarySports: [] });
  assert.match(tri, /Disziplinen: /);
  assert.doesNotMatch(tri, /cycling/);
  assert.match(tri, /Keine Einheit fuer swimming/, "das Schwimmen verlangt er weiter");
  // Geht das Laufen gerade nicht, darf der harte Tag aufs Rad, auch wenn das Laufen seine Hauptsportart ist.
  plan[1] = { ...plan[1], title: "Rad VO2max 5×4 Min", sessionTyp: "hit", watchSport: "cycling" };
  const dreier = { secondarySports: ["radsport", "Schwimmen"] };
  assert.match(await block([], dreier), /nur in cycling, keine in der Hauptsportart/);
  const ohneLauf = await block(normalisiereRegeln([{ art: "fenster", einheit: "lauf", wann: [], bis: tag(8) }]), dreier);
  assert.match(ohneLauf, /Disziplinen: /);
  assert.doesNotMatch(ohneLauf, /keine in der Hauptsportart/);
});

test("Der ganze Weg: Satz, Nachfassen, Regel, danach ist Ruhe", { skip: !LOKAL }, async () => {
  const id = await konto();
  const lege = (n, title) =>
    repo.setPlannedWorkout(id, tag(n), { day: weekdayShortZurich(tag(n)), title, detail: `${title}, ruhig und gleichmässig.`, watchPlan: null, sessionTyp: "z1z2", durationMin: 45, slot: "ganztags", startTime: null, vereinbart: false }, "plan");
  await lege(2, "Rad locker");
  await lege(3, "Lockerer Lauf");

  const satz = "Ich hab gerade kein Rad da, erst nächste Woche wieder";
  const frage = () => N.pruefeSpeicherBehauptung("Alles klar.", { athletenText: satz, werkzeuge: [], beginn: new Date() }, speicherStandFuer(id));
  const w = await frage();
  assert.equal(w?.geraet?.einheit, "rad");
  assert.equal(w.geraet.heute, HEUTE);
  assert.equal(w.geraet.tage.length, 1);

  const antwort = await settings.executeSettingsTool(id, { festeRegeln: [{ art: "fenster", einheit: "rad", wann: [], ab: HEUTE, bis: tag(6), wortlaut: "hab gerade kein Rad da" }] });
  assert.doesNotMatch(antwort, /gilt jetzt ohne Ende|endet schon am/);
  assert.equal(await frage(), null, "die Regel steht, nachzufassen gibt es nichts");

  // Was noch fehlt, sagt das Werkzeug: das Ende, und dass seine Wochenzahl von selbst ruht.
  const ohneEnde = await settings.executeSettingsTool(id, { festeRegeln: [{ art: "fenster", einheit: "schwimmen", wann: [], wortlaut: "Hallenbad zu" }] });
  assert.match(ohneEnde, /gilt jetzt ohne Ende/);
  assert.doesNotMatch(ohneEnde, /ruht so lange/);
  await settings.executeSettingsTool(id, { wochenregeln: [{ typ: "sport", sport: "radsport", min: 1, grund: "Erhaltung" }, { typ: "sport", sport: "laufsport", min: 2 }] });
  const zuKurz = await settings.executeSettingsTool(id, { festeRegeln: [{ art: "fenster", einheit: "rad", wann: [], ab: HEUTE, bis: tag(1), wortlaut: "Mein Velo ist in der Werkstatt" }] });
  assert.match(zuKurz, new RegExp(`endet schon am ${tag(1)}.*bis:'${tag(13)}'.*mindestens 1 Einheit[^»]*» ruht so lange von selbst`));
  assert.doesNotMatch(zuKurz, /mindestens 2 Einheiten[^.]*ruht so lange/, "die Laeufe gelten weiter");
});
