import {FolderOpen, History, Plus, RotateCcw, Trash2} from 'lucide-react';
import React from 'react';
import {
  TRASH_RETENTION_DAYS,
  type StoredDraftRecord,
  type StoredNotebookDraftGroup,
  type StoredTrashRecord,
} from '../../types/notebook';
import {NotebookCover} from '../common/NotebookCover';
import {PWAInstallButton} from '../common/PWAInstallButton';
import {PWAUpdateButton} from '../common/PWAUpdateButton';

interface StartScreenProps {
  draftGroups: StoredNotebookDraftGroup[];
  trashRecords: StoredTrashRecord[];
  isInstalled: boolean;
  isInstallable: boolean;
  hasUpdate: boolean;
  onInstall: () => void;
  onShowInstallGuide: () => void;
  onApplyUpdate: () => void;
  onOpenNewModal: () => void;
  onOpenFile: () => void;
  onResumeDraft: (draft: StoredDraftRecord) => void;
  onRequestDeleteNotebook: (group: StoredNotebookDraftGroup) => void;
  onRestoreFromTrash: (record: StoredTrashRecord) => void;
  onRequestPermanentDelete: (record: StoredTrashRecord) => void;
}

function formatSavedTime(iso: string): string {
  try {
    const date = new Date(iso);
    const time = date.toLocaleTimeString('vi-VN', {
      hour: '2-digit',
      minute: '2-digit',
    });
    const day = date.toLocaleDateString('vi-VN', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
    });
    return `${time}, ${day}`;
  } catch {
    return '';
  }
}

function getRemainingTrashDays(deletedAtIso: string): number {
  const deletedMs = Date.parse(deletedAtIso);
  if (!Number.isFinite(deletedMs)) return TRASH_RETENTION_DAYS;
  const remainingMs = TRASH_RETENTION_DAYS * 24 * 60 * 60 * 1000 - (Date.now() - deletedMs);
  return Math.max(1, Math.ceil(remainingMs / (24 * 60 * 60 * 1000)));
}

