// Feste Regeln des Athleten (lib/festeRegeln.ts, lib/festeRegelnPruefung.ts) und der abgemachte
// Makroplan (lib/makroplan.ts). Anlass (22.12.2026): nach dem Motocross stand wieder Kraft im
// Plan, obwohl der Athlet das Gegenteil abgemacht hatte. Fynn: «er soll nie mehr etwas einfach so
// vergessen». Hier die Rechnung ohne Datenbank; die Wege dorthin prueft festeRegelnNetz.test.mjs.
import { test } from "node:test";
import assert from "node:assert/strict";

const { normalisiereRegeln, regelText, regelZeilen, aeltereVorgaben, REGELN_MAX } = await import("../lib/festeRegeln.ts");
const { einheitPasst, festeRegelnAuftrag, kraftVerbotenAm, ohneBegriffe, regelVerstoesse, setzeRegelnDurch, wirksameRegeln, zitatBelegt } = await import("../lib/festeRegelnPruefung.ts");
const { makroBefunde, makroplanAuftrag, makroplanBlock, mergeMakroplan, normalisiereMakroplan } = await import("../lib/makroplan.ts");
const { normalisiereSkelett, mergeSkelett, nurRegelnUndMakroplan } = await import("../lib/skeleton.ts");

// Mo 21.12.2026 bis So 27.12.2026.
const MO = "2026-12-21";
const DI = "2026-12-22";
const MI = "2026-12-23";
const DO = "2026-12-24";
const K = { heute: MO };
const z = (date, title, sessionTyp, o = {}) => ({ date, title, detail: o.detail ?? "", sessionTyp, durationMin: o.min ?? 60, ...o });
const paar = (einheit, lage, bezug, o = {}) => ({ art: "paar", einheit, lage, bezug, ...o });
const eine = (r) => normalisiereRegeln([r]);
const KRAFT_MX = eine(paar("kraft", "selberTag", "mx", { wortlaut: "kraft nie am mx tag" }));

test("Regeln: dieselbe Regel zweimal ist eine, die neue Fassung ersetzt die alte", () => {
  const r = normalisiereRegeln([paar("kraft", "selberTag", "mx", { wortlaut: "alt" }), paar("lauf", "tagDanach", "fussball"), paar("kraft", "selberTag", "mx", { wortlaut: "neu" })]);
  assert.deepEqual(r.map((x) => x.id), ["lauf-tagDanach-fussball", "kraft-selberTag-mx"]);
  assert.equal(r[1].wortlaut, "neu");
});

test("Regeln: Unlesbares faellt weg, zu kurze Woerter auch, und ueber der Grenze geht die aelteste", () => {
  assert.deepEqual(normalisiereRegeln([{ art: "paar", einheit: "yoga", bezug: "mx", lage: "selberTag" }, { art: "ohne", begriffe: ["arm"] }, paar("kraft", "selberTag", "kraft"), null, "x"]), []);
  assert.deepEqual(normalisiereRegeln("kaputt"), []);
  const viele = Array.from({ length: REGELN_MAX + 3 }, (_, i) => ({ art: "ohne", begriffe: [`wort${i}`] }));
  const r = normalisiereRegeln(viele);
  assert.equal(r.length, REGELN_MAX);
  assert.equal(r.at(-1).begriffe[0], `wort${REGELN_MAX + 2}`);
});

test("Regeln: der Satz liest sich fuer den Athleten, die Zeile traegt Wortlaut und Kennung", () => {
  assert.equal(regelText(KRAFT_MX[0]), "Kraft nie am selben Tag wie Motocross");
  assert.equal(regelText(eine(paar("beinkraft", "tagDavor", "hart"))[0]), "Schwere Beinkraft nie am Tag vor einer harten Einheit");
  assert.equal(regelText(eine({ art: "ohne", begriffe: ["Unterarm", "Griffkraft"], in: "kraft" })[0]), "Nie im Plan: Unterarm, Griffkraft (gilt für Kraft)");
  assert.match(regelZeilen(KRAFT_MX)[0], /«kraft nie am mx tag».*\[kraft-selberTag-mx\]/);
  // Zwei Schreibweisen sucht der Abgleich beide, gelesen wird das Wort einmal.
  const [zwei] = eine({ art: "ohne", begriffe: ["Step-up", "step up", "Plank"] });
  assert.deepEqual(zwei.begriffe, ["step-up", "step up", "plank"]);
  assert.equal(regelText(zwei), "Nie im Plan: Step-up, Plank");
});

