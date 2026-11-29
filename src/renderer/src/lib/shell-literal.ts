/*
 * Safe evaluator for mongosh-style literal expressions used in the query bar
 * (filters, projections, sorts, documents, pipelines, numbers).
 *
 * It replaces `new Function(...)`, which ran query text as real JavaScript in
 * the renderer with access to `window.api`. This is a small recursive-descent
 * parser that only understands data:
 *
 * - object and array literals (unquoted, `$`-prefixed or quoted keys, trailing
 *   commas), strings ('', "", and backtick strings without `${}`), numbers,
 *   true/false/null/undefined/Infinity/NaN, regex literals, comments
 * - unary +/- and binary + - * / % on numbers (+ also concatenates strings),
 *   parentheses
 * - `.map(x => x.field)` on arrays (used after nested reads are resolved)
 * - BSON helpers, with or without `new`: ObjectId, ISODate, Date, Date.now(),
 *   RegExp, NumberInt/Int32, NumberLong/Long, NumberDecimal/Decimal128,
 *   Double, Timestamp, UUID, BinData, MinKey, MaxKey
 *
 * Anything else (identifiers, property access, other calls) is rejected, so
 * the input can never reach globals or execute code.
 */

const MAX_DEPTH = 200;

/** A syntax error in the expression text. */
export class ShellLiteralSyntaxError extends Error {}

/** An expression that parsed but cannot be evaluated (e.g. an invalid date). */
export class ShellLiteralValueError extends Error {}

function isIdentStart(ch: string | undefined): boolean {
  return ch !== undefined && /[A-Za-z_$]/.test(ch);
}

function isIdentPart(ch: string | undefined): boolean {
  return ch !== undefined && /[\w$]/.test(ch);
}

function isDigit(ch: string | undefined): boolean {
  return ch !== undefined && ch >= '0' && ch <= '9';
}

/** Sets an own property, so keys such as `__proto__` never touch the prototype. */
function setOwn(target: Record<string, unknown>, key: string, value: unknown): void {
  Object.defineProperty(target, key, {
    value,
    enumerable: true,
    writable: true,
    configurable: true
  });
}

function toDate(value: unknown, helper: string): Date {
  const date =
    value instanceof Date ? new Date(value.getTime()) : new Date(value as string | number);
  if (Number.isNaN(date.getTime())) {
    throw new ShellLiteralValueError(`Invalid date in ${helper}(...)`);
  }
  return date;
}

function expectString(value: unknown, helper: string): string {
  if (typeof value !== 'string') {
    throw new ShellLiteralValueError(`${helper}() expects a string argument`);
  }
  return value;
}

function numericText(value: unknown, helper: string): string {
  if (typeof value === 'number' && Number.isFinite(value)) return String(value);
  if (typeof value === 'string' && value.trim() !== '' && Number.isFinite(Number(value))) {
    return value.trim();
  }
  throw new ShellLiteralValueError(`${helper}() expects a number or numeric string`);
}

