// The IntelliSense catalogue's shapes: one Entry for each built-in, statement, keyword, constant and object member,
// with a signature where it takes arguments and a one-line explanation written for someone learning.

export type EntryKind = 'function' | 'statement' | 'property' | 'method' | 'event' | 'constant' | 'keyword' | 'type'
  | 'variable' | 'procedure' | 'control' | 'module';

export interface Param {
  name: string;
  type?: string;
  optional?: boolean;
  /** The value used when the argument is left out, as VB6 writes it (`vbOKOnly`). */
  default?: string;
  byRef?: boolean;
  paramArray?: boolean;
  /** The id of a constant group (see constants.ts) the argument takes, for List Constants. */
  constants?: string;
}

export interface Entry {
  name: string;
  kind: EntryKind;
  signature?: Param[];
  /** The type it gives back; names an object type of the catalogue when it returns an object (`'Recordset'`). */
  returns?: string;
  /** One line, plain English, at most about 100 characters. */
  info: string;
  /** A constant's value; for a statement written without parentheses, its syntax line (`Open PathName For Mode As [#]FileNumber`). */
  value?: string;
}

/**
 * One parameter as VB6 writes it in a signature: `[Buttons As VbMsgBoxStyle = vbOKOnly]`, `ParamArray Args`. ByRef and ByVal
 * are not shown: the index does not know whether the code wrote them, and VB6 shows them only where it did.
 */
export function paramText(p: Param): string {
  let s = (p.paramArray ? 'ParamArray ' : '') + p.name;
  if (p.type) s += ' As ' + p.type;
  if (p.default !== undefined) s += ' = ' + p.default;
  return p.optional || p.paramArray ? `[${s}]` : s;
}

/**
 * The signature in VB6 style. A function: `MsgBox(Prompt, [Buttons As VbMsgBoxStyle = vbOKOnly], [Title]) As VbMsgBoxResult`.
 * A statement: its syntax line when it has one (`value`), else its name and the arguments without parentheses (`Kill PathName`).
 * Anything else with a type: `Erl As Long`.
 */
export function signatureText(e: Entry): string {
  const params = (e.signature ?? []).map(paramText);
  if (e.kind === 'statement') return e.value ?? (params.length ? `${e.name} ${params.join(', ')}` : e.name);
  const ret = e.returns ? ` As ${e.returns}` : '';
  if (e.kind === 'function' || e.signature) return `${e.name}(${params.join(', ')})${ret}`;
  return e.name + ret;
}

/**
 * Writes a parameter list in a short form: `"String, Start, [Length]"`. `[..]` is optional; `...Name` is a ParamArray;
 * `Name:Type` gives the type, `=value` the default, `@group` the constant group of its values.
 */
export function ps(text: string): Param[] {
  if (!text.trim()) return [];
  return text.split(',').map(part => {
    let s = part.trim();
    const optional = s.startsWith('[') && s.endsWith(']');
    if (optional) s = s.slice(1, -1);
    const paramArray = s.startsWith('...');
    if (paramArray) s = s.slice(3);
    const constants = /@([\w-]+)$/.exec(s)?.[1];
    if (constants) s = s.replace(/@[\w-]+$/, '');
    const dflt = /=(.+)$/.exec(s)?.[1];
    if (dflt !== undefined) s = s.replace(/=.+$/, '');
    const [name, type] = s.split(':');
    const p: Param = { name };
    if (type) p.type = type;
    if (optional) p.optional = true;
    if (paramArray) p.paramArray = true;
    if (dflt !== undefined) p.default = dflt;
    if (constants) p.constants = constants;
    return p;
  });
}
