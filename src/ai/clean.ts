/** Removes the thinking a reply starts with (Qwen and other models think aloud): `<think>…</think>` blocks at the start, an
 *  unclosed `<think>` (the rest is thinking), and thinking whose `<think>` the chat template already put in the prompt, so
 *  the reply has only the closing `</think>` (Ollama, LM Studio). A `<think>` later in the answer (in a string) stays. */
export function stripThinking(reply: string): string {
  let t = reply.trimStart(), blocks = 0;
  for (;; blocks++) {
    const m = /^<think>/i.exec(t);
    if (!m) break;
    const end = t.search(/<\/think>/i);
    if (end < 0) return '';
    t = t.slice(end + '</think>'.length).trimStart();
  }
  const close = t.search(/<\/think>/i);
  if (!blocks && close >= 0 && !/<think>/i.test(t.slice(0, close))) t = t.slice(close + '</think>'.length);
  return t.trim();
}

/** The thinking of a reply that has nothing else (see answerText in the backends), else null. */
export function thinkingOnly(reply: string): string | null {
  if (stripThinking(reply)) return null;
  const m = /<think>([\s\S]*?)(?:<\/think>|$)/i.exec(reply) ?? /^([\s\S]*?)<\/think>/i.exec(reply);
  return m && m[1].trim() ? m[1].trim() : null;
}
