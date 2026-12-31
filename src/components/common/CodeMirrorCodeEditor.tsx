import {
  autocompletion,
  closeBrackets,
  closeBracketsKeymap,
  completionKeymap,
} from '@codemirror/autocomplete';
import {
  copyLineDown,
  copyLineUp,
  defaultKeymap,
  deleteLine,
  history,
  historyKeymap,
  indentWithTab,
  moveLineDown,
  moveLineUp,
  toggleComment,
} from '@codemirror/commands';
import {
  bracketMatching,
  foldGutter,
  foldKeymap,
  indentOnInput,
  indentUnit,
} from '@codemirror/language';
import {
  highlightSelectionMatches,
  searchKeymap,
  selectNextOccurrence,
  selectSelectionMatches,
} from '@codemirror/search';
import {
  Compartment,
  EditorState,
  RangeSetBuilder,
  StateEffect,
  StateField,
  type Extension,
} from '@codemirror/state';
import {
  crosshairCursor,
  Decoration,
  drawSelection,
  dropCursor,
  EditorView,
  highlightActiveLine,
  highlightActiveLineGutter,
  highlightSpecialChars,
  highlightTrailingWhitespace,
  keymap,
  lineNumbers,
  placeholder as cmPlaceholder,
  rectangularSelection,
  type DecorationSet,
} from '@codemirror/view';
import {Check, Copy, Sparkles, WrapText} from 'lucide-react';
import React, {useCallback, useEffect, useLayoutEffect, useRef, useState} from 'react';
import {
  ALLOWED_CODE_LANGUAGES,
  AUTOCOMPLETE_PREF_KEY,
  CODE_INDENT_OPTIONS,
  CODE_LANGUAGES,
  WORD_WRAP_PREF_KEY,
  createCodeCompletionSource,
  getIndentUnitString,
  getTabSize,
  loadCodeLanguageExtension,
  readBoolPref,
  readIndentModePref,
  writeBoolPref,
  writeIndentModePref,
  type CodeIndentMode,
} from '../../editor/code/codeConfig';
import {
  isInsideFlipAnimation,
  registerCodeEditorMeasurer,
} from '../../editor/code/codeMeasure';
import {createCodeThemeExtension, rainbowBrackets} from '../../editor/code/codeTheme';
import {findNormalizedRanges, normalizeViSearch} from '../../editor/search/notebookSearch';

const setNotebookSearchQueryEffect = StateEffect.define<string>();

const notebookSearchHighlightField = StateField.define<DecorationSet>({
  create: () => Decoration.none,
  update(decorations, tr) {
    let query: string | null = null;
    for (const eff of tr.effects) {
      if (eff.is(setNotebookSearchQueryEffect)) {
        query = eff.value;
      }
    }
    if (query === null) {
      return tr.docChanged ? decorations.map(tr.changes) : decorations;
    }
    const needle = normalizeViSearch(query);
    if (!needle) return Decoration.none;
    const ranges = findNormalizedRanges(tr.state.doc.toString(), needle);
    if (ranges.length === 0) return Decoration.none;
    const builder = new RangeSetBuilder<Decoration>();
    const mark = Decoration.mark({class: 'ntb-cm-notebook-search'});
    for (const r of ranges) {
      if (r.end > r.start) {
        builder.add(r.start, r.end, mark);
      }
    }
    return builder.finish();
  },
  provide: (f) => EditorView.decorations.from(f),
});

function detectDarkMode(): boolean {
  if (typeof document === 'undefined') return false;
  return document.documentElement.classList.contains('dark');
}

function buildIndentExtension(mode: CodeIndentMode): Extension {
  return [
    indentUnit.of(getIndentUnitString(mode)),
    EditorState.tabSize.of(getTabSize(mode)),
  ];
}

export interface CodeMirrorCodeEditorProps {
  value: string;
  language: string;
  onChange: (nextCode: string) => void;
  onLanguageChange: (nextLang: string) => void;
  onHeightChange?: (unzoomedHeightPx: number) => void;
  onFocus?: () => void;
  onBlur?: () => void;
  searchQuery?: string;
  isFloat?: boolean;
  placeholder?: string;
}

/**
 * Shared CodeMirror 6 editor used by both inline code blocks and free-floating code blocks.
 * Measures frame height via `offsetHeight` so height stays identical at every zoom level.
 */
