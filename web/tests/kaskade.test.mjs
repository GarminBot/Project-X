// Der Kommentar an deleteUserCompletely sagte eine geprüfte Zahl zu, die um
// mehr als das Doppelte danebenlag: "Alle 11 users-Referenzen im Schema sind
// cascade — geprüft, nicht angenommen." Es sind 23.
//
// Der Zustand selbst war korrekt — jede user_id-Spalte haengt per ON DELETE
// CASCADE, und die vier updatedBy/createdBy/usedBy-Verweise sind bewusst
// "set null". Der Schaden liegt in der Zukunft: eine Zahl im Kommentar
// veraltet lautlos und wird trotzdem als Beleg gelesen. Legt jemand eine neue
// Tabelle mit user_id an und vergisst die cascade-Klausel, bleiben nach einer
// Loeschanfrage personenbezogene Zeilen stehen — Gesundheits-, Trainings- und
// Chatdaten —, und nichts schlaegt an: weder Typecheck noch Lint noch ein
// Test. Es gab fuer deleteUserCompletely keinen einzigen.
//
// Diese Pruefung ist rein statisch und braucht keine Datenbank.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const schema = readFileSync(new URL("../db/schema.ts", import.meta.url), "utf8");
const alleZeilen = schema.split("\n");

/**
 * Der Spaltenname zu einer references-Zeile.
 *
 * Drizzle formatiert die Deklaration je nach Laenge ein- oder mehrzeilig:
 *   userId: uuid("user_id").references(() => users.id, ...)
 * oder
 *   userId: uuid("user_id")
 *     .references(() => users.id, ...)
 * Ein reiner Zeilenausdruck findet im zweiten Fall gar nichts — und ein Test,
 * der nichts findet, prueft nichts.
 */
function spalteZu(index) {
  for (let i = index; i >= Math.max(0, index - 4); i--) {
    const m = /uuid\("([^"]+)"\)/.exec(alleZeilen[i]);
    if (m) return m[1];
  }
  return null;
}

/**
 * Die Ausnahmen, namentlich — und bewusst OHNE Zahl im Text.
 *
 * Dieser Test existiert, weil eine feste Zahl in einem Kommentar lautlos
 * veraltet und trotzdem als Beleg gelesen wird (siehe Dateikopf). Er darf
 * denselben Fehler nicht selbst machen: hier steht deshalb die Liste, nicht
 * ihre Laenge.
 *
 * Was diese Spalten gemeinsam haben: sie gehoeren NICHT dem Athleten.
 *   updated_by  engineSettings/userModelSettings sind globale Einstellungen —
 *               wer sie zuletzt geaendert hat, ist eine Fussnote.
 *   created_by  wer einen Einladungscode ausgestellt hat.
 *   used_by     ein verbrauchter Code bleibt als verbraucht stehen (used_by
 *               wird null, used_at nicht), sonst waere er wieder einloesbar.
 *   werber_id   empfehlungen ist Buchfuehrung ueber eine GELDBEWEGUNG, nicht
 *   geworbener_id  ueber eine Person. Was nach der Loeschung uebrig bleibt —
 *               Code, Status, Betrag, Zeitstempel — hat keinen Personenbezug
 *               mehr, genau wie ein verbrauchter Einladungscode. Und
 *               schuetteFaelligeAus VERLAESST SICH auf NULL: es lehnt eine
 *               faellige Belohnung dann mit "Konto geloescht." ab
 *               (lib/empfehlungen.ts). Mit cascade waere dieser Zweig
 *               unerreichbar und der Grund der Ablehnung verloren.
 */
const ERLAUBT_SET_NULL = ["updated_by", "created_by", "used_by", "werber_id", "geworbener_id", "zahler_id"];

