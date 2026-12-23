// Die Einrichtung in Schritten — Phase 3: Gesundheit (Schritt 8), Plan (9),
// Abschluss (10).
//
// Geprueft werden die REINEN Teile (Zerlegung pruefen, Schema strict-konform,
// Faktenblock, Rueckfalltext), der Ablauf von Schritt 8 mit eingesetzten
// Abhaengigkeiten in allen drei Ausgaengen (gelungen, gescheitert, leer), und
// gegen die lokale Datenbank derselbe Ablauf mit den ECHTEN repo-Funktionen,
// die Einmal-Reservierung der Willkommensnachricht und der Neustart ueber
// "Coach-Wissen loeschen".
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { randomUUID } from "node:crypto";

const ENV = readFileSync(new URL("../.env.local", import.meta.url), "utf8");
for (const zeile of ENV.split(String.fromCharCode(10))) {
  if (zeile.startsWith("DATABASE_URL=")) {
    process.env.DATABASE_URL = zeile.slice("DATABASE_URL=".length).trim().replace(/^"|"$/g, "");
  }
}
if (!(process.env.DATABASE_URL ?? "").match(/@(localhost|127\.0\.0\.1)/)) {
  throw new Error("Dieser Test legt ein Konto an — nur gegen eine lokale Datenbank.");
}

const {
  KATEGORIEN,
  MAX_EINTRAEGE,
  MAX_EINTRAG_ZEICHEN,
  QUELLE_ONBOARDING,
  ZERLEGUNG_SCHEMA,
  haengeAn,
  pruefeZerlegung,
  verarbeiteGesundheit,
} = await import("../lib/einrichtenGesundheit.ts");
const { WILLKOMMEN_ART, WILLKOMMEN_SCHLUESSEL, baueFaktenblock, willkommenRueckfall, sendeWillkommen } = await import(
  "../lib/einrichtenAbschluss.ts"
);

test("Zerlegung pruefen (reine Funktion)", async (t) => {
  await t.test("Grenzen liegen in Code: hoechstens 12 Eintraege, je 300 Zeichen", () => {
    const viele = Array.from({ length: 30 }, (_, i) => ({ kategorie: "verlauf", text: `Eintrag ${i} ${"x".repeat(400)}` }));
    const z = pruefeZerlegung({ eintraege: viele, anweisungen: null, einschraenkungen: null });
    assert.ok(z);
    assert.equal(z.eintraege.length, MAX_EINTRAEGE);
    for (const e of z.eintraege) assert.ok(e.text.length <= MAX_EINTRAG_ZEICHEN + 6, `zu lang: ${e.text.length}`);
    assert.ok(z.eintraege[0].text.endsWith("[…]"), "gekappt wird sichtbar");
  });

  await t.test("unbekannte Kategorie wird 'verlauf', Dubletten fallen weg, Leeres faellt weg", () => {
    const z = pruefeZerlegung({
      eintraege: [
        { kategorie: "knie", text: "Hatte 2024 eine Knie-OP." },
        { kategorie: "gesundheit", text: "Hatte 2024 eine Knie-OP." },
        { kategorie: "ernaehrung", text: "   " },
        { kategorie: "vorliebe", text: "Laeuft lieber morgens." },
      ],
      anweisungen: "  Erklaer mir immer das Warum.  ",
      einschraenkungen: "",
    });
    assert.ok(z);
    assert.deepEqual(
      z.eintraege.map((e) => e.kategorie),
      ["verlauf", "vorliebe"],
    );
    assert.equal(z.anweisungen, "Erklaer mir immer das Warum.");
    assert.equal(z.einschraenkungen, null, "leerer String ist null");
  });

  await t.test("keine Zerlegung ist null, nicht ein leeres Ergebnis", () => {
    assert.equal(pruefeZerlegung(null), null);
    assert.equal(pruefeZerlegung("text"), null);
    assert.equal(pruefeZerlegung({ anweisungen: "x" }), null, "ohne eintraege-Array");
    const leer = pruefeZerlegung({ eintraege: [], anweisungen: null, einschraenkungen: null });
    assert.deepEqual(leer, { eintraege: [], anweisungen: null, einschraenkungen: null });
  });

  await t.test("das Schema ist strict-konform und kennt genau die sieben Kategorien", () => {
    // Dieselbe Regel wie beim PDF-Schema: jede Eigenschaft in required,
    // additionalProperties false, keine maxItems/maxLength (die F-04-Klasse).
    const pruefe = (schema, pfad) => {
      if (schema.type === "object" || (Array.isArray(schema.type) && schema.type.includes("object"))) {
        if (schema.properties) {
          assert.equal(schema.additionalProperties, false, `${pfad}: additionalProperties`);
          assert.deepEqual(Object.keys(schema.properties).sort(), [...(schema.required ?? [])].sort(), `${pfad}: required`);
          for (const [k, v] of Object.entries(schema.properties)) pruefe(v, `${pfad}.${k}`);
        }
      }
      if (schema.items) pruefe(schema.items, `${pfad}[]`);
      for (const verboten of ["maxItems", "maxLength", "minItems", "minLength"]) {
        assert.ok(!(verboten in schema), `${pfad}: ${verboten} ist unter strict nicht erlaubt`);
      }
    };
    pruefe(ZERLEGUNG_SCHEMA, "schema");
    assert.deepEqual(ZERLEGUNG_SCHEMA.properties.eintraege.items.properties.kategorie.enum, KATEGORIEN);
    assert.equal(KATEGORIEN.length, 7);
  });

  await t.test("haengeAn verliert nichts und verdoppelt nichts", () => {
    assert.equal(haengeAn("", "neu"), "neu");
    assert.equal(haengeAn("alt", ""), "alt");
    assert.equal(haengeAn("alt", "neu"), "alt\nneu");
    assert.equal(haengeAn("Erklaer mir das Warum", "erklaer mir das warum"), "Erklaer mir das Warum", "schon enthalten");
  });
});

