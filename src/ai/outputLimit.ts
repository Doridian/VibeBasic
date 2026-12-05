// The output limit a server names when it refuses max_tokens. Cloud APIs cap the answer far below the budgets VibeBasic
// sends (DeepSeek 8K, many OpenAI models 16K), and answer a larger max_tokens with HTTP 400 instead of lowering it.

/**
 * The largest max_tokens the server says it takes, from its 400/422 about max_tokens; undefined for any other error or
 * when the message names no limit. Shapes seen:
 * - DeepSeek: "Invalid max_tokens value, the valid range of max_tokens is [1, 8192]"
 * - OpenAI: "max_tokens is too large: 65536. This model supports at most 16384 completion tokens, whereas you provided 65536."
 * - Groq and others: "`max_tokens` must be less than or equal to `32768`", "max_tokens must be <= 8192"
 * - Anthropic style: "max_tokens: 65536 > 8192, which is the maximum allowed number of output tokens"
 * - vLLM: "... is too large: 65536. This model's maximum context length is 32768 tokens and your request has 1200 input
 *   tokens (65536 > 32768 - 1200)."
 */
export function serverOutputLimit(message: string): number | undefined {
  if (!/\b(400|422)\b/.test(message) || !/max_tokens|max_completion_tokens|max_new_tokens|output tokens|completion tokens/i.test(message)) return undefined;
  const num = (s: string) => Number(s.replace(/[,_]/g, ''));
  const n = '(\\d[\\d,_]*)';
  const context = new RegExp(`\\(\\s*${n}\\s*>\\s*${n}\\s*-\\s*${n}\\s*\\)`).exec(message);
  if (context) return valid(num(context[2]) - num(context[3]));
  const patterns = [
    new RegExp(`range of \\S+ is \\[\\s*\\d+\\s*,\\s*${n}\\s*\\]`, 'i'),
    new RegExp(`at most \`?${n}`, 'i'),
    new RegExp(`less than or equal to \`?${n}`, 'i'),
    new RegExp(`<=\\s*\`?${n}`),
    new RegExp(`${n}\\s*>\\s*${n},? which is the maximum`, 'i'),
    new RegExp(`maximum (?:allowed |value |of |is |allowed value is |output tokens? (?:is |of )?)*:?\\s*\`?${n}`, 'i'),
  ];
  for (const p of patterns) {
    const m = p.exec(message);
    if (m) return valid(num(m[m.length - 1]));
  }
  return undefined;
}

const valid = (x: number): number | undefined => Number.isFinite(x) && x >= 1 ? Math.floor(x) : undefined;

/** "baseUrl|model" → the output limit its server named in this session. */
const limits = new Map<string, number>();

/** The limit learnt for this server and model, if any. */
export const learnedOutputLimit = (server: string): number | undefined => limits.get(server);

/**
 * Learns the limit from a refused request that sent `sent` tokens: the lower limit to retry with, or undefined when the
 * message names none or it would not be lower (so a retry could not help).
 */
export function retryOutputLimit(server: string, sent: number, message: string): number | undefined {
  const limit = serverOutputLimit(message);
  if (limit === undefined || limit >= sent) return undefined;
  limits.set(server, limit);
  return limit;
}

/** Forgets every learnt limit (tests). */
export const resetOutputLimits = (): void => limits.clear();
