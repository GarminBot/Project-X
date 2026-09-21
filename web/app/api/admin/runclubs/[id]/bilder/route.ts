// Bild-Upload fuer einen Runclub — nur der Betreiber.
//
// Der Browser verkleinert das Bild vorher (components/admin/RunclubBilder.tsx,
// hoechstens 1600 px, JPEG) — hier wird nur noch geprueft, dass es ein Bild in
// vertretbarer Groesse ist, und in die Datenbank gelegt. Kein sharp, kein
// Objektspeicher: ein Club hat eine Handvoll Bilder, und die Sicherung nimmt
// sie mit.

import { requireAdmin } from "@/lib/auth";
import { addRunclubBild, ladeRunclub, MAX_BILDER, zaehleBilder } from "@/lib/runclubRepo";

/** Nach dem Verkleinern liegt ein Bild bei 100-400 KB; 2 MB ist die Sicherheitsgrenze. */
const MAX_BYTES = 2 * 1024 * 1024;
const ERLAUBT = new Set(["image/jpeg", "image/png", "image/webp"]);

export async function POST(request: Request, ctx: { params: Promise<{ id: string }> }): Promise<Response> {
  await requireAdmin();
  const { id } = await ctx.params;
  if (!(await ladeRunclub(id))) return Response.json({ error: "Club nicht gefunden." }, { status: 404 });
  if ((await zaehleBilder(id)) >= MAX_BILDER) {
    return Response.json({ error: `Höchstens ${MAX_BILDER} Bilder je Club.` }, { status: 400 });
  }
  const form = await request.formData();
  const datei = form.get("bild");
  if (!(datei instanceof File)) return Response.json({ error: "Keine Datei." }, { status: 400 });
  if (!ERLAUBT.has(datei.type)) return Response.json({ error: "Nur JPEG, PNG oder WebP." }, { status: 400 });
  if (datei.size > MAX_BYTES) return Response.json({ error: "Das Bild ist zu gross (max. 2 MB nach dem Verkleinern)." }, { status: 400 });
  const breite = Number(form.get("breite") ?? "") || null;
  const hoehe = Number(form.get("hoehe") ?? "") || null;
  const daten = Buffer.from(await datei.arrayBuffer());
  const bildId = await addRunclubBild(id, { mime: datei.type, daten, breite, hoehe });
  return Response.json({ ok: true, id: bildId });
}
