import type { RevimDocument } from "@revim/core";

export interface ValidationResult {
  valid: boolean;
  errors: string[];
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function validateRevim(value: unknown): ValidationResult {
  const errors: string[] = [];
  if (!isRecord(value)) return { valid: false, errors: ["Document must be a JSON object"] };
  if (value.formatVersion !== "1.0") errors.push("formatVersion must be \"1.0\"");
  if (value.schema !== "https://revim.dev/schemas/revim.schema.json") {
    errors.push("schema must identify the Revim 1.0 schema");
  }
  if (!isRecord(value.project) || typeof value.project.name !== "string") {
    errors.push("project.name must be a string");
  }
  if (!Array.isArray(value.nodes)) errors.push("nodes must be an array");
  if (!Array.isArray(value.relationships)) errors.push("relationships must be an array");

  const nodeIds = new Set<string>();
  if (Array.isArray(value.nodes)) {
    value.nodes.forEach((node, index) => {
      if (!isRecord(node)) {
        errors.push(`nodes[${index}] must be an object`);
        return;
      }
      if (typeof node.id !== "string" || node.id.length === 0) {
        errors.push(`nodes[${index}].id must be a non-empty string`);
      } else if (nodeIds.has(node.id)) {
        errors.push(`Duplicate node id: ${node.id}`);
      } else {
        nodeIds.add(node.id);
      }
      if (typeof node.title !== "string") errors.push(`nodes[${index}].title must be a string`);
      if (!isRecord(node.position) ||
          typeof node.position.x !== "number" ||
          typeof node.position.y !== "number") {
        errors.push(`nodes[${index}].position must contain numeric x and y values`);
      }
    });
  }
  if (Array.isArray(value.relationships)) {
    value.relationships.forEach((relationship, index) => {
      if (!isRecord(relationship)) {
        errors.push(`relationships[${index}] must be an object`);
        return;
      }
      if (typeof relationship.id !== "string") errors.push(`relationships[${index}].id must be a string`);
      if (typeof relationship.source !== "string" || !nodeIds.has(relationship.source)) {
        errors.push(`relationships[${index}].source references an unknown node`);
      }
      if (typeof relationship.target !== "string" || !nodeIds.has(relationship.target)) {
        errors.push(`relationships[${index}].target references an unknown node`);
      }
    });
  }
  return { valid: errors.length === 0, errors };
}

export function parseRevim(text: string): RevimDocument {
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch (error) {
    throw new Error(`Invalid JSON: ${(error as Error).message}`);
  }
  const result = validateRevim(value);
  if (!result.valid) throw new Error(`Invalid Revim document:\n- ${result.errors.join("\n- ")}`);
  return value as RevimDocument;
}

function stable(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(stable);
  if (isRecord(value)) {
    return Object.keys(value).sort().reduce<Record<string, unknown>>((result, key) => {
      result[key] = stable(value[key]);
      return result;
    }, {});
  }
  return value;
}

export function serializeRevim(document: RevimDocument): string {
  const result = validateRevim(document);
  if (!result.valid) throw new Error(`Invalid Revim document:\n- ${result.errors.join("\n- ")}`);
  return `${JSON.stringify(stable(document), null, 2)}\n`;
}

export function createEmptyRevim(projectName: string): RevimDocument {
  return {
    schema: "https://revim.dev/schemas/revim.schema.json",
    formatVersion: "1.0",
    project: { name: projectName },
    nodes: [],
    relationships: [],
    views: []
  };
}
