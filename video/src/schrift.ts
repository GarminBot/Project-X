import { continueRender, delayRender, staticFile } from "remotion";

/**
 * Schibsted Grotesk (variabel, 400-900) aus public/fonts, geladen bevor das
 * erste Bild entsteht. Ohne das stuende das erste Bild jedes Render-Tabs in
 * der Ersatzschrift.
 */
let geladen = false;
export function ladeSchrift() {
  if (geladen || typeof document === "undefined") return;
  geladen = true;
  const handle = delayRender("Schibsted Grotesk laden");
  const teile = [
    new FontFace("Schibsted Grotesk", `url(${staticFile("fonts/schibsted.woff2")}) format("woff2")`, {
      weight: "400 900",
      unicodeRange: "U+0000-00FF, U+0131, U+0152-0153, U+02BB-02BC, U+02C6, U+02DA, U+02DC, U+0304, U+0308, U+0329, U+2000-206F, U+20AC, U+2122, U+2191, U+2193, U+2212, U+2215, U+FEFF, U+FFFD",
    }),
    new FontFace("Schibsted Grotesk", `url(${staticFile("fonts/schibsted-ext.woff2")}) format("woff2")`, {
      weight: "400 900",
      unicodeRange: "U+0100-02BA, U+02BD-02C5, U+02C7-02CC, U+02CE-02D7, U+02DD-02FF, U+0304, U+0308, U+0329, U+1D00-1DBF, U+1E00-1E9F, U+1EF2-1EFF, U+2020, U+20A0-20AB, U+20AD-20C0, U+2113, U+2C60-2C7F, U+A720-A7FF",
    }),
  ];
  Promise.all(teile.map((f) => f.load()))
    .then((fs) => {
      fs.forEach((f) => (document.fonts as unknown as { add: (x: FontFace) => void }).add(f));
      return document.fonts.ready;
    })
    .then(() => continueRender(handle))
    .catch((e) => {
      console.error("Schrift nicht geladen", e);
      continueRender(handle);
    });
}