test("Paar: Kraft am selben Tag wie Motocross ist ein Verstoss, am Tag danach nicht", () => {
  const plan = [z(DI, "MX Fahrtag: Motos", "hit"), z(DI, "Krafttraining Oberkörper", "kraft"), z(MI, "Krafttraining Oberkörper", "kraft")];
  const v = regelVerstoesse(plan, KRAFT_MX, K);
  assert.deepEqual(v.map((x) => x.datum), [DI]);
  assert.match(v[0].text, /feste Regel des Athleten.*kraft nie am mx tag/);
  // Reine Beweglichkeit ist keine Kraft.
  assert.equal(regelVerstoesse([plan[0], z(DI, "Mobilität und Dehnen", "kraft")], KRAFT_MX, K).length, 0);
  // Gefahren, ohne dass es im Plan stand.
  assert.equal(regelVerstoesse([plan[1]], KRAFT_MX, { heute: MO, fahrtage: new Set([DI]) }).length, 1);
  assert.equal(regelVerstoesse([plan[1]], KRAFT_MX, K).length, 0);
});

test("Paar: Tag davor und Tag danach zaehlen in die richtige Richtung", () => {
  const danach = eine(paar("lauf", "tagDanach", "fussball"));
  assert.deepEqual(regelVerstoesse([z(DI, "Fussballtraining", "fix"), z(MI, "Lockerer Lauf", "z1z2")], danach, K).map((v) => v.datum), [MI]);
  assert.equal(regelVerstoesse([z(MI, "Fussballtraining", "fix"), z(DI, "Lockerer Lauf", "z1z2")], danach, K).length, 0);
  const davor = eine(paar("lauf", "tagDavor", "fussball"));
  assert.deepEqual(regelVerstoesse([z(MI, "Fussballtraining", "fix"), z(DI, "Lockerer Lauf", "z1z2")], davor, K).map((v) => v.datum), [DI]);
});

test("Paar: Ruhetag, Ausgefallenes, Vergangenes und eine abgelaufene Regel sind kein Verstoss", () => {
  const mx = z(DI, "MX Fahrtag", "hit");
  const kraft = z(DI, "Krafttraining", "kraft");
  assert.equal(regelVerstoesse([{ ...mx, outcome: "ausgefallen" }, kraft], KRAFT_MX, K).length, 0);
  assert.equal(regelVerstoesse([mx, z(DI, "Ruhetag", "ruhe", { min: 0 })], KRAFT_MX, K).length, 0);
  assert.equal(regelVerstoesse([mx, kraft], KRAFT_MX, { heute: MI }).length, 0);
  assert.equal(regelVerstoesse([mx, kraft], eine(paar("kraft", "selberTag", "mx", { bis: MO })), K).length, 0);
  assert.equal(regelVerstoesse([mx, kraft], eine(paar("kraft", "selberTag", "mx", { ab: DO })), K).length, 0);
});

test("Ohne: das Wort in Titel oder Text zaehlt, verneint oder als Unterarmstütz nicht", () => {
  const ohne = eine({ art: "ohne", begriffe: ["unterarm"], in: "kraft" });
  const mit = (detail) => regelVerstoesse([z(DI, "Kraft Oberkörper", "kraft", { detail })], ohne, K).length;
  assert.equal(mit("Klimmzüge, Unterarm-Curls 3x12."), 1);
  assert.equal(mit("Klimmzüge, Unterarmstütz 3x40 s."), 0);
  assert.equal(mit("Klimmzüge, ohne Unterarm-Übungen."), 0);
  assert.equal(regelVerstoesse([z(DI, "Lockeres Rad", "z1z2", { detail: "Unterarm locker lassen." })], ohne, K).length, 0, "die Regel gilt nur für Kraft");
});

test("einheitPasst liest, was stattfindet, nicht was erwaehnt wird", () => {
  assert.equal(einheitPasst(z(DI, "Lockerer Lauf statt Rad", "z1z2"), "rad"), false);
  assert.equal(einheitPasst(z(DI, "Lockerer Lauf statt Rad", "z1z2"), "lauf"), true);
  assert.equal(einheitPasst(z(DI, "Rad locker + Kraft", "z1z2"), "rad"), true);
  assert.equal(einheitPasst(z(DI, "Longrun", "z1z2", { min: 80 }), "lang"), true);
  assert.equal(einheitPasst(z(DI, "Lockerer Lauf", "z1z2", { min: 45 }), "lang"), false);
});

