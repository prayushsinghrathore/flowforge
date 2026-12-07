import type { NextFunction, Request, Response } from "express";
import { WorkflowStorageUnavailableError } from "../workflows/repository";
import { AccountExistsError, AuthenticationRequiredError, IdentityValidationError, InvitationConflictError, InvitationExpiredError, InvitationNotFoundError, InvalidCredentialsError, OwnershipProtectionError, WorkspaceForbiddenError, WorkspaceNotFoundError, WorkspacePermissionError, WorkspaceValidationError } from "./errors";
import { MfaInvalidCodeError, MfaRequiredError } from "./mfa";

export function identityApiErrorHandler(error: unknown, _request: Request, response: Response, next: NextFunction) {
  if (response.headersSent) return next(error);
  if (error instanceof IdentityValidationError || error instanceof WorkspaceValidationError) return response.status(400).json({ error: { code: "IDENTITY_VALIDATION_ERROR", message: error.message, issues: error.issues } });
  if (error instanceof AccountExistsError) return response.status(409).json({ error: { code: "ACCOUNT_EXISTS", message: error.message } });
  if (error instanceof InvalidCredentialsError) return response.status(401).json({ error: { code: "INVALID_CREDENTIALS", message: error.message } });
  if (error instanceof MfaRequiredError) return response.status(401).json({ error: { code: "MFA_REQUIRED", message: error.message, mfaRequired: true } });
  if (error instanceof MfaInvalidCodeError) return response.status(401).json({ error: { code: "MFA_INVALID", message: error.message, mfaRequired: true } });
  if (error instanceof AuthenticationRequiredError) return response.status(401).json({ error: { code: "AUTHENTICATION_REQUIRED", message: error.message } });
  if (error instanceof WorkspaceForbiddenError) return response.status(403).json({ error: { code: "WORKSPACE_FORBIDDEN", message: error.message } });
  if (error instanceof WorkspacePermissionError) return response.status(403).json({ error: { code: "WORKSPACE_PERMISSION_DENIED", message: error.message } });
  if (error instanceof WorkspaceNotFoundError) return response.status(404).json({ error: { code: "WORKSPACE_NOT_FOUND", message: error.message } });
  if (error instanceof InvitationNotFoundError) return response.status(404).json({ error: { code: "INVITATION_NOT_FOUND", message: error.message } });
  if (error instanceof InvitationConflictError) return response.status(409).json({ error: { code: "INVITATION_CONFLICT", message: error.message } });
  if (error instanceof InvitationExpiredError) return response.status(410).json({ error: { code: "INVITATION_EXPIRED", message: error.message } });
  if (error instanceof OwnershipProtectionError) return response.status(409).json({ error: { code: "OWNERSHIP_PROTECTED", message: error.message } });
  if (error instanceof WorkflowStorageUnavailableError) return response.status(503).json({ error: { code: "IDENTITY_STORAGE_UNAVAILABLE", message: "Workspace persistence is not configured or reachable. Restore the database connection before retrying." } });
  return response.status(500).json({ error: { code: "API_INTERNAL_ERROR", message: "An unexpected API error occurred" } });
}