function callHelper(name: string, args: unknown[]): unknown {
  const arity = (min: number, max: number) => {
    if (args.length < min || args.length > max) {
      const range = min === max ? `${min}` : `${min}–${max}`;
      throw new ShellLiteralValueError(`${name}() takes ${range} argument(s)`);
    }
  };
  switch (name) {
    case 'ObjectId': {
      arity(1, 1);
      return { $oid: expectString(args[0], name) };
    }
    case 'ISODate': {
      arity(0, 1);
      return { $date: (args.length === 0 ? new Date() : toDate(args[0], name)).toISOString() };
    }
    case 'Date': {
      if (args.length === 0) return new Date();
      if (args.length === 1) return toDate(args[0], name);
      if (!args.every((arg) => typeof arg === 'number')) {
        throw new ShellLiteralValueError('Date(year, month, ...) expects numbers');
      }
      const [year, month, ...rest] = args as number[];
      return toDate(new Date(year, month, ...rest), name);
    }
    case 'RegExp': {
      arity(1, 2);
      const pattern = args[0] instanceof RegExp ? args[0].source : expectString(args[0], name);
      const flags = args.length > 1 ? expectString(args[1], name) : '';
      try {
        return new RegExp(pattern, flags);
      } catch (err) {
        throw new ShellLiteralValueError(err instanceof Error ? err.message : String(err));
      }
    }
    case 'NumberInt':
    case 'Int32': {
      arity(1, 1);
      const n = Number(numericText(args[0], name));
      if (!Number.isInteger(n) || n < -2147483648 || n > 2147483647) {
        throw new ShellLiteralValueError(`${name}() expects a 32-bit integer`);
      }
      return { $numberInt: String(n) };
    }
    case 'NumberLong':
    case 'Long': {
      arity(1, 1);
      const text = numericText(args[0], name);
      if (!/^-?\d+$/.test(text)) throw new ShellLiteralValueError(`${name}() expects an integer`);
      return { $numberLong: text };
    }
    case 'NumberDecimal':
    case 'Decimal128': {
      arity(1, 1);
      return { $numberDecimal: numericText(args[0], name) };
    }
    case 'Double': {
      arity(1, 1);
      return Number(numericText(args[0], name));
    }
    case 'Timestamp': {
      arity(2, 2);
      const [t, i] = args;
      if (typeof t !== 'number' || typeof i !== 'number') {
        throw new ShellLiteralValueError('Timestamp(t, i) expects two numbers');
      }
      return { $timestamp: { t, i } };
    }
    case 'UUID': {
      arity(1, 1);
      return { $uuid: expectString(args[0], name) };
    }
    case 'BinData': {
      arity(2, 2);
      const [subType, base64] = args;
      if (typeof subType !== 'number') {
        throw new ShellLiteralValueError('BinData(subType, base64) expects a numeric subtype');
      }
      return {
        $binary: {
          base64: expectString(base64, name),
          subType: subType.toString(16).padStart(2, '0')
        }
      };
    }
    case 'MinKey': {
      arity(0, 0);
      return { $minKey: 1 };
    }
    case 'MaxKey': {
      arity(0, 0);
      return { $maxKey: 1 };
    }
    default:
      throw new ShellLiteralSyntaxError(`${name}() is not supported in queries`);
  }
}

const KNOWN_HELPERS = new Set([
  'ObjectId',
  'ISODate',
  'Date',
  'RegExp',
  'NumberInt',
  'Int32',
  'NumberLong',
  'Long',
  'NumberDecimal',
  'Decimal128',
  'Double',
  'Timestamp',
  'UUID',
  'BinData',
  'MinKey',
  'MaxKey'
]);

class Parser {
  private i = 0;
  private depth = 0;

  constructor(private readonly src: string) {}

  parse(): unknown {
    const value = this.expression();
    this.skipSpace();
    if (this.i < this.src.length) this.fail(`Unexpected ${this.describe()}`);
    return value;
  }

  private fail(message: string): never {
    throw new ShellLiteralSyntaxError(`${message} at position ${this.i + 1}`);
  }

  private describe(): string {
    const ch = this.src[this.i];
    return ch === undefined ? 'end of input' : `"${ch}"`;
  }

  private enter(): void {
    this.depth += 1;
    if (this.depth > MAX_DEPTH) this.fail('Expression is nested too deeply');
  }

  private leave(): void {
    this.depth -= 1;
  }

  private skipSpace(): void {
    const src = this.src;
    while (this.i < src.length) {
      const ch = src[this.i];
      if (ch === ' ' || ch === '\t' || ch === '\n' || ch === '\r' || ch === '﻿') {
        this.i += 1;
      } else if (ch === '/' && src[this.i + 1] === '/') {
        while (this.i < src.length && src[this.i] !== '\n') this.i += 1;
      } else if (ch === '/' && src[this.i + 1] === '*') {
        const end = src.indexOf('*/', this.i + 2);
        if (end < 0) this.fail('Unterminated comment');
        this.i = end + 2;
      } else {
        break;
      }
    }
  }

  private expect(ch: string): void {
    this.skipSpace();
    if (this.src[this.i] !== ch) this.fail(`Expected "${ch}" but found ${this.describe()}`);
    this.i += 1;
  }

  private expression(): unknown {
    this.enter();
    const value = this.additive();
    this.leave();
    return value;
  }

  private additive(): unknown {
    let left = this.multiplicative();
    for (;;) {
      this.skipSpace();
      const op = this.src[this.i];
      if (op !== '+' && op !== '-') return left;
      this.i += 1;
      const right = this.multiplicative();
      if (op === '+' && (typeof left === 'string' || typeof right === 'string')) {
        if (!isConcatenable(left) || !isConcatenable(right)) {
          this.fail('"+" can only join strings and numbers');
        }
        left = String(left) + String(right);
      } else {
        left = this.arithmetic(op, left, right);
      }
    }
  }

