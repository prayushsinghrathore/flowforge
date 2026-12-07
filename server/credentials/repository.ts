import { and, desc, eq } from "drizzle-orm";
import { workspaceCredentialReferences } from "../../drizzle/schema";
import { getDb } from "../db";
import { CredentialReferenceStorageUnavailableError } from "./errors";
import type { HttpCredentialAuthorizationScheme, WorkspaceCredentialReference, WorkspaceCredentialReferenceStatus } from "./types";

type CredentialReferenceRow = typeof workspaceCredentialReferences.$inferSelect;
const localReferences = new Map<string, CredentialReferenceRow>();
const localOnly = () => process.env.NODE_ENV !== "production" && !process.env.DATABASE_URL;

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
    if (localOnly()) return Array.from(localReferences.values())
      .filter(row => row.workspaceId === workspaceId)
      .sort((left, right) => right.createdAt.getTime() - left.createdAt.getTime())
      .map(toReference);
    const db = await database();
    const rows = await db.select().from(workspaceCredentialReferences).where(eq(workspaceCredentialReferences.workspaceId, workspaceId)).orderBy(desc(workspaceCredentialReferences.createdAt), desc(workspaceCredentialReferences.id));
    return rows.map(toReference);
  },
  async find(workspaceId, id) {
    if (localOnly()) {
      const row = localReferences.get(id);
      return row?.workspaceId === workspaceId ? toReference(row) : undefined;
    }
    const db = await database();
    const [row] = await db.select().from(workspaceCredentialReferences).where(and(eq(workspaceCredentialReferences.workspaceId, workspaceId), eq(workspaceCredentialReferences.id, id))).limit(1);
    return row ? toReference(row) : undefined;
  },
  async create(input) {
    if (localOnly()) {
      const now = new Date();
      const row: CredentialReferenceRow = { ...input, status: "approved", createdAt: now, updatedAt: now };
      localReferences.set(row.id, row);
      return toReference(row);
    }
    const db = await database();
    const createdAt = new Date();
    await db.insert(workspaceCredentialReferences).values({ ...input, status: "approved", createdAt, updatedAt: createdAt });
    return { ...input, status: "approved", createdAt: createdAt.toISOString(), updatedAt: createdAt.toISOString() };
  },
  async setStatus(workspaceId, id, status) {
    if (localOnly()) {
      const row = localReferences.get(id);
      if (!row || row.workspaceId !== workspaceId) return false;
      localReferences.set(id, { ...row, status, updatedAt: new Date() });
      return true;
    }
    const db = await database();
    const result = await db.update(workspaceCredentialReferences).set({ status, updatedAt: new Date() }).where(and(eq(workspaceCredentialReferences.workspaceId, workspaceId), eq(workspaceCredentialReferences.id, id)));
    return Number(result[0]?.affectedRows ?? 0) > 0;
  },
};
