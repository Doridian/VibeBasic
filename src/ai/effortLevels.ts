// The Effort choice of Ask AI and the AI Wizard: one setting for how hard the AI works on a request. Besides the thinking level
// (how long the model thinks in one answer) it sets how many check-and-fix rounds may follow an answer the local checks
// complain about, whether the model reviews a clean answer against the request before it is shown, and how many fixes the
// wizard's try-and-fix may make. Normal is VibeBasic as it was before Effort existed.
import type { EffortLevel, Thinking } from './types';

export type { EffortLevel };

export interface EffortProfile {
  /** The thinking level; undefined: as in Tools > Options > AI. A thinking level picked in the Ask AI dialog wins. */
  thinking?: Thinking;
  /** The least output budget (thinking at xhigh needs room); undefined: as in Options. */
  minTokens?: number;
  /** The most check-and-fix rounds after an answer with problems. Rounds stop early when one does not get better. */
  repairRounds: number;
  /** Review rounds for an answer without problems: the model checks it against the request and answers OK or a corrected one. */
  reviewRounds: number;
  /** Whether "Fast follow-up rounds" (Options) may make the follow-up rounds think low. */
  fastFollowUp: boolean;
  /** The most fixes of the AI Wizard's try-and-fix (and Tools > Run, Test and Fix). */
  runFixRounds: number;
  /** AI Wizard: plan the program (controls, events, test cases) before it is built, and run the test cases afterwards. */
  plan: boolean;
  /** Answers written at once for the first request; the one the checks like best goes on (1: just one). */
  candidates: number;
  /** Form mode: the review round gets a picture of the proposed form (when the model can see). */
  pictureReview: boolean;
}

export const EFFORT_LEVELS: EffortLevel[] = ['quick', 'normal', 'thorough', 'max'];
export const EFFORT_LABELS: Record<EffortLevel, string> = {
  quick: 'Quick', normal: 'Normal', thorough: 'Thorough', max: 'Maximum',
};
export const EFFORT_HINTS: Record<EffortLevel, string> = {
  quick: 'Low thinking and one repair round: fast, for small changes.',
  normal: 'The thinking level from Options and one repair round.',
  thorough: 'Extra high thinking, up to 3 repair rounds, then the AI reviews its answer (and a picture of the form) against your request. The AI Wizard plans first and tests the program. Several times slower.',
  max: 'As Thorough, but 3 answers are written at once and the best goes on, with up to 5 repair rounds and two reviews. The slowest; a server that runs one request at a time takes three times as long.',
};

export const EFFORT_PROFILES: Record<EffortLevel, EffortProfile> = {
  quick: { thinking: 'low', repairRounds: 1, reviewRounds: 0, fastFollowUp: true, runFixRounds: 3, plan: false, candidates: 1, pictureReview: false },
  normal: { repairRounds: 1, reviewRounds: 0, fastFollowUp: true, runFixRounds: 3, plan: false, candidates: 1, pictureReview: false },
  thorough: { thinking: 'xhigh', minTokens: 131072, repairRounds: 3, reviewRounds: 1, fastFollowUp: false, runFixRounds: 5, plan: true, candidates: 1, pictureReview: true },
  max: { thinking: 'xhigh', minTokens: 262144, repairRounds: 5, reviewRounds: 2, fastFollowUp: false, runFixRounds: 6, plan: true, candidates: 3, pictureReview: true },
};

export const effortProfile = (level: EffortLevel | undefined): EffortProfile => EFFORT_PROFILES[level ?? 'normal'] ?? EFFORT_PROFILES.normal;

/**
 * The settings for a request at `level`: its thinking level (unless the user picked one for this request) and at least its
 * output budget. The budget is still lowered to the model's limit when it is sent (outputCap).
 */
export function withEffort<S extends { thinking: Thinking; maxTokens?: number; effort?: EffortLevel }>(s: S, level: EffortLevel | undefined, pickedThinking?: Thinking): S {
  const p = effortProfile(level);
  const thinking = pickedThinking ?? p.thinking ?? s.thinking;
  const maxTokens = p.minTokens ? Math.max(p.minTokens, s.maxTokens ?? 0) : s.maxTokens;
  return { ...s, effort: level ?? 'normal', thinking, ...(maxTokens ? { maxTokens } : {}) };
}

/** The message of a review round: the answer checked against the request, OK or the whole corrected answer. */
export const REVIEW_REQUEST = [
  'Before I use your answer, review it against my request. Check one by one:',
  '- everything the request asks for is there and works as asked;',
  '- every button and menu item does what its caption says; no event procedure is missing or empty;',
  '- empty, zero, negative and non-numeric input cannot cause a run-time error;',
  '- every name in the code matches a control or a declared variable, and every calculation gives the right result;',
  '- nothing overlaps or is cut off, and the tab order is sensible.',
  'If everything is right, answer with only the word OK.',
  'Otherwise answer with the complete corrected result, in exactly the same format as your last answer.',
].join('\n');

/** The review's layout line, and what replaces it when VibeBasic's layout checks passed (form mode: the review runs only then). */
export const REVIEW_LAYOUT_LINE = '- nothing overlaps or is cut off, and the tab order is sensible.';
/**
 * Live 2026-12-05: without the picture, a form review worked out every control's position from the ops by hand, 63k tokens
 * of thinking, for what the layout checks had already found right.
 */
export const REVIEW_LAYOUT_CHECKED = '- the tab order is sensible. VibeBasic has already checked the layout: nothing overlaps or is cut off, so do not work out positions or sizes again.';

/** Whether a review reply says the answer is fine ("OK", maybe bold or with a full stop). */
export const isReviewOk = (text: string): boolean => /^\s*(?:\*\*)?\s*OK\s*(?:\*\*)?\s*[.!]?\s*$/i.test(text);
