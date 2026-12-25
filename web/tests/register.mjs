// Der Testlader (npm test): loest eigene Module auf und ersetzt die wenigen, die es im Test nicht gibt.
// Alle Regeln und alle Ersaetze stehen in hook.mjs, nur dort.
import { registerHooks } from "node:module";
import { load, resolve } from "./hook.mjs";

registerHooks({ resolve, load });
