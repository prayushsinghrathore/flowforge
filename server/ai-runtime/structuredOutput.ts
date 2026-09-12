import type { JsonSchema, JsonValidationResult } from "./types";

export class StructuredOutputValidationError extends Error {
  constructor(public readonly schema: JsonSchema, public readonly receivedOutput: string, public readonly errors: readonly string[]) { super(errors.join(" · ") || "Structured output did not match the configured JSON Schema"); this.name = "StructuredOutputValidationError"; }
}

const allowedTypes = new Set(["object", "array", "string", "number", "integer", "boolean"]);
const isRecord = (value: unknown): value is Record<string, unknown> => Boolean(value) && typeof value === "object" && !Array.isArray(value);

export function parseJsonSchema(value: unknown): JsonSchema {
  const source = typeof value === "string" ? JSON.parse(value) : value;
  if (!isRecord(source)) throw new Error("JSON Schema must be an object");
  const type = source.type;
  if (type !== undefined && (typeof type !== "string" || !allowedTypes.has(type))) throw new Error("JSON Schema type must be object, array, string, number, integer, or boolean");
  if (source.required !== undefined && (!Array.isArray(source.required) || source.required.some(item => typeof item !== "string"))) throw new Error("JSON Schema required must be an array of property names");
  if (source.enum !== undefined && (!Array.isArray(source.enum) || source.enum.some(item => !(item === null || ["string", "number", "boolean"].includes(typeof item))))) throw new Error("JSON Schema enum must contain primitive values");
  if (source.properties !== undefined) { if (!isRecord(source.properties)) throw new Error("JSON Schema properties must be an object"); Object.values(source.properties).forEach(parseJsonSchema); }
  if (source.items !== undefined) parseJsonSchema(source.items);
  for (const key of ["minimum", "maximum", "minLength", "maxLength", "minItems", "maxItems"] as const) if (source[key] !== undefined && (typeof source[key] !== "number" || !Number.isFinite(source[key] as number))) throw new Error(`JSON Schema ${key} must be a finite number`);
  if (source.pattern !== undefined) { if (typeof source.pattern !== "string") throw new Error("JSON Schema pattern must be text"); try { new RegExp(source.pattern); } catch { throw new Error("JSON Schema pattern is invalid"); } }
  return source as JsonSchema;
}

export function validateJsonSchema(value: unknown, schema: JsonSchema, path = "$", errors: string[] = []): JsonValidationResult {
  if (schema.enum && !schema.enum.some(item => Object.is(item, value))) errors.push(`${path} must equal one of the configured enum values`);
  if (schema.type === "object") { if (!isRecord(value)) errors.push(`${path} must be an object`); else { for (const required of schema.required ?? []) if (!(required in value)) errors.push(`${path}.${required} is required`); for (const [key, property] of Object.entries(schema.properties ?? {})) if (key in value) validateJsonSchema(value[key], property, `${path}.${key}`, errors); } }
  if (schema.type === "array") { if (!Array.isArray(value)) errors.push(`${path} must be an array`); else { if (schema.minItems !== undefined && value.length < schema.minItems) errors.push(`${path} must contain at least ${schema.minItems} item(s)`); if (schema.maxItems !== undefined && value.length > schema.maxItems) errors.push(`${path} must contain at most ${schema.maxItems} item(s)`); if (schema.items) value.forEach((item, index) => validateJsonSchema(item, schema.items!, `${path}[${index}]`, errors)); } }
  if (schema.type === "string") { if (typeof value !== "string") errors.push(`${path} must be a string`); else { if (schema.minLength !== undefined && value.length < schema.minLength) errors.push(`${path} must have at least ${schema.minLength} characters`); if (schema.maxLength !== undefined && value.length > schema.maxLength) errors.push(`${path} must have at most ${schema.maxLength} characters`); if (schema.pattern && !new RegExp(schema.pattern).test(value)) errors.push(`${path} must match the configured pattern`); } }
  if (schema.type === "number" && (typeof value !== "number" || !Number.isFinite(value))) errors.push(`${path} must be a number`);
  if (schema.type === "integer" && (!Number.isInteger(value))) errors.push(`${path} must be an integer`);
  if ((schema.type === "number" || schema.type === "integer") && typeof value === "number") { if (schema.minimum !== undefined && value < schema.minimum) errors.push(`${path} must be at least ${schema.minimum}`); if (schema.maximum !== undefined && value > schema.maximum) errors.push(`${path} must be at most ${schema.maximum}`); }
  if (schema.type === "boolean" && typeof value !== "boolean") errors.push(`${path} must be a boolean`);
  return { valid: errors.length === 0, errors: Object.freeze(errors) };
}

export function mockValueForSchema(schema: JsonSchema, seed: string): unknown {
  if (schema.enum?.length) return schema.enum[0];
  if (schema.type === "object") return Object.fromEntries(Object.entries(schema.properties ?? {}).map(([key, property]) => [key, mockValueForSchema(property, `${seed}:${key}`)]));
  if (schema.type === "array") { const count = Math.max(1, schema.minItems ?? 0); return Array.from({ length: count }, (_item, index) => mockValueForSchema(schema.items ?? { type: "string" }, `${seed}:${index}`)); }
  if (schema.type === "number" || schema.type === "integer") return schema.minimum ?? (schema.type === "integer" ? 1 : 1.5);
  if (schema.type === "boolean") return true;
  const minimumLength = Math.max(1, schema.minLength ?? 0); const base = `mock-${seed.replace(/[^a-z0-9]/gi, "").slice(0, 12) || "output"}`; return base.length >= minimumLength ? base : `${base}${"x".repeat(minimumLength - base.length)}`;
}
