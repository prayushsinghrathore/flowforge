import { describe, expect, it } from "vitest";
import { databaseUrlFromEnvironment } from "./databaseConfig";

describe("database connection configuration", () => {
  it("prefers an explicitly configured URL", () => {
    expect(databaseUrlFromEnvironment({ DATABASE_URL: "mysql://user:pass@db.example/flowforge" })).toBe("mysql://user:pass@db.example/flowforge");
  });

  it("builds a URL from task-injected fields and enables verified TLS", () => {
    const value = databaseUrlFromEnvironment({ DATABASE_HOST: "db.example", DATABASE_PORT: "3306", DATABASE_NAME: "flowforge", DATABASE_USER: "app user", DATABASE_PASSWORD: "p@ss:/word", DATABASE_SSL: "true" });
    const url = new URL(value);
    expect(url.username).toBe("app%20user");
    expect(url.password).toBe("p%40ss%3A%2Fword");
    expect(JSON.parse(url.searchParams.get("ssl")!)).toEqual({ rejectUnauthorized: true });
  });

  it("refuses partial and invalid connection settings", () => {
    expect(databaseUrlFromEnvironment({ DATABASE_HOST: "db.example", DATABASE_USER: "user" })).toBe("");
    expect(databaseUrlFromEnvironment({ DATABASE_HOST: "db.example", DATABASE_PORT: "70000", DATABASE_NAME: "flowforge", DATABASE_USER: "user", DATABASE_PASSWORD: "secret" })).toBe("");
  });
});
