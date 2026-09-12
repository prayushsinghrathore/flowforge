import { and, desc, eq } from "drizzle-orm";
import { workspaceCredentialReferences } from "../../drizzle/schema";
import { getDb } from "../db";
import { CredentialReferenceStorageUnavailableError } from "./errors";
import type { HttpCredentialAuthorizationScheme, WorkspaceCredentialReference, WorkspaceCredentialReferenceStatus } from "./types";

async function database() {
  const db = await getDb();
  if (!db) throw new CredentialReferenceStorageUnavailableError();
  return db;
}

export interface CredentialReferenceRepository {
  list(workspaceId: string): Promise<readonly WorkspaceCredentialReference[]>;
  find(workspaceId: string, id: string): Promise<WorkspaceCredentialReference | undefined>;
  create(input: { id: string; workspaceId: string; label: string; authorizationScheme: HttpCredentialAuthorizationScheme; createdByUserId: number }): Promise<WorkspaceCredentialReference>;
  setStatus(workspaceId: string, id: string, status: WorkspaceCredentialReferenceStatus): Promise<boolean>;
}

function toReference(row: typeof workspaceCredentialReferences.$inferSelect): WorkspaceCredentialReference {
  return {
    id: row.id,
    workspaceId: row.workspaceId,
    label: row.label,
    authorizationScheme: row.authorizationScheme,
    status: row.status,
    createdByUserId: row.createdByUserId,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

export const credentialReferenceRepository: CredentialReferenceRepository = {
  async list(workspaceId) {
    const db = await database();
    const rows = await db.select().from(workspaceCredentialReferences).where(eq(workspaceCredentialReferences.workspaceId, workspaceId)).orderBy(desc(workspaceCredentialReferences.createdAt), desc(workspaceCredentialReferences.id));
    return rows.map(toReference);
  },
  async find(workspaceId, id) {
    const db = await database();
    const [row] = await db.select().from(workspaceCredentialReferences).where(and(eq(workspaceCredentialReferences.workspaceId, workspaceId), eq(workspaceCredentialReferences.id, id))).limit(1);
    return row ? toReference(row) : undefined;
  },
  async create(input) {
    const db = await database();
    const createdAt = new Date();
    await db.insert(workspaceCredentialReferences).values({ ...input, status: "approved", createdAt, updatedAt: createdAt });
    return { ...input, status: "approved", createdAt: createdAt.toISOString(), updatedAt: createdAt.toISOString() };
  },
  async setStatus(workspaceId, id, status) {
    const db = await database();
    const result = await db.update(workspaceCredentialReferences).set({ status, updatedAt: new Date() }).where(and(eq(workspaceCredentialReferences.workspaceId, workspaceId), eq(workspaceCredentialReferences.id, id)));
    return Number(result[0]?.affectedRows ?? 0) > 0;
  },
};