  private multiplicative(): unknown {
    let left = this.unary();
    for (;;) {
      this.skipSpace();
      const op = this.src[this.i];
      // skipSpace() already consumed comments, so a "/" here is division.
      if (op !== '*' && op !== '/' && op !== '%') return left;
      this.i += 1;
      left = this.arithmetic(op, left, this.unary());
    }
  }

  private arithmetic(op: string, left: unknown, right: unknown): number {
    if (typeof left !== 'number' || typeof right !== 'number') {
      this.fail(`"${op}" can only be used with numbers`);
    }
    switch (op) {
      case '+':
        return left + right;
      case '-':
        return left - right;
      case '*':
        return left * right;
      case '/':
        return left / right;
      default:
        return left % right;
    }
  }

  private unary(): unknown {
    this.skipSpace();
    const ch = this.src[this.i];
    if (ch === '-' || ch === '+') {
      this.i += 1;
      this.enter();
      const value = this.unary();
      this.leave();
      if (typeof value !== 'number') this.fail(`Unary "${ch}" can only be used with numbers`);
      return ch === '-' ? -value : value;
    }
    return this.postfix(this.primary());
  }

  /**
   * `.map(x => x.path)` on arrays. Nested reads are replaced by their JSON
   * result before parsing, so `db.c.find({}).toArray().map(d => d._id)` arrives
   * here as `[...].map(d => d._id)`. Only a single-parameter arrow function
   * returning a property path is allowed.
   */
  private postfix(value: unknown): unknown {
    let current = value;
    for (;;) {
      this.skipSpace();
      if (this.src[this.i] !== '.' || !Array.isArray(current)) return current;
      const start = this.i;
      this.i += 1;
      this.skipSpace();
      const method = this.identifier();
      if (method !== 'map') {
        this.i = start;
        this.fail(`.${method}() is not supported in queries; only .map(x => x.field) is`);
      }
      this.expect('(');
      const path = this.arrowPath();
      this.expect(')');
      current = current.map((item) => readPath(item, path));
    }
  }

  /** Parses `x => x.a.b`, `(x) => x["a"]` and returns the property path. */
  private arrowPath(): string[] {
    this.skipSpace();
    const parenthesized = this.src[this.i] === '(';
    if (parenthesized) {
      this.i += 1;
      this.skipSpace();
    }
    if (!isIdentStart(this.src[this.i])) this.fail('Expected an arrow function like x => x.field');
    const param = this.identifier();
    if (parenthesized) this.expect(')');
    this.skipSpace();
    if (this.src.slice(this.i, this.i + 2) !== '=>') this.fail('Expected "=>"');
    this.i += 2;
    this.skipSpace();
    const bodyStart = this.i;
    if (this.identifier() !== param) {
      this.i = bodyStart;
      this.fail(`Arrow function must return a field of "${param}", e.g. ${param} => ${param}._id`);
    }
    const path: string[] = [];
    for (;;) {
      this.skipSpace();
      const ch = this.src[this.i];
      if (ch === '.') {
        this.i += 1;
        this.skipSpace();
        if (!isIdentStart(this.src[this.i])) this.fail('Expected a field name after "."');
        path.push(this.identifier());
      } else if (ch === '[') {
        this.i += 1;
        this.skipSpace();
        const quote = this.src[this.i];
        if (quote === '"' || quote === "'") path.push(this.string(quote));
        else if (isDigit(quote)) path.push(String(this.number()));
        else this.fail('Expected a string or number inside [...]');
        this.expect(']');
      } else {
        return path;
      }
    }
  }

  private primary(): unknown {
    this.skipSpace();
    const ch = this.src[this.i];
    if (ch === '{') return this.object();
    if (ch === '[') return this.array();
    if (ch === '"' || ch === "'") return this.string(ch);
    if (ch === '`') return this.template();
    if (ch === '/') return this.regex();
    if (ch === '(') {
      this.i += 1;
      const value = this.expression();
      this.expect(')');
      return value;
    }
    if (isDigit(ch) || (ch === '.' && isDigit(this.src[this.i + 1]))) return this.number();
    if (isIdentStart(ch)) return this.identifierExpression();
    this.fail(`Unexpected ${this.describe()}`);
  }

