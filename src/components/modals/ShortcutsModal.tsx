import {Keyboard, X} from 'lucide-react';
import React, {useEffect} from 'react';

interface ShortcutEntry {
  keys: string[];
  description: string;
}

interface ShortcutGroup {
  title: string;
  items: ShortcutEntry[];
}

const SHORTCUT_GROUPS: ShortcutGroup[] = [
  {
    title: 'Định dạng chữ',
    items: [
      {keys: ['Ctrl', 'B'], description: 'In đậm'},
      {keys: ['Ctrl', 'I'], description: 'In nghiêng'},
      {keys: ['Ctrl', 'U'], description: 'Gạch chân'},
      {keys: ['Ctrl', 'Shift', '>'], description: 'Tăng cỡ chữ'},
      {keys: ['Ctrl', 'Shift', '<'], description: 'Giảm cỡ chữ'},
      {keys: ['Ctrl', 'Shift', 'H'], description: 'Tô bút dạ quang (highlight)'},
      {keys: ['Alt', 'C'], description: 'Dán hoặc bỏ băng che'},
    ],
  },
  {
    title: 'Thụt lề',
    items: [
      {keys: ['Tab'], description: 'Thụt đầu dòng (hoặc thụt lề trong khối code)'},
      {keys: ['Shift', 'Tab'], description: 'Lùi đầu dòng một mức'},
      {keys: ['Backspace'], description: 'Ở đầu dòng đang thụt: lùi một mức'},
      {keys: ['Ctrl', '['], description: 'Lùi thẳng về sát lề'},
    ],
  },
  {
    title: 'Chèn & Tìm kiếm',
    items: [
      {keys: ['Alt', '='], description: 'Chèn / sửa công thức toán'},
      {keys: ['Ctrl', 'Shift', 'M'], description: 'Thêm vào mục lục'},
      {keys: ['Ctrl', 'F'], description: 'Tìm kiếm trong cả vở'},
      {keys: ['Ctrl', 'V'], description: 'Dán văn bản hoặc ảnh từ clipboard'},
      {keys: ['Delete'], description: 'Xóa ảnh đang chọn'},
    ],
  },
  {
    title: 'Tệp & Hoàn tác',
    items: [
      {keys: ['Ctrl', 'S'], description: 'Lưu vào tệp .ntb'},
      {keys: ['Ctrl', 'Shift', 'S'], description: 'Lưu thành tệp .ntb khác'},
      {keys: ['Ctrl', 'O'], description: 'Mở tệp vở .ntb'},
      {keys: ['Ctrl', 'Z'], description: 'Hoàn tác'},
      {keys: ['Ctrl', 'Y'], description: 'Làm lại (hoặc Ctrl+Shift+Z)'},
    ],
  },
  {
    title: 'Điều hướng & Thu phóng',
    items: [
      {keys: ['Page Up'], description: 'Trang trước'},
      {keys: ['Page Down'], description: 'Trang sau'},
      {keys: ['Alt', 'Page Up'], description: 'Lùi nhanh 10 trang'},
      {keys: ['Alt', 'Page Down'], description: 'Tiến nhanh 10 trang'},
      {keys: ['Ctrl', '+ / −'], description: 'Phóng to / Thu nhỏ trang'},
      {keys: ['Ctrl', '0'], description: 'Về mức Vừa màn hình'},
      {keys: ['Ctrl', 'Cuộn chuột'], description: 'Phóng to / thu nhỏ tại vị trí con trỏ'},
      {keys: ['Ctrl', '\\'], description: 'Mở hoặc đóng mục lục / dấu trang'},
    ],
  },
];

interface ShortcutsModalProps {
  open: boolean;
  onClose: () => void;
}

export const ShortcutsModal: React.FC<ShortcutsModalProps> = ({open, onClose}) => {
  useEffect(() => {
    if (!open) return;
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', handleEsc);
    return () => document.removeEventListener('keydown', handleEsc);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4 backdrop-blur-[1px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="shortcuts-modal-title"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="flex max-h-[85vh] w-full max-w-2xl flex-col rounded-xl border border-[var(--chrome-border)] bg-[var(--chrome-bg)] shadow-2xl">
        <div className="flex items-center justify-between gap-3 border-b border-[var(--chrome-border)] px-6 py-4">
          <div className="flex items-center gap-2.5">
            <Keyboard className="h-5 w-5 text-[var(--accent)]" strokeWidth={1.8} />
            <h2
              id="shortcuts-modal-title"
              className="text-base font-semibold text-[var(--text-primary)]"
            >
              Bảng phím tắt
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded p-1 text-[var(--text-secondary)] transition-colors hover:bg-[var(--chrome-hover)] hover:text-[var(--text-primary)]"
            aria-label="Đóng"
          >
            <X className="h-4 w-4" strokeWidth={1.9} />
          </button>
        </div>

        <div className="grid grid-cols-1 gap-5 overflow-y-auto px-6 py-5 sm:grid-cols-2">
          {SHORTCUT_GROUPS.map((group) => (
            <section key={group.title}>
              <h3 className="mb-2.5 text-xs font-semibold uppercase tracking-wide text-[var(--accent)]">
                {group.title}
              </h3>
              <ul className="space-y-2">
                {group.items.map((item) => (
                  <li
                    key={item.description}
                    className="flex items-center justify-between gap-3 text-xs"
                  >
                    <span className="text-[var(--text-primary)]">{item.description}</span>
                    <span className="flex shrink-0 items-center gap-1">
                      {item.keys.map((k, idx) => (
                        <React.Fragment key={`${item.description}-${k}`}>
                          {idx > 0 && (
                            <span className="text-[10px] text-[var(--text-muted)]">+</span>
                          )}
                          <kbd className="inline-flex min-w-[22px] items-center justify-center rounded border border-[var(--chrome-border)] bg-[var(--surface-card)] px-1.5 py-0.5 font-sans text-[10px] font-semibold text-[var(--text-primary)] shadow-[0_1px_0_rgba(0,0,0,0.08)]">
                            {k}
                          </kbd>
                        </React.Fragment>
                      ))}
                    </span>
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </div>

        <div className="flex items-center justify-end border-t border-[var(--chrome-border)] px-6 py-3">
          <button
            type="button"
            onClick={onClose}
            className="h-8 rounded-md bg-[var(--accent)] px-4 text-xs font-medium text-white transition-colors hover:bg-[var(--accent-hover)]"
          >
            Đóng
          </button>
        </div>
      </div>
    </div>
  );
};
