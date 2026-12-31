/**
 * Safe, zero-eval recursive-descent math expression parser and evaluator.
 * Supports x, constants (pi, e, tau), +, -, *, /, ^, implicit multiplication,
 * parentheses, and common trig/hyperbolic/log/root/rounding functions.
 */

export interface CompiledMathExpression {
  evaluate: ((x: number) => number) | null;
  error: string | null;
}

type Token =
  | {type: 'num'; value: number}
  | {type: 'ident'; value: string}
  | {type: 'op'; value: string}
  | {type: 'lparen'}
  | {type: 'rparen'}
  | {type: 'comma'};

type AstNode =
  | {kind: 'num'; value: number}
  | {kind: 'var'}
  | {kind: 'unary'; op: '+' | '-'; operand: AstNode}
  | {kind: 'binary'; op: '+' | '-' | '*' | '/' | '^'; left: AstNode; right: AstNode}
  | {kind: 'call'; name: string; arg: AstNode};

const CONSTANTS: Record<string, number> = {
  pi: Math.PI,
  e: Math.E,
  tau: Math.PI * 2,
};

const FUNCTIONS: Record<string, (v: number) => number> = {
  sin: Math.sin,
  cos: Math.cos,
  tan: Math.tan,
  cot: (v) => 1 / Math.tan(v),
  sec: (v) => 1 / Math.cos(v),
  csc: (v) => 1 / Math.sin(v),
  asin: Math.asin,
  arcsin: Math.asin,
  acos: Math.acos,
  arccos: Math.acos,
  atan: Math.atan,
  arctan: Math.atan,
  sinh: Math.sinh,
  cosh: Math.cosh,
  tanh: Math.tanh,
  sqrt: Math.sqrt,
  cbrt: Math.cbrt,
  abs: Math.abs,
  ln: Math.log,
  log: (v) => Math.log10(v),
  log10: (v) => Math.log10(v),
  log2: (v) => Math.log2(v),
  exp: Math.exp,
  floor: Math.floor,
  ceil: Math.ceil,
  round: Math.round,
  sign: Math.sign,
  sgn: Math.sign,
};

function normalizeExpression(raw: string): string {
  return raw
    .trim()
    .replace(/^y\s*=\s*/i, '')
    .replace(/^f\s*\(\s*x\s*\)\s*=\s*/i, '')
    .replace(/π/g, 'pi')
    .replace(/[×·]/g, '*')
    .replace(/÷/g, '/')
    .replace(/[−–—]/g, '-')
    .replace(/²/g, '^2')
    .replace(/³/g, '^3');
}

function tokenize(expr: string): {tokens: Token[]; error: string | null} {
  const tokens: Token[] = [];
  let i = 0;

  while (i < expr.length) {
    const ch = expr[i];
    if (/\s/.test(ch)) {
      i += 1;
      continue;
    }

    // Number literal (including decimal and scientific notation)
    if (/[0-9.]/.test(ch)) {
      let j = i;
      let sawDot = false;
      while (j < expr.length) {
        const c = expr[j];
        if (c === '.') {
          if (sawDot) break;
          sawDot = true;
          j += 1;
        } else if (c >= '0' && c <= '9') {
          j += 1;
        } else {
          break;
        }
      }
      if (j < expr.length && (expr[j] === 'e' || expr[j] === 'E')) {
        const next = expr[j + 1];
        if (next === '+' || next === '-' || (next >= '0' && next <= '9')) {
          j += 1;
          if (expr[j] === '+' || expr[j] === '-') j += 1;
          while (j < expr.length && expr[j] >= '0' && expr[j] <= '9') j += 1;
        }
      }
      const rawNum = expr.slice(i, j);
      const val = Number(rawNum);
      if (!Number.isFinite(val)) {
        return {tokens: [], error: `Số không hợp lệ: "${rawNum}"`};
      }
      tokens.push({type: 'num', value: val});
      i = j;
      continue;
    }

    // Identifier (function name, constant, or variable x)
    if (/[a-zA-Z]/.test(ch)) {
      let j = i;
      while (j < expr.length && /[a-zA-Z0-9]/.test(expr[j])) j += 1;
      const ident = expr.slice(i, j).toLowerCase();
      tokens.push({type: 'ident', value: ident});
      i = j;
      continue;
    }

    if (ch === '+' || ch === '-' || ch === '*' || ch === '/' || ch === '^') {
      tokens.push({type: 'op', value: ch});
      i += 1;
      continue;
    }

    if (ch === '(') {
      tokens.push({type: 'lparen'});
      i += 1;
      continue;
    }
    if (ch === ')') {
      tokens.push({type: 'rparen'});
      i += 1;
      continue;
    }
    if (ch === ',') {
      tokens.push({type: 'comma'});
      i += 1;
      continue;
    }

    return {tokens: [], error: `Ký tự không được hỗ trợ: "${ch}"`};
  }

  return {tokens, error: null};
}

