import {describe, expect, it, vi} from 'vitest';
import {saveNtbFile} from '../src/services/fileFormat/fileAccess';
import * as ntbCodec from '../src/services/fileFormat/ntbCodec';
import {createNewNotebook} from '../src/types/notebook';

describe('fileAccess saveNtbFile', () => {
  // Bug #5a: writable.abort() must be called if writable.write() throws
  it('BUG #5a: gọi writable.abort() khi writable.write() ném lỗi', async () => {
    const abortMock = vi.fn().mockResolvedValue(undefined);
    const closeMock = vi.fn().mockResolvedValue(undefined);
    const writeMock = vi.fn().mockRejectedValue(new DOMException('Disk full', 'QuotaExceededError'));

    const fakeHandle = {
      name: 'demo.ntb',
      queryPermission: vi.fn().mockResolvedValue('granted'),
      getFile: vi.fn().mockResolvedValue({lastModified: 1000}),
      createWritable: vi.fn().mockResolvedValue({
        write: writeMock,
        close: closeMock,
        abort: abortMock,
      }),
    } as unknown as FileSystemFileHandle;

    const nb = createNewNotebook('Test abort', '#2A5182');
    const result = await saveNtbFile(nb, new Map(), fakeHandle, 'demo.ntb', {
      lastKnownModified: 1000,
    });

    expect(result.saved).toBe(false);
    expect(abortMock).toHaveBeenCalledTimes(1);
    expect(closeMock).not.toHaveBeenCalled();
  });

  // Bug #5b: packNotebookToNtb failure must return saved:false instead of uncaught rejection
  it('BUG #5b: bắt lỗi packNotebookToNtb và trả về saved:false thay vì ném exception', async () => {
    const spy = vi.spyOn(ntbCodec, 'packNotebookToNtb').mockRejectedValueOnce(new Error('Pack failed'));

    const fakeHandle = {
      name: 'demo.ntb',
      queryPermission: vi.fn().mockResolvedValue('granted'),
      getFile: vi.fn().mockResolvedValue({lastModified: 1000}),
      createWritable: vi.fn(),
    } as unknown as FileSystemFileHandle;

    const nb = createNewNotebook('Test pack error', '#2A5182');
    const result = await saveNtbFile(nb, new Map(), fakeHandle, 'demo.ntb', {
      lastKnownModified: 1000,
    });

    spy.mockRestore();
    expect(result.saved).toBe(false);
    expect(result.errorMessage).toContain('Pack failed');
  });
});
