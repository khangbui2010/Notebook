import JSZip from 'jszip';
import {describe, expect, it} from 'vitest';
import {
  buildExportImageFilename,
  buildExportZipFilename,
  buildZipFromImageEntries,
  resolveExportPageRange,
  sanitizeExportBaseName,
} from '../src/services/export/exportImages';

describe('exportImages helpers', () => {
  it('resolves current, range, and all page scopes accurately', () => {
    expect(resolveExportPageRange('current', 12, 3)).toEqual({
      ok: true,
      fromPage: 3,
      toPage: 3,
      pages: [3],
    });

    expect(resolveExportPageRange('all', 4, 2)).toEqual({
      ok: true,
      fromPage: 1,
      toPage: 4,
      pages: [1, 2, 3, 4],
    });

    expect(resolveExportPageRange('range', 10, 1, '2', '5')).toEqual({
      ok: true,
      fromPage: 2,
      toPage: 5,
      pages: [2, 3, 4, 5],
    });

    expect(resolveExportPageRange('range', 10, 1, '6', '3').ok).toBe(false);
    expect(resolveExportPageRange('range', 10, 1, '0', '3').ok).toBe(false);
    expect(resolveExportPageRange('range', 10, 1, '2', '11').ok).toBe(false);
    expect(resolveExportPageRange('range', 10, 1, 'abc', '3').ok).toBe(false);
  });

  it('builds safe filenames with zero-padded page numbers', () => {
    expect(sanitizeExportBaseName('Vở Toán Đại Số 12!')).toBe('Vo-Toan-Dai-So-12');
    expect(sanitizeExportBaseName('***')).toBe('vo-ghi-chep');

    expect(buildExportImageFilename('Vở Toán', 3, 12, 'png')).toBe('Vo-Toan-trang-03.png');
    expect(buildExportImageFilename('Vở Toán', 3, 120, 'jpg')).toBe('Vo-Toan-trang-003.jpg');

    expect(buildExportZipFilename('Vở Toán', [2, 3, 4], 10, 'png')).toBe(
      'Vo-Toan-trang-02-04-png.zip',
    );
    expect(buildExportZipFilename('Vở Toán', [1, 2, 3, 4], 4, 'jpg')).toBe(
      'Vo-Toan-tat-ca-4-trang-jpg.zip',
    );
  });

  it('packs multiple exported page blobs into a valid .zip archive offline', async () => {
    const p1 = new Blob([new Uint8Array([1, 2, 3, 4])], {type: 'image/png'});
    const p2 = new Blob([new Uint8Array([5, 6, 7, 8, 9])], {type: 'image/png'});
    const zipBlob = await buildZipFromImageEntries([
      {filename: 'vo-trang-01.png', blob: p1},
      {filename: 'vo-trang-02.png', blob: p2},
    ]);

    const loaded = await JSZip.loadAsync(await zipBlob.arrayBuffer());
    const names = Object.keys(loaded.files).sort();
    expect(names).toEqual(['vo-trang-01.png', 'vo-trang-02.png']);
    expect(Array.from(await loaded.file('vo-trang-01.png')!.async('uint8array'))).toEqual([
      1, 2, 3, 4,
    ]);
    expect(Array.from(await loaded.file('vo-trang-02.png')!.async('uint8array'))).toEqual([
      5, 6, 7, 8, 9,
    ]);
  });
});
