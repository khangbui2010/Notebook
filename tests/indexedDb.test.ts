// @vitest-environment node
import 'fake-indexeddb/auto';
import {beforeEach, describe, expect, it} from 'vitest';
import {
  getStoredDrafts,
  getTrashRecords,
  loadAssetsFromDb,
  moveNotebookToTrash,
  permanentlyDeleteFromTrash,
  restoreNotebookFromTrash,
  saveActiveDraft,
} from '../src/services/storage/indexedDb';
import {createNewNotebook, type StoredAssetBlob} from '../src/types/notebook';

const TINY_PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

function makeAsset(id: string): StoredAssetBlob {
  const blob = new Blob([TINY_PNG], {type: 'image/png'});
  return {
    id,
    path: `assets/${id}.png`,
    mimeType: 'image/png',
    width: 1,
    height: 1,
    byteSize: blob.size,
    createdAt: new Date().toISOString(),
    blob,
  };
}

describe('indexedDb drafts & trash', () => {
  beforeEach(async () => {
    const drafts = await getStoredDrafts();
    for (const g of drafts) {
      await moveNotebookToTrash(g.notebookId);
    }
    const trash = await getTrashRecords();
    for (const t of trash) {
      await permanentlyDeleteFromTrash(t.notebookId);
    }
  });

  it('nhiều bản nháp không ghi đè lẫn nhau và tách biệt backup theo từng vở', async () => {
    const nb1 = createNewNotebook('Vở A', '#2A5182');
    nb1.meta.id = 'nb-a';
    nb1.pages[0].content = {
      type: 'doc',
      content: [{type: 'paragraph', content: [{type: 'text', text: 'Bản A1'}]}],
    };

    const nb2 = createNewNotebook('Vở B', '#1e3a5f');
    nb2.meta.id = 'nb-b';
    nb2.pages[0].content = {
      type: 'doc',
      content: [{type: 'paragraph', content: [{type: 'text', text: 'Bản B1'}]}],
    };

    await saveActiveDraft(nb1, 'a.ntb', true, false);
    await saveActiveDraft(nb2, 'b.ntb', true, false);

    // Rotate backup on nb1 only
    const nb1Updated = structuredClone(nb1);
    nb1Updated.pages[0].content = {
      type: 'doc',
      content: [{type: 'paragraph', content: [{type: 'text', text: 'Bản A2'}]}],
    };
    await saveActiveDraft(nb1Updated, 'a.ntb', true, true);

    const groups = await getStoredDrafts();
    const gA = groups.find((g) => g.notebookId === 'nb-a');
    const gB = groups.find((g) => g.notebookId === 'nb-b');

    expect(gA?.active?.document.pages[0].content.content?.[0].content?.[0].text).toBe('Bản A2');
    expect(gA?.backup?.document.pages[0].content.content?.[0].content?.[0].text).toBe('Bản A1');
    expect(gB?.active?.document.pages[0].content.content?.[0].content?.[0].text).toBe('Bản B1');
    expect(gB?.backup).toBeNull();
  });

  it('lưu liên tiếp nhanh giữ lại nội dung mới nhất không mất chữ', async () => {
    const nb = createNewNotebook('Vở gõ nhanh', '#2A5182');
    nb.meta.id = 'nb-rapid';

    for (let i = 1; i <= 10; i += 1) {
      const next = structuredClone(nb);
      next.pages[0].content = {
        type: 'doc',
        content: [{type: 'paragraph', content: [{type: 'text', text: `Lần gõ ${i}`}]}],
      };
      await saveActiveDraft(next, null, true, false);
    }

    const groups = await getStoredDrafts();
    const found = groups.find((g) => g.notebookId === 'nb-rapid');
    expect(found?.active?.document.pages[0].content.content?.[0].content?.[0].text).toBe(
      'Lần gõ 10',
    );
  });

  it('thùng rác, khôi phục và xóa vĩnh viễn giữ nguyên blob ảnh còn tham chiếu', async () => {
    const sharedAsset = makeAsset('shared-img');
    const soloAsset = makeAsset('solo-img');
    const assetsMap = new Map<string, StoredAssetBlob>([
      [sharedAsset.id, sharedAsset],
      [soloAsset.id, soloAsset],
    ]);

    const nb1 = createNewNotebook('Vở 1', '#2A5182');
    nb1.meta.id = 'nb-trash-1';
    nb1.pages[0].images = [
      {id: 'i1', assetId: sharedAsset.id, x: 0, y: 0, width: 0.2, height: 0.2, layer: 'above'},
      {id: 'i2', assetId: soloAsset.id, x: 0.3, y: 0, width: 0.2, height: 0.2, layer: 'above'},
    ];

    const nb2 = createNewNotebook('Vở 2', '#1e3a5f');
    nb2.meta.id = 'nb-keep-2';
    nb2.pages[0].images = [
      {id: 'i3', assetId: sharedAsset.id, x: 0, y: 0, width: 0.2, height: 0.2, layer: 'above'},
    ];

    await saveActiveDraft(nb1, null, true, false, assetsMap);
    await saveActiveDraft(nb2, null, true, false, assetsMap);

    // Move nb1 to trash: both blobs must stay intact
    expect(await moveNotebookToTrash('nb-trash-1')).toBe(true);
    let loaded = await loadAssetsFromDb(new Set(['shared-img', 'solo-img']));
    expect(loaded.has('shared-img')).toBe(true);
    expect(loaded.has('solo-img')).toBe(true);

    // Restore and move back to trash
    expect(await restoreNotebookFromTrash('nb-trash-1')).toBe(true);
    expect((await getStoredDrafts()).some((g) => g.notebookId === 'nb-trash-1')).toBe(true);
    expect(await moveNotebookToTrash('nb-trash-1')).toBe(true);

    // Permanently delete nb1: solo-img pruned, shared-img kept because nb2 still references it
    await permanentlyDeleteFromTrash('nb-trash-1');
    loaded = await loadAssetsFromDb(new Set(['shared-img', 'solo-img']));
    expect(loaded.has('shared-img')).toBe(true);
    expect(loaded.has('solo-img')).toBe(false);
  });

  it('bản nháp tự lưu giữ nguyên số dòng hàng 1, 3, 2, độ rộng cột, vị trí và ô đã gộp', async () => {
    const nb = createNewNotebook('Vở bảng nháp', '#2A5182');
    nb.meta.id = 'nb-table-draft';
    const c = (id: string) => ({
      id,
      content: {type: 'doc' as const, content: [{type: 'paragraph' as const}]},
    });
    nb.pages[0].tables = [
      {
        id: 'tbl-draft-132',
        x: 68,
        y: 135,
        colWidths: [100, 180, 140],
        rowLines: [1, 3, 2],
        rows: [
          [{...c('c00'), colSpan: 2}, {...c('c01'), mergedInto: 'c00'}, c('c02')],
          [c('c10'), c('c11'), {...c('c12'), rowSpan: 2}],
          [c('c20'), c('c21'), {...c('c22'), mergedInto: 'c12'}],
        ],
      },
      {
        id: 'tbl-draft-legacy-empty',
        x: 40,
        y: 432,
        colWidths: [120, 120],
        rows: [
          [c('l00'), c('l01')],
          [c('l10'), c('l11')],
        ],
      },
    ];

    await saveActiveDraft(nb, 'bang.ntb', true, false);
    const groups = await getStoredDrafts();
    const found = groups.find((g) => g.notebookId === 'nb-table-draft');
    const tables = found?.active?.document.pages[0].tables ?? [];
    expect(tables).toHaveLength(2);

    const saved = tables[0];
    expect(saved.x).toBe(68);
    expect(saved.y).toBe(135);
    expect(saved.colWidths).toEqual([100, 180, 140]);
    expect(saved.rowLines).toEqual([1, 3, 2]);
    expect(saved.rowHeights).toBeUndefined();
    expect(saved.rows[0][0].colSpan).toBe(2);
    expect(saved.rows[0][1].mergedInto).toBe('c00');
    expect(saved.rows[1][2].rowSpan).toBe(2);
    expect(saved.rows[2][2].mergedInto).toBe('c12');

    // Legacy table without rowLines stays undefined so content drives height as before
    expect(tables[1].rowLines).toBeUndefined();
    expect(tables[1].rowHeights).toBeUndefined();
  });
});