/**
 * Split glued identifiers like `2x`, `ex`, `xpi` are partly handled by tokenizer;
 * here we insert explicit `*` tokens for implicit multiplication:
 * - num followed by ident or '('
 * - ')' followed by num, ident, or '('
 * - variable/constant ident followed by num, ident, or '('
 */
function insertImplicitMultiplication(rawTokens: Token[]): Token[] {
  const result: Token[] = [];
  const isValueEnd = (t: Token | undefined): boolean => {
    if (!t) return false;
    if (t.type === 'num' || t.type === 'rparen') return true;
    if (t.type === 'ident') {
      return t.value === 'x' || Object.prototype.hasOwnProperty.call(CONSTANTS, t.value);
    }
    return false;
  };
  const isValueStart = (t: Token): boolean =>
    t.type === 'num' || t.type === 'ident' || t.type === 'lparen';

  for (let i = 0; i < rawTokens.length; i += 1) {
    const prev = result[result.length - 1];
    const curr = rawTokens[i];
    if (prev && isValueEnd(prev) && isValueStart(curr)) {
      result.push({type: 'op', value: '*'});
    }
    result.push(curr);
  }
  return result;
}

class Parser {
  private pos = 0;
  private depth = 0;
  private readonly tokens: Token[];

  constructor(tokens: Token[]) {
    this.tokens = tokens;
  }

  private peek(): Token | undefined {
    return this.tokens[this.pos];
  }

  private consume(): Token | undefined {
    return this.tokens[this.pos++];
  }

  parse(): AstNode {
    const node = this.parseExpression();
    if (this.pos < this.tokens.length) {
      throw new Error('Biểu thức có ký tự thừa không hợp lệ.');
    }
    return node;
  }

  private enter(): void {
    this.depth += 1;
    if (this.depth > 64) {
      throw new Error('Biểu thức lồng nhau quá sâu.');
    }
  }

  private leave(): void {
    this.depth -= 1;
  }

  // expr := term (('+' | '-') term)*
  private parseExpression(): AstNode {
    this.enter();
    try {
      let left = this.parseTerm();
      while (true) {
        const tok = this.peek();
        if (tok && tok.type === 'op' && (tok.value === '+' || tok.value === '-')) {
          this.consume();
          const right = this.parseTerm();
          left = {kind: 'binary', op: tok.value, left, right};
        } else {
          break;
        }
      }
      return left;
    } finally {
      this.leave();
    }
  }

  // term := unary (('*' | '/') unary)*
  private parseTerm(): AstNode {
    let left = this.parseUnary();
    while (true) {
      const tok = this.peek();
      if (tok && tok.type === 'op' && (tok.value === '*' || tok.value === '/')) {
        this.consume();
        const right = this.parseUnary();
        left = {kind: 'binary', op: tok.value, left, right};
      } else {
        break;
      }
    }
    return left;
  }

  // unary := ('+' | '-') unary | power
  private parseUnary(): AstNode {
    const tok = this.peek();
    if (tok && tok.type === 'op' && (tok.value === '+' || tok.value === '-')) {
      this.consume();
      const operand = this.parseUnary();
      return {kind: 'unary', op: tok.value, operand};
    }
    return this.parsePower();
  }

  // power := primary ('^' unary)?   (right-associative so 2^3^2 = 2^(3^2) and -x^2 = -(x^2))
  private parsePower(): AstNode {
    const base = this.parsePrimary();
    const tok = this.peek();
    if (tok && tok.type === 'op' && tok.value === '^') {
      this.consume();
      const exponent = this.parseUnary();
      return {kind: 'binary', op: '^', left: base, right: exponent};
    }
    return base;
  }

