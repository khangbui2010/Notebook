import JSZip from 'jszip';
import {describe, expect, it} from 'vitest';
import {
  packNotebookToNtb,
  readNotebookIdFromNtbFile,
  sanitizeNotebookContent,
  unpackNotebookFromNtb,
} from '../src/services/fileFormat/ntbCodec';
import {
  createNewNotebook,
  NTB_FORMAT_VERSION,
  type NotebookDocument,
  type StoredAssetBlob,
} from '../src/types/notebook';

// Minimal valid 1x1 PNG binary (magic bytes + IHDR + IDAT + IEND)
const TINY_PNG_BYTES = new Uint8Array([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
  0x00, 0x00, 0x00, 0x0d, 0x49, 0x48, 0x44, 0x52,
  0x00, 0x00, 0x00, 0x01, 0x00, 0x00, 0x00, 0x01,
  0x08, 0x06, 0x00, 0x00, 0x00, 0x1f, 0x15, 0xc4,
  0x89, 0x00, 0x00, 0x00, 0x0a, 0x49, 0x44, 0x41,
  0x54, 0x78, 0x9c, 0x63, 0x00, 0x01, 0x00, 0x00,
  0x05, 0x00, 0x01, 0x0d, 0x0a, 0x2d, 0xb4, 0x00,
  0x00, 0x00, 0x00, 0x49, 0x45, 0x4e, 0x44, 0xae,
  0x42, 0x60, 0x82,
]);

function makePngAsset(id = 'asset-1'): StoredAssetBlob {
  const blob = new Blob([TINY_PNG_BYTES], {type: 'image/png'});
  return {
    id,
    path: `assets/${id}.png`,
    mimeType: 'image/png',
    width: 1,
    height: 1,
    byteSize: blob.size,
    createdAt: '2026-01-01T00:00:00.000Z',
    blob,
  };
}

function makeRichNotebook(): {doc: NotebookDocument; assets: Map<string, StoredAssetBlob>} {
  const base = createNewNotebook('Vở kiểm thử đầy đủ', '#1e3a5f');
  const asset = makePngAsset('img-hash-1');
  const assets = new Map<string, StoredAssetBlob>([[asset.id, asset]]);

  const page1Id = 'page-alpha';
  const page2Id = 'page-beta';

  const doc: NotebookDocument = {
    meta: {
      ...base.meta,
      id: 'nb-roundtrip-1',
    },
    pages: [
      {
        id: page1Id,
        bookmarked: true,
        title: 'Trang mở đầu',
        bookmarkName: 'Dấu trang 1',
        bookmarkDescription: 'Ghi chú quan trọng',
        content: {
          type: 'doc',
          content: [
            {
              type: 'paragraph',
              attrs: {blockId: 'blk-intro'},
              content: [
                {type: 'text', text: 'Xin chào '},
                {
                  type: 'text',
                  text: 'bí mật',
                  marks: [{type: 'redaction', attrs: {id: 'red-1'}}],
                },
                {type: 'text', text: ' và '},
                {type: 'mathInline', attrs: {latex: 'x^2 + 1'}},
              ],
            },
            {
              type: 'mathBlock',
              attrs: {blockId: 'blk-math', latex: '\\int_0^1 x\\,dx = \\frac{1}{2}'},
            },
            {
              type: 'codeBlock',
              attrs: {blockId: 'blk-code', language: 'cpp'},
              content: [{type: 'text', text: 'int main() {\n    return 0;\n}'}],
            },
          ],
        },
        images: [
          {
            id: 'pimg-1',
            assetId: asset.id,
            x: 0.1,
            y: 0.2,
            width: 0.4,
            height: 0.3,
            layer: 'above',
          },
        ],
        tables: [
          {
            id: 'tbl-1',
            x: 10,
            y: 54,
            colWidths: [120, 140],
            rows: [
              [
                {
                  id: 'c-1',
                  content: {
                    type: 'doc',
                    content: [{type: 'paragraph', content: [{type: 'text', text: 'Cột A'}]}],
                  },
                },
                {
                  id: 'c-2',
                  content: {
                    type: 'doc',
                    content: [{type: 'paragraph', content: [{type: 'text', text: 'Cột B'}]}],
                  },
                },
              ],
            ],
          },
        ],
        graphs: [
          {
            id: 'grp-1',
            x: 0.12,
            y: 0.45,
            width: 0.65,
            height: 0.35,
            layer: 'above',
            mode: 'network',
            title: 'Đồ thị mẫu',
            network: {
              directed: true,
              indexBase: 0,
              weightDefs: [{id: 'w-1', name: 'w', visible: true}],
              nodes: [
                {id: 'n-1', label: '0', x: 0.2, y: 0.5},
                {id: 'n-2', label: '1', x: 0.8, y: 0.5},
              ],
              edges: [
                {id: 'e-1', from: 'n-1', to: 'n-2', weight: '7', weights: {'w-1': '7'}},
              ],
            },
            plot: {
              functions: [{id: 'f-1', expr: 'x^2', color: '#2563eb', visible: true}],
              xMin: -5,
              xMax: 5,
              yMin: -5,
              yMax: 5,
            },
          },
        ],
        floats: [
          {
            id: 'flt-code',
            kind: 'code',
            x: 20,
            y: 81,
            width: 260,
            language: 'python',
            code: 'print(42)',
          },
          {
            id: 'flt-math',
            kind: 'math',
            x: 300,
            y: 81,
            width: 200,
            latex: 'E = mc^2',
          },
        ],
      },
      {
        id: page2Id,
        bookmarked: false,
        content: {
          type: 'doc',
          content: [{type: 'paragraph', content: [{type: 'text', text: 'Trang thứ hai'}]}],
        },
        images: [],
        tables: [],
        graphs: [],
        floats: [],
      },
    ],
    toc: [
      {id: 'toc-1', title: 'Chương 1', parentId: null, anchorBlockId: 'blk-intro'},
      {id: 'toc-2', title: 'Mục trang 2', parentId: 'toc-1', anchorPageId: page2Id},
    ],
  };

  return {doc, assets};
}