/** Attrappe fuer die Abhaengigkeiten von Schritt 8 — protokolliert die Reihenfolge. */
function attrappe(zerlege) {
  const protokoll = [];
  let n = 0;
  const profil = { methodologyPreference: "", constraints: "Keine Bergablaeufe." };
  return {
    protokoll,
    profil,
    deps: {
      speichere: async (content, source) => {
        const id = `id-${++n}`;
        protokoll.push(["speichere", id, source, content]);
        return id;
      },
      loesche: async (id) => {
        protokoll.push(["loesche", id]);
      },
      zerlege,
      profil: async () => ({ ...profil }),
      patchProfil: async (p) => {
        protokoll.push(["patch", p]);
        Object.assign(profil, p);
      },
    },
  };
}

test("Schritt 8 — der Ablauf in allen Ausgaengen", async (t) => {
  await t.test("leerer Text: kein Aufruf, nichts gespeichert", async () => {
    const a = attrappe(async () => {
      throw new Error("darf nicht laufen");
    });
    const r = await verarbeiteGesundheit("   ", a.deps);
    assert.deepEqual(r.eintraege, []);
    assert.deepEqual(a.protokoll, []);
  });

  await t.test("gelungen: roh ZUERST, dann die Eintraege, dann der rohe weg, Anweisungen ins Profil", async () => {
    const a = attrappe(async () => ({
      ok: true,
      eintraege: [
        { kategorie: "gesundheit", text: "Hatte 2024 eine Knie-OP." },
        { kategorie: "vorliebe", text: "Laeuft lieber morgens." },
      ],
      anweisungen: "Erklaer mir immer das Warum.",
      einschraenkungen: "Kein Bergablaufen bis Juni.",
    }));
    const r = await verarbeiteGesundheit("Knie-OP 2024, laufe lieber morgens, erklaer mir das Warum", a.deps);
    assert.equal(r.zerlegt, true);
    assert.equal(r.hinweis, null);
    assert.deepEqual(
      r.eintraege.map((e) => e.text),
      ["Hatte 2024 eine Knie-OP.", "Laeuft lieber morgens."],
    );
    assert.equal(a.protokoll[0][0], "speichere", "der rohe Text zuerst");
    assert.equal(a.protokoll[0][2], QUELLE_ONBOARDING);
    assert.equal(a.protokoll[0][3].startsWith("Knie-OP 2024"), true);
    const loeschung = a.protokoll.findIndex((p) => p[0] === "loesche");
    const letzteSpeicherung = a.protokoll.map((p) => p[0]).lastIndexOf("speichere");
    assert.ok(loeschung > letzteSpeicherung, "geloescht wird erst, wenn die Eintraege geschrieben sind");
    assert.equal(a.protokoll[loeschung][1], "id-1", "geloescht wird der rohe Eintrag");
    assert.equal(a.profil.methodologyPreference, "Erklaer mir immer das Warum.");
    assert.equal(a.profil.constraints, "Keine Bergablaeufe.\nKein Bergablaufen bis Juni.", "angehaengt, nicht ueberschrieben");
  });

  await t.test("gescheitert: der rohe Eintrag bleibt, mit Hinweis, ohne Profil-Patch", async () => {
    const a = attrappe(async () => ({ ok: false, error: "Frist abgelaufen" }));
    const r = await verarbeiteGesundheit("Knie-OP 2024", a.deps);
    assert.equal(r.zerlegt, false);
    assert.equal(r.hinweis, "Frist abgelaufen");
    assert.deepEqual(r.eintraege, [{ id: "id-1", text: "Knie-OP 2024" }]);
    assert.ok(!a.protokoll.some((p) => p[0] === "loesche" || p[0] === "patch"));
  });

  await t.test("ein Wurf des Modells ist ein Fehler des Modells — der Text bleibt", async () => {
    const a = attrappe(async () => {
      throw new Error("500 vom Anbieter");
    });
    const r = await verarbeiteGesundheit("Knie-OP 2024", a.deps);
    assert.equal(r.zerlegt, false);
    // Seit dem 23.12.2026 ohne die rohe Meldung (R-141) — sie steht im Log.
    assert.match(r.hinweis, /bleibt so gespeichert/);
    assert.doesNotMatch(r.hinweis, /500|Anbieter/);
    assert.equal(r.eintraege.length, 1);
  });

  await t.test("nichts Dauerhaftes gefunden: der rohe Eintrag bleibt stehen", async () => {
    const a = attrappe(async () => ({ ok: true, eintraege: [], anweisungen: null, einschraenkungen: null }));
    const r = await verarbeiteGesundheit("Hallo, freu mich!", a.deps);
    assert.equal(r.zerlegt, true);
    assert.deepEqual(r.eintraege, [{ id: "id-1", text: "Hallo, freu mich!" }]);
    assert.ok(!a.protokoll.some((p) => p[0] === "loesche"), "eine Zerlegung, die alles verwirft, loescht nichts");
  });

  await t.test("nur eine Anweisung, kein Eintrag: Profil gepatcht, roher Text bleibt als Eintrag", async () => {
    const a = attrappe(async () => ({ ok: true, eintraege: [], anweisungen: "Kurz und direkt bitte.", einschraenkungen: null }));
    const r = await verarbeiteGesundheit("Sei kurz und direkt.", a.deps);
    assert.equal(r.eintraege.length, 1, "der rohe Eintrag bleibt");
    assert.equal(a.profil.methodologyPreference, "Kurz und direkt bitte.");
    assert.ok(!a.protokoll.some((p) => p[0] === "loesche"));
  });
});

