export class IdentityValidationError extends Error { constructor(public readonly issues: readonly string[]) { super("Identity input is invalid"); this.name = "IdentityValidationError"; } }
export class AccountExistsError extends Error { constructor() { super("This account could not be created"); this.name = "AccountExistsError"; } }
export class InvalidCredentialsError extends Error { constructor() { super("Invalid email or password"); this.name = "InvalidCredentialsError"; } }
export class AuthenticationRequiredError extends Error { constructor() { super("Authentication is required"); this.name = "AuthenticationRequiredError"; } }
export class WorkspaceForbiddenError extends Error { constructor() { super("You are not authorized for this workspace"); this.name = "WorkspaceForbiddenError"; } }
export class WorkspaceNotFoundError extends Error { constructor() { super("Workspace not found"); this.name = "WorkspaceNotFoundError"; } }
export class WorkspaceValidationError extends Error { constructor(public readonly issues: readonly string[]) { super("Workspace input is invalid"); this.name = "WorkspaceValidationError"; } }
export class WorkspacePermissionError extends Error { constructor() { super("Your workspace role does not permit this action"); this.name = "WorkspacePermissionError"; } }
export class InvitationNotFoundError extends Error { constructor() { super("Invitation not found"); this.name = "InvitationNotFoundError"; } }
export class InvitationConflictError extends Error { constructor() { super("An active invitation already exists for this address"); this.name = "InvitationConflictError"; } }
export class InvitationExpiredError extends Error { constructor() { super("Invitation has expired"); this.name = "InvitationExpiredError"; } }
export class OwnershipProtectionError extends Error { constructor(message = "This workspace must retain at least one owner") { super(message); this.name = "OwnershipProtectionError"; } }
