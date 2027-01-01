import CodeBlockLowlight from '@tiptap/extension-code-block-lowlight';
import {Fragment} from '@tiptap/pm/model';
import {NodeViewWrapper, ReactNodeViewRenderer, type NodeViewProps} from '@tiptap/react';
import bash from 'highlight.js/lib/languages/bash';
import c from 'highlight.js/lib/languages/c';
import cpp from 'highlight.js/lib/languages/cpp';
import css from 'highlight.js/lib/languages/css';
import delphi from 'highlight.js/lib/languages/delphi';
import java from 'highlight.js/lib/languages/java';
import javascript from 'highlight.js/lib/languages/javascript';
import json from 'highlight.js/lib/languages/json';
import python from 'highlight.js/lib/languages/python';
import sql from 'highlight.js/lib/languages/sql';
import typescript from 'highlight.js/lib/languages/typescript';
import xml from 'highlight.js/lib/languages/xml';
import {createLowlight} from 'lowlight';
import React, {useCallback, useEffect, useRef, useState} from 'react';
import {CodeMirrorCodeEditor} from '../../components/common/CodeMirrorCodeEditor';
import {A5_LINE_HEIGHT_PX} from '../../types/notebook';
import {
  ALLOWED_CODE_LANGUAGES,
  CODE_LABEL_MAP,
  CODE_LANGUAGES,
} from '../code/codeConfig';
import {searchHighlightPluginKey} from './searchHighlight';

export {ALLOWED_CODE_LANGUAGES, CODE_LABEL_MAP, CODE_LANGUAGES};

// Retained solely for synchronous static syntax highlighting during PDF export (PrintDocument)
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
  pascal: delphi,
  sql,
  bash,
});

const CodeBlockNodeView: React.FC<NodeViewProps> = ({
  node,
  editor,
  getPos,
  updateAttributes,
}) => {
  const wrapperRef = useRef<HTMLDivElement>(null);
  const [searchQuery, setSearchQuery] = useState<string>(
    () => searchHighlightPluginKey.getState(editor.state)?.query ?? '',
  );

  const language =
    typeof node.attrs.language === 'string' && ALLOWED_CODE_LANGUAGES.has(node.attrs.language)
      ? node.attrs.language
      : 'plaintext';

  const codeText = node.textContent ?? '';

  // Subscribe to notebook Ctrl+F query state so matches highlight inside inline CodeMirror blocks
  useEffect(() => {
    const syncSearch = () => {
      if (editor.isDestroyed) return;
      const next = searchHighlightPluginKey.getState(editor.state)?.query ?? '';
      setSearchQuery((prev) => (prev === next ? prev : next));
    };
    syncSearch();
    editor.on('transaction', syncSearch);
    return () => {
      editor.off('transaction', syncSearch);
    };
  }, [editor]);

  // Snap outer wrapper height to an exact multiple of the ruled line height (27px)
  // using offsetHeight (zoom-invariant, never getBoundingClientRect).
  const handleHeightChange = useCallback((naturalH: number) => {
    const outer = wrapperRef.current;
    if (!outer) return;
    const lines = Math.max(2, Math.ceil((naturalH - 0.5) / A5_LINE_HEIGHT_PX));
    outer.style.height = `${lines * A5_LINE_HEIGHT_PX}px`;
  }, []);

  const handleCodeChange = useCallback(
    (nextCode: string) => {
      if (editor.isDestroyed) return;
      const pos = typeof getPos === 'function' ? getPos() : undefined;
      if (typeof pos !== 'number') return;

      const currentNode = editor.state.doc.nodeAt(pos);
      if (!currentNode || currentNode.type.name !== 'codeBlock') return;
      if (currentNode.textContent === nextCode) return;

      const start = pos + 1;
      const end = pos + currentNode.nodeSize - 1;
      const replacement = nextCode.length > 0 ? editor.schema.text(nextCode) : Fragment.empty;
      const tr = editor.state.tr
        .replaceWith(start, end, replacement)
        .setMeta('cmCodeOrigin', true);
      editor.view.dispatch(tr);
    },
    [editor, getPos],
  );

  const handleLanguageChange = useCallback(
    (nextLang: string) => {
      updateAttributes({language: nextLang});
    },
    [updateAttributes],
  );

  const blockId =
    typeof node.attrs.blockId === 'string' && node.attrs.blockId
      ? node.attrs.blockId
      : undefined;

  return (
    <NodeViewWrapper
      as="div"
      ref={wrapperRef}
      className="ntb-code-block-outer"
      data-block-id={blockId}
      contentEditable={false}
    >
      <CodeMirrorCodeEditor
        value={codeText}
        language={language}
        onChange={handleCodeChange}
        onLanguageChange={handleLanguageChange}
        onHeightChange={handleHeightChange}
        searchQuery={searchQuery}
      />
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

  addNodeView() {
    return ReactNodeViewRenderer(CodeBlockNodeView, {
      stopEvent: ({event}) => {
        const target = event.target as HTMLElement | null;
        if (!target) return false;
        // Let CodeMirror & header controls handle their own events without TipTap interfering
        return Boolean(target.closest('.ntb-code-block'));
      },
      ignoreMutation: () => true,
    });
  },
}).configure({
  lowlight,
  defaultLanguage: 'javascript',
});
