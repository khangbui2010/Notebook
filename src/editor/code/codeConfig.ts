import type {Completion, CompletionContext, CompletionResult} from '@codemirror/autocomplete';
import {snippetCompletion} from '@codemirror/autocomplete';
import type {Extension} from '@codemirror/state';

export const CODE_LANGUAGES: Array<{value: string; label: string}> = [
  {value: 'plaintext', label: 'Văn bản thuần'},
  {value: 'cpp', label: 'C++'},
  {value: 'c', label: 'C'},
  {value: 'python', label: 'Python'},
  {value: 'java', label: 'Java'},
  {value: 'pascal', label: 'Pascal'},
  {value: 'javascript', label: 'JavaScript'},
  {value: 'typescript', label: 'TypeScript'},
  {value: 'html', label: 'HTML / XML'},
  {value: 'css', label: 'CSS'},
  {value: 'json', label: 'JSON'},
  {value: 'sql', label: 'SQL'},
  {value: 'bash', label: 'Bash / Shell'},
];

export const ALLOWED_CODE_LANGUAGES = new Set(CODE_LANGUAGES.map((l) => l.value));

export const CODE_LABEL_MAP = new Map(CODE_LANGUAGES.map((l) => [l.value, l.label]));

export const AUTOCOMPLETE_PREF_KEY = 'ntb-code-autocomplete';
export const WORD_WRAP_PREF_KEY = 'ntb-code-word-wrap';
export const INDENT_MODE_PREF_KEY = 'ntb-code-indent-mode';

export type CodeIndentMode = '2' | '4' | 'tab';

export const CODE_INDENT_OPTIONS: Array<{value: CodeIndentMode; label: string; title: string}> = [
  {value: '2', label: '2', title: 'Thụt lề 2 dấu cách'},
  {value: '4', label: '4', title: 'Thụt lề 4 dấu cách'},
  {value: 'tab', label: 'Tab', title: 'Thụt lề bằng ký tự Tab (rộng 4)'},
];

export function getIndentUnitString(mode: CodeIndentMode): string {
  if (mode === '2') return '  ';
  if (mode === 'tab') return '\t';
  return '    ';
}

export function getTabSize(mode: CodeIndentMode): number {
  return mode === '2' ? 2 : 4;
}

const languageExtensionCache = new Map<string, Extension>();

/**
 * Lazy-loads only the requested CodeMirror 6 language grammar (100% offline bundle chunks).
 */
export async function loadCodeLanguageExtension(language: string): Promise<Extension> {
  const safeLang = ALLOWED_CODE_LANGUAGES.has(language) ? language : 'plaintext';
  if (safeLang === 'plaintext') return [];

  const cached = languageExtensionCache.get(safeLang);
  if (cached) return cached;

  let ext: Extension = [];
  switch (safeLang) {
    case 'cpp':
    case 'c': {
      const mod = await import('@codemirror/lang-cpp');
      ext = mod.cpp();
      break;
    }
    case 'python': {
      const mod = await import('@codemirror/lang-python');
      ext = mod.python();
      break;
    }
    case 'java': {
      const mod = await import('@codemirror/lang-java');
      ext = mod.java();
      break;
    }
    case 'javascript': {
      const mod = await import('@codemirror/lang-javascript');
      ext = mod.javascript({jsx: true});
      break;
    }
    case 'typescript': {
      const mod = await import('@codemirror/lang-javascript');
      ext = mod.javascript({typescript: true, jsx: true});
      break;
    }
    case 'html': {
      const mod = await import('@codemirror/lang-html');
      ext = mod.html();
      break;
    }
    case 'css': {
      const mod = await import('@codemirror/lang-css');
      ext = mod.css();
      break;
    }
    case 'json': {
      const mod = await import('@codemirror/lang-json');
      ext = mod.json();
      break;
    }
    case 'sql': {
      const mod = await import('@codemirror/lang-sql');
      ext = mod.sql();
      break;
    }
    case 'pascal': {
      const [{StreamLanguage}, {pascal}] = await Promise.all([
        import('@codemirror/language'),
        import('@codemirror/legacy-modes/mode/pascal'),
      ]);
      ext = StreamLanguage.define(pascal);
      break;
    }
    case 'bash': {
      const [{StreamLanguage}, {shell}] = await Promise.all([
        import('@codemirror/language'),
        import('@codemirror/legacy-modes/mode/shell'),
      ]);
      ext = StreamLanguage.define(shell);
      break;
    }
    default:
      ext = [];
  }

  languageExtensionCache.set(safeLang, ext);
  return ext;
}

