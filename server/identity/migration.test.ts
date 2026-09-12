import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

describe("Phase 4A collaboration migration", () => {
  it("preserves legacy MEMBER access before role-enum replacement and retains secure invitation constraints", () => {
    const sql = readFileSync(resolve(process.cwd(), "drizzle/0005_dashing_wolf_cub.sql"), "utf8");
    const legacyUpgrade = sql.indexOf("UPDATE `workspace_members` SET `role` = 'editor' WHERE `role` = 'member'");
    const enumReplacement = sql.indexOf("ALTER TABLE `workspace_members` MODIFY COLUMN `role` enum('owner','admin','editor','viewer')");
    expect(legacyUpgrade).toBeGreaterThan(-1); expect(enumReplacement).toBeGreaterThan(legacyUpgrade);
    expect(sql).toContain("CONSTRAINT `workspace_invitations_tokenHash_unique` UNIQUE(`tokenHash`)"); expect(sql).toContain("CONSTRAINT `workspace_invitations_activeKey_unique` UNIQUE(`activeKey`)");
  });
});
