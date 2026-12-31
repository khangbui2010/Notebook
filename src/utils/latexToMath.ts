/**
 * Safe, zero-eval LaTeX-to-math-expression converter for graph plotting.
 * Handles MathLive LaTeX output including fractions, roots, powers, absolute value,
 * trig/log functions, pi, e, and implicit multiplication (e.g. 2x, 2\sin x, x\sqrt{x}).
 */

export interface LatexConversionResult {
  expr: string | null;
  error: string | null;
}

const KNOWN_FUNCS = new Set([
  'sin',
  'cos',
  'tan',
  'cot',
  'sec',
  'csc',
  'asin',
  'arcsin',
  'acos',
  'arccos',
  'atan',
  'arctan',
  'sinh',
  'cosh',
  'tanh',
  'sqrt',
  'cbrt',
  'abs',
  'ln',
  'log',
  'log10',
  'log2',
  'exp',
  'floor',
  'ceil',
  'round',
  'sign',
  'sgn',
]);

const KNOWN_FUNC_ALIASES: Record<string, string> = {
  arcsin: 'asin',
  arccos: 'acos',
  arctan: 'atan',
  sgn: 'sign',
};

const KNOWN_WORD_TOKENS = [
  'arcsin',
  'arccos',
  'arctan',
  'floor',
  'round',
  'log10',
  'log2',
  'sinh',
  'cosh',
  'tanh',
  'sqrt',
  'cbrt',
  'asin',
  'acos',
  'atan',
  'ceil',
  'sign',
  'sin',
  'cos',
  'tan',
  'cot',
  'sec',
  'csc',
  'abs',
  'exp',
  'log',
  'sgn',
  'tau',
  'ln',
  'pi',
  'e',
  'x',
];

const IGNORED_COMMANDS = new Set([
  'displaystyle',
  'textstyle',
  'scriptstyle',
  'scriptscriptstyle',
  'limits',
  'nolimits',
  'quad',
  'qquad',
  ' ',
  ',',
  ';',
  ':',
  '!',
]);

const FUNCTION_COMMANDS = new Set([
  'sin',
  'cos',
  'tan',
  'cot',
  'sec',
  'csc',
  'arcsin',
  'arccos',
  'arctan',
  'asin',
  'acos',
  'atan',
  'sinh',
  'cosh',
  'tanh',
  'ln',
  'log',
  'exp',
]);

const UNSUPPORTED_CMD_LABELS = new Map<string, string>([
  ['int', 'tích phân'],
  ['iint', 'tích phân'],
  ['sum', 'tổng sigma'],
  ['prod', 'tích'],
  ['lim', 'giới hạn'],
  ['infty', 'vô cực'],
  ['pm', '±'],
  ['mp', '∓'],
  ['le', '≤'],
  ['leq', '≤'],
  ['ge', '≥'],
  ['geq', '≥'],
  ['neq', '≠'],
  ['ne', '≠'],
  ['approx', '≈'],
  ['equiv', '≡'],
  ['begin', 'môi trường nhiều dòng/hệ'],
  ['matrix', 'ma trận'],
  ['cases', 'hàm từng phần'],
]);

function normalizePreLatex(raw: string): string {
  return raw
    .replace(/\u200B|\u2060|\uFEFF/g, '')
    .replace(/[\u2212\u2013\u2014]/g, '-')
    .replace(/\u00D7/g, '\\times ')
    .replace(/\u00B7/g, '\\cdot ')
    .replace(/\u00F7/g, '\\div ')
    .replace(/\u03C0/g, '\\pi ')
    .replace(/\u221A/g, '\\sqrt')
    .replace(/²/g, '^{2}')
    .replace(/³/g, '^{3}')
    .trim();
}

function stripLeadingYEquals(latex: string): string {
  const m1 = latex.match(/^\s*y\s*=\s*/i);
  if (m1) return latex.slice(m1[0].length);
  const m2 = latex.match(/^\s*f\s*(?:\\left)?\(\s*x\s*(?:\\right)?\)\s*=\s*/i);
  if (m2) return latex.slice(m2[0].length);
  return latex;
}

class LatexConverter {
  private readonly src: string;
  private pos = 0;
  private depth = 0;