const LANGUAGE_KEYWORDS: Record<string, string[]> = {
  cpp: [
    '#include', '#define', 'auto', 'bool', 'break', 'case', 'catch', 'char', 'class',
    'const', 'constexpr', 'continue', 'default', 'delete', 'do', 'double', 'else',
    'enum', 'false', 'float', 'for', 'friend', 'if', 'inline', 'int', 'long',
    'namespace', 'new', 'nullptr', 'operator', 'private', 'protected', 'public',
    'return', 'short', 'signed', 'sizeof', 'static', 'std', 'string', 'struct',
    'switch', 'template', 'this', 'throw', 'true', 'try', 'typedef', 'typename',
    'unsigned', 'using', 'vector', 'virtual', 'void', 'while',
    'cin', 'cout', 'cerr', 'endl', 'pair', 'map', 'set', 'queue', 'stack',
    'priority_queue', 'sort', 'push_back', 'size', 'empty', 'begin', 'end',
  ],
  c: [
    '#include', '#define', 'auto', 'break', 'case', 'char', 'const', 'continue',
    'default', 'do', 'double', 'else', 'enum', 'extern', 'float', 'for', 'goto',
    'if', 'int', 'long', 'register', 'return', 'short', 'signed', 'sizeof',
    'static', 'struct', 'switch', 'typedef', 'union', 'unsigned', 'void', 'volatile',
    'while', 'NULL', 'printf', 'scanf', 'malloc', 'calloc', 'realloc', 'free',
    'strlen', 'strcpy', 'strcmp', 'fprintf', 'fscanf', 'fopen', 'fclose',
  ],
  python: [
    'and', 'as', 'assert', 'async', 'await', 'break', 'class', 'continue', 'def',
    'del', 'elif', 'else', 'except', 'False', 'finally', 'for', 'from', 'global',
    'if', 'import', 'in', 'is', 'lambda', 'None', 'nonlocal', 'not', 'or', 'pass',
    'raise', 'return', 'True', 'try', 'while', 'with', 'yield',
    'print', 'input', 'len', 'range', 'int', 'float', 'str', 'list', 'dict', 'set',
    'tuple', 'bool', 'sum', 'min', 'max', 'sorted', 'enumerate', 'zip', 'append', 'map',
  ],
  java: [
    'abstract', 'boolean', 'break', 'byte', 'case', 'catch', 'char', 'class',
    'continue', 'default', 'do', 'double', 'else', 'enum', 'extends', 'false',
    'final', 'finally', 'float', 'for', 'if', 'implements', 'import', 'instanceof',
    'int', 'interface', 'long', 'new', 'null', 'package', 'private', 'protected',
    'public', 'return', 'short', 'static', 'String', 'super', 'switch', 'this',
    'throw', 'throws', 'true', 'try', 'void', 'while',
    'System', 'ArrayList', 'HashMap', 'HashSet', 'Arrays', 'Collections', 'Scanner', 'Math',
  ],
  pascal: [
    'program', 'uses', 'const', 'type', 'var', 'begin', 'end', 'procedure', 'function',
    'if', 'then', 'else', 'case', 'of', 'for', 'to', 'downto', 'do', 'while', 'repeat',
    'until', 'and', 'or', 'not', 'xor', 'div', 'mod', 'array', 'record', 'set', 'file',
    'integer', 'longint', 'int64', 'real', 'extended', 'double', 'boolean', 'char',
    'string', 'true', 'false', 'read', 'readln', 'write', 'writeln', 'inc', 'dec',
    'length', 'pos', 'copy', 'exit', 'break', 'continue', 'assign', 'reset', 'rewrite',
    'close', 'eof', 'nil', 'with',
  ],
  javascript: [
    'async', 'await', 'break', 'case', 'catch', 'class', 'const', 'continue',
    'default', 'delete', 'do', 'else', 'export', 'extends', 'false', 'finally',
    'for', 'function', 'if', 'import', 'in', 'instanceof', 'let', 'new', 'null',
    'of', 'return', 'static', 'super', 'switch', 'this', 'throw', 'true', 'try',
    'typeof', 'undefined', 'var', 'void', 'while',
    'console', 'Math', 'Array', 'Object', 'String', 'Number', 'Boolean', 'Map', 'Set',
    'Promise', 'JSON', 'document', 'window',
  ],
  typescript: [
    'abstract', 'any', 'as', 'async', 'await', 'boolean', 'break', 'case', 'catch',
    'class', 'const', 'continue', 'default', 'do', 'else', 'enum', 'export', 'extends',
    'false', 'finally', 'for', 'function', 'if', 'implements', 'import', 'in',
    'interface', 'let', 'never', 'new', 'null', 'number', 'of', 'private', 'protected',
    'public', 'readonly', 'return', 'static', 'string', 'super', 'switch', 'this',
    'throw', 'true', 'try', 'type', 'typeof', 'undefined', 'unknown', 'void', 'while',
    'Record', 'Partial', 'Promise', 'Array', 'Map', 'Set', 'console',
  ],
  sql: [
    'SELECT', 'FROM', 'WHERE', 'INSERT', 'INTO', 'VALUES', 'UPDATE', 'SET', 'DELETE',
    'CREATE', 'TABLE', 'ALTER', 'DROP', 'JOIN', 'INNER', 'LEFT', 'RIGHT', 'ON',
    'GROUP', 'BY', 'HAVING', 'ORDER', 'ASC', 'DESC', 'LIMIT', 'DISTINCT', 'AS',
    'AND', 'OR', 'NOT', 'NULL', 'IS', 'IN', 'LIKE', 'BETWEEN', 'COUNT', 'SUM', 'AVG',
    'MIN', 'MAX', 'PRIMARY', 'KEY', 'FOREIGN', 'REFERENCES',
  ],
  bash: [
    'if', 'then', 'elif', 'else', 'fi', 'for', 'in', 'do', 'done', 'while', 'case',
    'esac', 'function', 'return', 'exit', 'echo', 'printf', 'read', 'cd', 'ls', 'cp',
    'mv', 'rm', 'mkdir', 'cat', 'grep', 'find', 'sed', 'awk', 'chmod', 'export', 'local',
  ],
  css: [
    'display', 'flex', 'grid', 'position', 'absolute', 'relative', 'fixed', 'width',
    'height', 'margin', 'padding', 'border', 'border-radius', 'color', 'background',
    'background-color', 'font-family', 'font-size', 'font-weight', 'line-height',
    'justify-content', 'align-items', 'gap', 'overflow', 'transition', 'transform',
  ],
  html: [
    'div', 'span', 'section', 'article', 'header', 'footer', 'main', 'nav', 'h1', 'h2',
    'p', 'a', 'img', 'button', 'input', 'form', 'label', 'ul', 'ol', 'li', 'table',
    'thead', 'tbody', 'tr', 'th', 'td', 'script', 'style', 'link', 'meta', 'class', 'id',
  ],
};

