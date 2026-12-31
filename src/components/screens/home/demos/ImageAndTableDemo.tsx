import {EditorContent, useEditor, type JSONContent} from '@tiptap/react';
import React, {useCallback, useEffect, useMemo, useRef, useState} from 'react';
import demoLeafImg from '../../../../assets/images/demo_leaf_biology_1798721542244.jpg';
import {createNotebookExtensions} from '../../../../editor/extensions';
import {
  A5_LINE_HEIGHT_PX,
  TABLE_AREA_TOP_PX,
  type NotebookPageImage,
  type NotebookPageTable,
} from '../../../../types/notebook';
import {
  PageImageVisuals,
  SelectedImageOverlay,
  useImageTransformController,
} from '../../../editor/PageImageLayer';
import {
  PageTableLayer,
  type SelectedTableTarget,
} from '../../../editor/PageTableLayer';
import {DemoSheetFrame, ScriptedPointer} from './DemoSheetFrame';

const DEMO_PAGE_ID = 'demo-bio-page';
const DEMO_ASSET_ID = 'demo-leaf-asset';

const SAMPLE_BIO_DOC: JSONContent = {
  type: 'doc',
  content: [
    {
      type: 'paragraph',
      content: [
        {
          type: 'text',
          text: 'Quang hợp ở thực vật',
          marks: [
            {type: 'bold'},
            {type: 'textStyle', attrs: {fontFamily: 'Be Vietnam Pro', fontSize: '18px'}},
          ],
        },
      ],
    },
    {
      type: 'paragraph',
      content: [
        {
          type: 'text',
          text: 'Lá xanh hấp thụ ánh sáng nhờ diệp lục trong lục lạp,',
        },
      ],
    },
    {
      type: 'paragraph',
      content: [
        {
          type: 'text',
          text: 'chuyển hóa CO₂ và nước thành chất hữu cơ và O₂.',
        },
      ],
    },
    {
      type: 'paragraph',
      content: [
        {
          type: 'text',
          text: 'Kéo ảnh hoặc bảng đặt đúng vị trí trên trang kẻ.',
        },
      ],
    },
  ],
};

function makeCell(text: string, bold = false): JSONContent {
  return {
    type: 'doc',
    content: [
      {
        type: 'paragraph',
        content: [
          {
            type: 'text',
            text,
            marks: bold
              ? [{type: 'bold'}, {type: 'textStyle', attrs: {fontFamily: 'Be Vietnam Pro', fontSize: '14px'}}]
              : [{type: 'textStyle', attrs: {fontFamily: 'Patrick Hand', fontSize: '16px'}}],
          },
        ],
      },
    ],
  };
}

const INITIAL_IMAGE: NotebookPageImage = {
  id: 'demo-img-1',
  assetId: DEMO_ASSET_ID,
  x: 0.13,
  y: 0.19,
  width: 0.34,
  height: 0.18,
  layer: 'above',
};

const FINAL_IMAGE: NotebookPageImage = {
  id: 'demo-img-1',
  assetId: DEMO_ASSET_ID,
  x: 0.14,
  y: 0.19,
  width: 0.34,
  height: 0.18,
  layer: 'above',
};

const INITIAL_TABLE: NotebookPageTable = {
  id: 'demo-tbl-1',
  x: 312,
  y: A5_LINE_HEIGHT_PX * 5,
  colWidths: [130, 130],
  rows: [
    [
      {id: 'dc-1', content: makeCell('Quang hợp', true)},
      {id: 'dc-2', content: makeCell('Hô hấp', true)},
    ],
    [
      {id: 'dc-3', content: makeCell('Thu CO₂')},
      {id: 'dc-4', content: makeCell('Thải CO₂')},
    ],
    [
      {id: 'dc-5', content: makeCell('Lục lạp')},
      {id: 'dc-6', content: makeCell('Ti thể')},
    ],
    [
      {id: 'dc-7', content: makeCell('Cần ánh sáng')},
      {id: 'dc-8', content: makeCell('Mọi lúc')},
    ],
  ],
};

const FINAL_TABLE: NotebookPageTable = {
  ...INITIAL_TABLE,
  x: 326,
  y: A5_LINE_HEIGHT_PX * 4,
  colWidths: [138, 126],
};

interface ImageAndTableDemoProps {
  running: boolean;
  reducedMotion: boolean;
}

/**
 * Demo 3: Real PageImageVisuals + SelectedImageOverlay + useImageTransformController
 * + real PageTableLayer on a real .notebook-sheet with a bundled botanical diagram.
 */
