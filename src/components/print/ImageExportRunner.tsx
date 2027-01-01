import React, {useEffect, useMemo, useRef} from 'react';
import {createPortal} from 'react-dom';
import {
  buildExportImageFilename,
  buildExportZipFilename,
  buildZipFromImageEntries,
  captureSheetToBlob,
  triggerBlobDownload,
  waitForExportAssetsReady,
  type ExportImagesOptions,
  type ImageExportEntry,
} from '../../services/export/exportImages';
import {A5_LINE_HEIGHT_PX, type NotebookDocument, type NotebookPage} from '../../types/notebook';
import {measurePrintBaselineMetrics, PrintSheet} from './PrintDocument';

interface ImageExportRunnerProps {
  notebook: NotebookDocument;
  job: ExportImagesOptions;
  getAssetUrl: (assetId: string) => string | null;
  onProgress: (label: string) => void;
  onSuccess: (message: string) => void;
  onError: (message: string) => void;
  onDone: () => void;
}

/**
 * Renders clean offscreen A5 sheets (no selection borders, cursors, or buttons;
 * redacted text stays hidden) and captures them offline to PNG/JPG (or a .zip archive
 * for multiple pages) after fonts and images finish loading.
 */
export const ImageExportRunner: React.FC<ImageExportRunnerProps> = ({
  notebook,
  job,
  getAssetUrl,
  onProgress,
  onSuccess,
  onError,
  onDone,
}) => {
  const rootRef = useRef<HTMLDivElement>(null);
  const startedRef = useRef(false);
  const callbacksRef = useRef({onProgress, onSuccess, onError, onDone});
  callbacksRef.current = {onProgress, onSuccess, onError, onDone};

  const metrics = useMemo(() => measurePrintBaselineMetrics(A5_LINE_HEIGHT_PX), []);

  const todayFormatted = useMemo(() => {
    const now = new Date();
    const day = String(now.getDate()).padStart(2, '0');
    const month = String(now.getMonth() + 1).padStart(2, '0');
    const year = now.getFullYear();
    return `${day}/${month}/${year}`;
  }, []);

  const selectedPages = useMemo(() => {
    const startIdx = Math.max(0, job.fromPage - 1);
    const endIdx = Math.min(notebook.pages.length - 1, job.toPage - 1);
    const items: Array<{page: NotebookPage; index: number}> = [];
    for (let i = startIdx; i <= endIdx; i += 1) {
      items.push({page: notebook.pages[i], index: i});
    }
    return items;
  }, [notebook.pages, job.fromPage, job.toPage]);

  useEffect(() => {
    if (startedRef.current) return;
    startedRef.current = true;
    let cancelled = false;

    const run = async () => {
      try {
        const rootEl = rootRef.current;
        if (!rootEl) {
          throw new Error('Không khởi tạo được vùng xuất ảnh.');
        }

        callbacksRef.current.onProgress('Đang tải font và ảnh...');
        await waitForExportAssetsReady(rootEl);
        if (cancelled) return;

        const sheetEls = Array.from(rootEl.querySelectorAll<HTMLElement>('.ntb-print-page'));
        if (sheetEls.length === 0) {
          throw new Error('Không tìm thấy trang để xuất.');
        }

        const total = sheetEls.length;
        const pageNumbers = selectedPages.map((item) => item.index + 1);
        const entries: ImageExportEntry[] = [];

        for (let i = 0; i < sheetEls.length; i += 1) {
          if (cancelled) return;
          const pageNum = pageNumbers[i];
          callbacksRef.current.onProgress(`Đang xuất trang ${i + 1}/${total}...`);
          const blob = await captureSheetToBlob(sheetEls[i], job.format, job.scale);
          entries.push({
            filename: buildExportImageFilename(
              notebook.meta.name,
              pageNum,
              notebook.pages.length,
              job.format,
            ),
            blob,
          });
        }

        if (cancelled) return;

        if (entries.length === 1) {
          triggerBlobDownload(entries[0].blob, entries[0].filename);
          callbacksRef.current.onSuccess(`Đã xuất ảnh ${entries[0].filename}.`);
        } else {
          callbacksRef.current.onProgress('Đang đóng gói tệp .zip...');
          const zipBlob = await buildZipFromImageEntries(entries);
          const zipFilename = buildExportZipFilename(
            notebook.meta.name,
            pageNumbers,
            notebook.pages.length,
            job.format,
          );
          triggerBlobDownload(zipBlob, zipFilename);
          callbacksRef.current.onSuccess(`Đã xuất ${entries.length} trang vào ${zipFilename}.`);
        }
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Không thể xuất ảnh trang.';
        if (!cancelled) callbacksRef.current.onError(msg);
      } finally {
        if (!cancelled) callbacksRef.current.onDone();
      }
    };

    void run();

    return () => {
      cancelled = true;
    };
  }, [job.format, job.scale, notebook.meta.name, notebook.pages.length, selectedPages]);

  return createPortal(
    <div ref={rootRef} className="ntb-image-export-root" aria-hidden="true">
      {selectedPages.map(({page, index}) => (
        <PrintSheet
          key={page.id}
          page={page}
          pageIndex={index}
          totalPages={notebook.pages.length}
          notebookName={notebook.meta.name}
          coverColor={notebook.meta.coverColor}
          showRedMargin={notebook.meta.pageSettings.showRedMargin}
          defaultPaperStyle={notebook.meta.pageSettings.paperStyle}
          revealRedactions={false}
          todayFormatted={todayFormatted}
          metrics={metrics}
          getAssetUrl={getAssetUrl}
        />
      ))}
    </div>,
    document.body,
  );
};