export const CodeMirrorCodeEditor: React.FC<CodeMirrorCodeEditorProps> = ({
  value,
  language,
  onChange,
  onLanguageChange,
  onHeightChange,
  onFocus,
  onBlur,
  searchQuery = '',
  isFloat = false,
  placeholder = 'Nhập mã nguồn…',
}) => {
  const safeLang = ALLOWED_CODE_LANGUAGES.has(language) ? language : 'plaintext';

  const rootRef = useRef<HTMLDivElement>(null);
  const hostRef = useRef<HTMLDivElement>(null);
  const viewRef = useRef<EditorView | null>(null);

  const langCompartmentRef = useRef(new Compartment());
  const themeCompartmentRef = useRef(new Compartment());
  const autocompleteCompartmentRef = useRef(new Compartment());
  const wrapCompartmentRef = useRef(new Compartment());
  const indentCompartmentRef = useRef(new Compartment());

  const lastEmittedValueRef = useRef(value);
  const valueRef = useRef(value);
  valueRef.current = value;
  const safeLangRef = useRef(safeLang);
  safeLangRef.current = safeLang;
  const remeasureRafRef = useRef<number | null>(null);
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;
  const onHeightChangeRef = useRef(onHeightChange);
  onHeightChangeRef.current = onHeightChange;
  const onFocusRef = useRef(onFocus);
  onFocusRef.current = onFocus;
  const onBlurRef = useRef(onBlur);
  onBlurRef.current = onBlur;

  const [copied, setCopied] = useState(false);
  const [viewReady, setViewReady] = useState(false);
  const [waitingForFlip, setWaitingForFlip] = useState(false);
  const [autocompleteEnabled, setAutocompleteEnabled] = useState<boolean>(() =>
    readBoolPref(AUTOCOMPLETE_PREF_KEY, true),
  );
  const [wordWrapEnabled, setWordWrapEnabled] = useState<boolean>(() =>
    readBoolPref(WORD_WRAP_PREF_KEY, isFloat),
  );
  const [indentMode, setIndentMode] = useState<CodeIndentMode>(() =>
    readIndentModePref(),
  );

  const reportHeight = useCallback(() => {
    const el = rootRef.current;
    if (!el) return;
    // Always measure offsetHeight (un-transformed layout pixels, invariant across CSS transform zoom!)
    onHeightChangeRef.current?.(el.offsetHeight);
  }, []);

  const scheduleRemeasure = useCallback(() => {
    const view = viewRef.current;
    if (!view || isInsideFlipAnimation(hostRef.current)) return;
    if (remeasureRafRef.current !== null) {
      window.cancelAnimationFrame(remeasureRafRef.current);
      remeasureRafRef.current = null;
    }
    view.requestMeasure();
    remeasureRafRef.current = window.requestAnimationFrame(() => {
      remeasureRafRef.current = null;
      if (!viewRef.current || isInsideFlipAnimation(hostRef.current)) return;
      viewRef.current.requestMeasure();
      remeasureRafRef.current = window.requestAnimationFrame(() => {
        remeasureRafRef.current = null;
        reportHeight();
      });
    });
  }, [reportHeight]);

  const buildAutocompleteExt = useCallback(
    (lang: string, enabled: boolean, mode: CodeIndentMode): Extension => {
      if (!enabled) return [];
      return autocompletion({
        override: [createCodeCompletionSource(lang, mode)],
        activateOnTyping: true,
        maxRenderedOptions: 14,
      });
    },
    [],
  );

  // Mount CodeMirror 6 once the sheet is flat (avoids 3D perspective distorting
  // lineHeight/scaleY measurements during page-turn animations).
  useLayoutEffect(() => {
    const host = hostRef.current;
    if (!host) return;

    let cancelled = false;
    let mountedView: EditorView | null = null;
    let themeObserver: MutationObserver | null = null;
    let unregisterMeasurer: (() => void) | null = null;
    let fallbackTimer: number | null = null;
    let sheetEl: HTMLElement | null = null;

    const mountEditor = () => {
      if (cancelled || mountedView || !hostRef.current) return;
      setWaitingForFlip(false);

      const initialDoc = valueRef.current;
      const initialLang = safeLangRef.current;
      const initialDark = detectDarkMode();
      const initialWrap = readBoolPref(WORD_WRAP_PREF_KEY, isFloat);
      const initialAuto = readBoolPref(AUTOCOMPLETE_PREF_KEY, true);
      const initialIndent = readIndentModePref();

      const ideKeymap = keymap.of([
        {key: 'Mod-/', run: toggleComment},
        {key: 'Alt-ArrowUp', run: moveLineUp},
        {key: 'Alt-ArrowDown', run: moveLineDown},
        {key: 'Shift-Alt-ArrowDown', run: copyLineDown},
        {key: 'Shift-Alt-ArrowUp', run: copyLineUp},
        {key: 'Mod-d', run: selectNextOccurrence, preventDefault: true},
        {key: 'Mod-Shift-l', run: selectSelectionMatches, preventDefault: true},
        {key: 'Mod-Shift-k', run: deleteLine, preventDefault: true},
        ...closeBracketsKeymap,
        ...completionKeymap,
        ...foldKeymap,
        ...searchKeymap,
        indentWithTab,
        ...defaultKeymap,
        ...historyKeymap,
      ]);

      const state = EditorState.create({
        doc: initialDoc,
        extensions: [
          lineNumbers(),
          highlightActiveLineGutter(),
          highlightSpecialChars(),
          history(),
          foldGutter(),
          drawSelection(),
          dropCursor(),
          EditorState.allowMultipleSelections.of(true),
          EditorView.clickAddsSelectionRange.of((e) => e.altKey),
          rectangularSelection(),
          crosshairCursor(),
          indentOnInput(),
          indentCompartmentRef.current.of(buildIndentExtension(initialIndent)),
          bracketMatching(),
          closeBrackets(),
          highlightActiveLine(),
          highlightSelectionMatches(),
          highlightTrailingWhitespace(),
          rainbowBrackets,
          cmPlaceholder(placeholder),
          notebookSearchHighlightField,
          ideKeymap,
          langCompartmentRef.current.of([]),
          themeCompartmentRef.current.of(createCodeThemeExtension(initialDark)),
          autocompleteCompartmentRef.current.of(
            buildAutocompleteExt(initialLang, initialAuto, initialIndent),
          ),
          wrapCompartmentRef.current.of(initialWrap ? EditorView.lineWrapping : []),
          EditorView.domEventHandlers({
            keydown: (event) => {
              // Keep Ctrl+S / Ctrl+O working at app level; isolate all editor shortcuts inside CodeMirror
              const mod = event.ctrlKey || event.metaKey;
              const k = event.key.toLowerCase();
              if (mod && (k === 's' || k === 'o')) {
                return false;
              }
              event.stopPropagation();
              return false;
            },
            focus: () => {
              onFocusRef.current?.();
              return false;
            },
            blur: () => {
              onBlurRef.current?.();
              return false;
            },
          }),
          EditorView.updateListener.of((update) => {
            if (update.docChanged) {
              const next = update.state.doc.toString();
              if (next !== lastEmittedValueRef.current) {
                lastEmittedValueRef.current = next;
                onChangeRef.current(next);
              }
            }
            if (update.docChanged || update.geometryChanged || update.heightChanged) {
              window.requestAnimationFrame(reportHeight);
            }
          }),
        ],
      });

      const view = new EditorView({
        state,
        parent: hostRef.current,
      });
      mountedView = view;
      viewRef.current = view;
      lastEmittedValueRef.current = initialDoc;
      setViewReady(true);
      reportHeight();
      scheduleRemeasure();

      unregisterMeasurer = registerCodeEditorMeasurer(scheduleRemeasure);

      // React to light/dark theme toggle dynamically
      themeObserver = new MutationObserver(() => {
        if (!viewRef.current) return;
        const dark = detectDarkMode();
        viewRef.current.dispatch({
          effects: themeCompartmentRef.current.reconfigure(createCodeThemeExtension(dark)),
        });
        scheduleRemeasure();
      });
      themeObserver.observe(document.documentElement, {
        attributes: true,
        attributeFilter: ['class'],
      });
    };

    const handleAnimationEnd = (e: AnimationEvent) => {
      if (e.target !== sheetEl) return;
      if (fallbackTimer !== null) {
        window.clearTimeout(fallbackTimer);
        fallbackTimer = null;
      }
      sheetEl?.removeEventListener('animationend', handleAnimationEnd);
      // Defer 1 rAF so the browser clears the CSS animation transform before CodeMirror measures
      window.requestAnimationFrame(mountEditor);
    };

    if (isInsideFlipAnimation(host)) {
      setWaitingForFlip(true);
      sheetEl = host.closest('.notebook-sheet') as HTMLElement | null;
      sheetEl?.addEventListener('animationend', handleAnimationEnd);
      fallbackTimer = window.setTimeout(() => {
        fallbackTimer = null;
        sheetEl?.removeEventListener('animationend', handleAnimationEnd);
        mountEditor();
      }, 420);
      reportHeight();
    } else {
      mountEditor();
    }

    return () => {
      cancelled = true;
      if (fallbackTimer !== null) window.clearTimeout(fallbackTimer);
      sheetEl?.removeEventListener('animationend', handleAnimationEnd);
      if (remeasureRafRef.current !== null) {
        window.cancelAnimationFrame(remeasureRafRef.current);
        remeasureRafRef.current = null;
      }
      unregisterMeasurer?.();
      themeObserver?.disconnect();
      mountedView?.destroy();
      viewRef.current = null;
      setViewReady(false);
    };
    // Intentionally mount once; dynamic props synchronize via effects below
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Lazy-load and switch language grammar & completions only when needed
  useEffect(() => {
    if (!viewReady) return;
    let cancelled = false;
    const view = viewRef.current;
    if (!view) return;

    view.dispatch({
      effects: autocompleteCompartmentRef.current.reconfigure(
        buildAutocompleteExt(safeLang, autocompleteEnabled, indentMode),
      ),
    });

    void loadCodeLanguageExtension(safeLang).then((ext) => {
      if (cancelled || !viewRef.current) return;
      viewRef.current.dispatch({
        effects: langCompartmentRef.current.reconfigure(ext),
      });
      scheduleRemeasure();
    });

    return () => {
      cancelled = true;
    };
  }, [viewReady, safeLang, autocompleteEnabled, indentMode, buildAutocompleteExt, scheduleRemeasure]);

  // Reconfigure indentUnit and tabSize only; never rewrite existing code indentation
  useEffect(() => {
    if (!viewReady) return;
    const view = viewRef.current;
    if (!view) return;
    view.dispatch({
      effects: indentCompartmentRef.current.reconfigure(buildIndentExtension(indentMode)),
    });
    scheduleRemeasure();
  }, [viewReady, indentMode, scheduleRemeasure]);

  // Toggle word wrap cleanly and re-measure wrapped line heights & gutters
  useEffect(() => {
    if (!viewReady) return;
    const view = viewRef.current;
    if (!view) return;
    view.dispatch({
      effects: wrapCompartmentRef.current.reconfigure(
        wordWrapEnabled ? EditorView.lineWrapping : [],
      ),
    });
    scheduleRemeasure();
  }, [viewReady, wordWrapEnabled, scheduleRemeasure]);

  // Sync external value changes (e.g. Undo/Redo, reload, page sync)
  useEffect(() => {
    if (!viewReady) return;
    const view = viewRef.current;
    if (!view) return;
    if (value === lastEmittedValueRef.current) return;
    const current = view.state.doc.toString();
    if (current === value) {
      lastEmittedValueRef.current = value;
      return;
    }
    lastEmittedValueRef.current = value;
    const maxLen = value.length;
    const prevAnchor = Math.min(view.state.selection.main.anchor, maxLen);
    const prevHead = Math.min(view.state.selection.main.head, maxLen);
    view.dispatch({
      changes: {from: 0, to: current.length, insert: value},
      selection: {anchor: prevAnchor, head: prevHead},
    });
    scheduleRemeasure();
  }, [viewReady, value, scheduleRemeasure]);

  // Sync notebook Ctrl+F query highlight inside CodeMirror
  useEffect(() => {
    if (!viewReady) return;
    const view = viewRef.current;
    if (!view) return;
    view.dispatch({
      effects: setNotebookSearchQueryEffect.of(searchQuery),
    });
  }, [viewReady, searchQuery]);

  // Observe un-zoomed layout height via ResizeObserver + offsetHeight
  useLayoutEffect(() => {
    const el = rootRef.current;
    if (!el) return;
    reportHeight();
    if (typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(() => reportHeight());
    ro.observe(el);
    return () => ro.disconnect();
  }, [reportHeight]);

  const handleToggleAutocomplete = (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setAutocompleteEnabled((prev) => {
      const next = !prev;
      writeBoolPref(AUTOCOMPLETE_PREF_KEY, next);
      return next;
    });
  };

  const handleToggleWordWrap = (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setWordWrapEnabled((prev) => {
      const next = !prev;
      writeBoolPref(WORD_WRAP_PREF_KEY, next);
      return next;
    });
  };

  const handleCopy = async (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    const codeText = viewRef.current?.state.doc.toString() ?? value;
    try {
      await navigator.clipboard.writeText(codeText);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1600);
    } catch {
      const ta = document.createElement('textarea');
      ta.value = codeText;
      ta.style.position = 'fixed';
      ta.style.left = '-9999px';
      document.body.appendChild(ta);
      ta.select();
      try {
        document.execCommand('copy');
        setCopied(true);
        window.setTimeout(() => setCopied(false), 1600);
      } finally {
        document.body.removeChild(ta);
      }
    }
  };

  return (
    <div
      ref={rootRef}
      className={`ntb-code-block ntb-cm-wrapper w-full ${isFloat ? 'ntb-float-code-block' : ''}`}
      contentEditable={false}
    >
      <div className="ntb-code-header">
        <div className="flex items-center gap-1.5 min-w-0">
          <select
            value={safeLang}
            onChange={(e) => onLanguageChange(e.target.value)}
            onPointerDown={(e) => e.stopPropagation()}
            onMouseDown={(e) => e.stopPropagation()}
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

          <div
            className="ntb-cm-indent-group"
            role="group"
            aria-label="Chế độ thụt lề"
            title="Thụt lề cho Tab, Shift+Tab, Enter và độ rộng ký tự Tab"
          >
            {CODE_INDENT_OPTIONS.map((opt) => (
              <button
                key={opt.value}
                type="button"
                onMouseDown={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                }}
                onPointerDown={(e) => e.stopPropagation()}
                onClick={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  setIndentMode(opt.value);
                  writeIndentModePref(opt.value);
                }}
                className={`ntb-cm-indent-btn ${indentMode === opt.value ? 'ntb-cm-indent-btn-active' : ''}`}
                title={opt.title}
                aria-pressed={indentMode === opt.value}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        <div className="flex items-center gap-1">
          <button
            type="button"
            onMouseDown={(e) => e.preventDefault()}
            onPointerDown={(e) => e.stopPropagation()}
            onClick={handleToggleWordWrap}
            className={`ntb-code-copy-btn ${wordWrapEnabled ? 'ntb-cm-btn-active' : ''}`}
            title={wordWrapEnabled ? 'Tắt tự xuống dòng' : 'Bật tự xuống dòng'}
            aria-pressed={wordWrapEnabled}
          >
            <WrapText className="h-3 w-3" strokeWidth={1.9} />
            <span className="hidden sm:inline">Xuống dòng</span>
          </button>

          <button
            type="button"
            onMouseDown={(e) => e.preventDefault()}
            onPointerDown={(e) => e.stopPropagation()}
            onClick={handleToggleAutocomplete}
            className={`ntb-code-copy-btn ${autocompleteEnabled ? 'ntb-cm-btn-active' : ''}`}
            title={autocompleteEnabled ? 'Tắt gợi ý code' : 'Bật gợi ý code'}
            aria-pressed={autocompleteEnabled}
          >
            <Sparkles className="h-3 w-3" strokeWidth={1.9} />
            <span className="hidden sm:inline">Gợi ý</span>
          </button>

          <button
            type="button"
            onMouseDown={(e) => e.preventDefault()}
            onPointerDown={(e) => e.stopPropagation()}
            onClick={handleCopy}
            className="ntb-code-copy-btn"
            title="Sao chép mã nguồn"
          >
            {copied ? (
              <>
                <Check className="h-3 w-3" strokeWidth={2.2} />
                <span>Đã chép</span>
              </>
            ) : (
              <>
                <Copy className="h-3 w-3" strokeWidth={1.9} />
                <span>Sao chép</span>
              </>
            )}
          </button>
        </div>
      </div>

      {waitingForFlip && (
        <div
          className="ntb-cm-flip-placeholder"
          aria-hidden="true"
          style={{tabSize: getTabSize(indentMode)}}
        >
          <div className="ntb-cm-flip-gutter">
            {Array.from({length: Math.max(1, value.split('\n').length)}, (_, i) => i + 1).join('\n')}
          </div>
          <pre className={`ntb-cm-flip-code ${wordWrapEnabled ? 'is-wrap' : ''}`}>
            {value || ' '}
          </pre>
        </div>
      )}

      <div
        ref={hostRef}
        className="ntb-cm-host"
        style={waitingForFlip ? {display: 'none'} : undefined}
        onPointerDown={(e) => {
          // Clicking/selecting/Alt-dragging inside code never drags float block or steals TipTap focus
          e.stopPropagation();
        }}
        onMouseDown={(e) => {
          e.stopPropagation();
        }}
        onCopy={(e) => e.stopPropagation()}
        onCut={(e) => e.stopPropagation()}
        onPaste={(e) => e.stopPropagation()}
      />
    </div>
  );
};
