// 21.12.: Fynn: "Ich meinte das 1. Monster-Vorlage erweitern. Nicht mehrere Varianten machen."
// Grundlage ist die erste Monster-Vorlage, unverändert (monster.html aus der Marken-Runde).
// Neue Abschnitte werden nur dazwischen gesetzt: Umplanen, Was der Coach kann, vier Schritte,
// Wissen, Fragen. Reihenfolge der alten Teile bleibt.
// Kein Team-Abschnitt: Fynn, 22.12.: "Erich und ich sollten nie auf die Frontseite."
const fs = require("fs");
const path = require("path");
const D = __dirname;
const VORLAGE = [path.join(D, "monster.html"), path.join(D, "..", "monster.html")].find((p) => fs.existsSync(p));
const WURZEL = "../site/public/";
const F = (n) => WURZEL + "fotos/" + n, B = (n) => WURZEL + "bilder/" + n;
const ROT = "#e0291f";
const knopf = (t, k = "") => `<span class="schief ${k}"><span>${t}</span></span>`;

const CSS = `
.vk::after{content:"";position:absolute;inset:0;background:linear-gradient(to top,rgba(0,0,0,.8),transparent 55%)}.vk .t{z-index:1}
.gross{font-size:104px;font-weight:600}
.schief.hohl{background:transparent;box-shadow:inset 0 0 0 2px #fff}
.zeile{display:flex;align-items:flex-end;justify-content:space-between;gap:30px;padding:120px 40px 40px}

/* Umplanen: Text links, Chat gekippt auf roter Schräge */
.umbau{position:relative;margin:110px 40px 0;height:660px;background:#111;overflow:hidden}
.umbau::before{content:"";position:absolute;top:0;bottom:0;right:120px;width:330px;background:${ROT};transform:skewX(-14deg)}
.umbau .t{position:absolute;left:80px;top:50%;transform:translateY(-50%);width:590px}
.umbau h2.gross{font-size:96px}.umbau h2 span{display:block;text-wrap:balance}
.umbau p{font-size:18px;line-height:1.55;color:#c4c4c4;margin:22px 0 30px;max-width:460px}
.umbau .chat{position:absolute;right:56px;top:70px;width:620px;border:8px solid #1d1d1d;border-radius:30px;transform:rotate(-3deg);box-shadow:0 30px 80px rgba(0,0,0,.6)}

/* Was der Coach kann: Reiter, darunter ein grosses Bild aus der App */
.reiterzeile{display:flex;justify-content:center;gap:52px;margin:0 40px;border-bottom:1px solid #262626}
.reiterzeile span{position:relative;font:500 27px/1 Teko,sans-serif;text-transform:uppercase;letter-spacing:.05em;color:#8a8a8a;padding:0 0 14px;white-space:nowrap}
.reiterzeile .an{color:#fff}.reiterzeile .an::after{content:"";position:absolute;left:0;right:0;bottom:-1px;height:4px;background:${ROT}}
.blick{display:grid;grid-template-columns:350px minmax(0,1fr);gap:60px;align-items:center;padding:48px 40px 0}
.blick h3{font-size:76px;font-weight:600}
.blick p{font-size:17px;line-height:1.55;color:#c4c4c4;margin-top:18px}
.blick .schirm{background:#1c0f0e;border-bottom:5px solid ${ROT};padding:22px 26px 14px}
.blick .schirm img{width:100%}

/* Vier Schritte: schräg geschnittene Felder */
.schritte{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));margin:0 40px}
.schritt{position:relative;height:360px;margin-right:-44px;background:#151515;overflow:hidden;clip-path:polygon(60px 0,100% 0,calc(100% - 60px) 100%,0 100%)}
.schritt:first-child{clip-path:polygon(0 0,100% 0,calc(100% - 60px) 100%,0 100%)}
.schritt:last-child{clip-path:polygon(60px 0,100% 0,100% 100%,0 100%);margin-right:0}
.schritt img{position:absolute;inset:0;width:100%;height:100%;object-fit:cover;opacity:.45}
.schritt.mit::after{content:"";position:absolute;inset:0;background:linear-gradient(to top,rgba(0,0,0,.85),rgba(0,0,0,.1))}
.schritt.rot{background:${ROT}}
.schritt .t{position:absolute;z-index:1;left:62px;right:84px;top:158px}
.schritt:first-child .t{left:34px}.schritt:last-child .t{right:30px}
.schritt h3{font-size:50px;font-weight:600;white-space:nowrap}
.schritt p{font-size:15px;line-height:1.5;color:#d6d6d6;margin-top:10px}.schritt.rot p{color:#fff}

/* Wissen: ein grosser Artikel, drei kleine */
.lesen{display:grid;grid-template-columns:1.15fr 1fr;gap:40px;padding:0 40px}
.lesen b{display:block;font:500 21px/1 Teko,sans-serif;text-transform:uppercase;letter-spacing:.05em;color:#ff4a3d}
.lesen h3{font-weight:600;line-height:1.25}
.lesen .auf{position:relative;height:540px;overflow:hidden;background:#000}
.lesen .auf img{width:100%;height:100%;object-fit:cover;opacity:.75}
.lesen .auf::after{content:"";position:absolute;inset:0;background:linear-gradient(to top,rgba(0,0,0,.95) 12%,transparent 65%)}
.lesen .auf .t{position:absolute;z-index:1;left:34px;right:34px;bottom:32px}
.lesen .auf h3{font-size:32px;margin-top:8px}
.lesen .liste{display:grid;gap:18px;grid-template-rows:repeat(3,168px)}
.lesen .eintrag{display:grid;grid-template-columns:230px minmax(0,1fr);gap:26px;align-items:center}
.lesen .eintrag img{width:230px;height:168px;object-fit:cover}
.lesen .eintrag h3{font-size:20px;margin-top:8px}
.link{font:500 23px/1 Teko,sans-serif;text-transform:uppercase;letter-spacing:.04em;border-bottom:3px solid ${ROT};padding-bottom:3px;white-space:nowrap}

/* Fragen */
.fragen{display:grid;grid-template-columns:400px minmax(0,1fr);gap:60px;padding:120px 40px 0;align-items:start}
.frage{background:#111;padding:20px 28px 17px;margin-bottom:8px}
.frage .k{display:flex;justify-content:space-between;gap:20px;font:500 27px/1.1 Teko,sans-serif;text-transform:uppercase;letter-spacing:.02em}
.frage .k i{font-style:normal;color:#ff4a3d}
.frage.offen{border-left:5px solid ${ROT}}
.frage p{font-size:16px;line-height:1.55;color:#c4c4c4;margin:10px 0 8px;max-width:680px}

@media (max-width:700px){
  .preis::before{right:-104px}
  .gross{font-size:62px}
  .zeile{display:block;padding:76px 20px 26px}.zeile .link{display:inline-block;margin-top:16px}
  .umbau{margin:70px 0 0;height:auto;padding:52px 20px 0}
  .umbau::before{right:-70px;width:200px;top:auto;height:330px}
  .umbau .t{position:relative;left:auto;top:auto;transform:none;width:auto}
  .umbau h2.gross{font-size:58px}
  .umbau p{font-size:16px;margin:16px 0 24px}
  .umbau .chat{position:relative;right:auto;top:auto;width:100%;margin:40px 0 44px;border-width:5px;border-radius:18px}
  .reiterzeile{justify-content:flex-start;gap:28px;margin:0;padding:0 20px;overflow:hidden}.reiterzeile span{font-size:24px}
  .blick{grid-template-columns:minmax(0,1fr);gap:26px;padding:30px 0 0}
  .blick > div:first-child{padding:0 20px}
  .blick h3{font-size:56px}.blick p{font-size:16px;margin-top:12px}
  .blick .schirm{overflow:hidden;padding:16px 0 10px 16px}.blick .schirm img{width:760px;max-width:none}
  .schritte{grid-template-columns:minmax(0,1fr);margin:0}
  .schritt,.schritt:first-child,.schritt:last-child{height:206px;margin:0 0 -22px;clip-path:polygon(0 28px,100% 0,100% calc(100% - 28px),0 100%)}
  .schritt:last-child{margin-bottom:0}
  .schritt .t,.schritt:first-child .t,.schritt:last-child .t{left:20px;right:20px;top:58px}
  .schritt h3{font-size:46px}.schritt p{margin-top:4px}
  .lesen{grid-template-columns:minmax(0,1fr);gap:22px;padding:0 20px}
  .lesen .auf{height:380px;margin:0 -20px}.lesen .auf .t{left:20px;right:20px;bottom:24px}.lesen .auf h3{font-size:25px}
  .lesen .liste{grid-template-rows:none}
  .lesen .eintrag{grid-template-columns:120px minmax(0,1fr);gap:16px}.lesen .eintrag img{width:120px;height:100px}
  .lesen .eintrag h3{font-size:16px;margin-top:4px}
  .fragen{grid-template-columns:minmax(0,1fr);gap:26px;padding:76px 20px 0}
  .frage{padding:17px 18px 14px}.frage .k{font-size:24px}.frage p{font-size:15px}
}
`;

