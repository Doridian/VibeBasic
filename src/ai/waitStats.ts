// The live numbers beside the animation in the AI waiting dialog: what the AI is doing, how long it took to start, how fast it
// writes, how much of the output budget it used, and where the server is (this PC, the LAN or the internet) with its HTTP
// ping. Token counts while the reply streams are counted from the streamed pieces (about one token each on vLLM, Ollama and
// llama.cpp), shown with "≈"; the server's exact counts replace them when it sends them at the end.
import { h } from '../ui98/dom';
import type { AnswerProgress } from './progress';
import type { AiUsage } from './sse';

/** What the dialog knows about the server and the request (the same for every round of one conversation). */
export interface WaitInfo {
  baseUrl: string;
  /** The output budget (max_tokens) of the request, when known. */
  maxTokens?: number;
  /** The HTTP round trip to the server in ms (null when it could not be measured); asked once per conversation. */
  ping?: () => Promise<number | null>;
}

export type HostKind = 'this PC' | 'LAN' | 'internet';

/** Where the server at `baseUrl` is: this PC (localhost), the LAN (a private address or a .local/.lan name), else the internet. */
export function hostKind(baseUrl: string): HostKind {
  let host: string;
  try { host = new URL(baseUrl).hostname.toLowerCase().replace(/^\[|\]$/g, ''); } catch { return 'internet'; }
  if (host === 'localhost' || host === '::1' || /^127\./.test(host) || host.endsWith('.localhost')) return 'this PC';
  if (/^10\./.test(host) || /^192\.168\./.test(host) || /^172\.(1[6-9]|2\d|3[01])\./.test(host) || /^169\.254\./.test(host)
    || /^f[cd][0-9a-f]{2}:/.test(host) || /^fe80:/.test(host) || /\.(local|lan|home|internal)$/.test(host) || !host.includes('.')) return 'LAN';
  return 'internet';
}

/** The host part of a base URL ("192.168.1.50:8000"), for the dialog. */
export function hostLabel(baseUrl: string): string {
  try { return new URL(baseUrl).host; } catch { return baseUrl; }
}

const n = (v: number) => Math.round(v).toLocaleString('en-US');
const secs = (ms: number) => (ms < 10_000 ? `${(ms / 1000).toFixed(1)} s` : `${Math.round(ms / 1000)} s`);

/** The counts the dialog keeps while a reply streams in. */
export class StreamStats {
  thinking = 0;
  answer = 0;
  firstAt: number | null = null;
  usage: AiUsage | undefined;
  constructor(readonly t0: number) {}
  add(kind: 'content' | 'reasoning', now: number): void {
    if (this.firstAt === null) this.firstAt = now;
    if (kind === 'content') this.answer++; else this.thinking++;
  }
  /** Tokens per second since the first token (null before the second second of output). */
  rate(now: number): number | null {
    if (this.firstAt === null) return null;
    const ms = now - this.firstAt;
    const out = this.usage?.completionTokens ?? this.thinking + this.answer;
    return ms >= 500 && out > 0 ? (out * 1000) / ms : null;
  }
  /** The lines of the panel at `now`. */
  lines(now: number, info?: WaitInfo, ping?: number | null, progress?: AnswerProgress | null): [string, string][] {
    const phase = this.firstAt === null ? 'Waiting for the first token' : this.answer ? 'Writing the answer' : 'Thinking';
    const elapsed = now - this.t0;
    const first = this.firstAt === null ? '' : ` (first token after ${secs(this.firstAt - this.t0)})`;
    const rate = this.rate(now);
    const exact = !!this.usage;
    const out = this.usage?.completionTokens ?? this.thinking + this.answer;
    const split = exact
      ? `${n(out)}${this.usage?.reasoningTokens !== undefined ? ` (${n(this.usage.reasoningTokens)} thinking)` : ''}`
      : `≈ ${n(this.thinking)} thinking, ${n(this.answer)} answer`;
    const rows: [string, string][] = [
      ['Now:', phase],
      ['Time:', `${secs(elapsed)}${first}`],
      ['Speed:', rate === null ? '-' : `${exact ? '' : '≈ '}${rate.toFixed(1)} tokens/s`],
      ['Tokens:', split],
    ];
    // what the answer holds so far and where it is (progress.ts), once it has started
    if (progress) rows.push(['Answer:', progress.sofar], ['At:', progress.at]);
    if (info?.maxTokens) rows.push(['Budget:', `${Math.min(100, (out / info.maxTokens) * 100).toFixed(out / info.maxTokens < 0.1 ? 1 : 0)} % of ${n(info.maxTokens)} used`]);
    if (this.usage) rows.push(['Prompt:', `${n(this.usage.promptTokens)} tokens${this.usage.cachedTokens !== undefined ? ` (${n(this.usage.cachedTokens)} cached)` : ''}`]);
    if (info) rows.push(['Server:', `${hostLabel(info.baseUrl)} (${hostKind(info.baseUrl)})${ping === undefined || ping === null ? '' : ` · ping ${ping < 1 ? '<1' : n(ping)} ms`}`]);
    return rows;
  }
}

/** The most rows StreamStats.lines gives: Now, Time, Speed, Tokens, Answer, At, Budget, Prompt and Server. */
export const STATS_ROWS = 9;
const ROW_PX = 13, PAD_PX = 3;

/**
 * The panel: a sunken grey box of label and value rows, refreshed by `update`. It is as tall as all STATS_ROWS from the
 * start, so the rows that come later (the answer's progress, the prompt size) do not make it grow: it did, and with it the
 * animation stretched beside it (which then drew its scene again) and the whole waiting dialog.
 */
export function statsPanel(): { el: HTMLElement; update(rows: [string, string][]): void } {
  const el = h('div', {
    class: 'ai-wait-stats', 'aria-live': 'off',
    style: `flex:1 1 auto;min-width:240px;height:${STATS_ROWS * ROW_PX + 2 * PAD_PX}px;box-sizing:border-box;padding:${PAD_PX}px 6px;overflow:hidden;align-self:flex-start;`
      + `display:grid;grid-template-columns:auto 1fr;column-gap:6px;align-content:start;font-size:11px;line-height:${ROW_PX}px;`
      + 'box-shadow:inset -1px -1px #fff,inset 1px 1px #808080',
  });
  let shown = '';
  return {
    el,
    update(rows) {
      const key = rows.map(r => r.join('\t')).join('\n');
      if (key === shown) return;
      shown = key;
      el.replaceChildren(...rows.flatMap(([k, v]) => [h('span', { style: 'color:#404040;white-space:nowrap' }, k), h('span', { style: 'white-space:nowrap;overflow:hidden;text-overflow:ellipsis' }, v)]));
    },
  };
}

/** One HTTP round trip to the server (GET /models), at most once per `key` for a minute. */
const pings = new Map<string, { at: number; ms: Promise<number | null> }>();
export function pingOnce(key: string, probe: () => Promise<unknown>): Promise<number | null> {
  const hit = pings.get(key);
  if (hit && Date.now() - hit.at < 60_000) return hit.ms;
  const t0 = performance.now();
  const ms = Promise.resolve().then(probe).then(() => performance.now() - t0, () => null);
  pings.set(key, { at: Date.now(), ms });
  return ms;
}
