import React, {useEffect, useRef, useState} from 'react';

function useReducedMotion(): boolean {
  const [reduced, setReduced] = useState(false);

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    const sync = () => setReduced(mq.matches);
    sync();
    mq.addEventListener('change', sync);
    return () => mq.removeEventListener('change', sync);
  }, []);

  return reduced;
}

function useDemoInView(): {ref: React.RefObject<HTMLDivElement | null>; active: boolean} {
  const ref = useRef<HTMLDivElement>(null);
  const [inView, setInView] = useState(false);
  const reduced = useReducedMotion();

  useEffect(() => {
    const el = ref.current;
    if (!el || typeof IntersectionObserver === 'undefined') {
      setInView(true);
      return;
    }
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          setInView(entry.isIntersecting);
        }
      },
      {threshold: 0.25},
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  return {ref, active: inView && !reduced};
}

const KeyCap: React.FC<{children: React.ReactNode}> = ({children}) => (
  <kbd className="inline-block rounded border border-[var(--chrome-border)] bg-[var(--chrome-bg)] px-1.5 py-0.5 font-mono text-[11px] font-medium text-[var(--text-primary)] shadow-[0_1px_0_var(--chrome-border)]">
    {children}
  </kbd>
);

const ShortcutRow: React.FC<{items: Array<{keys: string; label: string}>}> = ({items}) => (
  <div className="mt-5 flex flex-wrap gap-x-5 gap-y-2.5 text-xs text-[var(--text-secondary)]">
    {items.map((item) => (
      <span key={item.keys} className="inline-flex items-center gap-1.5 whitespace-nowrap">
        <KeyCap>{item.keys}</KeyCap>
        <span>{item.label}</span>
      </span>
    ))}
  </div>
);

/** Demo 1: Ruled notebook writing, bundled fonts, highlight & page flip (Ngữ văn) */
const NotebookWritingDemo: React.FC<{active: boolean}> = ({active}) => (
  <div
    data-demo-active={active ? 'true' : 'false'}
    className="relative mx-auto w-full max-w-[460px] select-none py-3"
    aria-hidden="true"
  >
    {/* Underlying second page peeking out to convey page turn */}
    <div className="ntb-demo-paper absolute inset-y-4 right-0 left-5 rounded-md opacity-60" />

    <div className="ntb-demo-paper ntb-anim-page relative overflow-hidden rounded-md px-6 pb-6 pt-5 pl-14">
      {/* Double red margin line */}
      <div className="pointer-events-none absolute inset-y-0 left-10 w-[4px] border-l border-[var(--paper-margin)] border-r border-[var(--paper-margin-soft)]" />

      <div className="mb-3 flex items-center justify-between text-[11px] text-[var(--paper-header-muted)]">
        <span style={{fontFamily: '"Be Vietnam Pro", sans-serif'}}>Ngữ văn 12 · Tây Tiến</span>
        <span className="tabular-nums">Trang 14</span>
      </div>

      <p
        className="text-[22px] leading-[28px] text-[var(--paper-ink)]"
        style={{fontFamily: '"Dancing Script", cursive'}}
      >
        Bút pháp lãng mạn và bi tráng
      </p>

      <div
        className="mt-3 space-y-[0px] text-[18px] leading-[28px] text-[var(--paper-ink)]"
        style={{fontFamily: '"Patrick Hand", sans-serif'}}
      >
        <p>
          Đoàn quân vượt dốc{' '}
          <span className="relative inline-block">
            <span className="ntb-anim-hl absolute inset-x-[-2px] bottom-[3px] top-[5px] rounded-[2px] bg-[#fde68a]/85 dark:bg-[#ca8a04]/45" />
            <span className="relative">khúc khuỷu thăm thẳm</span>
          </span>
        </p>
        <p style={{fontFamily: '"Mali", cursive', fontSize: '15px'}}>
          “Heo hút cồn mây súng ngửi trời”
        </p>
        <p className="font-bold">
          → Vừa dữ dội, vừa hào hoa nét lính.
        </p>
      </div>
    </div>
  </div>
);

