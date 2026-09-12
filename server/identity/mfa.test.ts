import { createHmac } from "node:crypto";
import { afterEach, describe, expect, it } from "vitest";
import { mfaService } from "./mfa";

const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
function decode(value: string) { let buffer = 0; let bits = 0; const output: number[] = []; for (const character of value) { const index = alphabet.indexOf(character); buffer = (buffer << 5) | index; bits += 5; if (bits >= 8) { output.push((buffer >>> (bits - 8)) & 255); bits -= 8; } } return Buffer.from(output); }
function totp(secret: string) { const counter = BigInt(Math.floor(Date.now() / 1000 / 30)); const input = Buffer.alloc(8); input.writeBigUInt64BE(counter); const digest = createHmac("sha1", decode(secret)).update(input).digest(); const offset = digest[digest.length - 1]! & 15; const value = ((digest[offset]! & 127) << 24) | (digest[offset + 1]! << 16) | (digest[offset + 2]! << 8) | digest[offset + 3]!; return String(value % 1_000_000).padStart(6, "0"); }

describe("TOTP MFA", () => {
  const originalNodeEnv = process.env.NODE_ENV;
  const originalJwt = process.env.JWT_SECRET;
  afterEach(() => { process.env.NODE_ENV = originalNodeEnv; process.env.JWT_SECRET = originalJwt; });

  it("encrypts enrollment, confirms a TOTP, and consumes a recovery code once", async () => {
    process.env.NODE_ENV = "test";
    process.env.JWT_SECRET = "test-only-mfa-secret-that-is-long-enough";
    const userId = 91827;
    const enrollment = await mfaService.begin(userId, "ada@example.com");
    expect(enrollment.otpauthUrl).toContain("otpauth://totp/");
    await mfaService.confirm(userId, totp(enrollment.secret));
    await expect(mfaService.required(userId)).resolves.toBe(true);
    await mfaService.verify(userId, enrollment.recoveryCodes[0]);
    await expect(mfaService.verify(userId, enrollment.recoveryCodes[0])).rejects.toThrow("invalid or expired");
  });
});