const schritt = (k, bild, t, p) => `<div class="schritt ${k}">${bild}<div class="t"><h3 class="teko">${t}</h3><p>${p}</p></div></div>`;
const eintrag = (kat, t, f) => `<div class="eintrag"><img class="sw" src="${F(f)}" alt=""><div><b>${kat}</b><h3>${t}</h3></div></div>`;
const frage = (f, a) => `<div class="frage${a ? " offen" : ""}"><div class="k"><span>${f}</span><i>${a ? "-" : "+"}</i></div>${a ? `<p>${a}</p>` : ""}</div>`;

const NEU = `
<section class="umbau"><div class="t"><h2 class="teko gross"><span>Das Leben kommt dazwischen.</span><span>Der Plan zieht mit.</span></h2>
  <p>Am Samstag kommt ein Turnier dazu? Sag es ihm. Er trägt es ein, verschiebt die Radtour und kürzt den langen Lauf. Im Browser, auf Telegram oder WhatsApp.</p>${knopf("So funktioniert’s", "hohl")}</div>
  <img class="chat" src="${B("coach-chat-dunkel.webp")}" alt=""></section>

<div class="etikett"><span><b>Das kann dein Coach</b></span></div>
<div class="reiterzeile"><span class="an">Trainingsplan</span><span>Morgennachricht</span><span>Analyse</span><span>Ernährung</span><span>Überlastung</span></div>
<section class="blick"><div><h3 class="teko">Bis zu zwei Wochen voraus.</h3><p>Tag für Tag, mit Dauer, Typ und Ziel. Auf Wunsch gehen die Einheiten als strukturiertes Training auf deine Garmin-Uhr.</p></div>
  <div class="schirm"><img src="${B("plan-woche-dunkel.webp")}" alt=""></div></section>

<div class="zeile"><h2 class="teko gross">Vier Schritte, dann läuft es.</h2></div>
<section class="schritte">
  ${schritt("mit", `<img class="sw" src="${F("schluss-1400.webp")}" alt="">`, "Uhr koppeln", "Uhr, Strava und Kalender. Der erste Abgleich holt die letzten Wochen.")}
  ${schritt("", "", "Einrichten", "Sportart, Ziel, feste Termine. Das dauert etwa fünf Minuten.")}
  ${schritt("rot", "", "Er plant", "Tag für Tag, mit Dauer und Ziel. Fixe Termine bleiben fix.")}
  ${schritt("mit", `<img class="sw" src="${F("ueber-1400.webp")}" alt="">`, "Er schreibt", "Jeden Morgen, und wenn deine Erholung über Tage abrutscht.")}
</section>

<div class="zeile"><h2 class="teko gross">Wissen statt Bauchgefühl</h2><span class="link">Alle Artikel ›</span></div>
<section class="lesen">
  <div class="auf"><img class="sw" src="${F("panorama-1400.webp")}" alt=""><div class="t"><b>Ausdauer</b><h3>Zone-2-Training: Puls, Dauer und wie oft</h3></div></div>
  <div class="liste">${eintrag("Erholung", "HRV im Training: was der Wert sagt und wann du reagierst", "zuerich-900.webp")}${eintrag("Laufen", "Marathon unter 4 Stunden: Trainingsplan und Pace", "funktionen-900.webp")}${eintrag("Hyrox", "Hyrox-Training für Anfänger: wie oft, was üben, wie aufbauen", "sport-hyrox-800.webp")}</div>
</section>

<section class="fragen"><div><h2 class="teko gross">Noch Fragen?</h2></div><div>
  ${frage("Brauche ich eine Uhr?", "Nein. Trainings kannst du über Strava, Apple Health oder von Hand im Chat erfassen. Mit Uhr ist die Einschätzung genauer, weil Schlaf, Ruhepuls und HRV dazukommen.")}
  ${frage("Was passiert nach der Probezeit?")}${frage("Was kann der Coach ändern?")}${frage("Wie kommt das Training auf die Uhr?")}${frage("Wer sieht meine Daten?")}</div></section>
`;

let h = fs.readFileSync(VORLAGE, "utf8");
const vor = h;
const anker = '<section class="preis">';
if (h.split(anker).length !== 2 || h.split("</style>").length !== 2) throw new Error("Anker fehlt");
h = h.replace("</style>", () => CSS + "</style>").replace(anker, () => NEU + anker);
if (/[—–]/.test(NEU)) throw new Error("Gedankenstrich im Text");
if (h.replace(CSS, () => "").replace(NEU, () => "") !== vor) throw new Error("Vorlage verändert");
fs.writeFileSync(path.join(D, "monster-erweitert.html"), h);
console.log("ok", h.length);
