// Arbeitsordner und Browser. Playwright ist global installiert (Cloud) oder über den Pfad in PLAYWRIGHT zu finden.
import { execSync } from "node:child_process";
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";

export const HIER = path.dirname(fileURLToPath(import.meta.url));
export const ARBEIT = process.env.CLIPS_ARBEIT || path.join(HIER, "arbeit");
const wurzel = process.env.PLAYWRIGHT || execSync("npm root -g", { encoding: "utf8" }).trim();
export const { chromium } = createRequire(path.join(wurzel, "noop.js"))("playwright");
