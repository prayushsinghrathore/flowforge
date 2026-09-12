import { createCipheriv, createDecipheriv, createHash, createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { IdentityValidationError } from "./errors";
import { identityRepository } from "./repository";

const ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
const STEP_SECONDS = 30;

function key() {
  const secret = process.env.MFA_ENCRYPTION_KEY || process.env.JWT_SECRET;
  if (!secret || secret.length < 16) throw new Error("MFA encryption requires MFA_ENCRYPTION_KEY or a strong JWT_SECRET");
  return createHash("sha256").update(secret).digest();
}

function base32Encode(value: Buffer) { let bits = 0; let buffer = 0; let output = ""; for (let index = 0; index < value.length; index += 1) { const byte = value[index]!; buffer = (buffer << 8) | byte; bits += 8; while (bits >= 5) { output += ALPHABET[(buffer >>> (bits - 5)) & 31]; bits -= 5; } } if (bits) output += ALPHABET[(buffer << (5 - bits)) & 31]; return output; }
function base32Decode(value: string) { let bits = 0; let buffer = 0; const output: number[] = []; for (const character of value.replace(/=+$/g, "").toUpperCase()) { const index = ALPHABET.indexOf(character); if (index < 0) throw new IdentityValidationError(["The MFA secret is invalid"]); buffer = (buffer << 5) | index; bits += 5; if (bits >= 8) { output.push((buffer >>> (bits - 8)) & 255); bits -= 8; } } return Buffer.from(output); }
function encrypt(value: string) { const iv = randomBytes(12); const cipher = createCipheriv("aes-256-gcm", key(), iv); const encrypted = Buffer.concat([cipher.update(value, "utf8"), cipher.final()]); return `${iv.toString("base64url")}.${cipher.getAuthTag().toString("base64url")}.${encrypted.toString("base64url")}`; }
function decrypt(value: string) { const [ivValue, tagValue, dataValue] = value.split("."); if (!ivValue || !tagValue || !dataValue) throw new Error("Stored MFA secret is invalid"); const decipher = createDecipheriv("aes-256-gcm", key(), Buffer.from(ivValue, "base64url")); decipher.setAuthTag(Buffer.from(tagValue, "base64url")); return Buffer.concat([decipher.update(Buffer.from(dataValue, "base64url")), decipher.final()]).toString("utf8"); }
function normalizeCode(value: unknown) { return typeof value === "string" ? value.replace(/\s/g, "").trim() : ""; }
function codeFor(secret: string, counter: number) { const digest = createHmac("sha1", base32Decode(secret)).update(bufferForCounter(BigInt(Math.max(0, counter)))).digest(); const offset = digest[digest.length - 1]! & 15; const number = ((digest[offset]! & 127) << 24) | (digest[offset + 1]! << 16) | (digest[offset + 2]! << 8) | digest[offset + 3]!; return String(number % 1_000_000).padStart(6, "0"); }
function bufferForCounter(value: bigint) { const buffer = Buffer.alloc(8); buffer.writeBigUInt64BE(value); return buffer; }
function verifyCode(secret: string, code: string, now = Date.now()) { const counter = Math.floor(now / 1000 / STEP_SECONDS); return [-1, 0, 1].some(offset => { const expected = codeFor(secret, counter + offset); return expected.length === code.length && timingSafeEqual(Buffer.from(expected), Buffer.from(code)); }); }
function hashRecoveryCode(value: string) { return createHash("sha256").update(value).digest("hex"); }
function recoveryCodes() { return Array.from({ length: 8 }, () => `${randomBytes(4).toString("hex")}-${randomBytes(4).toString("hex")}`); }

export class MfaRequiredError extends Error { constructor() { super("A one-time MFA code is required"); this.name = "MfaRequiredError"; } }
export class MfaInvalidCodeError extends Error { constructor() { super("The MFA code is invalid or expired"); this.name = "MfaInvalidCodeError"; } }

export const mfaService = {
  async required(userId: number) { return Boolean((await identityRepository.getMfa(userId))?.enabled); },
  async begin(userId: number, email: string) { const secret = base32Encode(randomBytes(20)); const codes = recoveryCodes(); await identityRepository.saveMfa({ userId, secretCiphertext: encrypt(secret), recoveryCodeHashes: codes.map(hashRecoveryCode), enabled: false }); return { secret, recoveryCodes: codes, otpauthUrl: `otpauth://totp/FlowForge:${encodeURIComponent(email)}?secret=${secret}&issuer=FlowForge&algorithm=SHA1&digits=6&period=${STEP_SECONDS}` }; },
  async confirm(userId: number, code: unknown) { const record = await identityRepository.getMfa(userId); if (!record) throw new IdentityValidationError(["MFA enrollment has not been started"]); const secret = decrypt(record.secretCiphertext); if (!verifyCode(secret, normalizeCode(code))) throw new MfaInvalidCodeError(); await identityRepository.saveMfa({ userId, secretCiphertext: record.secretCiphertext, recoveryCodeHashes: JSON.parse(record.recoveryCodeHashes) as string[], enabled: true }); },
  async disable(userId: number, code: unknown) { const record = await identityRepository.getMfa(userId); if (!record?.enabled) return; const secret = decrypt(record.secretCiphertext); const normalized = normalizeCode(code); const hashes = JSON.parse(record.recoveryCodeHashes) as string[]; if (!verifyCode(secret, normalized) && !hashes.includes(hashRecoveryCode(normalized))) throw new MfaInvalidCodeError(); await identityRepository.deleteMfa(userId); },
  async verify(userId: number, code: unknown) { const record = await identityRepository.getMfa(userId); if (!record?.enabled) return true; const normalized = normalizeCode(code); const secret = decrypt(record.secretCiphertext); if (verifyCode(secret, normalized)) return true; const hashes = JSON.parse(record.recoveryCodeHashes) as string[]; const hash = hashRecoveryCode(normalized); if (!hashes.includes(hash)) throw new MfaInvalidCodeError(); await identityRepository.saveMfa({ userId, secretCiphertext: record.secretCiphertext, recoveryCodeHashes: hashes.filter(item => item !== hash), enabled: true }); return true; },
};
