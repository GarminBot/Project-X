// Eine Verabredung muss den PLAN veraendern — nicht nur als Overlay daneben
// liegen. Der Befund vom 23.09.2026, an der Produktion gelesen:
//
//   1. Angelegt wurde der 07.10., gewollt war ein Tag "nur mit Umplanung"
//      (30.09.). Im Browser nachgestellt: war das Datumsfeld einmal
//      angefasst, behielt es beim Klick auf "Verabreden" in der Liste den
//      alten Tag, waehrend der Hinweis darunter schon den neuen nannte.
//   2. /freunde zeigte nur Verabredungen an Tagen MIT Planzeile — der 07.10.
//      lag hinter dem Planende und war nirgends zu sehen.
//   3. Keine Aktion stiess eine Neuplanung an, und selbst wenn: der volle
//      Neuaufbau lud den Plan ohne Overlay und sah keine einzige Verabredung.
//      Erst die Normalisierung haengte danach eine zweite Einheit an den Tag.
//
// Diese Datei prueft die reinen Teile und die Verdrahtung; der Fluss gegen die
// Datenbank steht in partnerFluss.test.mjs.
import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import {
  betrifftPlanfenster,
  gemeinsameTermineAuftrag,
  loeseVerabredungen,
  renderGemeinsameTermine,
  terminAuftragZeile,
  traegtTerminSicher,
} from "../lib/partnerTermine.ts";
import { planRefreshNeed, PLAN_RETRY_STUNDEN } from "../lib/plan.ts";

