import { afterEach, describe, expect, it, vi } from "vitest";
import { deliverPasswordReset, passwordRecoveryAvailable } from "./email";

const original = { provider: process.env.EMAIL_PROVIDER, key: process.env.SENDGRID_API_KEY, from: process.env.EMAIL_FROM, base: process.env.APP_BASE_URL, nodeEnv: process.env.NODE_ENV };
afterEach(() => { for (const [key, value] of Object.entries({ EMAIL_PROVIDER: original.provider, SENDGRID_API_KEY: original.key, EMAIL_FROM: original.from, APP_BASE_URL: original.base, NODE_ENV: original.nodeEnv })) { if (value === undefined) delete process.env[key]; else process.env[key] = value; } vi.unstubAllGlobals(); });

describe("password recovery email", () => {
  it("uses an explicit preview URL only outside production when delivery is not configured", async () => {
    process.env.NODE_ENV = "development"; delete process.env.EMAIL_PROVIDER; delete process.env.SENDGRID_API_KEY; delete process.env.EMAIL_FROM; delete process.env.APP_BASE_URL;
    expect(passwordRecoveryAvailable()).toBe(true);
    const delivery = await deliverPasswordReset("ada@example.com", "one-time-token", "http://localhost:3001");
    expect(delivery).toMatchObject({ mode: "development-preview" });
    expect(new URL(delivery.resetUrl).searchParams.get("token")).toBe("one-time-token");
  });

  it("sends through SendGrid using server-only credentials and a configured application URL", async () => {
    process.env.NODE_ENV = "production"; process.env.EMAIL_PROVIDER = "sendgrid"; process.env.SENDGRID_API_KEY = "test-server-key"; process.env.EMAIL_FROM = "support@example.com"; process.env.APP_BASE_URL = "https://app.example.com";
    const fetcher = vi.fn().mockResolvedValue({ ok: true, status: 202 }); vi.stubGlobal("fetch", fetcher);
    expect(passwordRecoveryAvailable()).toBe(true);
    await expect(deliverPasswordReset("ada@example.com", "one-time-token", "https://ignored.example")).resolves.toEqual({ mode: "sent" });
    expect(fetcher).toHaveBeenCalledWith("https://api.sendgrid.com/v3/mail/send", expect.objectContaining({ headers: expect.objectContaining({ authorization: "Bearer test-server-key" }) }));
    expect(JSON.parse(fetcher.mock.calls[0]![1].body)).toMatchObject({ from: { email: "support@example.com" }, personalizations: [{ to: [{ email: "ada@example.com" }] }] });
    expect(JSON.parse(fetcher.mock.calls[0]![1].body).content[0].value).toContain("https://app.example.com/reset-password?token=one-time-token");
  });
});