export const StartScreen: React.FC<StartScreenProps> = ({
  draftGroups,
  trashRecords,
  isInstalled,
  isInstallable,
  hasUpdate,
  onInstall,
  onShowInstallGuide,
  onApplyUpdate,
  onOpenNewModal,
  onOpenFile,
  onResumeDraft,
  onRequestDeleteNotebook,
  onRestoreFromTrash,
  onRequestPermanentDelete,
}) => {
  return (
    <div className="flex min-h-full flex-col bg-[var(--desk-bg)] text-[var(--text-primary)]">
      {/* Clean minimal header bar */}
      <header className="flex items-center justify-between gap-8 border-b border-[var(--chrome-border)] bg-[var(--chrome-bg)]/85 px-6 py-4 backdrop-blur-sm sm:px-10">
        <div className="flex items-center gap-2.5 whitespace-nowrap shrink-0">
          <img
            src="/icon.svg"
            alt=""
            className="h-7 w-7 rounded-md"
            aria-hidden="true"
          />
          <span className="text-lg font-semibold tracking-tight text-[var(--accent)]">
            Vở Ghi Chép
          </span>
        </div>

        <div className="flex items-center gap-2.5 shrink-0">
          <PWAUpdateButton hasUpdate={hasUpdate} onUpdate={onApplyUpdate} />
          <PWAInstallButton
            isInstalled={isInstalled}
            isInstallable={isInstallable}
            onInstall={onInstall}
            onShowGuide={onShowInstallGuide}
          />
        </div>
      </header>

      {/* Main quiet desk hero */}
      <main className="mx-auto flex w-full max-w-5xl flex-1 flex-col justify-center px-6 py-12 sm:px-10">
        <section className="grid items-center gap-12 lg:grid-cols-[1.15fr_0.85fr]">
          <div className="flex flex-col items-start">
            <h1
              className="max-w-xl text-4xl font-semibold leading-[1.18] tracking-tight text-[var(--text-primary)] sm:text-[44px]"
              style={{textWrap: 'balance'}}
            >
              Mở trang vở sạch, ghi chép yên tĩnh trên máy tính.
            </h1>

            <p className="mt-4 max-w-lg text-base leading-relaxed text-[var(--text-secondary)]">
              Giấy kẻ ngang gọn gàng với phông chữ tiếng Việt viết tay. Tự động lưu nháp trên máy
              và gói trọn quyển vở thành tệp <strong className="font-medium text-[var(--text-primary)]">.ntb</strong> để mang đi bất cứ đâu, dùng mượt ngay cả khi mất mạng.
            </p>

            <div className="mt-8 flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={onOpenNewModal}
                className="inline-flex items-center gap-2 whitespace-nowrap rounded-lg bg-[var(--accent)] px-6 py-3 text-sm font-medium text-white shadow-sm transition-colors hover:bg-[var(--accent-hover)]"
              >
                <Plus className="h-4 w-4" strokeWidth={2} />
                <span>Tạo vở mới</span>
              </button>

              <button
                type="button"
                onClick={onOpenFile}
                className="inline-flex items-center gap-2 whitespace-nowrap rounded-lg border border-[var(--chrome-border)] bg-[var(--chrome-bg)] px-6 py-3 text-sm font-medium text-[var(--text-primary)] transition-colors hover:bg-[var(--chrome-hover)]"
              >
                <FolderOpen className="h-4 w-4 text-[var(--text-secondary)]" strokeWidth={1.8} />
                <span>Mở vở</span>
              </button>
            </div>
          </div>

          {/* Tactile notebook stack visual */}
          <div className="relative flex min-h-[340px] items-center justify-center">
            <div className="relative h-[320px] w-[300px]">
              <div className="absolute right-0 top-5 rotate-[7deg] opacity-90">
                <NotebookCover
                  name="Sổ tay học tập"
                  coverColor="#2F5D4A"
                  size="lg"
                />
              </div>
              <div className="relative z-10 -rotate-[3deg]">
                <NotebookCover
                  name="Ghi chép hằng ngày"
                  coverColor="#2A5182"
                  size="lg"
                />
              </div>
            </div>
          </div>
        </section>

        {/* Auto-saved draft / backup recovery section (lists all saved notebooks) */}
        {draftGroups.length > 0 && (
          <section className="mt-14 border-t border-[var(--chrome-border)] pt-7">
            <h2 className="text-sm font-medium text-[var(--text-secondary)]">
              Bản lưu tự động trên trình duyệt ({draftGroups.length})
            </h2>

            <div className="mt-4 divide-y divide-[var(--chrome-border)] border-y border-[var(--chrome-border)]">
              {draftGroups.map((group) => {
                const primary = group.active ?? group.backup;
                if (!primary) return null;
                const isOnlyBackup = !group.active && Boolean(group.backup);

                return (
                  <div key={group.notebookId} className="py-4">
                    <div className="flex flex-wrap items-center justify-between gap-4">
                      <div className="flex min-w-0 items-center gap-4">
                        <span
                          className={`h-10 w-8 shrink-0 rounded-r-[4px] rounded-l-[2px] border border-black/15 ${
                            isOnlyBackup ? 'opacity-80' : 'shadow-sm'
                          }`}
                          style={{backgroundColor: primary.document.meta.coverColor}}
                          aria-hidden="true"
                        />
                        <div className="min-w-0">
                          <p className="truncate text-sm font-semibold text-[var(--text-primary)]">
                            {primary.document.meta.name}
                          </p>
                          <p className="mt-0.5 flex flex-wrap items-center gap-x-2 text-xs text-[var(--text-secondary)] tabular-nums">
                            <span>{isOnlyBackup ? 'Bản dự phòng' : 'Đang soạn dở'}</span>
                            <span aria-hidden="true">·</span>
                            <span>{primary.document.pages.length} trang</span>
                            <span aria-hidden="true">·</span>
                            <span>Lưu lúc {formatSavedTime(primary.savedAt)}</span>
                            {!isOnlyBackup && (
                              <>
                                <span aria-hidden="true">·</span>
                                <span>
                                  {primary.isDirtyFromFile ? 'Chưa lưu vào tệp' : 'Đã lưu'}
                                </span>
                              </>
                            )}
                          </p>
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-2">
                        {group.active && group.backup && (
                          <button
                            type="button"
                            onClick={() => onResumeDraft(group.backup!)}
                            className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-md px-3 py-2 text-xs font-medium text-[var(--text-secondary)] transition-colors hover:bg-[var(--chrome-hover)] hover:text-[var(--text-primary)]"
                            title={`Khôi phục bản dự phòng lúc ${formatSavedTime(group.backup.savedAt)} (${group.backup.document.pages.length} trang)`}
                          >
                            <History className="h-3.5 w-3.5" strokeWidth={1.8} />
                            <span>Bản dự phòng</span>
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => onResumeDraft(primary)}
                          className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-md px-4 py-2 text-xs font-medium transition-colors ${
                            isOnlyBackup
                              ? 'text-[var(--text-secondary)] hover:bg-[var(--chrome-hover)] hover:text-[var(--text-primary)]'
                              : 'border border-[var(--chrome-border)] bg-[var(--chrome-bg)] text-[var(--text-primary)] hover:bg-[var(--chrome-hover)]'
                          }`}
                        >
                          {isOnlyBackup ? (
                            <>
                              <History className="h-3.5 w-3.5" strokeWidth={1.8} />
                              <span>Khôi phục bản dự phòng</span>
                            </>
                          ) : (
                            <>
                              <RotateCcw className="h-3.5 w-3.5" strokeWidth={1.8} />
                              <span>Tiếp tục viết</span>
                            </>
                          )}
                        </button>
                        <button
                          type="button"
                          onClick={() => onRequestDeleteNotebook(group)}
                          className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-md px-3 py-2 text-xs font-medium text-[var(--text-secondary)] transition-colors hover:bg-red-500/10 hover:text-[#b91c1c] dark:hover:text-red-300"
                          title={`Chuyển "${primary.document.meta.name}" vào thùng rác`}
                        >
                          <Trash2 className="h-3.5 w-3.5" strokeWidth={1.8} />
                          <span>Xóa</span>
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </section>
        )}

        {/* In-app 30-day Trash section */}
        {trashRecords.length > 0 && (
          <section className="mt-10 border-t border-[var(--chrome-border)] pt-7">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <h2 className="flex items-center gap-2 text-sm font-medium text-[var(--text-secondary)]">
                <Trash2 className="h-4 w-4" strokeWidth={1.8} />
                <span>Thùng rác ({trashRecords.length})</span>
              </h2>
              <p className="text-xs text-[var(--text-muted)]">
                Tự xóa hẳn khỏi ứng dụng sau {TRASH_RETENTION_DAYS} ngày (không xóa tệp .ntb trên máy).
              </p>
            </div>

            <div className="mt-4 divide-y divide-[var(--chrome-border)] border-y border-[var(--chrome-border)]">
              {trashRecords.map((rec) => {
                const daysLeft = getRemainingTrashDays(rec.deletedAt);
                return (
                  <div key={rec.notebookId} className="py-3.5">
                    <div className="flex flex-wrap items-center justify-between gap-4">
                      <div className="flex min-w-0 items-center gap-4">
                        <span
                          className="h-9 w-7 shrink-0 rounded-r-[4px] rounded-l-[2px] border border-black/15 opacity-60"
                          style={{backgroundColor: rec.document.meta.coverColor}}
                          aria-hidden="true"
                        />
                        <div className="min-w-0">
                          <p className="truncate text-sm font-medium text-[var(--text-primary)]">
                            {rec.document.meta.name}
                          </p>
                          <p className="mt-0.5 flex flex-wrap items-center gap-x-2 text-xs text-[var(--text-secondary)] tabular-nums">
                            <span>{rec.document.pages.length} trang</span>
                            <span aria-hidden="true">·</span>
                            <span>Xóa lúc {formatSavedTime(rec.deletedAt)}</span>
                            <span aria-hidden="true">·</span>
                            <span>Còn {daysLeft} ngày</span>
                            {rec.isDirtyFromFile && (
                              <>
                                <span aria-hidden="true">·</span>
                                <span className="text-amber-700 dark:text-amber-300">
                                  Chưa lưu vào tệp
                                </span>
                              </>
                            )}
                          </p>
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          onClick={() => onRestoreFromTrash(rec)}
                          className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-md border border-[var(--chrome-border)] bg-[var(--chrome-bg)] px-3 py-1.5 text-xs font-medium text-[var(--text-primary)] transition-colors hover:bg-[var(--chrome-hover)]"
                        >
                          <RotateCcw className="h-3.5 w-3.5" strokeWidth={1.8} />
                          <span>Khôi phục</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => onRequestPermanentDelete(rec)}
                          className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-md px-3 py-1.5 text-xs font-medium text-[#b91c1c] transition-colors hover:bg-red-500/10 dark:text-red-300"
                        >
                          <Trash2 className="h-3.5 w-3.5" strokeWidth={1.8} />
                          <span>Xóa vĩnh viễn</span>
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </section>
        )}
      </main>
    </div>
  );
};
