// Liefert ein Runclub-Bild aus der Datenbank (bytea) aus.
//
// Hinter der Sitzung wie jede Seite: Bilder sind keine Personendaten, aber
// die Runclubs sind ein Angebot fuer angemeldete Athleten. Lange cachebar:
// ein Bild aendert sich nie — wird es ersetzt, bekommt es eine neue id.

import { requireExistingUser } from "@/lib/auth";
import { ladeRunclubBild } from "@/lib/runclubRepo";

export async function GET(_request: Request, ctx: { params: Promise<{ id: string }> }): Promise<Response> {
  await requireExistingUser();
  const { id } = await ctx.params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) return new Response("Nicht gefunden.", { status: 404 });
  const bild = await ladeRunclubBild(id);
  if (!bild) return new Response("Nicht gefunden.", { status: 404 });
  return new Response(new Uint8Array(bild.daten), {
    status: 200,
    headers: {
      "content-type": bild.mime,
      "content-length": String(bild.daten.byteLength),
      "cache-control": "private, max-age=31536000, immutable",
      "x-content-type-options": "nosniff",
    },
  });
}