/** Demo 2: Redaction tape ("băng che") self-quiz — interactive click/hover too (Lịch sử) */
const RedactionDemo: React.FC<{active: boolean}> = ({active}) => {
  const [revealed, setRevealed] = useState<[boolean, boolean]>([false, false]);

  const toggle = (idx: 0 | 1) => {
    setRevealed((prev) => {
      const next: [boolean, boolean] = [prev[0], prev[1]];
      next[idx] = !next[idx];
      return next;
    });
  };

  return (
    <div
      data-demo-active={active && !revealed[0] && !revealed[1] ? 'true' : 'false'}
      className="ntb-demo-paper relative mx-auto w-full max-w-[460px] overflow-hidden rounded-md px-6 pb-6 pt-5 pl-14"
    >
      <div
        className="pointer-events-none absolute inset-y-0 left-10 w-[4px] border-l border-[var(--paper-margin)] border-r border-[var(--paper-margin-soft)]"
        aria-hidden="true"
      />
      <div className="mb-3 flex items-center justify-between text-[11px] text-[var(--paper-header-muted)]">
        <span>Lịch sử · Ôn tập nhanh</span>
        <span>Bấm băng để thử</span>
      </div>

      <div
        className="space-y-3 text-[17px] leading-[28px] text-[var(--paper-ink)]"
        style={{fontFamily: '"Patrick Hand", sans-serif'}}
      >
        <p>
          • Cách mạng tháng Tám thắng lợi ngày{' '}
          <button
            type="button"
            onClick={() => toggle(0)}
            className="relative inline-flex items-center align-baseline rounded-[2px] px-1.5 text-left focus-visible:outline focus-visible:outline-2 focus-visible:outline-[var(--accent)]"
            aria-label={revealed[0] ? 'Che lại đáp án ngày 19/8/1945' : 'Hiện đáp án mốc Cách mạng tháng Tám'}
          >
            <span className="font-semibold text-[var(--paper-ink)] tabular-nums">19/8/1945</span>
            <span
              className={`absolute inset-0 rounded-[2px] border border-[var(--tape-border)] bg-[var(--tape-bg)] transition-opacity duration-200 ${
                revealed[0] ? 'opacity-0 pointer-events-none' : 'ntb-anim-tape'
              }`}
              style={{
                backgroundImage:
                  'repeating-linear-gradient(-45deg, transparent 0, transparent 5px, var(--tape-stripe) 5px, var(--tape-stripe) 10px)',
              }}
              aria-hidden="true"
            />
          </button>
        </p>

        <p>
          • Chiến thắng Điện Biên Phủ: năm{' '}
          <button
            type="button"
            onClick={() => toggle(1)}
            className="relative inline-flex items-center align-baseline rounded-[2px] px-1.5 text-left focus-visible:outline focus-visible:outline-2 focus-visible:outline-[var(--accent)]"
            aria-label={revealed[1] ? 'Che lại đáp án năm 1954' : 'Hiện đáp án năm chiến thắng Điện Biên Phủ'}
          >
            <span className="font-semibold text-[var(--paper-ink)] tabular-nums">1954</span>
            <span
              className={`absolute inset-0 rounded-[2px] border border-[var(--tape-border)] bg-[var(--tape-bg)] transition-opacity duration-200 ${
                revealed[1] ? 'opacity-0 pointer-events-none' : 'ntb-anim-tape-2'
              }`}
              style={{
                backgroundImage:
                  'repeating-linear-gradient(-45deg, transparent 0, transparent 5px, var(--tape-stripe) 5px, var(--tape-stripe) 10px)',
              }}
              aria-hidden="true"
            />
          </button>
        </p>
      </div>
    </div>
  );
};