test("Motocross: die Fahrtag-Regel gilt ohne dass sie jemand sagt, sonst nur die eigenen", () => {
  assert.deepEqual(wirksameRegeln(null, "mx").map((r) => r.id), ["kraft-selberTag-mx"]);
  assert.deepEqual(wirksameRegeln(null, "laufsport"), []);
  assert.equal(wirksameRegeln({ festeRegeln: KRAFT_MX }, "mx").length, 1, "dieselbe Regel nicht doppelt");
  assert.equal(wirksameRegeln({ festeRegeln: eine(paar("kraft", "selberTag", "mx", { bis: MO })) }, "mx").length, 2, "eine befristete eigene hebt den Standard nicht auf");
});

test("aufWunsch: nur ein Zitat, das er wirklich geschrieben hat", () => {
  const er = ["Nein, ich will heute nach dem Fahren trotzdem Kraft machen!"];
  assert.equal(zitatBelegt("nach dem Fahren trotzdem Kraft", er), true);
  assert.equal(zitatBelegt("Er will trotzdem Kraft am Fahrtag", er), false);
  assert.equal(zitatBelegt("Kraft", er), false);
  assert.equal(zitatBelegt(undefined, er), false);
});

test("setzeRegelnDurch: Kraft faellt weg, Vereinbartes und feste Termine bleiben, das Wort faellt aus dem Text", () => {
  const ersatz = { leichteKraft: (x) => ({ ...x, title: "Leichte Kraft" }), locker: (x) => ({ ...x, title: "Locker", sessionTyp: "z1z2" }) };
  const plan = [z(DI, "MX Fahrtag", "hit"), z(DI, "Krafttraining", "kraft"), z(MI, "Kraft Oberkörper", "kraft", { detail: "Klimmzüge 3x8, Unterarm-Curls 3x12, Rudern 3x10." })];
  const regeln = normalisiereRegeln([paar("kraft", "selberTag", "mx"), { art: "ohne", begriffe: ["unterarm"] }]);
  const r = setzeRegelnDurch(plan, regeln, K, ersatz);
  assert.deepEqual(r.zeilen.map((x) => x.title), ["MX Fahrtag", "Kraft Oberkörper"]);
  assert.equal(r.zeilen[1].detail, "Klimmzüge 3x8, Rudern 3x10.");
  assert.deepEqual(regelVerstoesse(r.zeilen, regeln, K), []);
  const fest = setzeRegelnDurch([plan[0], { ...plan[1], pinned: true }], regeln, K, ersatz);
  assert.equal(fest.zeilen.length, 2);
  assert.equal(fest.geaendert.length, 0);
});

test("setzeRegelnDurch: gestern zaehlt als Bezug fuer heute, wird aber nie selbst geaendert", () => {
  const regeln = eine(paar("hart", "tagDanach", "mx"));
  const ersatz = { leichteKraft: (x) => x, locker: (x) => ({ ...x, title: "Locker", sessionTyp: "z1z2" }) };
  const heute = [z(DI, "VO2max-Intervalle", "hit")];
  const gestern = [z(MO, "MX Fahrtag", "hit")];
  assert.equal(setzeRegelnDurch(heute, regeln, { heute: DI }, ersatz).geaendert.length, 0);
  const r = setzeRegelnDurch(heute, regeln, { heute: DI }, ersatz, gestern);
  assert.deepEqual(r.zeilen.map((x) => x.title), ["Locker"]);
});

test("Kraft-Netz: an einem verbotenen Tag traegt es keine Kraft ein", () => {
  const plan = [z(DI, "MX Fahrtag", "hit"), z(MI, "Lockeres Rad", "z1z2")];
  assert.equal(kraftVerbotenAm(DI, plan, KRAFT_MX, K), true);
  assert.equal(kraftVerbotenAm(MI, plan, KRAFT_MX, K), false);
  assert.equal(kraftVerbotenAm(DI, plan, [], K), false);
});

test("ohneBegriffe gibt nichts zurueck, wenn der Titel das Wort traegt oder kein Text bliebe", () => {
  assert.equal(ohneBegriffe({ title: "Unterarm-Zirkel", detail: "Drei Runden mit je vier Übungen." }, ["unterarm"]), null);
  assert.equal(ohneBegriffe({ title: "Kraft", detail: "Unterarm-Curls 3x12." }, ["unterarm"]), null);
});