export const ImageAndTableDemo: React.FC<ImageAndTableDemoProps> = ({
  running,
  reducedMotion,
}) => {
  const sheetRef = useRef<HTMLElement | null>(null);
  const presetMarksRef = useRef(null);
  const pauseAutoUntilRef = useRef(0);

  const [image, setImage] = useState<NotebookPageImage>(() =>
    reducedMotion ? FINAL_IMAGE : INITIAL_IMAGE,
  );
  const [table, setTable] = useState<NotebookPageTable>(() =>
    reducedMotion ? FINAL_TABLE : INITIAL_TABLE,
  );
  const [selectedImageId, setSelectedImageId] = useState<string | null>(null);
  const [selectedTable, setSelectedTable] = useState<SelectedTableTarget | null>(null);
  const [pointer, setPointer] = useState<{
    x: number;
    y: number;
    visible: boolean;
    pressing: boolean;
  }>({x: 180, y: 220, visible: false, pressing: false});

  const pauseAutoForUser = useCallback(() => {
    pauseAutoUntilRef.current = Date.now() + 7000;
    setPointer((p) => ({...p, visible: false, pressing: false}));
  }, []);

  const extensions = useMemo(
    () => createNotebookExtensions({getExistingBlockIds: () => new Set()}),
    [],
  );

  const editor = useEditor({
    extensions,
    content: SAMPLE_BIO_DOC,
    editable: false,
    immediatelyRender: true,
    editorProps: {
      attributes: {
        spellcheck: 'false',
        'aria-hidden': 'true',
      },
    },
  });

  const getAssetUrl = useCallback(
    (assetId: string) => (assetId === DEMO_ASSET_ID ? demoLeafImg : null),
    [],
  );

  const {previewRect, startDrag} = useImageTransformController(
    sheetRef,
    (_imageId, next) => {
      pauseAutoForUser();
      setImage((prev) => ({...prev, ...next}));
    },
  );

  useEffect(() => {
    if (reducedMotion) {
      setImage(FINAL_IMAGE);
      setTable(FINAL_TABLE);
      setSelectedImageId(null);
      setSelectedTable(null);
      setPointer((p) => ({...p, visible: false}));
    }
  }, [reducedMotion]);

  // Scripted drag image, toggle layer below/above text, then drag & widen table column
  useEffect(() => {
    if (!running || reducedMotion) return;

    let cancelled = false;
    let timerId: number | null = null;

    const schedule = (fn: () => void, ms: number) => {
      timerId = window.setTimeout(() => {
        if (!cancelled) fn();
      }, ms);
    };

    const runCycle = () => {
      if (Date.now() < pauseAutoUntilRef.current) {
        schedule(runCycle, 900);
        return;
      }

      // 1. Reset to initial positions cleanly
      setImage(INITIAL_IMAGE);
      setTable(INITIAL_TABLE);
      setSelectedTable(null);
      setSelectedImageId(INITIAL_IMAGE.id);
      setPointer({x: 185, y: 235, visible: true, pressing: false});

      // 2. Press & drag image smoothly up slightly overlapping text
      schedule(() => {
        if (Date.now() < pauseAutoUntilRef.current) return schedule(runCycle, 900);
        setPointer({x: 185, y: 235, visible: true, pressing: true});
        setImage((prev) => ({...prev, x: 0.14, y: 0.125}));
        setPointer({x: 192, y: 178, visible: true, pressing: true});

        // 3. Toggle image layer below text so user sees real z-layering behind lines
        schedule(() => {
          if (Date.now() < pauseAutoUntilRef.current) return schedule(runCycle, 900);
          setPointer({x: 192, y: 178, visible: true, pressing: false});
          setImage((prev) => ({...prev, layer: 'below'}));

          // 4. Bring image back above text and move cleanly beneath line 3
          schedule(() => {
            if (Date.now() < pauseAutoUntilRef.current) return schedule(runCycle, 900);
            setImage((prev) => ({...prev, layer: 'above', x: 0.14, y: 0.19}));

            // 5. Select real table & glide cursor to "Kéo bảng" handle
            schedule(() => {
              if (Date.now() < pauseAutoUntilRef.current) return schedule(runCycle, 900);
              setSelectedImageId(null);
              setSelectedTable({pageId: DEMO_PAGE_ID, tableId: INITIAL_TABLE.id});
              const handleY = TABLE_AREA_TOP_PX + INITIAL_TABLE.y - 10;
              setPointer({x: INITIAL_TABLE.x + 28, y: handleY, visible: true, pressing: false});

              // 6. Drag table up 1 ruled line and widen col 0 cleanly
              schedule(() => {
                if (Date.now() < pauseAutoUntilRef.current) return schedule(runCycle, 900);
                setPointer({x: INITIAL_TABLE.x + 28, y: handleY, visible: true, pressing: true});
                setTable(FINAL_TABLE);
                setPointer({
                  x: FINAL_TABLE.x + 28,
                  y: TABLE_AREA_TOP_PX + FINAL_TABLE.y - 10,
                  visible: true,
                  pressing: true,
                });

                // 7. Release & hold neatly before looping
                schedule(() => {
                  setPointer((p) => ({...p, pressing: false, visible: false}));
                  schedule(() => {
                    if (Date.now() < pauseAutoUntilRef.current) {
                      return schedule(runCycle, 900);
                    }
                    setSelectedTable(null);
                    schedule(runCycle, 1800);
                  }, 1400);
                }, 480);
              }, 680);
            }, 950);
          }, 1250);
        }, 720);
      }, 750);
    };

    schedule(runCycle, 500);

    return () => {
      cancelled = true;
      if (timerId !== null) window.clearTimeout(timerId);
    };
  }, [running, reducedMotion]);

  const noop = useCallback(() => {}, []);
  const emptySet = useMemo(() => new Set<string>(), []);

  const sheetOverlays = (
    <>
      <PageImageVisuals
        images={[image]}
        layer="below"
        selectedImageId={selectedImageId}
        previewRect={previewRect}
        getAssetUrl={getAssetUrl}
        onSelectImage={(imgId) => {
          pauseAutoForUser();
          setSelectedTable(null);
          setSelectedImageId(imgId);
        }}
        onStartMove={(e, img) => {
          pauseAutoForUser();
          startDrag('move', e, img);
        }}
      />

      <PageImageVisuals
        images={[image]}
        layer="above"
        selectedImageId={selectedImageId}
        previewRect={previewRect}
        getAssetUrl={getAssetUrl}
        onSelectImage={(imgId) => {
          pauseAutoForUser();
          setSelectedTable(null);
          setSelectedImageId(imgId);
        }}
        onStartMove={(e, img) => {
          pauseAutoForUser();
          startDrag('move', e, img);
        }}
      />

      <PageTableLayer
        tables={[table]}
        pageId={DEMO_PAGE_ID}
        pageIndex={0}
        syncNonce={0}
        activeCell={null}
        selectedTable={selectedTable}
        revealedIds={emptySet}
        searchQuery=""
        activeSearchMatch={null}
        presetMarksRef={presetMarksRef}
        onActivateCellEditor={noop}
        onFocusCell={() => {
          // Demo keeps cells read-only so clicking never steals focus
          pauseAutoForUser();
          setSelectedImageId(null);
          setSelectedTable({pageId: DEMO_PAGE_ID, tableId: table.id});
        }}
        onSelectTable={(target) => {
          pauseAutoForUser();
          if (target) setSelectedImageId(null);
          setSelectedTable(target);
        }}
        onUpdateTableGeometry={(_pid, _tid, next) => {
          pauseAutoForUser();
          setTable((prev) => ({...prev, ...next}));
        }}
        onUpdateCellContent={noop}
        onInsertRow={noop}
        onInsertCol={noop}
        onDeleteRow={noop}
        onDeleteCol={noop}
        onDeleteTable={noop}
        onTabAppendRow={noop}
        onToggleRedactionId={noop}
        onSelectionTick={noop}
        onToast={noop}
      />

      {selectedImageId === image.id && (
        <SelectedImageOverlay
          image={image}
          pageRef={sheetRef}
          previewRect={previewRect}
          onStartDrag={(mode, e, img) => {
            pauseAutoForUser();
            startDrag(mode, e, img);
          }}
          onToggleLayer={() => {
            pauseAutoForUser();
            setImage((prev) => ({
              ...prev,
              layer: prev.layer === 'above' ? 'below' : 'above',
            }));
          }}
          onDelete={() => {
            pauseAutoForUser();
            setImage(INITIAL_IMAGE);
          }}
        />
      )}

      <ScriptedPointer
        x={pointer.x}
        y={pointer.y}
        visible={pointer.visible && !reducedMotion}
        pressing={pointer.pressing}
      />
    </>
  );

  return (
    <DemoSheetFrame
      notebookName="Sinh học · Quang hợp ở thực vật"
      coverColor="#2F5D4A"
      pageLabel="Trang 12 / 24"
      dateLabel="Kéo thử ảnh / bảng"
      cropHeightPx={356}
      sheetRef={sheetRef}
      sheetOverlays={sheetOverlays}
    >
      <EditorContent editor={editor} />
    </DemoSheetFrame>
  );
};
