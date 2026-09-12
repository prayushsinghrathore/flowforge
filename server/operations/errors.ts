export class OperationsValidationError extends Error {
  constructor(public readonly issues: readonly string[]) {
    super("Operations input is invalid");
    this.name = "OperationsValidationError";
  }
}

export class OperationsNotFoundError extends Error {
  constructor(message = "Operations record not found") {
    super(message);
    this.name = "OperationsNotFoundError";
  }
}

export class OperationsStorageUnavailableError extends Error {
  constructor() {
    super("Operations storage is unavailable");
    this.name = "OperationsStorageUnavailableError";
  }
}