test("Auftrag an die Planung: nur Regeln, die im Fenster gelten, mit seinen Worten", () => {
  const a = festeRegelnAuftrag([...KRAFT_MX, ...eine(paar("lauf", "tagDanach", "fussball", { bis: "2026-12-01" }))], MO, "2027-01-10");
  assert.match(a, /Kraft nie am selben Tag wie Motocross\. Seine Worte: «kraft nie am mx tag»/);
  assert.doesNotMatch(a, /Laufen/);
  assert.equal(festeRegelnAuftrag([], MO, DO), "");
});

test("Aeltere Vorgaben zum selben Thema werden gefunden, fremde nicht", () => {
  const quellen = [
    { woher: "Gedaechtnis", text: "Kein MX unter der Woche. Isst kein Fleisch." },
    { woher: "Anweisungen", text: "Kraft nach dem Motocross ist ok.\nKraft zweimal pro Woche." },
  ];
  assert.deepEqual(aeltereVorgaben(quellen, { regeln: KRAFT_MX, makroplan: false }).map((v) => v.satz), ["Kraft nach dem Motocross ist ok."]);
  assert.deepEqual(aeltereVorgaben(quellen, { regeln: [], makroplan: true }).map((v) => v.satz), ["Kein MX unter der Woche.", "Kraft nach dem Motocross ist ok."]);
});

test("Skelett: Regeln und Makroplan genuegen allein und ueberleben eine andere Aenderung", () => {
  const nurRegel = normalisiereSkelett({ eintraege: [], festeRegeln: [paar("kraft", "selberTag", "mx")], gesetztAm: "2026-12-22T00:00:00.000Z", quelle: "chat" });
  assert.equal(nurRegel?.festeRegeln?.length, 1);
  const danach = mergeSkelett(nurRegel, [{ tag: "Mo", rolle: "ruhe" }], [], { quelle: "chat" });
  assert.equal(danach?.festeRegeln?.[0].id, "kraft-selberTag-mx", "ein neuer Ruhetag loescht keine Regel");
  assert.ok(danach.eintraege.some((e) => e.tag === "Mo"));
});

test("«Struktur aufheben» nimmt das Wochengeruest, nie die festen Regeln oder den Makroplan", () => {
  const voll = normalisiereSkelett({
    eintraege: [{ tag: "Mo", rolle: "ruhe" }],
    wochenregeln: [{ typ: "kraft", min: 1 }],
    festeRegeln: [paar("kraft", "selberTag", "mx")],
    makroplan: { am: "2026-12-20", wochen: [{ montag: "2027-01-04", stunden: 5 }] },
    gesetztAm: "2026-12-22T00:00:00.000Z",
    quelle: "chat",
  });
  const rest = nurRegelnUndMakroplan(voll);
  assert.deepEqual([rest.eintraege, rest.wochenregeln, rest.festeRegeln.length, rest.makroplan.wochen.length], [[], undefined, 1, 1]);
  assert.equal(nurRegelnUndMakroplan(normalisiereSkelett({ eintraege: [{ tag: "Mo", rolle: "ruhe" }], gesetztAm: "2026-12-22T00:00:00.000Z", quelle: "chat" })), null);
});

const MAKRO = normalisiereMakroplan({ am: "2026-12-20", wochen: [{ woche: "2026-12-31", stunden: 8, fahrtage: 2, schwerpunkt: "Grundlage" }, { montag: "2027-01-04", stunden: 5, fahrtage: 0 }] });

test("Makroplan: jeder Tag meint seine Woche, eine neue Abmachung ersetzt die Woche ganz", () => {
  assert.deepEqual(MAKRO.wochen.map((w) => w.montag), ["2026-12-28", "2027-01-04"]);
  const neu = mergeMakroplan(MAKRO, [{ woche: "2027-01-05", stunden: 6 }], [], DI);
  assert.deepEqual(neu.wochen[1], { montag: "2027-01-04", stunden: 6 });
  assert.equal(neu.wochen[0].fahrtage, 2);
  assert.equal(neu.am, DI);
  assert.deepEqual(mergeMakroplan(MAKRO, [], ["2027-01-06"], DI).wochen.map((w) => w.montag), ["2026-12-28"]);
});

