import { type RuntimeValue, type RuntimeVariables } from "./types";

export class RuntimeVariableError extends Error {
  constructor(public readonly code: "RUNTIME_VARIABLE_MISSING" | "RUNTIME_VARIABLE_INVALID" | "RUNTIME_VARIABLE_CIRCULAR", message: string) { super(message); this.name = "RuntimeVariableError"; }
}

const pathPattern = /^[A-Za-z_][A-Za-z0-9_]*(?:\.[A-Za-z_][A-Za-z0-9_]*)*$/;

function clone(value: RuntimeValue): RuntimeValue {
  if (Array.isArray(value)) return Object.freeze(value.map(clone));
  if (value && typeof value === "object") return Object.freeze(Object.fromEntries(Object.entries(value).map(([key, item]) => [key, clone(item)])) as { [key: string]: RuntimeValue });
  return value;
}

export function createRuntimeVariables(input: Readonly<Record<string, unknown>>, additional: RuntimeVariables = {}): RuntimeVariables {
  const normalizedInput = toRuntimeValue(input, "input") as Readonly<Record<string, RuntimeValue>>;
  const records = Object.entries({ ...normalizedInput, input: normalizedInput, ...additional }).map(([key, value]) => [key, toRuntimeValue(value, key)] as const);
  return Object.freeze(Object.fromEntries(records));
}

export function toRuntimeValue(value: unknown, path = "value"): RuntimeValue {
  if (value === null || typeof value === "string" || typeof value === "number" || typeof value === "boolean") return value;
  if (Array.isArray(value)) return Object.freeze(value.map((item, index) => toRuntimeValue(item, `${path}[${index}]`)));
  if (value && typeof value === "object") return Object.freeze(Object.fromEntries(Object.entries(value).map(([key, item]) => [key, toRuntimeValue(item, `${path}.${key}`)])) as { [key: string]: RuntimeValue });
  throw new RuntimeVariableError("RUNTIME_VARIABLE_INVALID", `${path} must be a string, number, boolean, object, array, or null`);
}

export function resolveVariable(variables: RuntimeVariables, expression: string): RuntimeValue {
  if (!pathPattern.test(expression)) throw new RuntimeVariableError("RUNTIME_VARIABLE_INVALID", `Variable expression '${expression}' is invalid`);
  const [root, ...path] = expression.split(".");
  let value: RuntimeValue | undefined = variables[root];
  for (const segment of path) {
    if (!value || typeof value !== "object" || Array.isArray(value) || !(segment in value)) { value = undefined; break; }
    value = (value as Readonly<Record<string, RuntimeValue>>)[segment];
  }
  if (value === undefined) throw new RuntimeVariableError("RUNTIME_VARIABLE_MISSING", `Variable '${expression}' is not available in this runtime context`);
  return value;
}

export function assignRuntimeVariable(variables: RuntimeVariables, name: string, value: unknown): RuntimeVariables {
  if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(name)) throw new RuntimeVariableError("RUNTIME_VARIABLE_INVALID", `Variable name '${name}' is invalid`);
  return Object.freeze({ ...variables, [name]: clone(toRuntimeValue(value, name)) });
}
