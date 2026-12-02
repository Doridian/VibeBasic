// The IntelliSense catalogue: look up a built-in function or statement by name, and the lists for Complete Word.

import { BUILTIN_FUNCTIONS } from './builtins';
import { BUILTIN_TYPES, KEYWORDS, STATEMENTS } from './statements';
import type { Entry } from './types';

export { signatureText, paramText, type Entry, type EntryKind, type Param } from './types';
export { KEYWORDS, BUILTIN_TYPES };

const ALL: readonly Entry[] = [...BUILTIN_FUNCTIONS, ...STATEMENTS];
const BY_NAME = new Map<string, Entry>();
for (const e of ALL) if (!BY_NAME.has(e.name.toLowerCase())) BY_NAME.set(e.name.toLowerCase(), e);

/** The built-in function or statement with this name (any case); `Print #` and `Line Input #` are the file statements. */
export const builtin = (name: string): Entry | undefined => BY_NAME.get(name.toLowerCase());

export const allBuiltins = (): readonly Entry[] => ALL;

export { allConstants, constantGroup, constantGroupOfProperty, type ConstantGroup } from './constants';

export { objectType, allObjectTypes, globalObject, type ObjectType } from './objects';
export { controlMembers } from './controls';
