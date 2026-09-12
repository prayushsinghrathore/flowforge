import type { ExecutionIssue, WorkflowNode } from "@flowforge/common";
import { randomUUID } from "node:crypto";
import { CredentialReferenceNotFoundError, CredentialReferenceValidationError } from "./errors";
import { credentialReferenceRepository, type CredentialReferenceRepository } from "./repository";
import { HTTP_CREDENTIAL_AUTHORIZATION_SCHEMES, type CreateCredentialReferenceInput, type WorkspaceCredentialReference } from "./types";

function normalizeInput(input: unknown): CreateCredentialReferenceInput {
  const value = input && typeof input === "object" && !Array.isArray(input) ? input as Record<string, unknown> : {};
  const label = typeof value.label === "string" ? value.label.trim() : "";
  const authorizationScheme = typeof value.authorizationScheme === "string" ? value.authorizationScheme : "";
  const issues = [
    ...(label.length < 1 || label.length > 120 ? ["Credential reference label must be between 1 and 120 characters"] : []),
    ...(!HTTP_CREDENTIAL_AUTHORIZATION_SCHEMES.includes(authorizationScheme as typeof HTTP_CREDENTIAL_AUTHORIZATION_SCHEMES[number]) ? ["Credential reference authorization scheme is invalid"] : []),
    ...Object.keys(value).filter(key => key !== "label" && key !== "authorizationScheme").map(key => `${key} cannot be stored; use an external secret manager when a real transport is introduced`),
  ];
  if (issues.length) throw new CredentialReferenceValidationError(issues);
  return { label, authorizationScheme: authorizationScheme as CreateCredentialReferenceInput["authorizationScheme"] };
}

export class CredentialReferenceService {
  constructor(private readonly references: CredentialReferenceRepository = credentialReferenceRepository) {}
  async list(workspaceId: string) { return this.references.list(workspaceId); }
  async create(workspaceId: string, actorUserId: number, input: unknown) { return this.references.create({ id: randomUUID(), workspaceId, createdByUserId: actorUserId, ...normalizeInput(input) }); }
  async revoke(workspaceId: string, id: string) {
    const changed = await this.references.setStatus(workspaceId, id, "revoked");
    if (!changed) throw new CredentialReferenceNotFoundError(id);
  }
  async validateHttpReferences(workspaceId: string, nodes: readonly WorkflowNode[]): Promise<readonly ExecutionIssue[]> {
    const requested = nodes.flatMap(node => node.type === "integration.http" && typeof node.configuration.credentialReferenceId === "string" && node.configuration.credentialReferenceId.trim() ? [{ nodeId: node.id, id: node.configuration.credentialReferenceId.trim() }] : []);
    if (!requested.length) return [];
    const references = new Map((await this.references.list(workspaceId)).map(reference => [reference.id, reference]));
    return requested.flatMap(request => {
      const reference = references.get(request.id);
      if (!reference) return [{ code: "HTTP_CREDENTIAL_REFERENCE_UNKNOWN", message: "HTTP credential reference is not available in this workspace", nodeId: request.nodeId }];
      if (reference.status !== "approved") return [{ code: "HTTP_CREDENTIAL_REFERENCE_REVOKED", message: "HTTP credential reference is no longer approved", nodeId: request.nodeId }];
      return [];
    });
  }
  async approvedReference(workspaceId: string, id: string): Promise<WorkspaceCredentialReference | undefined> {
    const reference = await this.references.find(workspaceId, id);
    return reference?.status === "approved" ? reference : undefined;
  }
}
