// Datei im Browser lesen — fuer den mitgebrachten Plan (Schritt 9).
//
// Fotos werden VOR dem Hochladen verkleinert (laengste Kante 1568 px, JPEG):
// dieselben Werte wie im Chat (components/CoachChat.tsx) — das Modell skaliert
// intern ohnehin nicht hoeher, groesser schicken kostet nur Tokens, und ein
// 8-MB-Handyfoto laege ueber der 4-MB-Grenze der Server-Aktion.

export const MAX_BILD_KANTE = 1568;

function arrayBufferToBase64(buf: ArrayBuffer): string {
  const bytes = new Uint8Array(buf);
  let bin = "";
  for (let i = 0; i < bytes.length; i += 0x8000) {
    bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  }
  return btoa(bin);
}

export async function bildVerkleinertAlsBase64(file: File): Promise<string> {
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, MAX_BILD_KANTE / Math.max(bitmap.width, bitmap.height));
  const w = Math.round(bitmap.width * scale);
  const h = Math.round(bitmap.height * scale);
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas nicht verfügbar");
  ctx.drawImage(bitmap, 0, 0, w, h);
  const blob = await new Promise<Blob>((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("Bild konnte nicht verarbeitet werden"))), "image/jpeg", 0.85),
  );
  return arrayBufferToBase64(await blob.arrayBuffer());
}

export function dateiAlsBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve((reader.result as string).split(",")[1] ?? "");
    reader.onerror = () => reject(new Error("Datei konnte nicht gelesen werden"));
    reader.readAsDataURL(file);
  });
}

/** PDF unveraendert, Bild verkleinert als JPEG. */
export async function dateiFuerUpload(file: File): Promise<{ name: string; mediaType: string; base64: string }> {
  if (file.type === "application/pdf") return { name: file.name, mediaType: "application/pdf", base64: await dateiAlsBase64(file) };
  if (file.type.startsWith("image/")) return { name: file.name, mediaType: "image/jpeg", base64: await bildVerkleinertAlsBase64(file) };
  throw new Error("Nur PDF oder Foto.");
}