test("Faktenblock und Rueckfall (rein)", async (t) => {
  const fakten = {
    vorname: "Mia",
    coachName: "Ruben",
    sport: "radsport",
    zweitsportarten: ["fussball"],
    level: "amateur",
    trainingsjahre: 7,
    ziel: "Gippinger Stauseelauf",
    wettkaempfe: [{ name: "Gippinger Stauseelauf", date: "2026-10-18", priority: "A" }],
    wochenstunden: 0,
    skelettWortlaut: "Montag Ruhetag, Dienstag fest (Vereinstraining 19:30)",
    geraete: ["garmin", "strava"],
    morgengruss: { aktiv: true, zeit: "07:00" },
    telegram: false,
    gemerkt: 2,
    fremdplan: false,
  };
  await t.test("nur Fakten aus der Datenbank, mit Klarnamen", () => {
    const b = baueFaktenblock(fakten);
    for (const erwartet of ["Mia", "Ruben", "Radsport", "Fussball", "Amateur", "7 Jahre", "18.10.2026", "Prio A", "du bestimmst", "Vereinstraining 19:30", "Garmin, Strava", "07:00", "nicht verknuepft", "2 Eintraege", "Trainingsplan"]) {
      assert.ok(b.includes(erwartet), `fehlt: ${erwartet}`);
    }
  });
  await t.test("fehlende Angaben werden als fehlend benannt, nie geraten", () => {
    const b = baueFaktenblock({ ...fakten, vorname: "", wochenstunden: null, wettkaempfe: [], geraete: [], skelettWortlaut: null, trainingsjahre: null });
    assert.ok(b.includes("ohne Namen"));
    assert.ok(b.includes("Wochenstunden: nicht angegeben"));
    assert.ok(b.includes("Wettkaempfe: keine"));
    assert.ok(b.includes("noch kein Geraet"));
    assert.ok(!b.includes("Jahre regelmaessiges"));
  });
  await t.test("der Rueckfalltext traegt den Namen des Coachs und verspricht nichts Konkretes", () => {
    const t1 = willkommenRueckfall("Mila");
    assert.ok(t1.includes("Mila"));
    assert.ok(!/\d{2}:\d{2}/.test(t1), "keine Uhrzeit, die nicht stimmen koennte");
  });
});

