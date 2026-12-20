// Phase 3 des GLM-Umbaus: Bilder und PDFs laufen auch ueber OpenRouter.
//
// Die Faehigkeits-Weiche haengt seit Phase 3 am MODELL statt am Anbieter:
// GLM versteht Bilder (input_modalities live geprueft), DeepSeek nicht, und
// PDFs liest bei OpenRouter der file-parser (mistral-ocr) VOR dem Modell.
// Diese Tests halten die drei Stellen fest, an denen das kippen kann:
// die Sperre selbst (funktional), der Request-Bau (Quelltext — der Body
// entsteht inline im fetch) und die beiden Aufrufer, die vorher ihr Modell
// selbst mitbrachten.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { route } from "../lib/modelRouting.ts";
import { GLM, FLASH } from "../lib/llm/modelle.ts";
import { strukturierterAufruf } from "../lib/llm/strukturiert.ts";
import { openrouterGrundgeruest } from "../lib/llm/openrouterBody.ts";

process.env.ENABLE_OPENROUTER = "1";

const lies = (p) => readFileSync(new URL(p, import.meta.url), "utf8");

test("die Bild-Sperre haengt am Modell, nicht am Anbieter", async (t) => {
  await t.test("DeepSeek + Bild wirft laut, bevor irgendein Netzwerk laeuft", async () => {
    // Funktional statt per Regex: genau diese Pruefung verhindert die
    // erfundene Analyse eines Bildes, das nie ankam (routing.test.mjs
    // dokumentiert den historischen Fall).
    await assert.rejects(
      strukturierterAufruf({
        label: "test-bild-sperre",
        model: FLASH,
        maxTokens: 100,
        system: "x",
        inhalt: [
          { art: "bild", mediaType: "image/png", base64: "aGFsbG8=" },
          { art: "text", text: "Was ist auf dem Bild?" },
        ],
      }),
      /keine Bilder/,
    );
  });

  await t.test("die vision-Vorgabe ist seit Phase 3 GLM, mit reasoning low", () => {
    const r = route("vision", undefined, { fremdErlaubt: true });
    assert.equal(r.model, GLM);
    assert.equal(r.reasoning, "low", "ohne Effort liefe GLM zwar auf dem Grundgeruest-Default — der Routing-Wert soll aber einen Leser haben");
    assert.equal(route("vision", undefined, {}).reasoning, undefined, "Anthropic steuert Denken ueber thinking, nicht reasoning");
  });
});

test("chatAufruf uebersetzt Bilder nach image_url — der tragende Pfad fuer Chat-Fotos", () => {
  // Review-Befund Phase 3 (Runde 2): seit die vision-Vorgabe GLM ist, laeuft
  // JEDES Chat-Foto durch diese Uebersetzung. Sie sah aber weiterhin aus wie
  // eine unerreichbare Vorsichtsmassnahme — wer ihr das glaubt und den Block
  // entfernt, schickt ein Foto OHNE Bildteil an GLM, und der Athlet bekommt
  // eine erfundene Analyse ueber ein Bild, das nie ankam. Der Kommentar ist
  // korrigiert; dieser Test faengt die Entfernung, nicht nur der Kommentar.
  const s = lies("../lib/llm/chatAufruf.ts");
  assert.match(s, /image_url.*data:\$\{q\.media_type\};base64,\$\{q\.data\}/, "base64-Bilder muessen als Data-URL rausgehen");
  assert.match(s, /q\.type === "url"/, "auch URL-Quellen muessen uebersetzt werden");
});

test("der OpenRouter-Request traegt Bild, Datei und Parser-Plugin (Quelltext)", () => {
  // Der Body entsteht inline im fetch von ueberOpenRouter — ohne laufendes
  // Netz ist der Quelltext die pruefbare Ebene (dieselbe Bauart wie
  // tests/openrouterBody.test.mjs).
  const s = lies("../lib/llm/strukturiert.ts");
  assert.match(s, /image_url.*data:\$\{t\.mediaType\};base64/, "Bilder muessen als image_url-Data-URL rausgehen");
  assert.match(s, /type: "file" as const/, "PDFs muessen als file-Teil rausgehen");
  assert.match(s, /dokument: hatDokument/, "der Parser muss am Dokument haengen, nicht pauschal mitgehen");
  // Reiner Text bleibt der alte, byte-identische String-Pfad — kein Grund,
  // funktionierende Requests umzuformen.
  assert.match(s, /const nurText = a\.inhalt\.every/);
});