  constructor(src: string) {
    this.src = src;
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

  private skipSpaces(): void {
    while (this.pos < this.src.length) {
      const ch = this.src[this.pos];
      if (ch === ' ' || ch === '\t' || ch === '\n' || ch === '\r' || ch === '~') {
        this.pos += 1;
        continue;
      }
      if (this.src.startsWith('\\,', this.pos) ||
          this.src.startsWith('\\;', this.pos) ||
          this.src.startsWith('\\:', this.pos) ||
          this.src.startsWith('\\!', this.pos) ||
          this.src.startsWith('\\ ', this.pos)) {
        this.pos += 2;
        continue;
      }
      break;
    }
  }

  private peek(): string | undefined {
    return this.src[this.pos];
  }

  private readCommand(): string {
    // Assumes this.src[this.pos] === '\\'
    this.pos += 1;
    const ch = this.src[this.pos];
    if (!ch) throw new Error('Thiếu tên lệnh sau dấu "\\".');
    if (/[a-zA-Z]/.test(ch)) {
      const start = this.pos;
      while (this.pos < this.src.length && /[a-zA-Z]/.test(this.src[this.pos])) {
        this.pos += 1;
      }
      return this.src.slice(start, this.pos);
    }
    this.pos += 1;
    return ch;
  }

  private peekCommand(): string | null {
    if (this.src[this.pos] !== '\\') return null;
    const saved = this.pos;
    try {
      return this.readCommand();
    } catch {
      return null;
    } finally {
      this.pos = saved;
    }
  }

  private readBracedRaw(): string {
    this.skipSpaces();
    if (this.src[this.pos] !== '{') {
      throw new Error('Cú pháp LaTeX thiếu dấu "{".');
    }
    this.pos += 1;
    const start = this.pos;
    let braceDepth = 1;
    while (this.pos < this.src.length && braceDepth > 0) {
      const ch = this.src[this.pos];
      if (ch === '\\') {
        this.pos += 2;
        continue;
      }
      if (ch === '{') braceDepth += 1;
      else if (ch === '}') braceDepth -= 1;
      this.pos += 1;
    }
    if (braceDepth !== 0) {
      throw new Error('Thiếu dấu ngoặc nhọn đóng "}".');
    }
    return this.src.slice(start, this.pos - 1);
  }

  private readOptionalBracketRaw(): string | null {
    this.skipSpaces();
    if (this.src[this.pos] !== '[') return null;
    this.pos += 1;
    const start = this.pos;
    let depth = 1;
    while (this.pos < this.src.length && depth > 0) {
      const ch = this.src[this.pos];
      if (ch === '\\') {
        this.pos += 2;
        continue;
      }
      if (ch === '[') depth += 1;
      else if (ch === ']') depth -= 1;
      this.pos += 1;
    }
    if (depth !== 0) {
      throw new Error('Thiếu dấu ngoặc vuông đóng "]".');
    }
    return this.src.slice(start, this.pos - 1);
  }

  private parseSubExpr(raw: string, emptyError: string): string {
    const trimmed = raw.trim();
    if (!trimmed) {
      throw new Error(emptyError);
    }
    const sub = new LatexConverter(trimmed);
    return sub.parseAll();
  }

  private readGroupOrAtom(emptyError: string): string {
    this.skipSpaces();
    const ch = this.peek();
    if (!ch) throw new Error(emptyError);
    if (ch === '{') {
      const raw = this.readBracedRaw();
      return this.parseSubExpr(raw, emptyError);
    }
    const atom = this.parseSingleAtom();
    if (!atom) throw new Error(emptyError);
    return atom;
  }

  private consumeLeftDelim(): {kind: 'paren' | 'abs' | 'bracket' | 'brace' | 'none'} {
    this.skipSpaces();
    const ch = this.peek();
    if (ch === '(') {
      this.pos += 1;
      return {kind: 'paren'};
    }
    if (ch === '[') {
      this.pos += 1;
      return {kind: 'bracket'};
    }
    if (ch === '|') {
      this.pos += 1;
      return {kind: 'abs'};
    }
    if (ch === '.') {
      this.pos += 1;
      return {kind: 'none'};
    }
    if (ch === '\\') {
      const cmd = this.readCommand();
      if (cmd === '{') return {kind: 'brace'};
      if (cmd === 'lvert' || cmd === '|' || cmd === 'vert') return {kind: 'abs'};
      if (cmd === 'lbrace') return {kind: 'brace'};
      if (cmd === 'lbrack') return {kind: 'bracket'};
      if (cmd === 'lparen') return {kind: 'paren'};
      throw new Error(`Dấu mở ngoặc chưa hỗ trợ: "\\${cmd}".`);
    }
    throw new Error('Cú pháp \\left thiếu dấu mở ngoặc hợp lệ.');
  }

  private isRightMatch(expected: 'paren' | 'abs' | 'bracket' | 'brace' | 'none'): boolean {
    const saved = this.pos;
    this.skipSpaces();
    const cmd = this.peekCommand();
    if (cmd === 'right') {
      this.pos = saved;
      return true;
    }
    if (expected === 'paren' && this.peek() === ')') {
      this.pos = saved;
      return true;
    }
    if (expected === 'bracket' && this.peek() === ']') {
      this.pos = saved;
      return true;
    }
    if (expected === 'abs' && (this.peek() === '|' || cmd === 'rvert' || cmd === 'vert')) {
      this.pos = saved;
      return true;
    }
    if (expected === 'brace' && (cmd === '}' || cmd === 'rbrace')) {
      this.pos = saved;
      return true;
    }
    this.pos = saved;
    return false;
  }

  private consumeRightDelim(): 'paren' | 'abs' | 'bracket' | 'brace' | 'none' {
    this.skipSpaces();
    const ch = this.peek();
    if (ch === ')') {
      this.pos += 1;
      return 'paren';
    }
    if (ch === ']') {
      this.pos += 1;
      return 'bracket';
    }
    if (ch === '|') {
      this.pos += 1;
      return 'abs';
    }
    if (ch === '.') {
      this.pos += 1;
      return 'none';
    }
    if (ch === '\\') {
      const cmd = this.readCommand();
      if (cmd === '}') return 'brace';
      if (cmd === 'rvert' || cmd === '|' || cmd === 'vert') return 'abs';
      if (cmd === 'rbrace') return 'brace';
      if (cmd === 'rbrack') return 'bracket';
      if (cmd === 'rparen') return 'paren';
      throw new Error(`Dấu đóng ngoặc chưa hỗ trợ: "\\${cmd}".`);
    }
    throw new Error('Cú pháp \\right thiếu dấu đóng ngoặc hợp lệ.');
  }

  /**
   * Read an expression until a stop condition.
   */
  private parseSequence(
    stopAt?: (converter: LatexConverter) => boolean,
    allowVerticalBarClose = false,
  ): string {
    this.enter();
    try {
      const parts: Array<{kind: 'val' | 'op'; text: string}> = [];

      const pushVal = (text: string) => {
        const prev = parts[parts.length - 1];
        if (prev && prev.kind === 'val') {
          parts.push({kind: 'op', text: '*'});
        }
        parts.push({kind: 'val', text});
      };

      const pushOp = (text: string) => {
        parts.push({kind: 'op', text});
      };

      while (true) {
        this.skipSpaces();
        if (this.pos >= this.src.length) break;
        if (stopAt && stopAt(this)) break;

        const ch = this.src[this.pos];
        const prev = parts[parts.length - 1];
        const hasPrevVal = prev?.kind === 'val';

        // Close pipe `|` if we are inside an un-prefixed `|...|` and just saw a value
        if (allowVerticalBarClose && ch === '|' && hasPrevVal) {
          break;
        }

        // Standard close delimiters stop the current sequence
        if (ch === ')' || ch === ']' || ch === '}') break;

        // Check \right / \rvert / \}
        const nextCmd = this.peekCommand();
        if (nextCmd === 'right' || nextCmd === 'rvert' || nextCmd === 'rbrace' || nextCmd === 'rbrack') {
          break;
        }

        // Operators
        if (ch === '+' || ch === '-') {
          this.pos += 1;
          if (!hasPrevVal) {
            pushOp(ch);
          } else {
            pushOp(ch);
          }
          continue;
        }
        if (ch === '*' || ch === '/') {
          this.pos += 1;
          if (!hasPrevVal) {
            throw new Error(`Toán tử "${ch}" thiếu vế trái.`);
          }
          pushOp(ch);
          continue;
        }
        if (ch === '^') {
          this.pos += 1;
          if (!hasPrevVal) {
            throw new Error('Dấu mũ "^" thiếu cơ số phía trước.');
          }
          const exp = this.readGroupOrAtom('Số mũ chưa có giá trị.');
          const base = parts.pop()!;
          parts.push({kind: 'val', text: `((${base.text})^(${exp}))`});
          continue;
        }
        if (ch === '_') {
          throw new Error('Chỉ số dưới "_" chỉ hỗ trợ cho hàm log cơ số bất kỳ (ví dụ \\log_2(x)).');
        }
        if (ch === '=') {
          throw new Error('Chỉ nhập vế phải sau "y =" (không nhập thêm dấu "=").');
        }
        if (ch === ',') {
          throw new Error('Dùng dấu chấm "." cho số thập phân (không hỗ trợ dấu phẩy).');
        }

        // Parse a value atom (with optional trailing ^ exponent(s))
        const val = this.parseValueWithScripts();
        if (val === null) {
          throw new Error(`Ký tự không được hỗ trợ: "${ch}".`);
        }
        if (val === '__OP_MUL__') {
          if (!hasPrevVal) throw new Error('Thiếu biểu thức trước dấu nhân.');
          pushOp('*');
          continue;
        }
        if (val === '__OP_DIV__') {
          if (!hasPrevVal) throw new Error('Thiếu biểu thức trước dấu chia.');
          pushOp('/');
          continue;
        }
        pushVal(val);
      }

      if (parts.length === 0) {
        return '';
      }

      const last = parts[parts.length - 1];
      if (last.kind === 'op') {
        throw new Error(`Biểu thức kết thúc bằng toán tử "${last.text}" chưa hoàn chỉnh.`);
      }

      // Guard against adjacent binary operators like "x + * 2"
      for (let i = 1; i < parts.length; i += 1) {
        const a = parts[i - 1];
        const b = parts[i];
        if (a.kind === 'op' && b.kind === 'op' && (b.text === '*' || b.text === '/')) {
          throw new Error(`Cú pháp toán tử "${a.text}${b.text}" không hợp lệ.`);
        }
      }

      return parts.map((p) => p.text).join('');
    } finally {
      this.leave();
    }
  }

  private parseValueWithScripts(): string | null {
    const atom = this.parseSingleAtom();
    if (atom === null) return null;
    if (atom === '__OP_MUL__' || atom === '__OP_DIV__') return atom;

    let current = atom;
    while (true) {
      this.skipSpaces();
      if (this.peek() === '^') {
        this.pos += 1;
        const exp = this.readGroupOrAtom('Số mũ chưa có giá trị.');
        current = `((${current})^(${exp}))`;
        continue;
      }
      break;
    }
    return current;
  }

  private parseFunctionCall(funcName: string): string {
    const mapped = KNOWN_FUNC_ALIASES[funcName] ?? funcName;

    // Optional exponent/subscript directly after function name (e.g. \sin^2(x), \sin^{-1}(x), \log_2(x))
    let powerExpr: string | null = null;
    let logBaseExpr: string | null = null;

    while (true) {
      this.skipSpaces();
      const ch = this.peek();
      if (ch === '^' && powerExpr === null) {
        this.pos += 1;
        powerExpr = this.readGroupOrAtom(`Số mũ của hàm ${funcName} chưa có giá trị.`);
        continue;
      }
      if (ch === '_' && mapped === 'log' && logBaseExpr === null) {
        this.pos += 1;
        logBaseExpr = this.readGroupOrAtom('Cơ số của hàm log chưa có giá trị.');
        continue;
      }
      break;
    }

    // Read argument: parenthesized expression, braced group, or a single term/atom
    this.skipSpaces();
    let argExpr = '';
    const nextCmd = this.peekCommand();
    const nextCh = this.peek();

    if (nextCh === '(' || (nextCmd === 'left')) {
      argExpr = this.parseSingleAtom() ?? '';
      if (!argExpr) throw new Error(`Hàm "${funcName}" thiếu đối số.`);
    } else if (nextCh === '{') {
      const raw = this.readBracedRaw();
      argExpr = this.parseSubExpr(raw, `Hàm "${funcName}" thiếu đối số bên trong ngoặc.`);
    } else if (nextCh === '|') {
      argExpr = this.parseSingleAtom() ?? '';
      if (!argExpr) throw new Error(`Hàm "${funcName}" thiếu đối số.`);
    } else {
      // e.g. \sin x, \sin 2x, \cos \pi x, \ln x^2
      argExpr = this.parseImplicitFuncArg();
      if (!argExpr) {
        throw new Error(`Hàm "${funcName}" cần có đối số, ví dụ ${funcName}(x).`);
      }
    }

    let callExpr: string;
    if (mapped === 'log' && logBaseExpr !== null) {
      callExpr = `((ln(${argExpr}))/(ln(${logBaseExpr})))`;
    } else if (powerExpr !== null) {
      const cleanedPow = powerExpr.replace(/\s+/g, '');
      if (
        (cleanedPow === '-1' || cleanedPow === '(-1)') &&
        (mapped === 'sin' || mapped === 'cos' || mapped === 'tan')
      ) {
        callExpr = `a${mapped}(${argExpr})`;
      } else {
        callExpr = `((${mapped}(${argExpr}))^(${powerExpr}))`;
      }
    } else {
      callExpr = `${mapped}(${argExpr})`;
    }
    return callExpr;
  }

  private parseImplicitFuncArg(): string {
    const pieces: string[] = [];
    // Allow leading unary +/- inside e.g. \exp -x
    this.skipSpaces();
    if (this.peek() === '-' || this.peek() === '+') {
      const sign = this.src[this.pos++];
      pieces.push(sign);
    }

    const first = this.parseValueWithScripts();
    if (!first || first === '__OP_MUL__' || first === '__OP_DIV__') return '';
    pieces.push(first);

    // Absorb contiguous implicit-multiplied factors like `2x` or `2\pi x` (stop at +, -, *, /, ^, ), ], |, \right)
    while (true) {
      const saved = this.pos;
      this.skipSpaces();
      const ch = this.peek();
      if (
        !ch ||
        ch === '+' ||
        ch === '-' ||
        ch === '*' ||
        ch === '/' ||
        ch === ')' ||
        ch === ']' ||
        ch === '}' ||
        ch === '|' ||
        ch === ',' ||
        ch === '='
      ) {
        this.pos = saved;
        break;
      }
      const cmd = this.peekCommand();
      if (
        cmd === 'cdot' ||
        cmd === 'times' ||
        cmd === 'ast' ||
        cmd === 'div' ||
        cmd === 'right' ||
        cmd === 'rvert' ||
        cmd === 'rbrace' ||
        cmd === 'rbrack'
      ) {
        this.pos = saved;
        break;
      }
      // Stop before another trig/log function like \sin x \cos x
      if (cmd && (FUNCTION_COMMANDS.has(cmd) || cmd === 'operatorname')) {
        this.pos = saved;
        break;
      }
      const next = this.parseValueWithScripts();
      if (!next || next === '__OP_MUL__' || next === '__OP_DIV__') {
        this.pos = saved;
        break;
      }
      pieces.push(`*${next}`);
    }

    return pieces.join('');
  }

  private parseLetterRun(): string {
    const start = this.pos;
    while (this.pos < this.src.length && /[a-zA-Z]/.test(this.src[this.pos])) {
      this.pos += 1;
    }
    const word = this.src.slice(start, this.pos);
    const lower = word.toLowerCase();

    // Exact match for a single known function/constant/var
    if (lower === 'x') return 'x';
    if (lower === 'e') return 'e';
    if (lower === 'pi' || lower === 'tau') return lower;
    if (KNOWN_FUNCS.has(lower)) {
      return this.parseFunctionCall(lower);
    }

    // Greedily decompose glued letters like `ex`, `pix`, `xsin`, `lnx`
    const tokens: string[] = [];
    let i = 0;
    while (i < lower.length) {
      let matched: string | null = null;
      for (const candidate of KNOWN_WORD_TOKENS) {
        if (lower.startsWith(candidate, i)) {
          matched = candidate;
          break;
        }
      }
      if (!matched) {
        throw new Error(`Chưa hỗ trợ ký hiệu hoặc hàm "${word}".`);
      }
      tokens.push(matched);
      i += matched.length;
    }

    const out: string[] = [];
    for (let k = 0; k < tokens.length; k += 1) {
      const t = tokens[k];
      if (KNOWN_FUNCS.has(t)) {
        if (k === tokens.length - 1) {
          out.push(this.parseFunctionCall(t));
        } else {
          // Consume only contiguous non-function argument tokens up to the next function
          // e.g. `lnx` -> ln(x), `sinxcosx` -> sin(x)*cos(x)
          let end = k + 1;
          while (end < tokens.length && !KNOWN_FUNCS.has(tokens[end])) {
            end += 1;
          }
          const mapped = KNOWN_FUNC_ALIASES[t] ?? t;
          if (end > k + 1) {
            const arg = tokens.slice(k + 1, end).join('*');
            out.push(`${mapped}(${arg})`);
            k = end - 1;
          } else {
            throw new Error(`Hàm "${t}" thiếu đối số trước hàm "${tokens[end]}".`);
          }
        }
      } else {
        out.push(t);
      }
    }
    return out.join('*');
  }

  private parseSingleAtom(): string | null {
    this.skipSpaces();
    if (this.pos >= this.src.length) return null;

    const ch = this.src[this.pos];

    // Number literal
    if (/[0-9.]/.test(ch)) {
      const start = this.pos;
      let sawDot = false;
      while (this.pos < this.src.length) {
        const c = this.src[this.pos];
        if (c === '.') {
          if (sawDot) break;
          sawDot = true;
          this.pos += 1;
        } else if (c >= '0' && c <= '9') {
          this.pos += 1;
        } else {
          break;
        }
      }
      const rawNum = this.src.slice(start, this.pos);
      if (rawNum === '.') throw new Error('Dấu chấm "." chưa có chữ số.');
      return rawNum;
    }

    // Group { ... }
    if (ch === '{') {
      const raw = this.readBracedRaw();
      const inner = this.parseSubExpr(raw, 'Cặp ngoặc "{}" đang để trống.');
      return `(${inner})`;
    }

    // Parentheses ( ... ) or brackets [ ... ]
    if (ch === '(' || ch === '[') {
      const closeCh = ch === '(' ? ')' : ']';
      this.pos += 1;
      const inner = this.parseSequence();
      this.skipSpaces();
      if (this.peek() !== closeCh) {
        throw new Error(`Thiếu dấu ngoặc đóng "${closeCh}".`);
      }
      this.pos += 1;
      if (!inner) throw new Error(`Cặp ngoặc "${ch}${closeCh}" đang để trống.`);
      return `(${inner})`;
    }

    // Plain | ... | absolute value
    if (ch === '|') {
      this.pos += 1;
      const inner = this.parseSequence(undefined, true);
      this.skipSpaces();
      if (this.peek() !== '|') {
        throw new Error('Thiếu dấu đóng trị tuyệt đối "|".');
      }
      this.pos += 1;
      if (!inner) throw new Error('Trị tuyệt đối còn thiếu biểu thức bên trong.');
      return `abs(${inner})`;
    }

    // Letters (variable x, constants e/pi, or function names typed without backslash)
    if (/[a-zA-Z]/.test(ch)) {
      return this.parseLetterRun();
    }

    // LaTeX backslash commands
    if (ch === '\\') {
      const cmd = this.readCommand();

      if (IGNORED_COMMANDS.has(cmd)) {
        return this.parseSingleAtom();
      }

      if (cmd === 'placeholder') {
        // Consume optional {}
        this.skipSpaces();
        if (this.peek() === '{') {
          this.readBracedRaw();
        }
        throw new Error('Còn ô trống chưa nhập giá trị.');
      }

      if (cmd === 'cdot' || cmd === 'times' || cmd === 'ast') return '__OP_MUL__';
      if (cmd === 'div') return '__OP_DIV__';

      if (cmd === 'pi') return 'pi';
      if (cmd === 'tau') return 'tau';
      if (cmd === 'exponentialE') return 'e';
      if (cmd === 'imaginaryI') {
        throw new Error('Chưa hỗ trợ số phức (đơn vị ảo i).');
      }

      if (cmd === 'frac' || cmd === 'dfrac' || cmd === 'tfrac') {
        const numRaw = this.readBracedOrSingleChar('Phân số còn thiếu tử số.');
        const denRaw = this.readBracedOrSingleChar('Phân số còn thiếu mẫu số.');
        const num = this.parseSubExpr(numRaw, 'Phân số còn thiếu tử số.');
        const den = this.parseSubExpr(denRaw, 'Phân số còn thiếu mẫu số.');
        return `((${num})/(${den}))`;
      }

      if (cmd === 'sqrt') {
        const idxRaw = this.readOptionalBracketRaw();
        const argRaw = this.readBracedOrSingleChar('Căn thức còn thiếu biểu thức bên trong.');
        const arg = this.parseSubExpr(argRaw, 'Căn thức còn thiếu biểu thức bên trong.');
        if (idxRaw !== null) {
          const idx = this.parseSubExpr(idxRaw, 'Bậc căn chưa có giá trị.');
          const cleanIdx = idx.replace(/\s+/g, '');
          if (cleanIdx === '2') return `sqrt(${arg})`;
          if (cleanIdx === '3') return `cbrt(${arg})`;
          return `((${arg})^(1/(${idx})))`;
        }
        return `sqrt(${arg})`;
      }

      if (cmd === 'abs') {
        const arg = this.readGroupOrAtom('Trị tuyệt đối còn thiếu biểu thức bên trong.');
        return `abs(${arg})`;
      }

      if (cmd === 'left') {
        const delim = this.consumeLeftDelim();
        const inner = this.parseSequence((c) => c.isRightMatch(delim.kind));
        this.skipSpaces();
        const rightCmd = this.peekCommand();
        if (rightCmd === 'right') {
          this.readCommand();
          this.consumeRightDelim();
        } else if (delim.kind === 'abs' && (this.peek() === '|' || rightCmd === 'rvert' || rightCmd === 'vert')) {
          this.consumeRightDelim();
        } else if (delim.kind === 'paren' && this.peek() === ')') {
          this.consumeRightDelim();
        } else if (delim.kind === 'bracket' && this.peek() === ']') {
          this.consumeRightDelim();
        } else {
          throw new Error(
            delim.kind === 'abs'
              ? 'Thiếu dấu đóng trị tuyệt đối "|".'
              : 'Thiếu dấu ngoặc đóng tương ứng.',
          );
        }
        if (!inner) {
          throw new Error(
            delim.kind === 'abs'
              ? 'Trị tuyệt đối còn thiếu biểu thức bên trong.'
              : 'Cặp ngoặc đang để trống.',
          );
        }
        return delim.kind === 'abs' ? `abs(${inner})` : `(${inner})`;
      }

      if (cmd === 'lvert' || cmd === 'vert' || cmd === '|') {
        const inner = this.parseSequence((c) => c.isRightMatch('abs'));
        this.skipSpaces();
        const nextCmd = this.peekCommand();
        if (this.peek() === '|' || nextCmd === 'rvert' || nextCmd === 'vert' || nextCmd === '|') {
          this.consumeRightDelim();
        } else {
          throw new Error('Thiếu dấu đóng trị tuyệt đối "|".');
        }
        if (!inner) throw new Error('Trị tuyệt đối còn thiếu biểu thức bên trong.');
        return `abs(${inner})`;
      }

      if (cmd === '{' || cmd === 'lbrace') {
        const inner = this.parseSequence((c) => c.isRightMatch('brace'));
        this.skipSpaces();
        const nextCmd = this.peekCommand();
        if (nextCmd === '}' || nextCmd === 'rbrace') {
          this.consumeRightDelim();
        } else {
          throw new Error('Thiếu dấu ngoặc đóng "}".');
        }
        if (!inner) throw new Error('Cặp ngoặc "{}" đang để trống.');
        return `(${inner})`;
      }

      if (cmd === 'operatorname' || cmd === 'mathrm' || cmd === 'mathit' || cmd === 'mathbf') {
        // Optional star for \operatorname*
        this.skipSpaces();
        if (this.peek() === '*') this.pos += 1;
        const nameRaw = this.readBracedRaw().trim();
        const lower = nameRaw.toLowerCase();
        if (lower === 'e') return 'e';
        if (lower === 'pi') return 'pi';
        if (lower === 'x') return 'x';
        if (KNOWN_FUNCS.has(lower)) {
          return this.parseFunctionCall(lower);
        }
        throw new Error(`Chưa hỗ trợ ký hiệu hoặc hàm "${nameRaw}".`);
      }

      if (cmd === 'text') {
        const raw = this.readBracedRaw().trim();
        throw new Error(`Chưa hỗ trợ chữ thường "${raw}" trong biểu thức hàm số.`);
      }

      if (FUNCTION_COMMANDS.has(cmd)) {
        return this.parseFunctionCall(cmd);
      }

      const friendly = UNSUPPORTED_CMD_LABELS.get(cmd);
      if (friendly) {
        throw new Error(`Chưa hỗ trợ ${friendly} (\\${cmd}).`);
      }

      throw new Error(`Lệnh LaTeX chưa hỗ trợ: "\\${cmd}".`);
    }

    return null;
  }

  private readBracedOrSingleChar(emptyError: string): string {
    this.skipSpaces();
    const ch = this.peek();
    if (!ch) throw new Error(emptyError);
    if (ch === '{') return this.readBracedRaw();
    if (ch === '\\') {
      const start = this.pos;
      const cmd = this.readCommand();
      if (cmd === 'placeholder') {
        this.skipSpaces();
        if (this.peek() === '{') this.readBracedRaw();
        throw new Error('Còn ô trống chưa nhập giá trị.');
      }
      return this.src.slice(start, this.pos);
    }
    this.pos += 1;
    return ch;
  }

  parseAll(): string {
    const out = this.parseSequence();
    this.skipSpaces();
    if (this.pos < this.src.length) {
      const ch = this.src[this.pos];
      if (ch === ')' || ch === ']' || ch === '}') {
        throw new Error(`Thừa dấu ngoặc đóng "${ch}".`);
      }
      if (ch === '|') {
        throw new Error('Thiếu dấu mở trị tuyệt đối "|".');
      }
      throw new Error(`Cú pháp không hợp lệ gần "${this.src.slice(this.pos, this.pos + 12)}".`);
    }
    return out;
  }
}

export function latexToMathExpression(rawLatex: string): LatexConversionResult {
  const cleaned = stripLeadingYEquals(normalizePreLatex(rawLatex));
  if (!cleaned.trim()) {
    return {expr: null, error: null};
  }
  if (cleaned.length > 600) {
    return {expr: null, error: 'Công thức quá dài (tối đa 600 ký tự LaTeX).'};
  }
  try {
    const converter = new LatexConverter(cleaned);
    const expr = converter.parseAll();
    if (!expr.trim()) return {expr: null, error: null};
    return {expr, error: null};
  } catch (err) {
    return {
      expr: null,
      error: err instanceof Error ? err.message : 'Công thức LaTeX chưa hợp lệ.',
    };
  }
}

/**
 * Best-effort conversion of legacy plain expressions (from older .ntb files or presets)
 * into clean MathLive LaTeX for initial display.
 */
export function plainExprToLatex(expr: string): string {
  const s = expr.trim();
  if (!s) return '';
  // If it already contains LaTeX commands, return as-is
  if (s.includes('\\')) return s;
  let out = s
    .replace(/\bpi\b/gi, '\\pi')
    .replace(/\bsqrt\s*\(([^()]+)\)/gi, '\\sqrt{$1}')
    .replace(/\bcbrt\s*\(([^()]+)\)/gi, '\\sqrt[3]{$1}')
    .replace(/\babs\s*\(([^()]+)\)/gi, '\\left|$1\\right|')
    .replace(/\b(arcsin|arccos|arctan|sinh|cosh|tanh|sin|cos|tan|cot|sec|csc|ln|log|exp)\b/gi, (m) => `\\${m.toLowerCase()}`)
    .replace(/\*/g, '\\cdot ');
  // Simple single-token fraction like 1/x or x/2
  out = out.replace(/^([0-9a-zA-Z]+)\s*\/\s*([0-9a-zA-Z]+)$/, '\\frac{$1}{$2}');
  return out;
}