test("Makroplan: Fahrtage genau, Stunden auf ein Fuenftel, die Rampe geht vor", () => {
  const woche = (o) => makroBefunde(MAKRO, [{ montag: "2026-12-28", vollstaendig: true, fahrtage: 2, minuten: 480, ...o }]).map((b) => b.art);
  assert.deepEqual(woche({}), []);
  assert.deepEqual(woche({ fahrtage: 4 }), ["fahrtage"], "Fahrtage, die er nie genannt hat (Fall vom 22.12.)");
  assert.deepEqual(woche({ minuten: 540 }), []);
  assert.deepEqual(woche({ minuten: 620 }), ["stunden"]);
  assert.deepEqual(woche({ minuten: 300 }), ["stunden"]);
  assert.deepEqual(woche({ minuten: 300, grenzeMin: 320 }), []);
  assert.deepEqual(woche({ fahrtage: 0, vollstaendig: false }), []);
  // Krank: weniger ist richtig, mehr bleibt eine Abweichung.
  assert.deepEqual(woche({ fahrtage: 0, minuten: 120, krank: true }), []);
  assert.deepEqual(woche({ fahrtage: 4, minuten: 620, krank: true }), ["fahrtage", "stunden"]);
  assert.deepEqual(makroBefunde(MAKRO, [{ montag: "2027-02-01", vollstaendig: true, fahrtage: 3, minuten: 900 }]), []);
});

test("Makroplan im Pruef-Kontext: die Krankheitswoche darf leerer sein, die danach nicht", async () => {
  const { makroBefundeFuer } = await import("../lib/planSanity.ts");
  const tage = (montag) => Array.from({ length: 7 }, (_, i) => new Date(Date.parse(montag + "T12:00:00Z") + i * 864e5).toISOString().slice(0, 10));
  const plan = tage("2026-12-28").map((date) => ({ date, title: "Ruhetag", detail: "", sessionTyp: "ruhe", durationMin: 0 }));
  const krank = { art: "krank", von: "2026-12-26", bis: "2027-01-03", grund: "Krankheitszeichen", gilt: ["kraft", "qualitaet"] };
  const befunde = (ausnahmen) =>
    makroBefundeFuer(plan, { skelett: { makroplan: MAKRO }, wochen: { heute: "2026-12-26", soll: () => ({ kraft: null, qualitaet: null, ausnahmen }) } }).map((b) => b.art);
  assert.deepEqual(befunde([]), ["fahrtage"], "ohne Krankheit fehlen die abgemachten Fahrtage");
  assert.deepEqual(befunde([krank]), []);
  assert.deepEqual(befunde([{ ...krank, bis: "2026-12-27" }]), ["fahrtage"], "die Ausnahme endete in der Woche davor");
});

test("Makroplan: Kontext ab der laufenden Woche, Auftrag nur fuer das Fenster", () => {
  assert.match(makroplanBlock(MAKRO, DI), /Woche ab 2026-12-28: 8 h, 2 Fahrtage, Grundlage\n- Woche ab 2027-01-04: 5 h, kein Fahrtag/);
  assert.doesNotMatch(makroplanBlock(MAKRO, "2027-01-05"), /2026-12-28/);
  assert.doesNotMatch(makroplanAuftrag(MAKRO, DI, "2027-01-03"), /2027-01-04/);
  assert.equal(makroplanAuftrag(null, DI, DO), "");
});

// ── «Lockere Läufe nur noch nach Puls» und «kein Test vor dem 10.» (R-144, 24.12.2026) ─────────

const vorgabe = (einheit, fuehrt, o = {}) => ({ art: "vorgabe", einheit, fuehrt, ...o });
const { vorgabeRegelFuer } = await import("../lib/festeRegelnPruefung.ts");
const { testSperreAusRegel } = await import("../lib/festeRegeln.ts");

test("Vorgabe: gespeichert, lesbar, und «doch wieder nach Tempo» ersetzt «nur nach Puls»", () => {
  const r = normalisiereRegeln([vorgabe("lauf", "puls", { nur: "locker" }), vorgabe("lauf", "tempo", { nur: "locker" }), vorgabe("rad", "watt")]);
  assert.deepEqual(r.map((x) => [x.id, x.fuehrt]), [["vorgabe-lauf-locker", "tempo"], ["vorgabe-rad", "watt"]]);
  assert.equal(regelText(eine(vorgabe("lauf", "puls", { nur: "locker" }))[0]), "Lockere Läufe nur nach Puls, ohne Tempo- oder Wattziel");
  assert.deepEqual(normalisiereRegeln([vorgabe("kraft", "puls"), vorgabe("lauf", "laune")]), [], "Kraft hat keine Zielgroesse, und «Laune» ist keine");
});

