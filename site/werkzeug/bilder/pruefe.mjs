// Prueft den statischen Export: kein seitliches Rollen, jedes Bild geladen
// und in seinen Massen (keine Verzerrung), keine Ueberschneidung zwischen
// Bildern und Text. Alle Seiten, drei Breiten, beide Themen.
import { chromium } from "playwright";

const SEITEN = ["/", "/funktionen", "/wissenschaft", "/geraete", "/preise", "/faq", "/ueber"];
// 320 ist die schmalste Breite, mit der zu rechnen ist (iPhone SE im
// Querformat-Zoom, kleine Android-Geraete). Genau dort ist die Ueberschrift
// "Allgemeine Geschaeftsbedingungen" einmal ueber den Rand gelaufen.
const BREITEN = [320, 390, 768, 1024, 1440, 1920];
const b = await chromium.launch();
let probleme = 0;
for (const scheme of ["light", "dark"]) {
  for (const w of BREITEN) {
    const ctx = await b.newContext({ viewport: { width: w, height: 900 }, colorScheme: scheme });
    const p = await ctx.newPage();
    for (const s of SEITEN) {
      await p.goto("http://localhost:3079" + s, { waitUntil: "networkidle" });
      await p.evaluate(() => document.fonts.ready);
      // Faule Bilder laden erst im Sichtfeld: einmal durchrollen, dann pruefen.
      await p.evaluate(async () => {
        for (let y = 0; y < document.documentElement.scrollHeight; y += 600) {
          window.scrollTo(0, y);
          await new Promise((r) => setTimeout(r, 60));
        }
        window.scrollTo(0, 0);
      });
      await p.waitForLoadState("networkidle");
      await p.waitForTimeout(300);
      const r = await p.evaluate(() => {
        const de = document.documentElement;
        const rollen = de.scrollWidth > de.clientWidth ? `rollt seitlich (${de.scrollWidth} > ${de.clientWidth})` : null;
        const bilder = [...document.querySelectorAll("img")];
        const kaputt = bilder.filter((i) => !i.complete || i.naturalWidth === 0).map((i) => i.getAttribute("src"));
        const verzerrt = bilder
          .filter((i) => i.naturalWidth > 0)
          // Verzerrt heisst: die Hoehe weicht um mehr als 1.5 px von der ab, die die Breite verlangt (Rundung ist keine Verzerrung).
          .filter((i) => Math.abs(i.clientHeight - (i.clientWidth * i.naturalHeight) / i.naturalWidth) > 1.5)
          .map((i) => `${i.getAttribute("src")} ${i.clientWidth}x${i.clientHeight} vs ${i.naturalWidth}x${i.naturalHeight}`);
        // Ueberschneidung: Textzeilen gegen Bildkaesten
        const texte = [...document.querySelectorAll("p, h1, h2, h3, li, td, th, a, span")].filter((e) => e.childNodes.length && [...e.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim()));
        const boxen = bilder.map((i) => ({ src: i.getAttribute("src"), r: i.getBoundingClientRect() }));
        const ueberlappt = [];
        for (const t of texte) {
          if (t.closest("picture, figure") && t.closest("figure")?.querySelector("img")) continue; // Bildunterschriften
          for (const rect of t.getClientRects()) {
            for (const bx of boxen) {
              const x = Math.min(rect.right, bx.r.right) - Math.max(rect.left, bx.r.left);
              const y = Math.min(rect.bottom, bx.r.bottom) - Math.max(rect.top, bx.r.top);
              if (x > 3 && y > 3) ueberlappt.push(`${bx.src} <-> "${t.textContent.trim().slice(0, 40)}"`);
            }
          }
        }
        return { rollen, kaputt, verzerrt, ueberlappt: [...new Set(ueberlappt)], anzahl: bilder.length };
      });
      const meldungen = [r.rollen, ...r.kaputt.map((k) => `kaputt: ${k}`), ...r.verzerrt.map((v) => `verzerrt: ${v}`), ...r.ueberlappt.map((u) => `ueberlappt: ${u}`)].filter(Boolean);
      probleme += meldungen.length;
      console.log(`${scheme} ${w}px ${s}: ${r.anzahl} Bilder${meldungen.length ? "\n  - " + meldungen.join("\n  - ") : " ok"}`);
    }
    await ctx.close();
  }
}
await b.close();
console.log(probleme ? `${probleme} Probleme` : "keine Probleme");
process.exitCode = probleme ? 1 : 0;