test("Datenbank: Schritt 8 mit den echten repo-Funktionen, Reservierung, Neustart", async (t) => {
  const { db } = await import("../db/index.ts");
  const { users, athleteProfiles, memoryEntries, sentNotifications } = await import("../db/schema.ts");
  const { eq, and } = await import("drizzle-orm");
  const repo = await import("../lib/repo.ts");

  const userId = randomUUID();
  const email = `einrichtung-p3-${userId.slice(0, 8)}@test.local`;
  await db.insert(users).values({ id: userId, email, name: "Testathlet" });
  await db.insert(athleteProfiles).values({ userId, coachIntroCompleted: false, setupSchritt: "plan" });

  try {
    await t.test("roh zuerst, dann ersetzt — mit addMemoryEntry, das jetzt die id liefert", async () => {
      const r = await verarbeiteGesundheit("Knie-OP 2024. Vertrage keine Gels.", {
        speichere: (content, source) => repo.addMemoryEntry(userId, content, source),
        loesche: (id) => repo.deleteMemoryEntry(userId, id),
        zerlege: async () => ({
          ok: true,
          eintraege: [
            { kategorie: "gesundheit", text: "Hatte 2024 eine Knie-OP." },
            { kategorie: "ernaehrung", text: "Vertraegt keine Gels." },
          ],
          anweisungen: null,
          einschraenkungen: "Keine Bergablaeufe bis Juni.",
        }),
        profil: async () => {
          const p = await repo.getAthleteProfile(userId);
          return { methodologyPreference: p.methodologyPreference, constraints: p.constraints };
        },
        patchProfil: (p) => repo.updateAthleteProfile(userId, p),
      });
      assert.equal(r.zerlegt, true);
      const rows = await db.select().from(memoryEntries).where(eq(memoryEntries.userId, userId));
      assert.equal(rows.length, 2, "die zwei Eintraege — der rohe ist weg");
      assert.ok(rows.every((x) => x.source === QUELLE_ONBOARDING));
      assert.ok(!rows.some((x) => x.content.startsWith("Knie-OP 2024.")), "der Sammeleintrag ist ersetzt");
      const p = await repo.getAthleteProfile(userId);
      assert.equal(p.constraints, "Keine Bergablaeufe bis Juni.");
    });

    await t.test("die Willkommensnachricht ist genau einmal reserviert", async () => {
      // Reservierung von Hand — dann darf sendeWillkommen KEIN Modell rufen
      // und nichts schreiben. (Der Modellpfad selbst braucht einen Schluessel
      // und ist bewusst nicht Teil dieses Tests.)
      assert.equal(await repo.claimNotification(userId, WILLKOMMEN_ART, WILLKOMMEN_SCHLUESSEL), true);
      const r = await sendeWillkommen(userId, "Test");
      assert.equal(r.status, "schon-gesendet");
      const nachrichten = await repo.getCoachMessages(userId);
      assert.equal(nachrichten.length, 0, "nichts geschrieben");
      const rows = await db
        .select()
        .from(sentNotifications)
        .where(and(eq(sentNotifications.userId, userId), eq(sentNotifications.kind, WILLKOMMEN_ART)));
      assert.equal(rows.length, 1);
    });

    await t.test("Abschluss: beide Felder in einem Update, Neustart fuehrt ab Schritt 3 und behaelt den Anker", async () => {
      const vorher = new Date();
      await repo.updateAthleteProfile(userId, { coachIntroCompleted: true, setupCompletedAt: vorher, setupSchritt: "abschluss" });
      let p = await repo.getAthleteProfile(userId);
      assert.equal(p.coachIntroCompleted, true);
      assert.equal(p.setupCompletedAt?.getTime(), vorher.getTime());

      await repo.resetCoachKnowledge(userId);
      p = await repo.getAthleteProfile(userId);
      assert.equal(p.coachIntroCompleted, false);
      assert.equal(p.setupSchritt, "koerper", "Geraete und Koerperdaten gelten als erledigt — weiter bei Schritt 3");
      assert.equal(p.setupCompletedAt?.getTime(), vorher.getTime(), "der Probezeit-Anker bleibt");
      const { aktuellerSchritt } = await import("../lib/einrichten.ts");
      assert.equal(aktuellerSchritt(p.setupSchritt, null), "sport");
    });
  } finally {
    await db.delete(users).where(eq(users.id, userId));
  }
});