  private parsePrimary(): AstNode {
    const tok = this.peek();
    if (!tok) {
      throw new Error('Biểu thức chưa hoàn chỉnh.');
    }

    if (tok.type === 'num') {
      this.consume();
      return {kind: 'num', value: tok.value};
    }

    if (tok.type === 'lparen') {
      this.consume();
      const inner = this.parseExpression();
      const close = this.consume();
      if (!close || close.type !== 'rparen') {
        throw new Error('Thiếu dấu ngoặc đóng ")".');
      }
      return inner;
    }

    if (tok.type === 'ident') {
      this.consume();
      if (tok.value === 'x') {
        return {kind: 'var'};
      }
      if (Object.prototype.hasOwnProperty.call(CONSTANTS, tok.value)) {
        return {kind: 'num', value: CONSTANTS[tok.value]};
      }
      if (Object.prototype.hasOwnProperty.call(FUNCTIONS, tok.value)) {
        const next = this.peek();
        if (!next || next.type !== 'lparen') {
          throw new Error(`Hàm "${tok.value}" cần có ngoặc đơn, ví dụ ${tok.value}(x).`);
        }
        this.consume();
        const arg = this.parseExpression();
        const close = this.consume();
        if (!close || close.type !== 'rparen') {
          throw new Error(`Thiếu dấu ngoặc đóng ")" sau hàm ${tok.value}.`);
        }
        return {kind: 'call', name: tok.value, arg};
      }
      throw new Error(`Không hiểu tên biến hoặc hàm "${tok.value}".`);
    }

    throw new Error('Cú pháp biểu thức không hợp lệ.');
  }
}

function gcdInt(a: number, b: number): number {
  let x = Math.abs(a);
  let y = Math.abs(b);
  while (y !== 0) {
    const t = x % y;
    x = y;
    y = t;
  }
  return x;
}

function getExactRationalExponent(
  node: AstNode,
  x: number,
): {p: number; q: number} | null {
  if (node.kind === 'unary') {
    const inner = getExactRationalExponent(node.operand, x);
    if (!inner) return null;
    return node.op === '-' ? {p: -inner.p, q: inner.q} : inner;
  }
  if (node.kind === 'binary' && node.op === '/') {
    const num = evalAst(node.left, x);
    const den = evalAst(node.right, x);
    if (!Number.isSafeInteger(num) || !Number.isSafeInteger(den) || den === 0) {
      return null;
    }
    const sign = den < 0 ? -1 : 1;
    const rawP = num * sign;
    const rawQ = Math.abs(den);
    const d = gcdInt(rawP, rawQ);
    return {p: rawP / d, q: rawQ / d};
  }
  return null;
}

function findSmallOddDenominatorExponent(r: number): {p: number; q: number} | null {
  for (let q = 3; q <= 99; q += 2) {
    const p = Math.round(r * q);
    if (Math.abs(r * q - p) < 1e-10) {
      const d = gcdInt(p, q);
      const rq = q / d;
      if (rq % 2 === 1) {
        return {p: p / d, q: rq};
      }
    }
  }
  return null;
}

function safePow(base: number, exponent: number, exponentNode: AstNode, x: number): number {
  if (base < 0 && Number.isFinite(exponent) && !Number.isInteger(exponent)) {
    const frac =
      getExactRationalExponent(exponentNode, x) ?? findSmallOddDenominatorExponent(exponent);
    if (frac && frac.q % 2 === 1) {
      const mag = Math.pow(-base, frac.p / frac.q);
      return Math.abs(frac.p) % 2 === 1 ? -mag : mag;
    }
  }
  return Math.pow(base, exponent);
}

function evalAst(node: AstNode, x: number): number {
  switch (node.kind) {
    case 'num':
      return node.value;
    case 'var':
      return x;
    case 'unary': {
      const v = evalAst(node.operand, x);
      return node.op === '-' ? -v : v;
    }
    case 'binary': {
      const l = evalAst(node.left, x);
      const r = evalAst(node.right, x);
      switch (node.op) {
        case '+':
          return l + r;
        case '-':
          return l - r;
        case '*':
          return l * r;
        case '/':
          return r === 0 ? Number.NaN : l / r;
        case '^':
          return safePow(l, r, node.right, x);
      }
      return Number.NaN;
    }
    case 'call': {
      const fn = FUNCTIONS[node.name];
      if (!fn) return Number.NaN;
      return fn(evalAst(node.arg, x));
    }
  }
}

export function compileMathExpression(raw: string): CompiledMathExpression {
  const normalized = normalizeExpression(raw);
  if (!normalized) {
    return {evaluate: null, error: 'Chưa nhập biểu thức.'};
  }
  if (normalized.length > 1200) {
    return {evaluate: null, error: 'Biểu thức quá dài.'};
  }

  const {tokens: rawTokens, error: tokError} = tokenize(normalized);
  if (tokError) return {evaluate: null, error: tokError};
  if (rawTokens.length === 0) return {evaluate: null, error: 'Chưa nhập biểu thức.'};

  const tokens = insertImplicitMultiplication(rawTokens);

  try {
    const parser = new Parser(tokens);
    const ast = parser.parse();
    return {
      evaluate: (x: number) => evalAst(ast, x),
      error: null,
    };
  } catch (err) {
    return {
      evaluate: null,
      error: err instanceof Error ? err.message : 'Biểu thức không hợp lệ.',
    };
  }
}