/** Demo 3: Draggable inline SVG leaf diagram + comparison table (Sinh học) */
const ImageAndTableDemo: React.FC<{active: boolean}> = ({active}) => (
  <div
    data-demo-active={active ? 'true' : 'false'}
    className="ntb-demo-paper relative mx-auto h-[230px] w-full max-w-[460px] select-none overflow-hidden rounded-md px-5 py-4 pl-14"
    aria-hidden="true"
  >
    <div className="pointer-events-none absolute inset-y-0 left-10 w-[4px] border-l border-[var(--paper-margin)] border-r border-[var(--paper-margin-soft)]" />
    <div className="mb-2 text-[11px] text-[var(--paper-header-muted)]">
      Sinh học · Quang hợp ở thực vật
    </div>

    {/* Simulated floating diagram card */}
    <div className="ntb-anim-photo absolute left-14 top-10 w-[132px] rounded border border-[var(--accent)]/50 bg-[var(--surface-card)] p-2 shadow-sm">
      <svg viewBox="0 0 120 76" className="h-[68px] w-full">
        <rect width="120" height="76" rx="4" fill="#eef6ee" className="dark:fill-[#1d2e24]" />
        <path
          d="M22 58 C22 22, 68 12, 98 18 C92 50, 62 66, 22 58 Z"
          fill="#4a8c57"
          fillOpacity="0.88"
        />
        <path d="M22 58 C48 44, 72 30, 96 19" stroke="#e8f5e9" strokeWidth="2" fill="none" />
        <path d="M46 45 L44 29 M60 37 L59 23 M60 37 L77 39 M74 30 L85 32" stroke="#e8f5e9" strokeWidth="1.4" fill="none" />
        <circle cx="94" cy="54" r="9" fill="#f59e0b" fillOpacity="0.85" />
      </svg>
      <div className="mt-1 text-center text-[10px] text-[var(--text-secondary)]">
        Cấu tạo lá xanh
      </div>
    </div>

    {/* Simulated floating comparison table */}
    <div className="ntb-anim-table absolute bottom-4 right-5 w-[215px] overflow-hidden rounded-[3px] border border-[var(--table-border)] bg-[var(--table-bg)] text-[11px] shadow-sm">
      <div className="grid grid-cols-2 border-b border-[var(--table-border)] bg-[var(--chrome-hover)] font-semibold text-[var(--text-primary)]">
        <div className="border-r border-[var(--table-border)] px-2 py-1">Quang hợp</div>
        <div className="px-2 py-1">Hô hấp</div>
      </div>
      <div className="grid grid-cols-2 border-b border-[var(--table-border)] text-[var(--text-secondary)]">
        <div className="border-r border-[var(--table-border)] px-2 py-1">Thu CO₂</div>
        <div className="px-2 py-1">Thải CO₂</div>
      </div>
      <div className="grid grid-cols-2 text-[var(--text-secondary)]">
        <div className="border-r border-[var(--table-border)] px-2 py-1">Lục lạp</div>
        <div className="px-2 py-1">Ti thể</div>
      </div>
    </div>
  </div>
);