  private identifier(): string {
    const start = this.i;
    while (isIdentPart(this.src[this.i])) this.i += 1;
    return this.src.slice(start, this.i);
  }

  private identifierExpression(): unknown {
    const start = this.i;
    let name = this.identifier();
    switch (name) {
      case 'true':
        return true;
      case 'false':
        return false;
      case 'null':
        return null;
      case 'undefined':
        return undefined;
      case 'Infinity':
        return Infinity;
      case 'NaN':
        return Number.NaN;
      default:
        break;
    }
    if (name === 'new') {
      this.skipSpace();
      if (!isIdentStart(this.src[this.i])) this.fail('Expected a constructor name after "new"');
      name = this.identifier();
      this.skipSpace();
      if (this.src[this.i] !== '(') {
        // `new Date` without parentheses is valid JavaScript.
        if (KNOWN_HELPERS.has(name)) return callHelper(name, []);
        this.fail(`Expected "(" after "new ${name}"`);
      }
    }
    this.skipSpace();
    if (this.src[this.i] === '.') {
      this.i += 1;
      this.skipSpace();
      const member = this.identifier();
      if (name === 'Date' && member === 'now') {
        this.expect('(');
        this.expect(')');
        return Date.now();
      }
      this.i = start;
      this.fail(`"${name}.${member}" is not supported in queries`);
    }
    if (this.src[this.i] === '(') {
      if (!KNOWN_HELPERS.has(name)) {
        this.i = start;
        this.fail(`${name}() is not supported in queries`);
      }
      return callHelper(name, this.argumentList());
    }
    this.i = start;
    this.fail(`Unknown identifier "${name}"`);
  }

  private argumentList(): unknown[] {
    this.expect('(');
    const args: unknown[] = [];
    this.skipSpace();
    if (this.src[this.i] === ')') {
      this.i += 1;
      return args;
    }
    for (;;) {
      args.push(this.expression());
      this.skipSpace();
      if (this.src[this.i] === ',') {
        this.i += 1;
        this.skipSpace();
        if (this.src[this.i] === ')') {
          this.i += 1;
          return args;
        }
        continue;
      }
      this.expect(')');
      return args;
    }
  }

  private object(): Record<string, unknown> {
    this.enter();
    this.i += 1;
    const out: Record<string, unknown> = {};
    for (;;) {
      this.skipSpace();
      const ch = this.src[this.i];
      if (ch === '}') {
        this.i += 1;
        break;
      }
      let key: string;
      if (ch === '"' || ch === "'") key = this.string(ch);
      else if (isIdentStart(ch)) key = this.identifier();
      else if (isDigit(ch) || ch === '.') key = String(this.number());
      else this.fail(`Expected a property name but found ${this.describe()}`);
      this.expect(':');
      setOwn(out, key, this.expression());
      this.skipSpace();
      if (this.src[this.i] === ',') {
        this.i += 1;
        continue;
      }
      if (this.src[this.i] !== '}') this.fail(`Expected "," or "}" but found ${this.describe()}`);
    }
    this.leave();
    return out;
  }

  private array(): unknown[] {
    this.enter();
    this.i += 1;
    const out: unknown[] = [];
    for (;;) {
      this.skipSpace();
      if (this.src[this.i] === ']') {
        this.i += 1;
        break;
      }
      out.push(this.expression());
      this.skipSpace();
      if (this.src[this.i] === ',') {
        this.i += 1;
        continue;
      }
      if (this.src[this.i] !== ']') this.fail(`Expected "," or "]" but found ${this.describe()}`);
    }
    this.leave();
    return out;
  }

