export const HTTP_CREDENTIAL_AUTHORIZATION_SCHEMES = ["none", "bearer", "basic", "api_key", "custom_header", "oauth2"] as const;
export type HttpCredentialAuthorizationScheme = typeof HTTP_CREDENTIAL_AUTHORIZATION_SCHEMES[number];
export type WorkspaceCredentialReferenceStatus = "approved" | "revoked";
export type CreateCredentialReferenceInput = Readonly<{ label: string; authorizationScheme: HttpCredentialAuthorizationScheme }>;
export type WorkspaceCredentialReference = Readonly<{ id: string; workspaceId: string; label: string; authorizationScheme: HttpCredentialAuthorizationScheme; status: WorkspaceCredentialReferenceStatus; createdByUserId: number; createdAt: string; updatedAt: string }>;