/** Demo 4: Math formulas & function plot SVG (Toán & Vật lý) */
const MathAndPlotDemo: React.FC<{active: boolean}> = ({active}) => (
  <div
    data-demo-active={active ? 'true' : 'false'}
    className="ntb-demo-paper relative mx-auto w-full max-w-[460px] select-none overflow-hidden rounded-md px-5 pb-5 pt-4 pl-14"
    aria-hidden="true"
  >
    <div className="pointer-events-none absolute inset-y-0 left-10 w-[4px] border-l border-[var(--paper-margin)] border-r border-[var(--paper-margin-soft)]" />
    <div className="mb-2 text-[11px] text-[var(--paper-header-muted)]">
      Toán học · Khảo sát hàm số
    </div>

    <div className="grid items-center gap-4 sm:grid-cols-[1fr_195px]">
      <div className="space-y-3 font-serif text-[var(--paper-ink)]">
        <div className="rounded border border-[var(--paper-border)] bg-[var(--surface-input)] px-3 py-2 text-center text-[16px]">
          <span>x = </span>
          <span className="inline-flex flex-col items-center align-middle text-[13px] leading-tight">
            <span className="border-b border-[var(--paper-ink)] px-1 pb-0.5">−b ± √(b² − 4ac)</span>
            <span className="pt-0.5">2a</span>
          </span>
        </div>
        <div className="space-y-1 text-[12px] text-[var(--text-secondary)]" style={{fontFamily: 'var(--ui-font)'}}>
          <div className="flex items-center gap-2">
            <span className="h-[2px] w-4 bg-[#2563eb]" />
            <span>y = x² − 2</span>
          </div>
          <div className="flex items-center gap-2">
            <span className="h-[2px] w-4 bg-[#dc2626]" />
            <span>y = sin(x)</span>
          </div>
        </div>
      </div>

      <svg viewBox="0 0 200 136" className="w-full rounded border border-[var(--paper-border)] bg-[var(--surface-card)]">
        {/* Grid */}
        {[40, 80, 120, 160].map((gx) => (
          <line key={gx} x1={gx} y1="8" x2={gx} y2="128" stroke="var(--paper-rule)" strokeWidth="0.7" opacity="0.6" />
        ))}
        {[34, 68, 102].map((gy) => (
          <line key={gy} x1="8" y1={gy} x2="192" y2={gy} stroke="var(--paper-rule)" strokeWidth="0.7" opacity="0.6" />
        ))}
        {/* Axes */}
        <line x1="10" y1="78" x2="190" y2="78" stroke="var(--text-secondary)" strokeWidth="1.2" />
        <line x1="100" y1="126" x2="100" y2="10" stroke="var(--text-secondary)" strokeWidth="1.2" />
        <text x="184" y="90" fontSize="9" fill="var(--text-secondary)">x</text>
        <text x="105" y="18" fontSize="9" fill="var(--text-secondary)">y</text>
        {/* Parabola y = x^2 - 2 */}
        <path
          d="M 46 14 Q 100 186 154 14"
          fill="none"
          stroke="#2563eb"
          strokeWidth="2.2"
          strokeLinecap="round"
          className="ntb-anim-curve"
        />
        {/* Sine wave y = sin(x) */}
        <path
          d="M 16 78 C 44 128, 72 128, 100 78 C 128 28, 156 28, 184 78"
          fill="none"
          stroke="#dc2626"
          strokeWidth="1.9"
          strokeLinecap="round"
          className="ntb-anim-curve-2"
        />
      </svg>
    </div>
  </div>
);