  private escape(): string {
    // this.i points at the character after the backslash.
    const ch = this.src[this.i];
    this.i += 1;
    switch (ch) {
      case 'n':
        return '\n';
      case 'r':
        return '\r';
      case 't':
        return '\t';
      case 'b':
        return '\b';
      case 'f':
        return '\f';
      case 'v':
        return '\v';
      case '0':
        return '\0';
      case '\r':
        if (this.src[this.i] === '\n') this.i += 1;
        return '';
      case '\n':
        return '';
      case 'x': {
        const hex = this.src.slice(this.i, this.i + 2);
        if (!/^[\da-fA-F]{2}$/.test(hex)) this.fail('Invalid \\x escape');
        this.i += 2;
        return String.fromCharCode(Number.parseInt(hex, 16));
      }
      case 'u': {
        if (this.src[this.i] === '{') {
          const end = this.src.indexOf('}', this.i);
          const hex = end < 0 ? '' : this.src.slice(this.i + 1, end);
          if (!/^[\da-fA-F]{1,6}$/.test(hex) || Number.parseInt(hex, 16) > 0x10ffff) {
            this.fail('Invalid \\u{...} escape');
          }
          this.i = end + 1;
          return String.fromCodePoint(Number.parseInt(hex, 16));
        }
        const hex = this.src.slice(this.i, this.i + 4);
        if (!/^[\da-fA-F]{4}$/.test(hex)) this.fail('Invalid \\u escape');
        this.i += 4;
        return String.fromCharCode(Number.parseInt(hex, 16));
      }
      case undefined:
        return this.fail('Unterminated string');
      default:
        return ch;
    }
  }

  private string(quote: string): string {
    this.i += 1;
    let out = '';
    for (;;) {
      const ch = this.src[this.i];
      if (ch === undefined || ch === '\n') this.fail('Unterminated string');
      this.i += 1;
      if (ch === quote) return out;
      out += ch === '\\' ? this.escape() : ch;
    }
  }

  private template(): string {
    this.i += 1;
    let out = '';
    for (;;) {
      const ch = this.src[this.i];
      if (ch === undefined) this.fail('Unterminated template string');
      if (ch === '$' && this.src[this.i + 1] === '{') {
        this.fail('Template expressions (${...}) are not supported in queries');
      }
      this.i += 1;
      if (ch === '`') return out;
      out += ch === '\\' ? this.escape() : ch;
    }
  }

  private regex(): RegExp {
    const start = this.i;
    this.i += 1;
    let inClass = false;
    for (;;) {
      const ch = this.src[this.i];
      if (ch === undefined || ch === '\n') {
        this.i = start;
        this.fail('Unterminated regular expression');
      }
      this.i += 1;
      if (ch === '\\') {
        this.i += 1;
      } else if (ch === '[') {
        inClass = true;
      } else if (ch === ']') {
        inClass = false;
      } else if (ch === '/' && !inClass) {
        break;
      }
    }
    const pattern = this.src.slice(start + 1, this.i - 1);
    const flagsStart = this.i;
    while (isIdentPart(this.src[this.i])) this.i += 1;
    const flags = this.src.slice(flagsStart, this.i);
    try {
      return new RegExp(pattern, flags);
    } catch (err) {
      this.i = start;
      return this.fail(err instanceof Error ? err.message : 'Invalid regular expression');
    }
  }

  private number(): number {
    const rest = this.src.slice(this.i);
    const match =
      /^0[xX][\da-fA-F]+/.exec(rest) ??
      /^0[oO][0-7]+/.exec(rest) ??
      /^0[bB][01]+/.exec(rest) ??
      /^(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?/.exec(rest);
    if (match === null) this.fail('Invalid number');
    const text = match[0];
    this.i += text.length;
    if (isIdentPart(this.src[this.i])) this.fail('Invalid number');
    const lower = text.toLowerCase();
    if (lower.startsWith('0x')) return Number.parseInt(text.slice(2), 16);
    if (lower.startsWith('0o')) return Number.parseInt(text.slice(2), 8);
    if (lower.startsWith('0b')) return Number.parseInt(text.slice(2), 2);
    return Number(text);
  }
}

/** Reads a property path using own properties only (never the prototype chain). */
function readPath(value: unknown, path: readonly string[]): unknown {
  let current = value;
  for (const key of path) {
    if (current === null || typeof current !== 'object' || !Object.hasOwn(current, key)) {
      return undefined;
    }
    current = (current as Record<string, unknown>)[key];
  }
  return current;
}

function isConcatenable(value: unknown): boolean {
  return typeof value === 'string' || typeof value === 'number';
}

/**
 * Parses and evaluates a mongosh-style literal expression without executing
 * any code. Returns plain values, `Date`/`RegExp` instances and Extended JSON
 * objects (`{ $oid }`, `{ $date }`, `{ $numberLong }`, ...).
 */
export function parseShellLiteral(source: string): unknown {
  if (source.trim() === '') return undefined;
  return new Parser(source).parse();
}