describe('ntbCodec', () => {
  it('đóng gói và mở lại nguyên vẹn ảnh, bảng, công thức, code, đồ thị, float, mục lục, dấu trang, băng che', async () => {
    const {doc, assets} = makeRichNotebook();
    const blob = await packNotebookToNtb(doc, assets);
    const unpacked = await unpackNotebookFromNtb(blob, 'test.ntb');

    expect(unpacked.document.meta.id).toBe('nb-roundtrip-1');
    expect(unpacked.document.meta.formatVersion).toBe(NTB_FORMAT_VERSION);
    expect(unpacked.assets.size).toBe(1);
    expect(unpacked.assets.get('img-hash-1')?.mimeType).toBe('image/png');

    expect(unpacked.document.pages).toHaveLength(2);
    const p1 = unpacked.document.pages[0];
    expect(p1.bookmarked).toBe(true);
    expect(p1.bookmarkName).toBe('Dấu trang 1');
    expect(p1.bookmarkDescription).toBe('Ghi chú quan trọng');
    expect(p1.title).toBe('Trang mở đầu');

    // Redaction, inline math, math block, code block
    const firstPara = p1.content.content?.[0];
    expect(firstPara?.attrs?.blockId).toBe('blk-intro');
    expect(firstPara?.content?.[1]?.marks?.[0]).toEqual({
      type: 'redaction',
      attrs: {id: 'red-1'},
    });
    expect(firstPara?.content?.[3]).toEqual({
      type: 'mathInline',
      attrs: {latex: 'x^2 + 1'},
    });
    expect(p1.content.content?.[1]?.type).toBe('mathBlock');
    expect(p1.content.content?.[2]?.type).toBe('codeBlock');
    expect(p1.content.content?.[2]?.attrs?.language).toBe('cpp');

    // Images, tables, graphs, floats
    expect(p1.images).toHaveLength(1);
    expect(p1.images?.[0]).toMatchObject({id: 'pimg-1', assetId: 'img-hash-1', layer: 'above'});
    expect(p1.tables).toHaveLength(1);
    expect(p1.tables?.[0].rows[0][0].content.content?.[0].content?.[0].text).toBe('Cột A');
    expect(p1.graphs).toHaveLength(1);
    expect(p1.graphs?.[0].network.indexBase).toBe(0);
    expect(p1.graphs?.[0].network.edges[0].weights).toEqual({'w-1': '7'});
    expect(p1.floats).toHaveLength(2);
    expect(p1.floats?.[0]).toMatchObject({kind: 'code', language: 'python', code: 'print(42)'});
    expect(p1.floats?.[1]).toMatchObject({kind: 'math', latex: 'E = mc^2'});

    // TOC
    expect(unpacked.document.toc).toEqual([
      {id: 'toc-1', title: 'Chương 1', parentId: null, anchorBlockId: 'blk-intro'},
      {id: 'toc-2', title: 'Mục trang 2', parentId: 'toc-1', anchorPageId: 'page-beta'},
    ]);
  });

  it('mở được tệp .ntb định dạng cũ (v1 chỉ có content.json)', async () => {
    const zip = new JSZip();
    zip.file(
      'manifest.json',
      JSON.stringify({
        id: 'legacy-1',
        name: 'Vở cũ',
        formatVersion: 1,
        coverColor: '#2A5182',
      }),
    );
    zip.file(
      'content.json',
      JSON.stringify({
        type: 'doc',
        content: [{type: 'paragraph', content: [{type: 'text', text: 'Nội dung cũ'}]}],
      }),
    );
    const blob = await zip.generateAsync({type: 'blob'});
    const unpacked = await unpackNotebookFromNtb(blob);
    expect(unpacked.document.meta.name).toBe('Vở cũ');
    expect(unpacked.document.pages).toHaveLength(1);
    expect(unpacked.document.pages[0].content.content?.[0].content?.[0].text).toBe('Nội dung cũ');
  });

  it('từ chối tệp .ntb hỏng hoặc độc hại (path traversal, __proto__, giả mạo SVG, thiếu manifest)', async () => {
    // 1. Corrupted bytes
    await expect(unpackNotebookFromNtb(new Uint8Array([1, 2, 3, 4]))).rejects.toThrow();

    // 2. Missing manifest
    const noManifest = new JSZip();
    noManifest.file('hello.txt', 'hi');
    await expect(unpackNotebookFromNtb(await noManifest.generateAsync({type: 'blob'}))).rejects.toThrow(
      /manifest\.json/,
    );

    // 3. Path traversal entry
    const traversal = new JSZip();
    traversal.file('manifest.json', JSON.stringify({id: 'x', name: 'x', formatVersion: 2}));
    traversal.file('../evil.txt', 'boom');
    await expect(unpackNotebookFromNtb(await traversal.generateAsync({type: 'blob'}))).rejects.toThrow(
      /đường dẫn không hợp lệ/,
    );

    // 4. Prototype pollution keys are stripped safely
    const protoZip = new JSZip();
    protoZip.file(
      'manifest.json',
      '{"id":"p1","name":"safe","formatVersion":2,"__proto__":{"polluted":true},"pages":[{"id":"pg1","file":"pages/page-pg1.json"}]}',
    );
    protoZip.file(
      'pages/page-pg1.json',
      '{"type":"doc","content":[{"type":"paragraph","content":[{"type":"text","text":"ok"}]}]}',
    );
    const unpackedProto = await unpackNotebookFromNtb(await protoZip.generateAsync({type: 'blob'}));
    expect(({} as {polluted?: boolean}).polluted).toBeUndefined();
    expect(unpackedProto.document.pages[0].content.content?.[0].content?.[0].text).toBe('ok');

    // 5. Disguised SVG declared as PNG is rejected by magic bytes check
    const svgZip = new JSZip();
    svgZip.file(
      'manifest.json',
      JSON.stringify({
        id: 'svg-test',
        name: 'SVG test',
        formatVersion: 2,
        assets: [
          {
            id: 'fake-png',
            path: 'assets/fake-png.png',
            mimeType: 'image/png',
            width: 10,
            height: 10,
            byteSize: 40,
            createdAt: '2026-01-01T00:00:00.000Z',
          },
        ],
        pages: [{id: 'pg1', file: 'pages/page-pg1.json'}],
      }),
    );
    svgZip.file('assets/fake-png.png', '<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>');
    svgZip.file(
      'pages/page-pg1.json',
      JSON.stringify({
        type: 'doc',
        content: [{type: 'paragraph'}],
        images: [{id: 'i1', assetId: 'fake-png', x: 0, y: 0, width: 0.3, height: 0.3, layer: 'above'}],
      }),
    );
    const unpackedSvg = await unpackNotebookFromNtb(await svgZip.generateAsync({type: 'blob'}));
    expect(unpackedSvg.assets.size).toBe(0);
    expect(unpackedSvg.document.pages[0].images).toHaveLength(0);
  });

  // Bug #3: packNotebookToNtb overwrites pages/page-<id>.json when two pages share the same id
  it('BUG #3: không ghi đè mất trang khi hai trang trùng id trong packNotebookToNtb', async () => {
    const base = createNewNotebook('Trùng ID', '#2A5182');
    const doc: NotebookDocument = {
      ...base,
      pages: [
        {
          id: 'dup-id',
          bookmarked: false,
          content: {
            type: 'doc',
            content: [{type: 'paragraph', content: [{type: 'text', text: 'Nội dung trang 1'}]}],
          },
        },
        {
          id: 'dup-id',
          bookmarked: false,
          content: {
            type: 'doc',
            content: [{type: 'paragraph', content: [{type: 'text', text: 'Nội dung trang 2'}]}],
          },
        },
      ],
    };

    const blob = await packNotebookToNtb(doc, new Map());
    const unpacked = await unpackNotebookFromNtb(blob);
    expect(unpacked.document.pages).toHaveLength(2);
    expect(unpacked.document.pages[0].content.content?.[0].content?.[0].text).toBe('Nội dung trang 1');
    expect(unpacked.document.pages[1].content.content?.[0].content?.[0].text).toBe('Nội dung trang 2');
    expect(unpacked.document.pages[0].id).not.toBe(unpacked.document.pages[1].id);
  });

  // Bug #4: packNotebookToNtb leaves dangling image references when asset blob is missing
  it('BUG #4: không để lại tham chiếu ảnh treo trong pages/*.json khi thiếu blob trong assetStore', async () => {
    const base = createNewNotebook('Thiếu blob ảnh', '#2A5182');
    const doc: NotebookDocument = {
      ...base,
      pages: [
        {
          id: 'p1',
          bookmarked: false,
          content: {type: 'doc', content: [{type: 'paragraph'}]},
          images: [
            {
              id: 'img-ref-1',
              assetId: 'missing-asset',
              x: 0.1,
              y: 0.1,
              width: 0.3,
              height: 0.3,
              layer: 'above',
            },
          ],
        },
      ],
    };

    const blob = await packNotebookToNtb(doc, new Map());
    const zip = await JSZip.loadAsync(blob);
    const pageJson = JSON.parse(await zip.file('pages/page-p1.json')!.async('string')) as {
      images?: unknown[];
    };
    expect(pageJson.images ?? []).toHaveLength(0);
  });

  // Bug #6: readNotebookIdFromNtbFile skips compressed byte-size limit before JSZip.loadAsync
  it('BUG #6: readNotebookIdFromNtbFile từ chối sớm tệp vượt quá giới hạn dung lượng 100 MB', async () => {
    let sliced = false;
    const fakeHugeBlob = {
      size: 101 * 1024 * 1024,
      arrayBuffer: () => {
        sliced = true;
        return Promise.resolve(new ArrayBuffer(0));
      },
    } as unknown as Blob;

    const id = await readNotebookIdFromNtbFile(fakeHugeBlob);
    expect(id).toBeNull();
    expect(sliced).toBe(false);
  });

  // Bug #7: sanitizeNotebookContent keeps empty text nodes which crash ProseMirror
  it('BUG #7: sanitizeNotebookContent loại bỏ text node rỗng trong paragraph và codeBlock', () => {
    const cleaned = sanitizeNotebookContent({
      type: 'doc',
      content: [
        {
          type: 'paragraph',
          content: [
            {type: 'text', text: ''},
            {type: 'text', text: 'có chữ'},
            {type: 'text', text: ''},
          ],
        },
        {
          type: 'codeBlock',
          attrs: {language: 'js'},
          content: [{type: 'text', text: ''}],
        },
      ],
    });

    const paraChildren = cleaned.content?.[0].content ?? [];
    expect(paraChildren).toEqual([{type: 'text', text: 'có chữ'}]);

    const codeChildren = cleaned.content?.[1].content ?? [];
    expect(codeChildren).toEqual([]);
  });

  // Bug #11: duplicate page IDs in malformed .ntb regenerate ID without remapping toc.anchorPageId
  it('BUG #11: unpackNotebookFromNtb ánh xạ lại toc.anchorPageId khi sửa ID trang trùng', async () => {
    const zip = new JSZip();
    zip.file(
      'manifest.json',
      JSON.stringify({
        id: 'nb-dup-toc',
        name: 'Dup TOC',
        formatVersion: 2,
        pages: [
          {id: 'same', file: 'pages/page-1.json'},
          {id: 'same', file: 'pages/page-2.json'},
        ],
        toc: [
          {id: 't1', title: 'Trang 1', parentId: null, anchorPageId: 'same'},
          {id: 't2', title: 'Trang 2', parentId: null, anchorPageId: 'same', anchorPageNumber: 2},
        ],
      }),
    );
    zip.file('pages/page-1.json', JSON.stringify({type: 'doc', content: [{type: 'paragraph'}]}));
    zip.file('pages/page-2.json', JSON.stringify({type: 'doc', content: [{type: 'paragraph'}]}));

    const unpacked = await unpackNotebookFromNtb(await zip.generateAsync({type: 'blob'}));
    const [p1, p2] = unpacked.document.pages;
    expect(p1.id).not.toBe(p2.id);
    expect(unpacked.document.toc?.[0].anchorPageId).toBe(p1.id);
    expect(unpacked.document.toc?.[1].anchorPageId).toBe(p2.id);
  });

  it('lưu và mở lại đầy đủ view.json trong .ntb khi môi trường không có localStorage', async () => {
    const originalDescriptor = Object.getOwnPropertyDescriptor(window, 'localStorage');
    Object.defineProperty(window, 'localStorage', {
      configurable: true,
      get() {
        return undefined;
      },
    });
    try {
      const {doc, assets} = makeRichNotebook();
      const savedView = {
        pageIndex: 1,
        pageId: 'page-beta',
        cursorPos: 27,
        scrollLeft: 18,
        scrollTop: 240,
        layoutMode: 'spread' as const,
        fitToScreen: false,
        manualZoom: 1.25,
        ribbonTab: 'view' as const,
        sidebarOpen: true,
        sidebarTab: 'bookmarks' as const,
        collapsedTocIds: ['toc-1'],
        pageFlipEnabled: false,
        codeWordWrap: true,
        codeAutocomplete: false,
        presetMarks: [
          {type: 'bold'},
          {type: 'italic'},
          {type: 'underline'},
          {
            type: 'textStyle',
            attrs: {fontFamily: 'Be Vietnam Pro', fontSize: '22px', color: '#dc2626'},
          },
          {type: 'highlight', attrs: {color: '#fef08a'}},
        ],
        lastHighlightColor: '#fef08a',
        updatedAt: '2026-06-15T08:30:00.000Z',
      };

      const blob = await packNotebookToNtb(doc, assets, savedView);
      const zip = await JSZip.loadAsync(blob);
      expect(zip.file('view.json')).not.toBeNull();

      const unpacked = await unpackNotebookFromNtb(blob, 'rich.ntb');
      expect(unpacked.viewState).toEqual(savedView);
    } finally {
      if (originalDescriptor) {
        Object.defineProperty(window, 'localStorage', originalDescriptor);
      }
    }
  });

  it('bỏ qua view.json hỏng hoặc chứa giá trị lạ và vẫn mở tệp .ntb bình thường', async () => {
    // 1. Corrupt JSON inside view.json
    const corruptZip = new JSZip();
    corruptZip.file(
      'manifest.json',
      JSON.stringify({
        id: 'nb-corrupt-view',
        name: 'Vở view hỏng',
        formatVersion: 2,
        pages: [{id: 'pg1', file: 'pages/page-pg1.json'}],
      }),
    );
    corruptZip.file('pages/page-pg1.json', JSON.stringify({type: 'doc', content: [{type: 'paragraph'}]}));
    corruptZip.file('view.json', '{broken json!!!');

    const unpackedCorrupt = await unpackNotebookFromNtb(await corruptZip.generateAsync({type: 'blob'}));
    expect(unpackedCorrupt.document.meta.name).toBe('Vở view hỏng');
    expect(unpackedCorrupt.viewState).toBeNull();

    // 2. Non-object root value in view.json
    const arrayZip = new JSZip();
    arrayZip.file(
      'manifest.json',
      JSON.stringify({
        id: 'nb-array-view',
        name: 'Vở view mảng',
        formatVersion: 2,
        pages: [{id: 'pg1', file: 'pages/page-pg1.json'}],
      }),
    );
    arrayZip.file('pages/page-pg1.json', JSON.stringify({type: 'doc', content: [{type: 'paragraph'}]}));
    arrayZip.file('view.json', '["not","an","object"]');

    const unpackedArray = await unpackNotebookFromNtb(await arrayZip.generateAsync({type: 'blob'}));
    expect(unpackedArray.document.meta.name).toBe('Vở view mảng');
    expect(unpackedArray.viewState).toBeNull();

    // 3. Weird/invalid field values are stripped safely while valid fields stay intact
    const weirdZip = new JSZip();
    weirdZip.file(
      'manifest.json',
      JSON.stringify({
        id: 'nb-weird-view',
        name: 'Vở view lạ',
        formatVersion: 2,
        pages: [{id: 'pg1', file: 'pages/page-pg1.json'}],
      }),
    );
    weirdZip.file('pages/page-pg1.json', JSON.stringify({type: 'doc', content: [{type: 'paragraph'}]}));
    weirdZip.file(
      'view.json',
      JSON.stringify({
        pageIndex: 'abc',
        pageId: '../evil',
        cursorPos: -10,
        layoutMode: '3d',
        fitToScreen: 'yes',
        manualZoom: 'huge',
        ribbonTab: 'hack',
        sidebarOpen: 1,
        sidebarTab: 'unknown',
        collapsedTocIds: [123, '', '../bad', 'toc-ok', 'toc-ok'],
        pageFlipEnabled: 'false',
        codeWordWrap: 'on',
        codeAutocomplete: null,
        presetMarks: [
          {type: 'script'},
          {type: 'textStyle', attrs: {color: 'url(evil)', fontSize: '999px'}},
        ],
        lastHighlightColor: 'javascript:alert(1)',
        updatedAt: 'not-a-date',
      }),
    );

    const unpackedWeird = await unpackNotebookFromNtb(await weirdZip.generateAsync({type: 'blob'}));
    expect(unpackedWeird.document.meta.name).toBe('Vở view lạ');
    expect(unpackedWeird.viewState).toEqual({
      pageIndex: 0,
      cursorPos: 1,
      layoutMode: 'single',
      collapsedTocIds: ['toc-ok'],
      presetMarks: [{type: 'textStyle'}],
      updatedAt: '1970-01-01T00:00:00.000Z',
    });

    // 4. Legacy .ntb without view.json opens normally
    const {doc, assets} = makeRichNotebook();
    const noViewBlob = await packNotebookToNtb(doc, assets);
    const noViewUnpacked = await unpackNotebookFromNtb(noViewBlob);
    expect(noViewUnpacked.viewState).toBeNull();
  });
});
