import "server-only";
import { createCipheriv, createDecipheriv, createHash, randomBytes } from "node:crypto";

function getEncryptionKey(): Buffer {
  const secret =
    process.env.INTEGRATION_ENCRYPTION_SECRET?.trim() || process.env.GUEST_SESSION_SECRET?.trim();
  if (!secret || secret.length < 16) {
    throw new Error(
      "INTEGRATION_ENCRYPTION_SECRET atau GUEST_SESSION_SECRET minimal 16 karakter wajib diisi."
    );
  }
  return createHash("sha256").update(`signoff-integrations-v1:${secret}`).digest();
}

export function encryptIntegrationConfig(config: Record<string, unknown>): string {
  const key = getEncryptionKey();
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key, iv);
  const plaintext = Buffer.from(JSON.stringify(config), "utf8");
  const encrypted = Buffer.concat([cipher.update(plaintext), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `v1:${iv.toString("base64")}:${tag.toString("base64")}:${encrypted.toString("base64")}`;
}

export function decryptIntegrationConfig<T extends Record<string, unknown>>(encoded: string): T {
  const parts = encoded.split(":");
  if (parts.length !== 4 || parts[0] !== "v1") {
    throw new Error("Format konfigurasi integrasi terenkripsi tidak valid.");
  }
  const [, ivB64, tagB64, dataB64] = parts;
  const key = getEncryptionKey();
  const iv = Buffer.from(ivB64, "base64");
  const tag = Buffer.from(tagB64, "base64");
  const data = Buffer.from(dataB64, "base64");

  const decipher = createDecipheriv("aes-256-gcm", key, iv);
  decipher.setAuthTag(tag);
  const decrypted = Buffer.concat([decipher.update(data), decipher.final()]).toString("utf8");
  return JSON.parse(decrypted) as T;
}
