// Feld-Verschlüsselung für gespeicherte OAuth-Tokens (Strava/Garmin) —
// das "Vault"-Prinzip aus KONZEPT.md §3.2: Row-Level-Trennung (jede Zeile
// gehört einem userId) + Verschlüsselung sensibler Felder, bewusst keine
// Ende-zu-Ende-Verschlüsselung (der Coach muss die Daten verarbeiten können).
// AES-256-GCM, Schlüssel aus ENCRYPTION_KEY (64 Hex-Zeichen = 32 Byte).

import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";

const ALGORITHM = "aes-256-gcm";

function getKey(): Buffer {
  const hex = process.env.ENCRYPTION_KEY;
  if (!hex || hex.length !== 64) {
    throw new Error("ENCRYPTION_KEY fehlt oder hat nicht 64 Hex-Zeichen (siehe web/.env.local).");
  }
  return Buffer.from(hex, "hex");
}

// Ausgabeformat: base64(iv).base64(authTag).base64(ciphertext)
export function encrypt(plaintext: string): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv(ALGORITHM, getKey(), iv);
  const ciphertext = Buffer.concat([cipher.update(plaintext, "utf8"), cipher.final()]);
  const authTag = cipher.getAuthTag();
  return [iv.toString("base64"), authTag.toString("base64"), ciphertext.toString("base64")].join(".");
}

export function decrypt(encoded: string): string {
  const [ivB64, tagB64, dataB64] = encoded.split(".");
  if (!ivB64 || !tagB64 || !dataB64) throw new Error("Ungültiges verschlüsseltes Format.");
  const decipher = createDecipheriv(ALGORITHM, getKey(), Buffer.from(ivB64, "base64"));
  decipher.setAuthTag(Buffer.from(tagB64, "base64"));
  const plaintext = Buffer.concat([
    decipher.update(Buffer.from(dataB64, "base64")),
    decipher.final(),
  ]);
  return plaintext.toString("utf8");
}
