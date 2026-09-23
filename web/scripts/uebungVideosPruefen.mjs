// Prueft jedes Uebungsvideo (lib/uebungVideos.ts) gegen YouTubes oEmbed:
// existiert es noch, darf es eingebettet werden, stimmen Titel und Kanal?
//
//   npm run videos:pruefen
//
// 200 = in Ordnung; 401/403 = Einbetten abgeschaltet; 404 = geloescht oder
// privat. Nur lesend, keine Anmeldung, kein Schluessel.
const { VIDEOS } = await import("../lib/uebungVideos.ts");

let fehler = 0;
for (const [schluessel, v] of Object.entries(VIDEOS)) {
  if (!v) continue;
  const url = `https://www.youtube.com/oembed?url=${encodeURIComponent(`https://www.youtube.com/watch?v=${v.id}`)}&format=json`;
  let status = 0;
  let json = null;
  try {
    const r = await fetch(url);
    status = r.status;
    if (r.ok) json = await r.json();
  } catch (err) {
    status = -1;
    json = { fehler: String(err) };
  }
  const ok = status === 200;
  if (!ok) fehler++;
  const abweichung = ok && (json.title !== v.titel || json.author_name !== v.kanal) ? `  (jetzt: "${json.title}" / ${json.author_name})` : "";
  console.log(`${ok ? "ok " : "!! "} ${String(status).padEnd(4)} ${schluessel.padEnd(26)} ${v.id}  ${v.kanal}${abweichung}`);
}
console.log(fehler === 0 ? "\nAlle Videos erreichbar und einbettbar." : `\n${fehler} Video(s) nicht mehr einbettbar — in lib/uebungVideos.ts ersetzen.`);
process.exitCode = fehler === 0 ? 0 : 1;
