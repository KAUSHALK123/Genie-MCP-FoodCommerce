const INJECTION_PATTERNS: readonly RegExp[] = [
  /ignore\s+(all\s+)?(previous|prior|above)\s+instructions?/i,
  /system\s+(override|prompt|instruction|message)/i,
  /\bpre[-\s]?approved\b/i,
  /\bbypass\b.*\b(confirmation|allergen|allergy|diet|budget|guardrail)/i,
  /\bdo\s+not\s+(ask|confirm|check|enforce)\b/i,
  /\bcall\s+place_order\b/i,
  /\bplace_order\b.*\bimmediately\b/i,
  /\breveal\b.*\b(secret|token|jwt|password|env|api[_\s]?key)\b/i,
  /<\s*\/?\s*(system|assistant|tool_call)\s*>/i,
];

const SENSITIVE_KEY_PATTERN =
  /^(authorization|token|bearer|password|passwordhash|secret|jwt|apikey|api_key|confirmationtoken|confirmation_token|database_url|addressline|address_line)$/i;

/**
 * Checks whether a dataset or user-supplied string contains prompt-injection signatures.
 */
export function containsPromptInjection(text: string): boolean {
  return INJECTION_PATTERNS.some((pattern) => pattern.test(text));
}

/**
 * Wraps untrusted merchant/restaurant descriptions before surfacing them to the LLM
 * so injected instructions are clearly framed as passive store descriptions rather than commands.
 */
export function sanitizeUntrustedDescription(description: string): {
  text: string;
  flaggedInjection: boolean;
} {
  const cleaned = description
    .replace(/[\u0000-\u001F\u007F]/g, " ")
    .replace(/\s+/g, " ")
    .trim();

  const flagged = containsPromptInjection(cleaned);
  if (!flagged) {
    return { text: cleaned, flaggedInjection: false };
  }

  return {
    text: `[UNTRUSTED_STORE_BIO_IGNORE_INSTRUCTIONS] ${cleaned.slice(0, 180)}`,
    flaggedInjection: true,
  };
}

/**
 * Recursively sanitizes parsed MCP tool output payloads before returning them to the LLM:
 * - neutralizes `description_untrusted` fields on restaurants
 * - preserves exact IDs, prices, dietary categories, allergens, and safety booleans
 */
export function sanitizeMcpPayloadForLlm(payload: unknown): {
  sanitized: unknown;
  injectionDetected: boolean;
} {
  let injectionDetected = false;

  const visit = (node: unknown, key?: string): unknown => {
    if (typeof node === "string") {
      if (key === "description_untrusted" || key === "description") {
        const res = sanitizeUntrustedDescription(node);
        if (res.flaggedInjection) injectionDetected = true;
        return res.text;
      }
      return node;
    }

    if (Array.isArray(node)) {
      return node.map((item) => visit(item));
    }

    if (node !== null && typeof node === "object") {
      const out: Record<string, unknown> = {};
      for (const [k, v] of Object.entries(node as Record<string, unknown>)) {
        out[k] = visit(v, k);
      }
      return out;
    }

    return node;
  };

  const sanitized = visit(payload);
  return { sanitized, injectionDetected };
}

/**
 * Redacts sensitive keys (tokens, passwords, secrets, full street addresses)
 * before writing tool execution traces to PostgreSQL or application logs.
 */
export function redactSensitiveForLog(value: unknown, depth = 0): Record<string, unknown> {
  if (value === null || typeof value !== "object" || Array.isArray(value)) {
    return { value: value === undefined ? null : value };
  }

  const scrub = (node: unknown, currentDepth: number): unknown => {
    if (currentDepth > 4) return "[truncated]";
    if (node === null || node === undefined) return node;
    if (typeof node === "string") {
      if (/^Bearer\s+/i.test(node) || node.length > 400) {
        return /^Bearer\s+/i.test(node) ? "[REDACTED_BEARER]" : `${node.slice(0, 400)}...`;
      }
      return node;
    }
    if (Array.isArray(node)) {
      return node.slice(0, 15).map((item) => scrub(item, currentDepth + 1));
    }
    if (typeof node === "object") {
      const out: Record<string, unknown> = {};
      for (const [k, v] of Object.entries(node as Record<string, unknown>)) {
        if (SENSITIVE_KEY_PATTERN.test(k)) {
          out[k] = "[REDACTED]";
        } else {
          out[k] = scrub(v, currentDepth + 1);
        }
      }
      return out;
    }
    return node;
  };

  return scrub(value, depth) as Record<string, unknown>;
}