function applySnippetIndent(template: string, unit: string): string {
  if (unit === '  ') return template;
  return template
    .split('\n')
    .map((line) => line.replace(/^(?:  )+/, (m) => unit.repeat(m.length / 2)))
    .join('\n');
}

function getLanguageSnippets(language: string, indentUnitStr: string): Completion[] {
  const s = (tpl: string, opt: Completion): Completion =>
    snippetCompletion(applySnippetIndent(tpl, indentUnitStr), opt);
  switch (language) {
    case 'cpp':
      return [
        s('#include <bits/stdc++.h>\nusing namespace std;\n\nint main() {\n  ${}\n  return 0;\n}', {
          label: 'main',
          detail: 'Khung C++ main',
          type: 'snippet',
          boost: 20,
        }),
        s('for (int ${i} = 0; ${i} < ${n}; ${i}++) {\n  ${}\n}', {
          label: 'for',
          detail: 'Vòng lặp for',
          type: 'snippet',
          boost: 18,
        }),
        s('if (${condition}) {\n  ${}\n}', {
          label: 'if',
          detail: 'Câu lệnh if',
          type: 'snippet',
          boost: 17,
        }),
        s('if (${condition}) {\n  ${}\n} else {\n  ${}\n}', {
          label: 'ifelse',
          detail: 'if / else',
          type: 'snippet',
          boost: 16,
        }),
        s('while (${condition}) {\n  ${}\n}', {
          label: 'while',
          detail: 'Vòng lặp while',
          type: 'snippet',
          boost: 15,
        }),
        s('cout << ${value} << "\\n";', {
          label: 'cout',
          detail: 'In ra stdout',
          type: 'snippet',
          boost: 14,
        }),
        s('#include <${iostream}>', {
          label: '#include',
          detail: 'Nạp thư viện',
          type: 'snippet',
          boost: 14,
        }),
      ];
    case 'c':
      return [
        s('#include <stdio.h>\n\nint main(void) {\n  ${}\n  return 0;\n}', {
          label: 'main',
          detail: 'Khung C main',
          type: 'snippet',
          boost: 20,
        }),
        s('for (int ${i} = 0; ${i} < ${n}; ${i}++) {\n  ${}\n}', {
          label: 'for',
          detail: 'Vòng lặp for',
          type: 'snippet',
          boost: 18,
        }),
        s('if (${condition}) {\n  ${}\n}', {
          label: 'if',
          detail: 'Câu lệnh if',
          type: 'snippet',
          boost: 17,
        }),
        s('while (${condition}) {\n  ${}\n}', {
          label: 'while',
          detail: 'Vòng lặp while',
          type: 'snippet',
          boost: 15,
        }),
        s('printf("${%d\\n}", ${x});', {
          label: 'printf',
          detail: 'In ra màn hình',
          type: 'snippet',
          boost: 14,
        }),
      ];
    case 'python':
      return [
        s('if __name__ == "__main__":\n  ${}', {
          label: 'main',
          detail: 'Điểm vào Python',
          type: 'snippet',
          boost: 20,
        }),
        s('for ${i} in range(${n}):\n  ${}', {
          label: 'for',
          detail: 'Vòng lặp for range',
          type: 'snippet',
          boost: 18,
        }),
        s('if ${condition}:\n  ${}', {
          label: 'if',
          detail: 'Câu lệnh if',
          type: 'snippet',
          boost: 17,
        }),
        s('def ${name}(${params}):\n  ${pass}', {
          label: 'def',
          detail: 'Định nghĩa hàm',
          type: 'snippet',
          boost: 16,
        }),
        s('while ${condition}:\n  ${}', {
          label: 'while',
          detail: 'Vòng lặp while',
          type: 'snippet',
          boost: 15,
        }),
      ];
    case 'java':
      return [
        s('public class ${Main} {\n  public static void main(String[] args) {\n    ${}\n  }\n}', {
          label: 'main',
          detail: 'Khung Java main',
          type: 'snippet',
          boost: 20,
        }),
        s('for (int ${i} = 0; ${i} < ${n}; ${i}++) {\n  ${}\n}', {
          label: 'for',
          detail: 'Vòng lặp for',
          type: 'snippet',
          boost: 18,
        }),
        s('if (${condition}) {\n  ${}\n}', {
          label: 'if',
          detail: 'Câu lệnh if',
          type: 'snippet',
          boost: 17,
        }),
        s('System.out.println(${x});', {
          label: 'sout',
          detail: 'System.out.println',
          type: 'snippet',
          boost: 15,
        }),
      ];
    case 'pascal':
      return [
        s('program ${Main};\nbegin\n  ${}\nend.', {
          label: 'main',
          detail: 'Khung chương trình Pascal',
          type: 'snippet',
          boost: 20,
        }),
        s('for ${i} := 1 to ${n} do\nbegin\n  ${}\nend;', {
          label: 'for',
          detail: 'Vòng lặp for..to..do',
          type: 'snippet',
          boost: 18,
        }),
        s('if ${condition} then\nbegin\n  ${}\nend;', {
          label: 'if',
          detail: 'Câu lệnh if..then',
          type: 'snippet',
          boost: 17,
        }),
        s('while ${condition} do\nbegin\n  ${}\nend;', {
          label: 'while',
          detail: 'Vòng lặp while..do',
          type: 'snippet',
          boost: 15,
        }),
      ];
    case 'javascript':
    case 'typescript':
      return [
        s('function ${main}() {\n  ${}\n}', {
          label: 'main',
          detail: 'Hàm chính',
          type: 'snippet',
          boost: 20,
        }),
        s('for (let ${i} = 0; ${i} < ${n}; ${i}++) {\n  ${}\n}', {
          label: 'for',
          detail: 'Vòng lặp for',
          type: 'snippet',
          boost: 18,
        }),
        s('if (${condition}) {\n  ${}\n}', {
          label: 'if',
          detail: 'Câu lệnh if',
          type: 'snippet',
          boost: 17,
        }),
        s('console.log(${value});', {
          label: 'log',
          detail: 'console.log',
          type: 'snippet',
          boost: 15,
        }),
      ];
    default:
      return [];
  }
}