test("jede Spalte, die auf users zeigt, ist geregelt", async (t) => {
  // Jede Zeile, die users.id referenziert, mit ihrer onDelete-Klausel.
  const zeilen = alleZeilen
    .map((text, i) => ({ nr: i + 1, text, spalte: spalteZu(i) }))
    .filter((l) => /references\(\(\) => users\.id/.test(l.text));

  await t.test("es gibt ueberhaupt Referenzen (der Ausdruck greift noch)", () => {
    assert.ok(zeilen.length >= 20, `nur ${zeilen.length} Referenzen gefunden — das Muster passt nicht mehr`);
    // Und zu jeder ist der Spaltenname auffindbar — sonst prueft der Rest
    // stillschweigend nichts.
    for (const l of zeilen) {
      assert.ok(l.spalte, `db/schema.ts:${l.nr}: Spaltenname nicht auffindbar`);
    }
  });

  await t.test("keine Referenz ohne onDelete", () => {
    for (const l of zeilen) {
      assert.match(
        l.text,
        /onDelete: "(cascade|set null)"/,
        `db/schema.ts:${l.nr} referenziert users.id ohne onDelete — beim Loeschen bleibt die Zeile stehen`,
      );
    }
  });

  await t.test("set null NUR fuer die benannten Ausnahmen", () => {
    for (const l of zeilen) {
      if (!/onDelete: "set null"/.test(l.text)) continue;
      const spalte = l.spalte ?? "";
      assert.ok(
        ERLAUBT_SET_NULL.includes(spalte),
        `db/schema.ts:${l.nr}: Spalte "${spalte}" ueberlebt eine Kontoloeschung — ` +
          `wenn das Absicht ist, gehoert sie in ERLAUBT_SET_NULL samt Begruendung`,
      );
    }
  });

  await t.test("JEDE user_id-Spalte kaskadiert", () => {
    // Das ist die eigentliche Zusage: personenbezogene Daten haengen an
    // user_id, und die muss mitgehen.
    const userIdZeilen = zeilen.filter((l) => l.spalte === "user_id");
    assert.ok(userIdZeilen.length >= 15, `nur ${userIdZeilen.length} user_id-Spalten — Muster pruefen`);
    for (const l of userIdZeilen) {
      assert.match(
        l.text,
        /onDelete: "cascade"/,
        `db/schema.ts:${l.nr}: user_id ohne cascade — nach einer Loeschanfrage blieben diese Zeilen stehen`,
      );
    }
  });
});

test("der Kommentar behauptet keine feste Zahl mehr", async (t) => {
  const repo = readFileSync(new URL("../lib/repo.ts", import.meta.url), "utf8");
  const i = repo.indexOf("export async function deleteUserCompletely");
  const kopf = repo.slice(Math.max(0, i - 1200), i);

  await t.test("keine gezaehlte Zusage im Kommentar", () => {
    assert.ok(
      !/Alle \d+ users-Referenzen/.test(kopf),
      "die feste Zahl ist zurueck — sie veraltet lautlos und wird trotzdem als Beleg gelesen",
    );
  });

  await t.test("und verweist auf die laufende Pruefung", () => {
    assert.match(kopf, /kaskade\.test\.mjs/, "der Verweis auf den Test fehlt");
  });

  await t.test("geloescht wird weiterhin ueber die users-Zeile", () => {
    // Die Kaskade ist der ganze Mechanismus — wer hier einzeln loescht, muss
    // jede Tabelle kennen, und genau das faellt beim naechsten Mal aus.
    const block = repo.slice(i, repo.indexOf("\n}", i));
    assert.match(block, /db\.delete\(users\)\.where\(eq\(users\.id, userId\)\)/, "geloescht wird anders als ueber users");
  });
});

test("jede set-null-Ausnahme ist am Feld selbst begruendet", () => {
  // Die Liste oben allein reicht nicht: wer eine Spalte dort eintraegt, muss
  // im Schema sagen, WARUM die Zeile eine Kontoloeschung ueberleben darf.
  // Sonst wandert die naechste personenbezogene Spalte wortlos in die Liste,
  // und dieser Waechter winkt sie durch.
  const zeilen = alleZeilen
    .map((text, i) => ({ nr: i + 1, text, spalte: spalteZu(i) }))
    .filter((l) => /references\(\(\) => users\.id/.test(l.text) && /onDelete: "set null"/.test(l.text));
  assert.ok(zeilen.length >= 5, `nur ${zeilen.length} set-null-Verweise gefunden — das Muster passt nicht mehr`);
  for (const l of zeilen) {
    // Die Begruendung steht im Kommentar direkt darueber (bis zu 6 Zeilen,
    // weil Drizzle die Deklaration umbrechen kann).
    const davor = alleZeilen.slice(Math.max(0, l.nr - 7), l.nr - 1).join(" ");
    assert.match(
      davor,
      /Kontoloeschung|verbraucht stehen|globale Einstellung/i,
      `db/schema.ts:${l.nr}: "${l.spalte}" ueberlebt eine Kontoloeschung, ohne dass am Feld steht warum`,
    );
  }
});
