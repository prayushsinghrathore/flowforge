import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

describe("Phase 4A collaboration migration", () => {
  it("expands the persisted role enum before converting legacy members and secures active invitations", () => {
    const sql = readFileSync(resolve(process.cwd(), "drizzle/0005_dashing_wolf_cub.sql"), "utf8");
    const enumExpansion = sql.indexOf("MODIFY COLUMN `workspace_role` enum('owner','admin','member','editor','viewer')");
    const legacyUpgrade = sql.indexOf("UPDATE `workspace_members` SET `workspace_role` = 'editor' WHERE `workspace_role` = 'member'");
    const enumReplacement = sql.indexOf("MODIFY COLUMN `workspace_role` enum('owner','admin','editor','viewer')");
    expect(enumExpansion).toBeGreaterThan(-1); expect(legacyUpgrade).toBeGreaterThan(enumExpansion); expect(enumReplacement).toBeGreaterThan(legacyUpgrade);
    expect(sql).toContain("CONSTRAINT `workspace_invitations_active_key_unique` UNIQUE(`active_key`)");
    expect(sql.match(/--> statement-breakpoint/g)).toHaveLength(3);
  });
});
