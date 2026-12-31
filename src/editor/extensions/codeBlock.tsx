import CodeBlockLowlight from '@tiptap/extension-code-block-lowlight';
import {NodeViewContent, NodeViewWrapper, ReactNodeViewRenderer, type NodeViewProps} from '@tiptap/react';
import bash from 'highlight.js/lib/languages/bash';
import c from 'highlight.js/lib/languages/c';
import cpp from 'highlight.js/lib/languages/cpp';
import css from 'highlight.js/lib/languages/css';
import java from 'highlight.js/lib/languages/java';
import javascript from 'highlight.js/lib/languages/javascript';
import json from 'highlight.js/lib/languages/json';
import python from 'highlight.js/lib/languages/python';
import sql from 'highlight.js/lib/languages/sql';
import typescript from 'highlight.js/lib/languages/typescript';
import xml from 'highlight.js/lib/languages/xml';
import {createLowlight} from 'lowlight';
import {Check, Copy} from 'lucide-react';
import React, {useEffect, useRef, useState} from 'react';
import {A5_LINE_HEIGHT_PX} from '../../types/notebook';

export const CODE_LANGUAGES: Array<{value: string; label: string}> = [
  {value: 'plaintext', label: 'Văn bản thuần'},
  {value: 'javascript', label: 'JavaScript'},
  {value: 'typescript', label: 'TypeScript'},
  {value: 'python', label: 'Python'},
  {value: 'html', label: 'HTML / XML'},
  {value: 'css', label: 'CSS'},
  {value: 'json', label: 'JSON'},
  {value: 'c', label: 'C'},
  {value: 'cpp', label: 'C++'},
  {value: 'java', label: 'Java'},
  {value: 'sql', label: 'SQL'},
  {value: 'bash', label: 'Bash / Shell'},
];

export const ALLOWED_CODE_LANGUAGES = new Set(CODE_LANGUAGES.map((l) => l.value));

export const lowlight = createLowlight();
lowlight.register({
  javascript,
  typescript,
  python,
  xml,
  html: xml,
  css,
  json,
  c,
  cpp,
  java,
  sql,
  bash,
});

const CodeBlockNodeView: React.FC<NodeViewProps> = ({node, updateAttributes}) => {
  const wrapperRef = useRef<HTMLDivElement>(null);
  const innerRef = useRef<HTMLDivElement>(null);
  const [copied, setCopied] = useState(false);

  const language =
    typeof node.attrs.language === 'string' && ALLOWED_CODE_LANGUAGES.has(node.attrs.language)
      ? node.attrs.language
      : 'plaintext';

  // Snap outer wrapper height to an exact multiple of the ruled line height (27px)
  // so subsequent paragraphs stay perfectly locked on the horizontal notebook lines.
  useEffect(() => {
    const outer = wrapperRef.current;
    const inner = innerRef.current;
    if (!outer || !inner) return;

    const snap = () => {
      const naturalH = inner.getBoundingClientRect().height;
      const lines = Math.max(2, Math.ceil(naturalH / A5_LINE_HEIGHT_PX));
      const targetH = lines * A5_LINE_HEIGHT_PX;
      outer.style.height = `${targetH}px`;
    };

    snap();
    const observer = new ResizeObserver(snap);
    observer.observe(inner);
    return () => observer.disconnect();
  }, []);

  const handleCopy = async (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    const codeText = node.textContent || '';
    try {
      await navigator.clipboard.writeText(codeText);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // Fallback copy via temporary textarea
      const ta = document.createElement('textarea');
      ta.value = codeText;
      ta.style.position = 'fixed';
      ta.style.left = '-9999px';
      document.body.appendChild(ta);
      ta.select();
      try {
        document.execCommand('copy');
        setCopied(true);
        window.setTimeout(() => setCopied(false), 1800);
      } finally {
        document.body.removeChild(ta);
      }
    }
  };

  return (
    <NodeViewWrapper as="div" ref={wrapperRef} className="ntb-code-block-outer">
      <div ref={innerRef} className="ntb-code-block">
        <div className="ntb-code-header" contentEditable={false}>
          <select
            value={language}
            onChange={(e) => updateAttributes({language: e.target.value})}
            className="ntb-code-lang-select"
            aria-label="Ngôn ngữ lập trình"
            title="Chọn ngôn ngữ để tô màu cú pháp"
          >
            {CODE_LANGUAGES.map((lang) => (
              <option key={lang.value} value={lang.value}>
                {lang.label}
              </option>
            ))}
          </select>

          <button
            type="button"
            onMouseDown={(e) => e.preventDefault()}
            onClick={handleCopy}
            className="ntb-code-copy-btn"
            title="Sao chép mã nguồn"
          >
            {copied ? (
              <>
                <Check className="h-3 w-3" strokeWidth={2.2} />
                <span>Đã sao chép</span>
              </>
            ) : (
              <>
                <Copy className="h-3 w-3" strokeWidth={1.9} />
                <span>Sao chép</span>
              </>
            )}
          </button>
        </div>

        <pre className="ntb-code-pre">
          <NodeViewContent<'code'> as="code" className={`hljs language-${language}`} />
        </pre>
      </div>
    </NodeViewWrapper>
  );
};

export const NotebookCodeBlock = CodeBlockLowlight.extend({
  addAttributes() {
    return {
      language: {
        default: 'javascript',
        parseHTML: (element) => {
          const langAttr = element.getAttribute('data-language');
          if (langAttr && ALLOWED_CODE_LANGUAGES.has(langAttr)) return langAttr;
          const className = element.firstElementChild?.getAttribute('class') || '';
          const match = className.match(/language-([a-z0-9]+)/i);
          if (match && ALLOWED_CODE_LANGUAGES.has(match[1].toLowerCase())) {
            return match[1].toLowerCase();
          }
          return 'plaintext';
        },
        renderHTML: (attributes) => {
          const lang =
            typeof attributes.language === 'string' && ALLOWED_CODE_LANGUAGES.has(attributes.language)
              ? attributes.language
              : 'plaintext';
          return {
            'data-language': lang,
          };
        },
      },
    };
  },

  addKeyboardShortcuts() {
    return {
      Tab: () => {
        if (this.editor.view.composing) return false;
        if (!this.editor.isActive(this.name)) return false;
        this.editor.commands.insertContent('  ');
        return true;
      },
      'Shift-Tab': () => {
        if (this.editor.view.composing) return false;
        if (!this.editor.isActive(this.name)) return false;

        const {state, dispatch} = this.editor.view;
        const {$from} = state.selection;
        if (!$from.parent || $from.parent.type.name !== this.name) return false;

        const textBefore = $from.parent.textBetween(0, $from.parentOffset, '\n', '');
        const lineStartInNode = textBefore.lastIndexOf('\n') + 1;
        const blockStart = $from.start();
        const lineStartPos = blockStart + lineStartInNode;
        const lineTextAfterStart = $from.parent.textBetween(
          lineStartInNode,
          $from.parent.content.size,
          '\n',
          '',
        );

        let removeCount = 0;
        if (lineTextAfterStart.startsWith('  ')) removeCount = 2;
        else if (lineTextAfterStart.startsWith(' ') || lineTextAfterStart.startsWith('\t')) {
          removeCount = 1;
        }

        if (removeCount > 0) {
          dispatch(state.tr.delete(lineStartPos, lineStartPos + removeCount));
        }
        return true;
      },
    };
  },

  addNodeView() {
    return ReactNodeViewRenderer(CodeBlockNodeView);
  },
}).configure({
  lowlight,
  defaultLanguage: 'javascript',
});
