import React, {Suspense, useEffect, useRef, useState} from 'react';

const LazyWritingDemo = React.lazy(() =>
  import('./demos/WritingDemo').then((m) => ({default: m.WritingDemo})),
);
const LazyRedactionDemo = React.lazy(() =>
  import('./demos/RedactionDemo').then((m) => ({default: m.RedactionDemo})),
);
const LazyImageAndTableDemo = React.lazy(() =>
  import('./demos/ImageAndTableDemo').then((m) => ({default: m.ImageAndTableDemo})),
);
const LazyMathAndPlotDemo = React.lazy(() =>
  import('./demos/MathAndPlotDemo').then((m) => ({default: m.MathAndPlotDemo})),
);
const LazyCodeAndGraphDemo = React.lazy(() =>
  import('./demos/CodeAndGraphDemo').then((m) => ({default: m.CodeAndGraphDemo})),
);

function useReducedMotion(): boolean {
  const [reduced, setReduced] = useState(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
      return false;
    }
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  });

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

/**
 * Tracks both lazy-mount visibility (`hasEntered`) and live viewport visibility (`inView`)
 * so real TipTap/CodeMirror/KaTeX/GraphSvg demos only load when scrolled near, run while
 * visible, and pause immediately when scrolled offscreen.
 */
function useDemoLifecycle(): {
  ref: React.RefObject<HTMLDivElement | null>;
  hasEntered: boolean;
  running: boolean;
  reducedMotion: boolean;
} {
  const ref = useRef<HTMLDivElement>(null);
  const [hasEntered, setHasEntered] = useState(false);
  const [inView, setInView] = useState(false);
  const reducedMotion = useReducedMotion();

  useEffect(() => {
    const el = ref.current;
    if (!el || typeof IntersectionObserver === 'undefined') {
      setHasEntered(true);
      setInView(true);
      return;
    }

    const mountObserver = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) {
            setHasEntered(true);
            mountObserver.disconnect();
          }
        }
      },
      {rootMargin: '140px 0px', threshold: 0.01},
    );

    const activeObserver = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          setInView(entry.isIntersecting);
        }
      },
      {threshold: 0.12},
    );

    mountObserver.observe(el);
    activeObserver.observe(el);

    return () => {
      mountObserver.disconnect();
      activeObserver.disconnect();
    };
  }, []);

  return {
    ref,
    hasEntered,
    running: inView && !reducedMotion,
    reducedMotion,
  };
}

const DemoPlaceholder: React.FC<{heightClass?: string}> = ({heightClass = 'h-[240px]'}) => (
  <div
    className={`mx-auto w-full max-w-[490px] rounded-[4px] border border-[var(--chrome-border)] bg-[var(--surface-card)]/60 ${heightClass}`}
    aria-hidden="true"
  />
);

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

interface FeatureBlockProps {
  index: string;
  subject: string;
  title: string;
  description: string;
  shortcuts: Array<{keys: string; label: string}>;
  reverse?: boolean;
  placeholderHeight?: string;
  renderDemo: (running: boolean, reducedMotion: boolean) => React.ReactNode;
}

const FeatureBlock: React.FC<FeatureBlockProps> = ({
  index,
  subject,
  title,
  description,
  shortcuts,
  reverse = false,
  placeholderHeight = 'h-[240px]',
  renderDemo,
}) => {
  const {ref, hasEntered, running, reducedMotion} = useDemoLifecycle();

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

      <div className={`min-w-0 ${reverse ? 'lg:order-1' : ''}`}>
        {hasEntered ? (
          <Suspense fallback={<DemoPlaceholder heightClass={placeholderHeight} />}>
            {renderDemo(running, reducedMotion)}
          </Suspense>
        ) : (
          <DemoPlaceholder heightClass={placeholderHeight} />
        )}
      </div>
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
          placeholderHeight="h-[220px]"
          renderDemo={(running, reducedMotion) => (
            <LazyWritingDemo running={running} reducedMotion={reducedMotion} />
          )}
        />

        <FeatureBlock
          index="02"
          subject="Lịch sử"
          title="Băng che đáp án để tự ôn bài"
          description="Bôi đen năm, công thức hay từ khóa rồi phủ băng che. Khi ôn lại, bấm từng băng để tự kiểm tra trí nhớ; bản xuất mục lục vẫn tự giấu phần đang che."
          shortcuts={[{keys: 'Alt+C', label: 'Che / bỏ che đoạn đang chọn'}]}
          reverse
          placeholderHeight="h-[210px]"
          renderDemo={(running, reducedMotion) => (
            <LazyRedactionDemo running={running} reducedMotion={reducedMotion} />
          )}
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
          placeholderHeight="h-[280px]"
          renderDemo={(running, reducedMotion) => (
            <LazyImageAndTableDemo running={running} reducedMotion={reducedMotion} />
          )}
        />

        <FeatureBlock
          index="04"
          subject="Toán & Vật lý"
          title="Công thức rõ nét và đồ thị hàm số"
          description="Soạn phân số, căn bậc n, tích phân ngay trong dòng hoặc dạng khối, căn đúng dòng kẻ. Chèn thêm đồ thị hàm số y = f(x) có sẵn lưới tọa độ ngay trên trang vở."
          shortcuts={[{keys: 'Alt+=', label: 'Chèn công thức toán'}]}
          reverse
          placeholderHeight="h-[340px]"
          renderDemo={(running, reducedMotion) => (
            <LazyMathAndPlotDemo running={running} reducedMotion={reducedMotion} />
          )}
        />

        <FeatureBlock
          index="05"
          subject="Tin học"
          title="Khối code tô màu và đồ thị đỉnh - cạnh"
          description="Hỗ trợ tô màu cú pháp C++, C, Python, Java, Pascal, JavaScript… đổi theo chế độ sáng/tối, thụt lề 4 dấu cách. Vẽ đồ thị đỉnh–cạnh đánh số từ 0 hoặc 1, nhiều trọng số và đa cạnh."
          shortcuts={[
            {keys: 'Ctrl+/', label: 'Chú thích'},
            {keys: 'Alt+↑/↓', label: 'Chuyển dòng'},
            {keys: 'Ctrl+D', label: 'Chọn từ trùng'},
            {keys: 'Tab', label: 'Thụt lề'},
          ]}
          placeholderHeight="h-[390px]"
          renderDemo={(running, reducedMotion) => (
            <LazyCodeAndGraphDemo running={running} reducedMotion={reducedMotion} />
          )}
        />
      </div>
    </section>
  );
};