test("der file-parser haengt am Dokument und teilt sich die Liste mit der Websuche", () => {
  // Stand bis zum 31.08.2026 als Quelltext-Pruefung (`hatDokument ? { plugins:`)
  // in strukturiert.ts. Seit die Websuche dazugekommen ist, bauen BEIDE Plugins
  // eine gemeinsame Liste in openrouterGrundgeruest — zwei getrennte
  // `plugins`-Spreads haetten einander lautlos ueberschrieben.
  //
  // Die Zusage ist dieselbe geblieben, sie wird nur eine Ebene tiefer und
  // funktional statt ueber den Quelltext geprueft: das ist die staerkere Form,
  // weil sie den tatsaechlich erzeugten Rumpf sieht.
  const ohne = openrouterGrundgeruest(GLM, {});
  assert.ok(!("plugins" in ohne), "ohne Dokument darf gar kein Plugin mitgehen");

  const mit = openrouterGrundgeruest(GLM, { dokument: true });
  assert.deepEqual(
    mit.plugins,
    [{ id: "file-parser", pdf: { engine: "mistral-ocr" } }],
    "ohne file-parser-Plugin liest ein Bild-Scan-PDF niemand",
  );
});

test("meal.ts: Foto-Analyse folgt dem Routing statt einem Schluessel-Pauschal-Guard", () => {
  const s = lies("../lib/meal.ts");
  assert.match(s, /fremdErlaubt: true/, "ohne fremdErlaubt bliebe die GLM-Vorgabe unerreichbar");
  assert.match(s, /schluesselVorhanden\(routing\.model\)/, "der Demo-Modus muss am GEWAEHLTEN Modell haengen");
  assert.equal(
    /if \(!process\.env\.ANTHROPIC_API_KEY\) return MOCK_MEAL_ANALYSIS/.test(s),
    false,
    "der alte pauschale ANTHROPIC_API_KEY-Guard haette eine GLM-Wahl in den Demo-Modus geschickt",
  );
});

test("PDF_SCHEMA ist strict-konform — auf JEDER Objektebene", async () => {
  // Review-Befund Phase 3: dieses Schema war der EINZIGE nicht-konforme
  // Ausreisser im Projekt, seit der Pfad ueber strict:true an OpenRouter
  // geht. Der F-04-Guard in kleineBefunde.test.mjs deckt nur Plan- und
  // Roll-Schema — hier dieselbe Regel rekursiv: unter
  // additionalProperties:false muss JEDE Eigenschaft in required stehen,
  // und jedes Objekt muss additionalProperties:false tragen. "Optional"
  // gibt es unter strict nicht, nur nullable.
  const { PDF_SCHEMA } = await import("../lib/trainingHistory.ts");
  const pruefe = (schema, pfad) => {
    const typen = Array.isArray(schema.type) ? schema.type : [schema.type];
    if (!typen.includes("object")) return;
    assert.equal(schema.additionalProperties, false, `${pfad}: additionalProperties fehlt`);
    const props = Object.keys(schema.properties ?? {});
    assert.deepEqual([...(schema.required ?? [])].sort(), [...props].sort(), `${pfad}: required unvollstaendig`);
    for (const [k, v] of Object.entries(schema.properties ?? {})) pruefe(v, `${pfad}.${k}`);
  };
  pruefe(PDF_SCHEMA, "PDF_SCHEMA");
  // Und werte muss nullable bleiben — sonst waere "keine Zahlen im Dokument"
  // nicht mehr ausdrueckbar.
  assert.deepEqual(PDF_SCHEMA.properties.werte.type, ["object", "null"]);
});

test("trainingHistory.ts: PDF-Auswertung laeuft ueber das Routing (dokument)", () => {
  // Bis zum 20.12.2026 "profile_update", seither eine eigene Aufgabe
  // "dokument" auf Mistral 5 Flash (tests/routing.test.mjs, tests/pdfSeiten.test.mjs).
  const s = lies("../lib/trainingHistory.ts");
  assert.match(s, /routeFuerAthlet\(userId, "dokument"/, "die Athletenwahl (intern-Feld) muss den Pfad steuern");
  assert.match(s, /schluesselVorhanden\(routing\.model\)/);
  assert.match(s, /Math\.max\(routing\.maxTokens, 20000\)/, "20000 als Boden — das Routing traegt seit dem 20.12.2026 selbst 100'000");
  assert.equal(/model: SONNET/.test(s), false, "das harte SONNET-Literal ignorierte jede /admin-Einstellung");
  assert.equal(/process\.env\.ANTHROPIC_API_KEY/.test(s), false, "Schluessel-Pruefung nur noch modellabhaengig");
});
