import { Config } from "@remotion/cli/config";

// Der Chrome-Headless-Shell aus dem Playwright-Cache: Remotion wuerde sonst
// einen eigenen herunterladen. Fehlt er, faellt Remotion auf seinen Download zurueck.
import { existsSync } from "node:fs";
const shell = "C:/Users/fynnz/AppData/Local/ms-playwright/chromium_headless_shell-1243/chrome-headless-shell-win64/chrome-headless-shell.exe";
if (existsSync(shell)) Config.setBrowserExecutable(shell);

Config.setVideoImageFormat("jpeg");
Config.setJpegQuality(95);
Config.setConcurrency(6);
Config.setChromiumOpenGlRenderer("angle");
