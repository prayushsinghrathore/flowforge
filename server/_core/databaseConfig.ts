/** Supports an explicit DATABASE_URL or ECS-injected, individually secret database fields. */
export function databaseUrlFromEnvironment(environment: Readonly<Record<string, string | undefined>> = process.env): string {
  const explicit = environment.DATABASE_URL?.trim();
  if (explicit) return secureUrl(explicit, environment.DATABASE_SSL === "true");
  const host = environment.DATABASE_HOST?.trim();
  const user = environment.DATABASE_USER?.trim();
  const password = environment.DATABASE_PASSWORD;
  const database = environment.DATABASE_NAME?.trim();
  if (!host || !user || password === undefined || !database) return "";
  const port = Number(environment.DATABASE_PORT ?? 3306);
  if (!Number.isInteger(port) || port < 1 || port > 65535) return "";
  return secureUrl(`mysql://${encodeURIComponent(user)}:${encodeURIComponent(password)}@${host}:${port}/${encodeURIComponent(database)}`, environment.DATABASE_SSL === "true");
}

function secureUrl(value: string, useTls: boolean) {
  if (!useTls) return value;
  try {
    const url = new URL(value);
    url.searchParams.set("ssl", JSON.stringify({ rejectUnauthorized: true }));
    return url.toString();
  } catch { return ""; }
}