const lies = (p) => readFileSync(new URL(p, import.meta.url), "utf8");
const ohneKommentare = (s) =>
  s
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .split("\n")
    .filter((l) => !/^\s*(\/\/|\*|\{\/\*)/.test(l))
    .join("\n");

const HEUTE = "2026-09-23"; // ein Mittwoch

test("betrifftPlanfenster: nur was in die naechsten Tage faellt, loest eine Neuplanung aus", async (t) => {
  await t.test("Einzeltermin im Fenster, am Rand und dahinter", () => {
    assert.equal(betrifftPlanfenster({ datum: "2026-09-30" }, HEUTE, 14), true);
    assert.equal(betrifftPlanfenster({ datum: "2026-10-06" }, HEUTE, 14), true, "Tag 13 gehoert noch dazu");
    assert.equal(betrifftPlanfenster({ datum: "2026-10-07" }, HEUTE, 14), false, "Tag 14 nicht — der 07.10. aus dem Befund");
  });
  await t.test("heute zaehlt, gestern nicht", () => {
    assert.equal(betrifftPlanfenster({ datum: HEUTE }, HEUTE, 14), true);
    assert.equal(betrifftPlanfenster({ datum: "2026-09-22" }, HEUTE, 14), false);
  });
  await t.test("eine Regel trifft das Fenster, sobald ein Wochentag darin liegt", () => {
    assert.equal(betrifftPlanfenster({ weekdays: [3] }, HEUTE, 14), true);
    assert.equal(betrifftPlanfenster({ weekdays: [4] }, HEUTE, 1), false, "nur heute (Mi) im Fenster, die Regel sagt Do");
    assert.equal(betrifftPlanfenster({ weekdays: [] }, HEUTE, 14), false);
    assert.equal(betrifftPlanfenster({}, HEUTE, 14), false);
  });
});

test("loeseVerabredungen: jeder Termin weiss, wann er zuletzt geaendert wurde", async (t) => {
  const alt = new Date("2026-09-20T10:00:00Z");
  const neu = new Date("2026-09-23T18:34:49Z");
  const namen = new Map([["p1", "Robin"]]);

  await t.test("Einzeltermin: updatedAt vor createdAt", () => {
    const [termin] = loeseVerabredungen(
      [{ id: "v1", partnerschaftId: "p1", datum: "2026-09-30", weekdays: null, regelId: null, startTime: "17:15", dauerMin: 60, typ: "locker", status: null, createdAt: alt, updatedAt: neu }],
      "2026-09-30",
      namen,
    );
    assert.equal(termin.geaendertAm?.getTime(), neu.getTime());
  });

  await t.test("Regel mit Ausnahme an diesem Tag: der juengere Stempel gewinnt", () => {
    const zeilen = [
      { id: "r1", partnerschaftId: "p1", datum: null, weekdays: [3], regelId: null, startTime: "17:15", dauerMin: 60, typ: "locker", status: null, createdAt: alt, updatedAt: alt },
      { id: "a1", partnerschaftId: "p1", datum: "2026-09-30", weekdays: null, regelId: "r1", startTime: null, dauerMin: null, typ: "locker", status: "kleiner", createdAt: neu, updatedAt: neu },
    ];
    const [amTag] = loeseVerabredungen(zeilen, "2026-09-30", namen);
    assert.equal(amTag.status, "kleiner");
    assert.equal(amTag.geaendertAm?.getTime(), neu.getTime(), "die Ausnahme ist die Aenderung — der Partner muss neu planen");
    const [andererTag] = loeseVerabredungen(zeilen, "2026-10-07", namen);
    assert.equal(andererTag.geaendertAm?.getTime(), alt.getTime(), "ohne Ausnahme gilt die Regel");
  });

  await t.test("'gehalten' aendert nichts — ihr Stempel loest keinen Neuaufbau aus", () => {
    const zeilen = [
      { id: "r1", partnerschaftId: "p1", datum: null, weekdays: [3], regelId: null, startTime: "17:15", dauerMin: 60, typ: "locker", status: null, createdAt: alt, updatedAt: alt },
      { id: "a1", partnerschaftId: "p1", datum: "2026-09-30", weekdays: null, regelId: "r1", startTime: null, dauerMin: null, typ: "locker", status: "gehalten", createdAt: neu, updatedAt: neu },
    ];
    const [amTag] = loeseVerabredungen(zeilen, "2026-09-30", namen);
    assert.equal(amTag.status, "gehalten");
    assert.equal(amTag.geaendertAm?.getTime(), alt.getTime());
  });
});

test("planRefreshNeed: eine Verabredung, die juenger ist als der Plan, loest die Planpflege aus", async (t) => {
  const plan = new Date("2026-09-23T06:00:00Z");
  const profil = (extra = {}) => ({
    coachIntroCompleted: true,
    planLastRegeneratedAt: plan,
    planLastAttemptAt: plan,
    trainingSkeleton: null,
    settingsChangedAt: null,
    ...extra,
  });
  const termin = (extra = {}) => ({ datum: "2026-09-30", geaendertAm: new Date("2026-09-23T18:34:49Z"), eingetragen: true, mit: "Fynn", ...extra });
  const bedarf = (p, termine) => planRefreshNeed(p, "2026-10-06", HEUTE, "ok", [], [], false, [{ date: "2026-09-22" }], 5, termine);

  await t.test("der Fall aus dem Befund: der Freund hat verabredet, der Plan ist aelter", () => {
    const r = bedarf(profil(), [termin()]);
    assert.equal(r.needed, true);
    assert.match(r.reason, /Gemeinsame Einheit mit Fynn am 2026-09-30/);
  });
  await t.test("schon eingeplant (Plan juenger als die Verabredung): nichts", () => {
    const r = bedarf(profil({ planLastRegeneratedAt: new Date("2026-09-23T19:00:00Z") }), [termin()]);
    assert.doesNotMatch(r.reason ?? "", /Gemeinsame Einheit/);
  });
  await t.test("hinter dem Planende: der rollende Tag plant sie ein, kein Neuaufbau", () => {
    const r = bedarf(profil(), [termin({ datum: "2026-10-07" })]);
    assert.doesNotMatch(r.reason ?? "", /Gemeinsame Einheit/);
  });
  await t.test("hereingerollt: angelegt, als der Tag noch hinter dem Fenster lag — der rollende Tag hat ihn, kein Neuaufbau", () => {
    // Review-Befund: angelegt am 23.09. fuer den 07.10. (Tag 14), am 24.09.
    // rollt der 07.10. herein — ohne diese Regel folgte ein bezahlter
    // Neuaufbau in beiden Konten.
    const r = planRefreshNeed(profil(), "2026-10-07", "2026-09-24", "ok", [], [], false, [{ date: "2026-09-22" }], 5, [
      termin({ datum: "2026-10-07" }),
    ]);
    assert.doesNotMatch(r.reason ?? "", /Gemeinsame Einheit/);
  });
  await t.test("ein Clublauf nur als Information zaehlt nicht", () => {
    const r = bedarf(profil(), [termin({ eingetragen: false })]);
    assert.doesNotMatch(r.reason ?? "", /Gemeinsame Einheit/);
  });
  await t.test("ohne Liste bleibt das bisherige Verhalten", () => {
    assert.doesNotMatch(bedarf(profil(), undefined).reason ?? "", /Gemeinsame Einheit/);
  });
  await t.test("seit der Aenderung schon versucht und gescheitert: erst nach der Wiederhol-Sperre wieder", () => {
    // Verabredung um 00:30, der letzte ERFOLG liegt einen Tag davor, danach
    // ein Versuch — der Anker blieb stehen, also ist er gescheitert.
    // planRefreshNeed rechnet ab heute 12:00 UTC.
    const gestern = new Date("2026-09-22T06:00:00Z");
    const kurz = new Date(`${HEUTE}T${String(12 - (PLAN_RETRY_STUNDEN - 1)).padStart(2, "0")}:00:00Z`);
    const lange = new Date(`${HEUTE}T${String(12 - (PLAN_RETRY_STUNDEN + 1)).padStart(2, "0")}:00:00Z`);
    const frueh = termin({ geaendertAm: new Date(`${HEUTE}T00:30:00Z`) });
    assert.doesNotMatch(
      bedarf(profil({ planLastRegeneratedAt: gestern, planLastAttemptAt: kurz }), [frueh]).reason ?? "",
      /Gemeinsame Einheit/,
      "innerhalb der Sperre kein zweiter bezahlter Versuch",
    );
    assert.match(bedarf(profil({ planLastRegeneratedAt: gestern, planLastAttemptAt: lange }), [frueh]).reason ?? "", /Gemeinsame Einheit/);
    // Noch nie versucht seit der Aenderung: sofort, egal wie kurz der letzte Versuch her ist.
    const vorher = new Date(`${HEUTE}T00:10:00Z`);
    assert.match(bedarf(profil({ planLastRegeneratedAt: gestern, planLastAttemptAt: vorher }), [frueh]).reason ?? "", /Gemeinsame Einheit/);
  });
});

test("Coach-Kontext: die Verabredung steht im Block, auch wenn ihr Tag noch keine Planzeile hat", () => {
  const t = {
    art: "partner", id: "v1", regelId: null, quelleId: "p1", datum: "2026-10-05", startTime: "17:15", dauerMin: 60, typ: "locker",
    status: "offen", statusVon: null, wiederkehrend: false, mit: "Robin", titel: "", treffpunkt: null, eigeneAbsage: false, eingetragen: true,
  };
  const text = renderGemeinsameTermine([t], { heute: HEUTE, tage: 14 });
  assert.match(text, /Mo 05\.10\. 17:15/);
  assert.match(text, /PLANEN: Eine eingetragene gemeinsame Einheit ist ein FESTER Termin/);
  // Betreiber 24.09.2026: "wenn ich einen Tag mit Robin etwas mache, kann man
  // trotzdem eine Doppeleinheit machen" — die gemeinsame Einheit verdraengt
  // nur, was sich mit ihr beisst.
  assert.match(text, /Ein DOPPELTAG ist erlaubt/);
  assert.doesNotMatch(text, /NICHT als zweite Einheit/);
});

test("Planungsauftrag: Soll-Typ und Dauer je Termin, kleiner heisst kuerzer, abgesagt faellt weg", async (t) => {
  const basis = {
    art: "partner", id: "v1", regelId: null, quelleId: "p1", startTime: "18:00", dauerMin: 60, status: "offen",
    statusVon: null, wiederkehrend: false, mit: "Zweiter", titel: "", treffpunkt: null, eigeneAbsage: false, eingetragen: true,
  };
  // Der Fall aus dem echten Neuaufbau: aus "locker, kleiner" wurde eine Kraft-Einheit.
  const locker = { ...basis, datum: "2026-10-02", typ: "locker", status: "kleiner" };
  const hart = { ...basis, id: "v2", datum: "2026-09-30", typ: "hart" };
  const kraft = { ...basis, id: "v3", datum: "2026-09-29", typ: "kraft" };
  const abgesagt = { ...basis, id: "v4", datum: "2026-10-01", typ: "locker", status: "abgesagt" };
  const spaet = { ...basis, id: "v5", datum: "2026-10-20", typ: "locker" };
  const block = gemeinsameTermineAuftrag([locker, hart, kraft, abgesagt, spaet], HEUTE, "2026-10-06");

  await t.test("jede Struktur bekommt ihren Session-Typ", () => {
    assert.match(block, /2026-10-02 um 18:00: Gemeinsame Einheit mit Zweiter — sessionTyp "z1z2" \(locker\)/);
    assert.match(block, /2026-09-30 um 18:00: .* sessionTyp "hit"/);
    assert.match(block, /2026-09-29 um 18:00: .* sessionTyp "kraft"/);
  });
  await t.test("kleiner heisst kuerzer als vereinbart", () => {
    assert.match(terminAuftragZeile(locker), /KUERZER und leichter als die vereinbarten 60 Min/);
    assert.match(terminAuftragZeile(hart), /, 60 Min, startTime "18:00"/);
  });
  await t.test("abgesagt und ausserhalb des Fensters fallen weg", () => {
    assert.doesNotMatch(block, /2026-10-01/);
    assert.doesNotMatch(block, /2026-10-20/);
  });
  await t.test("ohne Termine kein Block", () => {
    assert.equal(gemeinsameTermineAuftrag([abgesagt], HEUTE, "2026-10-06"), "");
  });
});

test("planStand: die Seite sagt, ob die Anpassung laeuft, gescheitert ist oder wartet", async (t) => {
  const { planStand } = await import("../lib/partner.ts");
  const geaendert = new Date("2026-09-23T19:20:00Z"); // Tag der Aenderung: 23.09.
  const min = (m) => new Date(geaendert.getTime() + m * 60_000);
  const c = (extra = {}) => ({ check: { konflikt: false }, eigeneEinheit: null, termin: { geaendertAm: geaendert, datum: "2026-09-30" }, ...extra });
  const einheit = { eigeneEinheit: { title: "Locker mit Robin", durationMin: 60, slot: null } };

  await t.test("die eigene Einheit traegt den Termin und der Plan ist juenger: im Plan", () => {
    assert.equal(planStand(c(einheit), { planLastRegeneratedAt: min(2), planLastAttemptAt: min(2) }, min(3)), "im-plan");
  });
  await t.test("kein Plan an dem Tag: hinter dem Plan", () => {
    assert.equal(planStand(c({ check: null }), {}, min(1)), "hinter-plan");
  });
  await t.test("frisch angestossen oder noch im Lauf: laeuft", () => {
    assert.equal(planStand(c(), { planLastAttemptAt: min(0.1) }, min(2)), "laeuft");
    assert.equal(planStand(c(), {}, min(1)), "laeuft", "der Anstoss ist unterwegs");
  });
  await t.test("die Einheit steht noch in der alten Form, die Aenderung (etwa 'kleiner') ist juenger: nicht 'im Plan'", () => {
    assert.equal(planStand(c(einheit), { planLastRegeneratedAt: min(-60), planLastAttemptAt: min(0.1) }, min(2)), "laeuft");
  });
  await t.test("versucht, aber lange kein Erfolg: gescheitert — der lokal nachgestellte Fall", () => {
    assert.equal(planStand(c(), { planLastAttemptAt: min(0.1), planLastRegeneratedAt: min(-60) }, min(15)), "gescheitert");
  });
  await t.test("mit Fehlertext sofort gescheitert, nicht noch zehn Minuten 'laeuft'", () => {
    assert.equal(
      planStand(c(), { planLastAttemptAt: min(3), planLastRegeneratedAt: min(-60), planLastRegenerationError: "Modell-Timeout" }, min(4)),
      "gescheitert",
    );
  });
  await t.test("nie versucht seit der Aenderung: wartet auf die Planpflege", () => {
    assert.equal(planStand(c(), { planLastAttemptAt: min(-30) }, min(30)), "wartet");
  });
  await t.test("seither neu geplant und trotzdem nicht drin: fehlt", () => {
    assert.equal(planStand(c(), { planLastAttemptAt: min(2), planLastRegeneratedAt: min(2) }, min(3)), "fehlt");
  });
  await t.test("hereingerollt (bei der Aenderung noch hinter dem Fenster): der rollende Tag hat sie, kein 'laeuft'", () => {
    const spaet = { termin: { geaendertAm: geaendert, datum: "2026-10-07" } }; // Tag 14 ab dem 23.09.
    assert.equal(planStand(c({ ...spaet, ...einheit }), { planLastRegeneratedAt: min(-600) }, min(24 * 60)), "im-plan");
    assert.equal(planStand(c(spaet), { planLastRegeneratedAt: min(-600) }, min(24 * 60)), "fehlt");
  });
});

test("traegtTerminSicher: fuer die Anzeige nur, was den Termin wirklich traegt", () => {
  const t = { art: "partner", mit: "Max", startTime: "18:00", titel: "" };
  assert.equal(traegtTerminSicher({ title: "Locker mit Max" }, t), true);
  assert.equal(traegtTerminSicher({ title: "Maximalkraft Beine" }, t), false, "'Max' in 'Maximalkraft' ist kein Treffer");
  assert.equal(traegtTerminSicher({ title: "Schwelle 4x8", startTime: "18:00" }, t), false, "gleiche Uhrzeit allein reicht nicht");
  assert.equal(traegtTerminSicher({ title: "Lockerer Lauf (gemeinsam)", startTime: "18:00" }, t), true);
  assert.equal(traegtTerminSicher({ title: "Longrun mit Jörg-Max Müller" }, t), true, "Name mit Bindestrich und Umlaut daneben");
});

test("Verdrahtung: jede Planung bekommt die ganze Terminliste, jede Aenderung stoesst an", async (t) => {
  await t.test("der volle Neuaufbau laedt die Termine und gibt sie in den Kontext", () => {
    const s = ohneKommentare(lies("../lib/plan.ts"));
    // Seit dem 12.11.2026 ueber das Fenster der Planung (lib/planFenster.ts): bei der
    // Wochenplanung ab dem Montag, bei einem Neuaufbau ab heute.
    const iLaden = s.indexOf("const gemeinsameTermine = await ladeGemeinsameTermine(userId, fenster.von, fenster.bis)");
    const iKontext = s.indexOf("const basisKontext = buildAthleteContext({\n    gemeinsameTermine,");
    assert.ok(iLaden > 0, "der Neuaufbau laedt keine gemeinsamen Termine");
    assert.ok(iKontext > iLaden, "die Termine gehen nicht in den Kontext des Neuaufbaus");
    assert.match(s, /gemeinsameTermine: gemeinsam \}/, "ladePlanSicht gibt die ganze Liste nicht mit");
    assert.match(
      s,
      /\(await vereinbarteTageBlock\(userId, fenster\.von\)\) \+\s*gemeinsameTermineAuftrag\(gemeinsameTermine, fenster\.von, fenster\.bis\)/,
      "der Auftrag mit Soll-Typ und Dauer steht nicht am Ende des Planungskontexts",
    );
  });
  await t.test("den rollenden Tag gibt es nicht mehr — keine zweite Planung, die die Liste braucht", () => {
    // Bis zum 12.11.2026 plante der Nachtlauf (lib/planRoll.ts) Tag fuer Tag und bekam
    // die Liste eigens. Seither plant nur noch der Neuaufbau, auch als Wochenplanung.
    assert.equal(existsSync(new URL("../lib/planRoll.ts", import.meta.url)), false);
  });
  await t.test("die ECHTEN Kontext-Aufrufer reichen die ganze Liste durch (Web-Chat, Telegram, Briefing, nach dem Training, Ernaehrung)", () => {
    // Review-Befund: planFelder rief in Produktion niemand auf — der Waechter
    // pruefte eine Zeile, die nie lief.
    for (const datei of ["../app/api/coach/route.ts", "../lib/chatbot.ts", "../lib/briefing.ts", "../lib/sync.ts", "../lib/nutrition.ts"]) {
      const s = ohneKommentare(lies(datei));
      assert.match(s, /customCoverageUntil, gemeinsameTermine \}/, `${datei}: nimmt die Liste nicht aus der Plansicht`);
      assert.match(s, /currentPhase, gemeinsameTermine,/, `${datei}: gibt die Liste nicht an buildAthleteContext`);
    }
  });
  await t.test("der Anker des Neuaufbaus ist der Stand beim Lesen, nicht das Ende", () => {
    const s = ohneKommentare(lies("../lib/plan.ts"));
    // Die Zusage: der Stand steht unmittelbar vor dem gemeinsamen Lesen, nicht was alles gelesen wird.
    assert.match(s, /const stand = new Date\(\);\s*const \[profile, activities, [^\]]*oldWorkouts, [^\]]*\] = await Promise\.all\(/);
    assert.match(s, /return wendePlanAn\(userId, result, forcePush, oldWorkouts, fenster, source, stand, uebrig\);/);
    // Phase und Ausblick gehen seit dem 11.11.2026 vorher durch phasenTextOhneWiedereinstieg — der Anker bleibt "stand".
    // Seit dem 17.11.2026 mit dem Montag der Woche, die das Label meint (plan_phase_woche).
    assert.match(s, /await recordRegenerationOutcome\(userId, null, phase, ausblick, stand, wochenMontag\(von\) === von \? von : null\);/);
    assert.match(s, /const anker = !error && stand \? stand : jetzt;/);
    assert.match(s, /planLastAttemptAt: anker,/, "Versuch und Anker gleich — sonst hielte planVersuchLage den Lauf fuer offen");
    assert.match(s, /\{ planLastRegeneratedAt: anker \}/);
  });
  await t.test("buildAthleteContext nimmt die Liste vor den Plantagen", () => {
    assert.match(lies("../lib/coach.ts"), /const termine = gemeinsameTermine \?\? \[\.\.\.plan, \.\.\.\(roughPlan \?\? \[\]\)\]\.flatMap\(gemListe\);/);
  });
  await t.test("die Planpflege bekommt die Termine", () => {
    // Seit dem 03.11.2026 folgt das Ende der Abo-Pause (lib/aboPause.ts), seit dem
    // 12.11.2026 die MX-Rennserien (R-85), seit dem 15.11.2026 als letztes Argument der Stand
    // der gemeldeten Beschwerden — die Termine bleiben an ihrer Stelle.
    assert.match(
      ohneKommentare(lies("../app/api/cron/plan-review/route.ts")),
      /einheitenProWoche,\s*sicht\.gemeinsameTermine,\s*pauseBis == null \? null : new Date\(pauseBis\),\s*rennserien,\s*beschwerdenGeaendertAm\(planProfil\.beschwerden\),\s*krankheit\?\.freigegebenAm \? new Date\(krankheit\.freigegebenAm\) : null,\s*\);/,
    );
  });
  await t.test("Anlegen, Loeschen und Status stossen beide Plaene an; Clublaeufe den eigenen", () => {
    const s = ohneKommentare(lies("../lib/partnerActions.ts"));
    const block = (name) => {
      const i = s.indexOf(`export async function ${name}(`);
      assert.ok(i > 0, name);
      const j = s.indexOf("\nexport async function ", i + 10);
      return s.slice(i, j < 0 ? undefined : j);
    };
    assert.match(block("addVerabredungAction"), /planeBeideNeu\(user\.sub, partnerschaft, neu,/);
    assert.match(block("addVerabredungAction"), /meldeNeueVerabredung\(/);
    assert.match(block("deleteVerabredungAction"), /planeBeideNeu\(user\.sub, partnerschaft, weg,/);
    assert.match(block("setzeStatusAction"), /planeBeideNeu\(user\.sub, partnerschaft, \{ datum \},/);
    assert.match(block("setzeTeilnahmeAction"), /deferPlanRegeneration\(user\.sub,/);
    assert.match(block("setzeAbsageAction"), /deferPlanRegeneration\(user\.sub,/);
    const helfer = s.slice(s.indexOf("function planeBeideNeu("), s.indexOf("export async function erneuerePartnerLinkAction"));
    assert.match(helfer, /betrifftPlanfenster\(v, todayIsoZurich\(\), PLAN_TAGE\)/);
    assert.match(helfer, /deferPlanRegeneration\(userId, `\$\{grund\} \(mit \$\{partnerschaft\.partnerName\}\)`, true\);/);
    // Im fremden Konto: kein erzwungener Uhr-Push, laengere Sperre (Review).
    assert.match(
      helfer,
      /deferPlanRegeneration\(partnerschaft\.partnerId, `\$\{grund\} \(vom Trainingspartner\)`, false, false, FREMD_ANSTOSS_MINDESTABSTAND_MS\);/,
    );
    assert.match(block("entfernePartnerAction"), /planeBeideNeu\(user\.sub, partnerschaft,/, "Freund entfernt: verwaiste Einheiten in beiden Plaenen");
    assert.match(block("deleteVerabredungAction"), /meldeGeloeschteVerabredung\(/, "Loeschen aendert den Plan des Freundes — er erfaehrt es");
  });
  await t.test("die fremde Sperre wirkt im Speicher UND in der Datenbank", () => {
    const s = ohneKommentare(lies("../lib/plan.ts"));
    assert.match(s, /export const FREMD_ANSTOSS_MINDESTABSTAND_MS = 30 \* 60_000;/);
    assert.match(s, /Date\.now\(\) - zuletzt < mindestabstandMs/);
    assert.match(s, /beanspruchePlanAnstoss\(userId, mindestabstandMs\)/);
  });
  await t.test("Nachrichten an den Freund laufen durch die Tagesgrenze", () => {
    const s = ohneKommentare(lies("../lib/partner.ts"));
    for (const f of ["meldeNeueVerabredung", "meldeGeloeschteVerabredung", "setzeStatus"]) {
      const i = s.indexOf(`export async function ${f}(`);
      assert.ok(i >= 0, f);
      const rumpf = s.slice(i, s.indexOf("\n}\n", i) + 2); // bis zur schliessenden Klammer der Funktion
      assert.match(rumpf, /await meldeBegrenzt\(/, `${f}: schickt ohne Grenze`);
      assert.doesNotMatch(rumpf, /await benachrichtige\(/, `${f}: umgeht die Grenze`);
    }
  });
  await t.test("das Verabreden-Formular baut sich bei neuer Vorbelegung neu auf", () => {
    // Der Fehler selbst ist nur im Browser sichtbar (geprueft); hier steht,
    // dass der Schluessel an ALLEN drei Vorbelegungen haengt.
    assert.match(lies("../app/freunde/[id]/page.tsx"), /<form key=\{`\$\{vorDatum\}\|\$\{vorZeit\}\|\$\{vorTyp\}`\} action=\{addVerabredungAction\}/);
  });
});
