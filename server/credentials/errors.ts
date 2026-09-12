export class CredentialReferenceValidationError extends Error {
  constructor(public readonly issues: readonly string[]) { super("Credential reference is invalid"); }
}
export class CredentialReferenceNotFoundError extends Error {
  constructor(id: string) { super(`Credential reference '${id}' was not found`); }
}
export class CredentialReferenceStorageUnavailableError extends Error {
  constructor() { super("Credential reference storage is unavailable"); }
}