test("Vorgabe: die engere Regel gewinnt, Test, Kraft und Match bleiben unberuehrt", () => {
  const regeln = normalisiereRegeln([vorgabe("lauf", "tempo"), vorgabe("lauf", "puls", { nur: "locker" }), vorgabe("training", "gefuehl")]);
  const f = (...a) => vorgabeRegelFuer(z(...a), regeln)?.fuehrt ?? null;
  assert.equal(f(DI, "Lockerer Lauf", "z1z2"), "puls");
  assert.equal(f(DI, "Schwellenlauf", "schwelle"), "tempo");
  assert.equal(f(DI, "Grundlage Rad", "z1z2"), "gefuehl");
  for (const [t, typ] of [["Feldtest Lauf 20 Min", "hit"], ["Kraft Ganzkörper", "kraft"], ["Match", "fix"], ["Halbmarathon", "wettkampf"]]) assert.equal(f(DI, t, typ), null, t);
});

test("Vorgabe: ein Tempo im Text oder auf der Uhr ist ein Verstoss, der Code richtet ihn", () => {
  const regeln = eine(vorgabe("lauf", "puls", { nur: "locker" }));
  const mitTempo = z(DI, "Lockerer Lauf", "z1z2", { detail: "45 Min locker, 6:00-6:30/km." });
  assert.match(regelVerstoesse([mitTempo], regeln, K)[0].text, /gibt «6:00-6:30\/km» vor .*Lockere Läufe nur nach Puls/);
  assert.equal(regelVerstoesse([{ ...mitTempo, detail: "45 Min locker.", watchZiele: ["tempo"] }], regeln, K).length, 1, "nur auf der Uhr");
  assert.deepEqual(regelVerstoesse([{ ...mitTempo, detail: "45 Min locker, Puls unter 140 bpm." }, z(MI, "Schwellenlauf", "schwelle", { detail: "3×8 Min bei 4:40/km." })], regeln, K), []);
  const ersatz = { leichteKraft: (x) => x, locker: (x) => ({ ...x, title: "Lockere Einheit", sessionTyp: "z1z2" }) };
  const puls = { lauf: [134, 149, 158, 166], rad: null };
  const r = setzeRegelnDurch([{ ...mitTempo, watchZiele: ["tempo"] }, { ...mitTempo, date: MI, pinned: true }], regeln, { ...K, puls }, ersatz);
  assert.equal(r.zeilen[0].detail, "45 Min locker. Puls 135–149 bpm.", "sein Bereich kommt dazu");
  assert.equal(r.zeilen[0].watchZiele, undefined, "die Uhr-Schritte entstehen neu");
  assert.equal(r.zeilen[1].detail, mitTempo.detail, "Vereinbartes wird gemeldet, nicht still umgeschrieben");
  assert.equal(setzeRegelnDurch([mitTempo], regeln, K, ersatz).zeilen[0].detail, "45 Min locker.", "ohne Schwellenpuls ohne Zahl");
});

test("Kein Test vor dem Datum: jeder Name eines Leistungstests zaehlt, der Gel-Test und das Danach nicht", () => {
  const regeln = eine({ art: "ohne", begriffe: ["test"], bis: DO });
  const ersatz = { leichteKraft: (x) => x, locker: (x) => ({ ...x, title: "Lockere Einheit", detail: "Locker.", sessionTyp: "z1z2" }) };
  for (const t of ["20-Min-Feldtest", "30-Minuten-Schwellentest", "Rampentest (FTP-Test)", "Leistungstest: Ausdauer"]) {
    const r = setzeRegelnDurch([z(DI, t, "hit")], regeln, K, ersatz);
    assert.equal(r.zeilen[0].title, "Lockere Einheit", t);
  }
  assert.deepEqual(regelVerstoesse([z(DI, "Langer Lauf + Gel-Test", "z1z2"), z("2026-12-25", "20-Min-Feldtest", "hit")], regeln, K), []);
  assert.match(testSperreAusRegel(regeln, DO), /kein Leistungstest bis 2026-12-24/);
  assert.equal(testSperreAusRegel(regeln, "2026-12-25"), null);
  const nurRad = eine({ art: "ohne", begriffe: ["test"], in: "rad", bis: DO });
  assert.equal(testSperreAusRegel(nurRad, DI, "lauf"), null, "eine Regel fuers Rad sperrt den Lauftest nicht");
  assert.ok(testSperreAusRegel(nurRad, DI, "rad"));
  assert.match(regelZeilen(regeln, MO)[0], /auch keinen vorschlagen, ankündigen/);
});
