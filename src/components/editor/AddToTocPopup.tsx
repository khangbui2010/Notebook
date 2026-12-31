import {BookOpen, ChevronDown, ChevronRight, CornerDownRight, X} from 'lucide-react';
import React, {useEffect, useMemo, useRef, useState} from 'react';
import type {TocItem} from '../../types/notebook';
import {buildChildrenMap} from '../../utils/tocTree';

interface AddToTocPopupProps {
  open: boolean;
  anchorRect: {left: number; top: number; bottom: number};
  notebookName: string;
  tocItems: TocItem[];
  initialTitle: string;
  initialParentId: string | null;
  onSave: (title: string, parentId: string | null) => void;
  onCancel: () => void;
}

export const AddToTocPopup: React.FC<AddToTocPopupProps> = ({
  open,
  anchorRect,
  notebookName,
  tocItems,
  initialTitle,
  initialParentId,
  onSave,
  onCancel,
}) => {
  const [title, setTitle] = useState(initialTitle);
  const [parentId, setParentId] = useState<string | null>(initialParentId);
  const [pickerExpanded, setPickerExpanded] = useState(false);
  const [collapsedPickerIds, setCollapsedPickerIds] = useState<Set<string>>(() => new Set());

  const popupRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const [adjustedPos, setAdjustedPos] = useState<{left: number; top: number}>({
    left: anchorRect.left,
    top: anchorRect.bottom + 8,
  });

  useEffect(() => {
    if (!open) return;
    setTitle(initialTitle);
    const validParent =
      initialParentId && tocItems.some((item) => item.id === initialParentId)
        ? initialParentId
        : null;
    setParentId(validParent);
    setPickerExpanded(false);
    setCollapsedPickerIds(new Set());

    const raf = window.requestAnimationFrame(() => {
      inputRef.current?.focus();
      inputRef.current?.select();
    });
    return () => window.cancelAnimationFrame(raf);
  }, [open, initialTitle, initialParentId, tocItems]);

  useEffect(() => {
    if (!open) return;
    const popupEl = popupRef.current;
    const width = popupEl?.offsetWidth || 300;
    const height = popupEl?.offsetHeight || 200;
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const pad = 12;

    let left = anchorRect.left;
    if (left + width > vw - pad) left = vw - width - pad;
    if (left < pad) left = pad;

    let top = anchorRect.bottom + 8;
    if (top + height > vh - pad) {
      top = Math.max(pad, anchorRect.top - height - 8);
    }
    setAdjustedPos({left, top});
  }, [open, anchorRect, pickerExpanded]);

  useEffect(() => {
    if (!open) return;
    const handleOutside = (e: MouseEvent) => {
      if (popupRef.current && !popupRef.current.contains(e.target as Node)) {
        onCancel();
      }
    };
    const timer = window.setTimeout(() => {
      document.addEventListener('mousedown', handleOutside);
    }, 0);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener('mousedown', handleOutside);
    };
  }, [open, onCancel]);

  const childrenMap = useMemo(() => buildChildrenMap(tocItems), [tocItems]);

  const selectedParentLabel = useMemo(() => {
    if (!parentId) return notebookName;
    const found = tocItems.find((i) => i.id === parentId);
    return found ? found.title : notebookName;
  }, [parentId, tocItems, notebookName]);

  const flatPickerNodes = useMemo(() => {
    const out: Array<{item: TocItem; depth: number; hasChildren: boolean; isCollapsed: boolean}> =
      [];
    const walk = (pid: string | null, depth: number) => {
      const kids = childrenMap.get(pid) ?? [];
      for (const item of kids) {
        const subKids = childrenMap.get(item.id) ?? [];
        const hasChildren = subKids.length > 0;
        const isCollapsed = hasChildren && collapsedPickerIds.has(item.id);
        out.push({item, depth, hasChildren, isCollapsed});
        if (hasChildren && !isCollapsed) walk(item.id, depth + 1);
      }
    };
    walk(null, 1);
    return out;
  }, [childrenMap, collapsedPickerIds]);

  if (!open) return null;

  const handleSubmit = () => {
    const clean = title.trim();
    if (!clean) {
      inputRef.current?.focus();
      return;
    }
    onSave(clean, parentId);
  };

  return (
    <div
      ref={popupRef}
      role="dialog"
      aria-label="Thêm vào mục lục"
      className="fixed z-50 w-[300px] rounded-xl border border-[var(--chrome-border)] bg-[var(--chrome-bg)] p-3 shadow-2xl"
      style={{left: `${adjustedPos.left}px`, top: `${adjustedPos.top}px`}}
      onKeyDown={(e) => {
        if (e.nativeEvent.isComposing || e.keyCode === 229) return;
        if (e.key === 'Escape') {
          e.preventDefault();
          e.stopPropagation();
          onCancel();
        }
      }}
    >
      <div className="mb-2 flex items-center justify-between gap-2">
        <span className="text-xs font-semibold text-[var(--text-primary)]">
          Thêm vào mục lục
        </span>
        <button
          type="button"
          onClick={onCancel}
          className="rounded p-0.5 text-[var(--text-secondary)] hover:bg-[var(--chrome-hover)] hover:text-[var(--text-primary)]"
          aria-label="Đóng"
        >
          <X className="h-3.5 w-3.5" strokeWidth={2} />
        </button>
      </div>

      <label className="block">
        <span className="mb-1 block text-[11px] font-medium text-[var(--text-secondary)]">
          Tên mục
        </span>
        <input
          ref={inputRef}
          type="text"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          onKeyDown={(e) => {
            if (e.nativeEvent.isComposing || e.keyCode === 229) return;
            if (e.key === 'Enter') {
              e.preventDefault();
              handleSubmit();
            }
          }}
          maxLength={160}
          placeholder="Nhập tên mục lục..."
          className="h-8 w-full rounded-md border border-[var(--chrome-border)] bg-[var(--surface-input)] px-2.5 text-xs text-[var(--text-primary)] outline-none focus:border-[var(--accent)] focus:ring-1 focus:ring-[var(--accent)]"
        />
      </label>

      <div className="mt-2.5">
        <span className="mb-1 block text-[11px] font-medium text-[var(--text-secondary)]">
          Nằm trong
        </span>
        <button
          type="button"
          onClick={() => setPickerExpanded((prev) => !prev)}
          className="flex h-8 w-full items-center justify-between gap-1.5 rounded-md border border-[var(--chrome-border)] bg-[var(--surface-input)] px-2 text-left text-xs text-[var(--text-primary)] hover:bg-[var(--chrome-hover)]"
        >
          <span className="flex min-w-0 items-center gap-1.5">
            {parentId === null ? (
              <BookOpen className="h-3.5 w-3.5 shrink-0 text-[var(--accent)]" strokeWidth={1.8} />
            ) : (
              <CornerDownRight
                className="h-3.5 w-3.5 shrink-0 text-[var(--text-muted)]"
                strokeWidth={1.8}
              />
            )}
            <span className="truncate">{selectedParentLabel}</span>
          </span>
          <ChevronDown
            className={`h-3.5 w-3.5 shrink-0 text-[var(--text-muted)] transition-transform ${
              pickerExpanded ? 'rotate-180' : ''
            }`}
            strokeWidth={1.9}
          />
        </button>

        {pickerExpanded && (
          <div className="mt-1 max-h-40 overflow-y-auto rounded-md border border-[var(--chrome-border)] bg-[var(--surface-card)] p-1 shadow-inner">
            <button
              type="button"
              onClick={() => {
                setParentId(null);
                setPickerExpanded(false);
              }}
              className={`flex w-full items-center gap-1.5 rounded px-2 py-1 text-left text-xs transition-colors ${
                parentId === null
                  ? 'bg-[var(--chrome-active)] font-semibold text-[var(--chrome-active-ink)]'
                  : 'text-[var(--text-primary)] hover:bg-[var(--chrome-hover)]'
              }`}
            >
              <BookOpen className="h-3.5 w-3.5 shrink-0" strokeWidth={1.8} />
              <span className="truncate">{notebookName}</span>
            </button>

            {flatPickerNodes.map(({item, depth, hasChildren, isCollapsed}) => (
              <div
                key={item.id}
                className="flex items-center"
                style={{paddingLeft: `${Math.min(depth, 5) * 12}px`}}
              >
                {hasChildren ? (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      setCollapsedPickerIds((prev) => {
                        const next = new Set(prev);
                        if (next.has(item.id)) next.delete(item.id);
                        else next.add(item.id);
                        return next;
                      });
                    }}
                    className="inline-flex h-5 w-4 shrink-0 items-center justify-center rounded text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                    aria-label={isCollapsed ? 'Mở nhánh' : 'Thu gọn nhánh'}
                  >
                    {isCollapsed ? (
                      <ChevronRight className="h-3 w-3" strokeWidth={2} />
                    ) : (
                      <ChevronDown className="h-3 w-3" strokeWidth={2} />
                    )}
                  </button>
                ) : (
                  <span className="w-4 shrink-0" />
                )}
                <button
                  type="button"
                  onClick={() => {
                    setParentId(item.id);
                    setPickerExpanded(false);
                  }}
                  className={`min-w-0 flex-1 truncate rounded px-1.5 py-1 text-left text-xs transition-colors ${
                    parentId === item.id
                      ? 'bg-[var(--chrome-active)] font-semibold text-[var(--chrome-active-ink)]'
                      : 'text-[var(--text-primary)] hover:bg-[var(--chrome-hover)]'
                  }`}
                >
                  {item.title}
                </button>
              </div>
            ))}
          </div>
        )}
      </div>

      <div className="mt-3 flex items-center justify-end gap-1.5">
        <button
          type="button"
          onClick={onCancel}
          className="h-7 rounded-md border border-[var(--chrome-border)] bg-[var(--surface-card)] px-2.5 text-[11px] font-medium text-[var(--text-primary)] hover:bg-[var(--chrome-hover)]"
        >
          Hủy
        </button>
        <button
          type="button"
          onClick={handleSubmit}
          disabled={!title.trim()}
          className="h-7 rounded-md bg-[var(--accent)] px-3 text-[11px] font-medium text-white hover:bg-[var(--accent-hover)] disabled:cursor-not-allowed disabled:opacity-45"
        >
          Lưu (Enter)
        </button>
      </div>
    </div>
  );
};