export function createCodeCompletionSource(
  language: string,
  indentMode: CodeIndentMode = '4',
) {
  const safeLang = ALLOWED_CODE_LANGUAGES.has(language) ? language : 'plaintext';
  const keywordOptions: Completion[] = (LANGUAGE_KEYWORDS[safeLang] ?? []).map((kw) => ({
    label: kw,
    type: kw.startsWith('#') ? 'meta' : 'keyword',
  }));
  const snippetOptions = getLanguageSnippets(safeLang, getIndentUnitString(indentMode));

  return (context: CompletionContext): CompletionResult | null => {
    const word = context.matchBefore(/[#A-Za-z_][\w]*/);
    if (!word && !context.explicit) return null;
    if (word && word.from === word.to && !context.explicit) return null;

    const currentText = word?.text ?? '';
    const seen = new Set<string>();
    const options: Completion[] = [];

    for (const s of snippetOptions) {
      if (!seen.has(s.label)) {
        seen.add(s.label);
        options.push(s);
      }
    }

    for (const kw of keywordOptions) {
      if (!seen.has(kw.label)) {
        seen.add(kw.label);
        options.push(kw);
      }
    }

    // Collect existing identifiers inside the current code block
    const docStr = context.state.doc.toString();
    const idRegex = /[A-Za-z_]\w{1,}/g;
    let m: RegExpExecArray | null;
    while ((m = idRegex.exec(docStr)) !== null) {
      const token = m[0];
      if (token === currentText && m.index === word?.from) continue;
      if (!seen.has(token)) {
        seen.add(token);
        options.push({label: token, type: 'variable'});
      }
      if (options.length > 260) break;
    }

    return {
      from: word ? word.from : context.pos,
      options,
      validFor: /^[#A-Za-z_][\w]*$/,
    };
  };
}

export function readBoolPref(key: string, fallback: boolean): boolean {
  try {
    const val = window.localStorage.getItem(key);
    if (val === '1') return true;
    if (val === '0') return false;
    return fallback;
  } catch {
    return fallback;
  }
}

export function writeBoolPref(key: string, value: boolean): void {
  try {
    window.localStorage.setItem(key, value ? '1' : '0');
  } catch {
    // Ignore storage errors
  }
}

export function readIndentModePref(): CodeIndentMode {
  try {
    const val = window.localStorage.getItem(INDENT_MODE_PREF_KEY);
    if (val === '2' || val === '4' || val === 'tab') return val;
    return '4';
  } catch {
    return '4';
  }
}

export function writeIndentModePref(mode: CodeIndentMode): void {
  try {
    window.localStorage.setItem(INDENT_MODE_PREF_KEY, mode);
  } catch {
    // Ignore storage errors
  }
}
