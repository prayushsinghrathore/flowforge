import { type RenderedPrompt, type RuntimeVariables } from "./types";
import { resolveVariable, RuntimeVariableError } from "./variables";

export class PromptTemplateError extends Error {
  constructor(public readonly code: "PROMPT_TEMPLATE_INVALID" | "PROMPT_VARIABLE_MISSING", message: string) { super(message); this.name = "PromptTemplateError"; }
}

const expression = /(?<!\\)\{\{\s*([^{}]+?)\s*\}\}/g;

export function templateExpressions(template: string): readonly string[] {
  if (typeof template !== "string") throw new PromptTemplateError("PROMPT_TEMPLATE_INVALID", "Prompt template must be text");
  expression.lastIndex = 0;
  const values: string[] = [];
  let match: RegExpExecArray | null;
  while ((match = expression.exec(template))) {
    const value = match[1]!.trim();
    if (!value) throw new PromptTemplateError("PROMPT_TEMPLATE_INVALID", "Prompt template contains an empty variable expression");
    values.push(value);
  }
  if (template.includes("{{") && !expression.test(template.replace(/\\\{\{/g, ""))) {
    const balanced = (template.match(/\{\{/g) ?? []).length === (template.match(/\}\}/g) ?? []).length;
    if (!balanced) throw new PromptTemplateError("PROMPT_TEMPLATE_INVALID", "Prompt template contains an unclosed variable expression");
  }
  expression.lastIndex = 0;
  return Object.freeze(Array.from(new Set(values)));
}

function text(value: unknown) { return typeof value === "string" ? value : JSON.stringify(value); }

export function renderTemplate(template: string, variables: RuntimeVariables): Readonly<{ value: string; variables: readonly string[] }> {
  const used = templateExpressions(template);
  try {
    const value = template.replace(expression, (_whole, source: string) => text(resolveVariable(variables, source.trim()))).replace(/\\\{\{/g, "{{");
    return { value, variables: used };
  } catch (error) {
    if (error instanceof RuntimeVariableError && error.code === "RUNTIME_VARIABLE_MISSING") throw new PromptTemplateError("PROMPT_VARIABLE_MISSING", error.message);
    throw error;
  }
}

export function renderPrompt(systemPrompt: string, userPrompt: string, variables: RuntimeVariables): RenderedPrompt {
  const system = renderTemplate(systemPrompt, variables); const user = renderTemplate(userPrompt, variables);
  return { systemPrompt: system.value, userPrompt: user.value, variables: Object.freeze(Array.from(new Set(system.variables.concat(user.variables)))) };
}
