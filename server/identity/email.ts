export class PasswordRecoveryDeliveryUnavailableError extends Error {
  constructor() { super("Password recovery email delivery is not configured"); this.name = "PasswordRecoveryDeliveryUnavailableError"; }
}

export function passwordRecoveryAvailable() {
  return process.env.EMAIL_PROVIDER === "sendgrid"
    ? Boolean(process.env.SENDGRID_API_KEY && process.env.EMAIL_FROM && process.env.APP_BASE_URL)
    : process.env.NODE_ENV !== "production";
}

export async function deliverPasswordReset(email: string, token: string, requestOrigin: string) {
  const configured = process.env.EMAIL_PROVIDER === "sendgrid" && process.env.SENDGRID_API_KEY && process.env.EMAIL_FROM && process.env.APP_BASE_URL;
  if (configured) {
    const baseUrl = process.env.APP_BASE_URL!.replace(/\/$/, "");
    const resetUrl = new URL("/reset-password", baseUrl);
    resetUrl.searchParams.set("token", token);
    const response = await fetch("https://api.sendgrid.com/v3/mail/send", {
      method: "POST",
      headers: { authorization: `Bearer ${process.env.SENDGRID_API_KEY}`, "content-type": "application/json" },
      body: JSON.stringify({
        personalizations: [{ to: [{ email }] }],
        from: { email: process.env.EMAIL_FROM },
        subject: "Reset your FlowForge password",
        content: [{ type: "text/plain", value: `Use this one-time link within 30 minutes to reset your FlowForge password: ${resetUrl.toString()}\n\nIf you did not request this, ignore this email.` }],
      }),
      signal: AbortSignal.timeout(10_000),
    });
    if (!response.ok) throw new Error(`Password reset email provider returned HTTP ${response.status}`);
    return { mode: "sent" as const };
  }
  if (process.env.NODE_ENV === "production") throw new PasswordRecoveryDeliveryUnavailableError();
  const resetUrl = new URL("/reset-password", requestOrigin);
  resetUrl.searchParams.set("token", token);
  return { mode: "development-preview" as const, resetUrl: resetUrl.toString() };
}