/** Demo 5: Syntax-highlighted C++ code + directed weighted graph (Tin học) */
const CodeAndGraphDemo: React.FC<{active: boolean}> = ({active}) => (
  <div
    data-demo-active={active ? 'true' : 'false'}
    className="mx-auto grid w-full max-w-[460px] select-none gap-3 sm:grid-cols-[1.22fr_0.78fr]"
    aria-hidden="true"
  >
    <div className="ntb-demo-code overflow-hidden rounded-md border border-[var(--chrome-border)] shadow-sm">
      <div className="flex items-center justify-between border-b border-[var(--chrome-border)] bg-[var(--chrome-bar-bg)] px-3 py-1.5 text-[11px] text-[var(--text-secondary)]">
        <span className="font-medium">C++</span>
        <span className="tabular-nums">4 dấu cách</span>
      </div>
      <pre className="p-3 font-mono text-[11.5px] leading-[1.65] overflow-hidden">
        <code>
          <span className="mr-2.5 text-[var(--dc-gutter)] select-none">1</span>
          <span className="text-[var(--dc-cm)]">// Duyệt BFS ngắn</span>
          {'\n'}
          <span className="mr-2.5 text-[var(--dc-gutter)] select-none">2</span>
          <span className="text-[var(--dc-type)]">int</span> <span className="text-[var(--dc-fn)]">main</span>() {'{\n'}
          <span className="mr-2.5 text-[var(--dc-gutter)] select-none">3</span>
          {'    '}<span className="text-[var(--dc-type)]">queue</span>&lt;<span className="text-[var(--dc-type)]">int</span>&gt; q;{'\n'}
          <span className="mr-2.5 text-[var(--dc-gutter)] select-none">4</span>
          {'    '}q.<span className="text-[var(--dc-fn)]">push</span>(<span className="text-[var(--dc-num)]">1</span>);{'\n'}
          <span className="mr-2.5 text-[var(--dc-gutter)] select-none">5</span>
          {'    '}<span className="text-[var(--dc-kw)]">return</span> <span className="text-[var(--dc-num)]">0</span>;{'\n'}
          <span className="mr-2.5 text-[var(--dc-gutter)] select-none">6</span>
          {'}'}
        </code>
      </pre>
    </div>

    <div className="flex flex-col justify-between overflow-hidden rounded-md border border-[var(--chrome-border)] bg-[var(--surface-card)] p-2.5 shadow-sm">
      <div className="text-[10.5px] text-[var(--text-secondary)]">Đồ thị có hướng · w</div>
      <svg viewBox="0 0 160 120" className="w-full">
        <defs>
          <marker id="ntb-demo-arrow" markerWidth="7" markerHeight="7" refX="6" refY="3.5" orient="auto">
            <polygon points="0 0, 7 3.5, 0 7" fill="var(--accent)" />
          </marker>
        </defs>
        <line x1="36" y1="60" x2="108" y2="28" stroke="var(--accent)" strokeWidth="1.8" markerEnd="url(#ntb-demo-arrow)" className="ntb-anim-edge" />
        <line x1="36" y1="60" x2="108" y2="92" stroke="var(--text-secondary)" strokeWidth="1.4" opacity="0.65" />
        <line x1="122" y1="36" x2="122" y2="82" stroke="var(--accent)" strokeWidth="1.8" markerEnd="url(#ntb-demo-arrow)" className="ntb-anim-edge" />
        <text x="66" y="36" fontSize="10" fill="var(--accent)" fontWeight="600">5</text>
        <text x="66" y="88" fontSize="10" fill="var(--text-secondary)">3</text>
        <text x="130" y="62" fontSize="10" fill="var(--accent)" fontWeight="600">2</text>

        <g className="ntb-anim-node">
          <circle cx="28" cy="60" r="14" fill="#1e3a5f" />
          <text x="28" y="64" textAnchor="middle" fontSize="12" fill="#fff" fontWeight="600">1</text>
        </g>
        <g>
          <circle cx="122" cy="24" r="14" fill="#0f766e" />
          <text x="122" y="28" textAnchor="middle" fontSize="12" fill="#fff" fontWeight="600">2</text>
        </g>
        <g>
          <circle cx="122" cy="96" r="14" fill="#d97706" />
          <text x="122" y="100" textAnchor="middle" fontSize="12" fill="#fff" fontWeight="600">3</text>
        </g>
      </svg>
    </div>
  </div>
);

interface FeatureBlockProps {
  index: string;
  subject: string;
  title: string;
  description: string;
  shortcuts: Array<{keys: string; label: string}>;
  reverse?: boolean;
  renderDemo: (active: boolean) => React.ReactNode;
}

const FeatureBlock: React.FC<FeatureBlockProps> = ({
  index,
  subject,
  title,
  description,
  shortcuts,
  reverse = false,
  renderDemo,
}) => {
  const {ref, active} = useDemoInView();

  return (
    <div
      ref={ref}
      className="grid items-center gap-8 border-t border-[var(--chrome-border)] py-12 lg:grid-cols-2 lg:gap-14 lg:py-16"
    >
      <div className={reverse ? 'lg:order-2' : ''}>
        <div className="flex items-center gap-2 text-xs font-medium text-[var(--text-secondary)]">
          <span className="tabular-nums">{index}</span>
          <span aria-hidden="true">·</span>
          <span>{subject}</span>
        </div>
        <h3
          className="mt-2 text-2xl font-semibold tracking-tight text-[var(--text-primary)] sm:text-[28px]"
          style={{textWrap: 'balance'}}
        >
          {title}
        </h3>
        <p className="mt-3 max-w-lg text-[15px] leading-relaxed text-[var(--text-secondary)]">
          {description}
        </p>
        <ShortcutRow items={shortcuts} />
      </div>

      <div className={reverse ? 'lg:order-1' : ''}>{renderDemo(active)}</div>
    </div>
  );
};

