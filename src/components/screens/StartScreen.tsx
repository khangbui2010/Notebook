import {FolderOpen, Plus} from 'lucide-react';
import React from 'react';
import type {
  StoredDraftRecord,
  StoredNotebookDraftGroup,
  StoredTrashRecord,
} from '../../types/notebook';
import {NotebookCover} from '../common/NotebookCover';
import {PWAInstallButton} from '../common/PWAInstallButton';
import {PWAUpdateButton} from '../common/PWAUpdateButton';
import {BookshelfSection} from './home/BookshelfSection';
import {FeatureShowcaseSection} from './home/FeatureDemos';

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
  onRenameNotebook: (group: StoredNotebookDraftGroup, nextName: string) => Promise<void> | void;
  onChangeNotebookColor: (
    group: StoredNotebookDraftGroup,
    nextColor: string,
  ) => Promise<void> | void;
  onSaveNotebookToFile: (group: StoredNotebookDraftGroup) => Promise<void> | void;
  onRequestDeleteNotebook: (group: StoredNotebookDraftGroup) => void;
  onRestoreFromTrash: (record: StoredTrashRecord) => void;
  onRequestPermanentDelete: (record: StoredTrashRecord) => void;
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
  onRenameNotebook,
  onChangeNotebookColor,
  onSaveNotebookToFile,
  onRequestDeleteNotebook,
  onRestoreFromTrash,
  onRequestPermanentDelete,
}) => {
  return (
    <div className="flex min-h-full flex-col bg-[var(--desk-bg)] text-[var(--text-primary)]">
      {/* 1. Top bar: app name + install app button */}
      <header className="sticky top-0 z-30 flex items-center justify-between gap-6 border-b border-[var(--chrome-border)] bg-[var(--chrome-bg)]/90 px-5 py-3.5 backdrop-blur-sm sm:px-10">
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

      <main className="mx-auto flex w-full max-w-5xl flex-1 flex-col px-5 pb-16 pt-10 sm:px-10 sm:pt-14">
        {/* 2. Hero */}
        <section className="grid items-center gap-10 lg:grid-cols-[1.2fr_0.8fr] lg:gap-12">
          <div className="flex flex-col items-start">
            <h1
              className="max-w-xl text-[34px] font-semibold leading-[1.14] tracking-tight text-[var(--text-primary)] sm:text-[46px]"
              style={{textWrap: 'balance'}}
            >
              Một quyển vở cho mọi môn học.
            </h1>

            <p className="mt-4 max-w-xl text-[15px] leading-relaxed text-[var(--text-secondary)] sm:text-base">
              Dành cho học sinh, sinh viên: ghi bài trên giấy kẻ ngang, chèn ảnh, bảng, công thức, sơ đồ, che đáp án để tự ôn. Không cần tài khoản, mất mạng vẫn dùng.
            </p>

            <div className="mt-7 flex flex-wrap items-center gap-3">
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

          {/* Calm tactile notebook stack visual */}
          <div className="hidden items-center justify-center lg:flex" aria-hidden="true">
            <div className="relative h-[270px] w-[260px]">
              <div className="absolute right-0 top-5 rotate-[6deg] opacity-90">
                <NotebookCover
                  name="Tin học & Đồ thị"
                  coverColor="#2F5D4A"
                  size="lg"
                  showRibbon={false}
                  className="!h-[250px] !w-[188px]"
                />
              </div>
              <div className="relative z-10 -rotate-[3deg]">
                <NotebookCover
                  name="Toán · Văn · Lý"
                  coverColor="#2A5182"
                  size="lg"
                  showRibbon
                  className="!h-[250px] !w-[188px]"
                />
              </div>
            </div>
          </div>
        </section>

        {/* 3. Wooden Bookshelf */}
        <BookshelfSection
          draftGroups={draftGroups}
          trashRecords={trashRecords}
          onOpenNewModal={onOpenNewModal}
          onResumeDraft={onResumeDraft}
          onRenameNotebook={onRenameNotebook}
          onChangeNotebookColor={onChangeNotebookColor}
          onSaveNotebookToFile={onSaveNotebookToFile}
          onRequestDeleteNotebook={onRequestDeleteNotebook}
          onRestoreFromTrash={onRestoreFromTrash}
          onRequestPermanentDelete={onRequestPermanentDelete}
        />

        {/* 4. Alternating Feature Showcase (5 blocks, HTML/CSS/SVG demos) */}
        <FeatureShowcaseSection />
      </main>

      {/* 5. Footer: install app + create new notebook */}
      <footer className="border-t border-[var(--chrome-border)] bg-[var(--chrome-bg)]/80 px-5 py-10 sm:px-10">
        <div className="mx-auto flex w-full max-w-5xl flex-col items-start justify-between gap-6 sm:flex-row sm:items-center">
          <div className="max-w-md">
            <p className="text-base font-semibold text-[var(--text-primary)]">
              Sẵn sàng cho trang vở đầu tiên?
            </p>
            <p className="mt-1 text-sm text-[var(--text-secondary)]">
              {isInstalled
                ? 'Ứng dụng đã cài sẵn trên máy, mọi ghi chép lưu cục bộ và mở được cả khi không có mạng.'
                : 'Cài về máy tính để mở như ứng dụng riêng, dùng mượt ngay cả khi mất mạng.'}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3 shrink-0">
            <PWAInstallButton
              isInstalled={isInstalled}
              isInstallable={isInstallable}
              onInstall={onInstall}
              onShowGuide={onShowInstallGuide}
            />
            <button
              type="button"
              onClick={onOpenNewModal}
              className="inline-flex items-center gap-2 whitespace-nowrap rounded-lg bg-[var(--accent)] px-5 py-2.5 text-sm font-medium text-white shadow-sm transition-colors hover:bg-[var(--accent-hover)]"
            >
              <Plus className="h-4 w-4" strokeWidth={2} />
              <span>Tạo vở mới</span>
            </button>
          </div>
        </div>
      </footer>
    </div>
  );
};
