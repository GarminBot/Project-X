"use client";

// Bild-Upload fuer einen Runclub (nur /admin/runclubs/[id]).
//
// Verkleinert im Browser auf hoechstens 1600 px Kantenlaenge und JPEG 0.85,
// BEVOR es hochgeladen wird: ein Handyfoto hat 4-8 MB, in der Datenbank
// sollen es 100-400 KB sein. Kein sharp auf dem Server, kein Objektspeicher.
// Nach dem Upload laedt die Seite neu, damit das Bild in der Liste steht.

import { useRouter } from "next/navigation";
import { useRef, useState } from "react";

const MAX_KANTE = 1600;

async function verkleinere(datei: File): Promise<{ blob: Blob; breite: number; hoehe: number }> {
  const bitmap = await createImageBitmap(datei);
  const faktor = Math.min(1, MAX_KANTE / Math.max(bitmap.width, bitmap.height));
  const breite = Math.round(bitmap.width * faktor);
  const hoehe = Math.round(bitmap.height * faktor);
  const canvas = document.createElement("canvas");
  canvas.width = breite;
  canvas.height = hoehe;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Kein Canvas.");
  ctx.drawImage(bitmap, 0, 0, breite, hoehe);
  bitmap.close();
  const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, "image/jpeg", 0.85));
  if (!blob) throw new Error("Bild konnte nicht umgewandelt werden.");
  return { blob, breite, hoehe };
}

export default function RunclubBilder({ runclubId, anzahl, max }: { runclubId: string; anzahl: number; max: number }) {
  const router = useRouter();
  const feld = useRef<HTMLInputElement>(null);
  const [stand, setStand] = useState<string | null>(null);
  const [laeuft, setLaeuft] = useState(false);
  const voll = anzahl >= max;

  async function hochladen(dateien: FileList | null) {
    if (!dateien || dateien.length === 0) return;
    setLaeuft(true);
    setStand(null);
    try {
      let n = 0;
      for (const datei of Array.from(dateien).slice(0, max - anzahl)) {
        const { blob, breite, hoehe } = await verkleinere(datei);
        const form = new FormData();
        form.append("bild", blob, "bild.jpg");
        form.append("breite", String(breite));
        form.append("hoehe", String(hoehe));
        const res = await fetch(`/api/admin/runclubs/${runclubId}/bilder`, { method: "POST", body: form });
        if (!res.ok) {
          const j = (await res.json().catch(() => null)) as { error?: string } | null;
          throw new Error(j?.error ?? `Upload fehlgeschlagen (${res.status}).`);
        }
        n++;
      }
      setStand(`${n} ${n === 1 ? "Bild" : "Bilder"} hochgeladen.`);
      if (feld.current) feld.current.value = "";
      router.refresh();
    } catch (err) {
      setStand(err instanceof Error ? err.message : "Upload fehlgeschlagen.");
    } finally {
      setLaeuft(false);
    }
  }

  return (
    <div className="space-y-2">
      <label className={`inline-flex cursor-pointer items-center rounded-full border border-hairline px-4 py-1.5 text-[13px] text-ink transition-colors hover:bg-surface-2 ${voll || laeuft ? "pointer-events-none opacity-50" : ""}`}>
        {laeuft ? "Lade hoch…" : voll ? `Höchstens ${max} Bilder` : "Bilder hinzufügen"}
        <input ref={feld} type="file" accept="image/*" multiple className="sr-only" disabled={voll || laeuft} onChange={(e) => void hochladen(e.target.files)} />
      </label>
      {stand && <p className="text-[12.5px] text-muted">{stand}</p>}
      <p className="text-[12px] text-faint">Wird im Browser auf 1600 px verkleinert; {anzahl} von {max} belegt.</p>
    </div>
  );
}