export const FeatureShowcaseSection: React.FC = () => {
  return (
    <section id="tinh-nang" className="mt-16 pt-4">
      <div className="mb-4 flex flex-col gap-2">
        <h2
          className="text-2xl font-semibold tracking-tight text-[var(--text-primary)] sm:text-3xl"
          style={{textWrap: 'balance'}}
        >
          Gọn nhẹ như giấy kẻ ngang, đủ đồ cho từng môn học
        </h2>
        <p className="max-w-2xl text-sm leading-relaxed text-[var(--text-secondary)]">
          Mọi công cụ đều chạy sẵn trên máy bạn, không cần mạng và không gửi bài viết ra ngoài.
        </p>
      </div>

      <div>
        <FeatureBlock
          index="01"
          subject="Ngữ văn"
          title="Viết như vở thật, lật trang êm mắt"
          description="Chọn nhiều phông chữ viết tay tiếng Việt, đánh dấu ý chính bằng bút dạ quang, in đậm, nghiêng, gạch chân và lật từng trang A5 hoặc mở đôi hai trang."
          shortcuts={[
            {keys: 'Ctrl+B', label: 'Đậm'},
            {keys: 'Ctrl+I', label: 'Nghiêng'},
            {keys: 'Ctrl+Shift+H', label: 'Dạ quang'},
            {keys: 'PageUp / PageDown', label: 'Lật trang'},
          ]}
          renderDemo={(active) => <NotebookWritingDemo active={active} />}
        />

        <FeatureBlock
          index="02"
          subject="Lịch sử"
          title="Băng che đáp án để tự ôn bài"
          description="Bôi đen năm, công thức hay từ khóa rồi phủ băng che. Khi ôn lại, bấm từng băng để tự kiểm tra trí nhớ; bản xuất mục lục vẫn tự giấu phần đang che."
          shortcuts={[{keys: 'Alt+C', label: 'Che / bỏ che đoạn đang chọn'}]}
          reverse
          renderDemo={(active) => <RedactionDemo active={active} />}
        />

        <FeatureBlock
          index="03"
          subject="Sinh học"
          title="Ảnh và bảng kéo thả đúng chỗ"
          description="Chèn hoặc dán trực tiếp ảnh JPG, PNG, WebP rồi kéo thả đặt dưới hoặc trên dòng chữ. Tạo bảng so sánh tự chỉnh độ rộng cột, hoàn tác dễ dàng khi lỡ tay."
          shortcuts={[
            {keys: 'Ctrl+V', label: 'Dán ảnh từ clipboard'},
            {keys: 'Ctrl+Z', label: 'Hoàn tác'},
          ]}
          renderDemo={(active) => <ImageAndTableDemo active={active} />}
        />

        <FeatureBlock
          index="04"
          subject="Toán & Vật lý"
          title="Công thức rõ nét và đồ thị hàm số"
          description="Soạn phân số, căn bậc n, tích phân ngay trong dòng hoặc dạng khối, căn đúng dòng kẻ. Chèn thêm đồ thị hàm số y = f(x) có sẵn lưới tọa độ ngay trên trang vở."
          shortcuts={[{keys: 'Alt+=', label: 'Chèn công thức toán'}]}
          reverse
          renderDemo={(active) => <MathAndPlotDemo active={active} />}
        />

        <FeatureBlock
          index="05"
          subject="Tin học"
          title="Khối code tô màu và đồ thị đỉnh - cạnh"
          description="Hỗ trợ tô màu cú pháp C++, C, Python, Java, Pascal, JavaScript… đổi theo chế độ sáng/tối, thụt lề 2/4/Tab. Vẽ đồ thị đỉnh–cạnh đánh số từ 0 hoặc 1, nhiều trọng số và đa cạnh."
          shortcuts={[
            {keys: 'Ctrl+/', label: 'Chú thích'},
            {keys: 'Alt+↑/↓', label: 'Chuyển dòng'},
            {keys: 'Ctrl+D', label: 'Chọn từ trùng'},
            {keys: 'Tab', label: 'Thụt lề'},
          ]}
          renderDemo={(active) => <CodeAndGraphDemo active={active} />}
        />
      </div>
    </section>
  );
};
