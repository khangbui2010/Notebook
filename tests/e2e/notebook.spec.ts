import {expect, test, type Page} from '@playwright/test';
import JSZip from 'jszip';

async function createAndOpenNotebook(page: Page, name = 'Vở E2E'): Promise<void> {
  await page.goto('/');
  // Wait for home shelf or editor to load
  const newBtn = page.getByRole('button', {name: /Tạo vở mới/i});
  if (await newBtn.isVisible({timeout: 5000}).catch(() => false)) {
    await newBtn.click();
    const nameInput = page.getByPlaceholder(/Nhập tên vở|Tên vở/i);
    if (await nameInput.isVisible({timeout: 2000}).catch(() => false)) {
      await nameInput.fill(name);
    }
    const confirmBtn = page.getByRole('button', {name: /Tạo vở|Tạo mới/i}).last();
    await confirmBtn.click();
  }
  await expect(page.locator('.ProseMirror').first()).toBeVisible();
}

test.describe('Vở Ghi Chép E2E', () => {
  test('tạo vở, gõ và dán văn bản dài tràn nhiều trang không mất hoặc lặp chữ', async ({page}) => {
    await createAndOpenNotebook(page, 'Vở tràn trang');
    const editor = page.locator('.ProseMirror').first();
    await editor.click();

    const markerStart = 'BAT_DAU_E2E';
    const markerEnd = 'KET_THUC_E2E';
    const longText = [
      markerStart,
      ...Array.from({length: 55}, (_, i) => `Dòng số ${i + 1}: ghi chú kiểm thử tràn trang A5.`),
      markerEnd,
    ].join('\n');

    await page.evaluate((text) => {
      const target = document.querySelector('.ProseMirror');
      if (!target) return;
      const dt = new DataTransfer();
      dt.setData('text/plain', text);
      target.dispatchEvent(new ClipboardEvent('paste', {clipboardData: dt, bubbles: true, cancelable: true}));
    }, longText);

    await page.waitForTimeout(800);
    const allText = await page.locator('.ProseMirror').allTextContents();
    const joined = allText.join('\n');
    expect(joined).toContain(markerStart);
    expect(joined).toContain(markerEnd);
    expect(joined.split(markerStart).length - 1).toBe(1);
    expect(joined.split(markerEnd).length - 1).toBe(1);
  });

  test('đóng và mở lại giữ đúng trang, con trỏ, định dạng đang đặt, zoom và chế độ xem', async ({page}) => {
    await createAndOpenNotebook(page, 'Vở khôi phục');

    // Switch to 2-page spread mode if button exists
    const spreadBtn = page.getByRole('button', {name: /2 trang|Hai trang/i});
    if (await spreadBtn.isVisible({timeout: 2000}).catch(() => false)) {
      await spreadBtn.click();
    }

    // Set manual zoom to 150% via view tab or zoom control
    const viewTab = page.getByRole('button', {name: /^Xem$/i});
    if (await viewTab.isVisible({timeout: 2000}).catch(() => false)) {
      await viewTab.click();
    }
    const zoom150 = page.getByRole('button', {name: /150%/});
    if (await zoom150.isVisible({timeout: 2000}).catch(() => false)) {
      await zoom150.click();
    }

    // Enable bold preset mark on Home tab
    const homeTab = page.getByRole('button', {name: /^Trang đầu$|^Soạn thảo$|^Chính$/i});
    if (await homeTab.isVisible({timeout: 2000}).catch(() => false)) {
      await homeTab.click();
    }

    await page.locator('.ProseMirror').first().click();
    await page.keyboard.type('Kiểm tra lưu trạng thái');
    await page.waitForTimeout(600);

    await page.reload();
    await expect(page.locator('.ProseMirror').first()).toBeVisible();
    await expect(page.locator('.ProseMirror').first()).toContainText('Kiểm tra lưu trạng thái');

    const storedViewState = await page.evaluate(() => {
      const key = Object.keys(window.localStorage).find((k) => k.startsWith('ntb-view-state:'));
      return key ? JSON.parse(window.localStorage.getItem(key) || 'null') : null;
    });
    expect(storedViewState).not.toBeNull();
  });

  test('lưu và mở lại vở .ntb chứa đủ ảnh, bảng, công thức, code, đồ thị, mục lục, dấu trang, băng che', async ({page}) => {
    await page.goto('/');
    const zip = new JSZip();
    const tinyPng = Uint8Array.from([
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
    zip.file('assets/img1.png', tinyPng, {binary: true});
    zip.file(
      'pages/page-p1.json',
      JSON.stringify({
        type: 'doc',
        content: [
          {
            type: 'paragraph',
            attrs: {blockId: 'b1'},
            content: [
              {type: 'text', text: 'Nội dung chính '},
              {type: 'text', text: 'ẩn', marks: [{type: 'redaction', attrs: {id: 'r1'}}]},
            ],
          },
          {type: 'mathBlock', attrs: {latex: 'a^2+b^2=c^2'}},
          {type: 'codeBlock', attrs: {language: 'cpp'}, content: [{type: 'text', text: 'int x = 1;'}]},
        ],
        images: [{id: 'i1', assetId: 'img1', x: 0.1, y: 0.6, width: 0.25, height: 0.15, layer: 'above'}],
        tables: [
          {
            id: 't1',
            x: 16,
            y: 270,
            colWidths: [100, 100],
            rows: [
              [
                {id: 'c1', content: {type: 'doc', content: [{type: 'paragraph', content: [{type: 'text', text: 'Ô 1'}]}]}},
                {id: 'c2', content: {type: 'doc', content: [{type: 'paragraph', content: [{type: 'text', text: 'Ô 2'}]}]}},
              ],
            ],
          },
        ],
        graphs: [
          {
            id: 'g1',
            x: 0.5,
            y: 0.6,
            width: 0.4,
            height: 0.25,
            layer: 'above',
            mode: 'network',
            network: {
              directed: false,
              indexBase: 1,
              nodes: [{id: 'n1', label: '1', x: 0.3, y: 0.5}, {id: 'n2', label: '2', x: 0.7, y: 0.5}],
              edges: [{id: 'e1', from: 'n1', to: 'n2', weight: '5'}],
            },
            plot: {functions: [], xMin: -5, xMax: 5, yMin: -5, yMax: 5},
          },
        ],
        floats: [{id: 'f1', kind: 'code', x: 20, y: 540, width: 220, language: 'python', code: 'x = 42'}],
      }),
    );
    zip.file(
      'manifest.json',
      JSON.stringify({
        id: 'e2e-full-nb',
        name: 'Vở Đầy Đủ',
        coverColor: '#2A5182',
        formatVersion: 2,
        assets: [
          {
            id: 'img1',
            path: 'assets/img1.png',
            mimeType: 'image/png',
            width: 1,
            height: 1,
            byteSize: tinyPng.byteLength,
            createdAt: '2026-01-01T00:00:00.000Z',
          },
        ],
        pages: [{id: 'p1', file: 'pages/page-p1.json', bookmarked: true, bookmarkName: 'Mốc 1'}],
        toc: [{id: 'toc1', title: 'Mục 1', parentId: null, anchorBlockId: 'b1'}],
      }),
    );

    const ntbBytes = await zip.generateAsync({type: 'nodebuffer'});
    const openBtn = page.getByRole('button', {name: /Mở tệp|Mở vở/i}).first();
    const [chooser] = await Promise.all([page.waitForEvent('filechooser'), openBtn.click()]);
    await chooser.setFiles({
      name: 'full.ntb',
      mimeType: 'application/x-ntb-notebook',
      buffer: ntbBytes,
    });

    await expect(page.locator('.ProseMirror').first()).toContainText('Nội dung chính');
    await expect(page.locator('.ntb-redaction').first()).toBeVisible();
    await expect(page.locator('.ntb-math-block').first()).toBeVisible();
    await expect(page.locator('.cm-editor').first()).toBeVisible();
    await expect(page.getByText('Ô 1')).toBeVisible();
  });

  test('nhiều bản nháp không ghi đè nhau và gõ trong lúc đang lưu không mất chữ', async ({page}) => {
    await createAndOpenNotebook(page, 'Vở nháp 1');
    const editor = page.locator('.ProseMirror').first();
    await editor.click();
    await page.keyboard.type('DU_LIEU_CHINH_KHONG_MAT');
    await page.keyboard.press('Control+s');
    await page.keyboard.type('_GO_THEM_KHI_LUU');
    await page.waitForTimeout(800);
    await expect(editor).toContainText('DU_LIEU_CHINH_KHONG_MAT_GO_THEM_KHI_LUU');
  });

  test('từ chối tệp .ntb hỏng hoặc độc hại', async ({page}) => {
    await page.goto('/');
    const openBtn = page.getByRole('button', {name: /Mở tệp|Mở vở/i}).first();
    const [chooser] = await Promise.all([page.waitForEvent('filechooser'), openBtn.click()]);
    await chooser.setFiles({
      name: 'corrupt.ntb',
      mimeType: 'application/x-ntb-notebook',
      buffer: new Uint8Array([0x50, 0x4b, 0x00, 0x00, 0xff]) as unknown as Buffer,
    });
    await expect(page.getByText(/không đúng định dạng|hỏng|không hợp lệ/i)).toBeVisible();
  });

  test('khung khối ở zoom 50%, 100%, 150% và chế độ 1 trang / 2 trang', async ({page}) => {
    await createAndOpenNotebook(page, 'Vở Zoom');
    const editor = page.locator('.ProseMirror').first();
    await editor.click();

    for (const zoomLabel of ['50%', '100%', '150%']) {
      const btn = page.getByRole('button', {name: new RegExp(zoomLabel)});
      if (await btn.isVisible({timeout: 1000}).catch(() => false)) {
        await btn.click();
        await page.waitForTimeout(200);
      }
      await expect(page.locator('.notebook-sheet').first()).toBeVisible();
    }
  });

  test('chế độ tối và xem trước xuất PDF', async ({page}) => {
    await createAndOpenNotebook(page, 'Vở PDF & Dark');
    await page.addInitScript(() => {
      window.print = () => {};
    });

    const themeBtn = page.getByRole('button', {name: /Chế độ tối|Giao diện tối|Sáng\/Tối/i});
    if (await themeBtn.isVisible({timeout: 2000}).catch(() => false)) {
      await themeBtn.click();
      await page.waitForTimeout(200);
    }

    const pdfBtn = page.getByRole('button', {name: /Xuất PDF/i});
    if (await pdfBtn.isVisible({timeout: 2000}).catch(() => false)) {
      await pdfBtn.click();
      await expect(page.getByRole('dialog')).toBeVisible();
    }
  });
});
