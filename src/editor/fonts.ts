export interface NotebookFontOption {
  id: string;
  label: string;
  cssFamily: string;
  previewText: string;
  /**
   * Fine-tuned visual offset (em ratio) if needed so handwriting rests flush
   * with the horizontal ruled line across all bundled Vietnamese fonts.
   */
  baselineShiftPx?: number;
}

export const NOTEBOOK_FONTS: NotebookFontOption[] = [
  {
    id: 'patrick-hand',
    label: 'Patrick Hand',
    cssFamily: '"Patrick Hand", "Be Vietnam Pro", sans-serif',
    previewText: 'Nét chữ gọn gàng',
    baselineShiftPx: 0,
  },
  {
    id: 'pangolin',
    label: 'Pangolin',
    cssFamily: '"Pangolin", "Be Vietnam Pro", sans-serif',
    previewText: 'Chữ viết tự nhiên',
    baselineShiftPx: 0,
  },
  {
    id: 'mali',
    label: 'Mali',
    cssFamily: '"Mali", "Be Vietnam Pro", sans-serif',
    previewText: 'Tròn trịa dễ đọc',
    baselineShiftPx: 0,
  },
  {
    id: 'dancing-script',
    label: 'Dancing Script',
    cssFamily: '"Dancing Script", "Patrick Hand", cursive',
    previewText: 'Nét mềm bay bổng',
    baselineShiftPx: 0,
  },
  {
    id: 'be-vietnam-pro',
    label: 'Chữ thường (Be Vietnam)',
    cssFamily: '"Be Vietnam Pro", system-ui, sans-serif',
    previewText: 'Văn bản rõ ràng',
    baselineShiftPx: 0,
  },
];

export const DEFAULT_FONT_FAMILY = NOTEBOOK_FONTS[0].label;

export const FONT_SIZES: number[] = [14, 16, 18, 20, 22, 24, 28, 32, 36, 40];
export const DEFAULT_FONT_SIZE = 20;

/**
 * Threshold above which a line expands to 2 ruled-line heights (2 × 27px = 54px)
 * so Vietnamese stacked diacritics (Ở, Ễ, ỵ) never clip or collide while keeping
 * every subsequent line locked to the exact ruled grid.
 */
export const LARGE_FONT_SIZE_THRESHOLD = 28;

export interface ColorSwatch {
  label: string;
  value: string;
}

export const INK_COLORS: ColorSwatch[] = [
  {label: 'Đen mực', value: '#1F242B'},
  {label: 'Xanh mực', value: '#1D4ED8'},
  {label: 'Xanh đậm', value: '#1E3A5F'},
  {label: 'Đỏ chấm bài', value: '#B91C1C'},
  {label: 'Xanh lá', value: '#15803D'},
  {label: 'Tím than', value: '#6D28D9'},
  {label: 'Nâu mực', value: '#78350F'},
  {label: 'Xám ghi', value: '#52525B'},
];

export const HIGHLIGHT_COLORS: ColorSwatch[] = [
  {label: 'Vàng bút dạ', value: '#FDE68A'},
  {label: 'Xanh lá nhạt', value: '#BBF7D0'},
  {label: 'Hồng phấn', value: '#FBCFE8'},
  {label: 'Xanh trời', value: '#BAE6FD'},
  {label: 'Cam nhạt', value: '#FED7AA'},
  {label: 'Tím nhạt', value: '#E9D5FF'},
];

export function resolveFontCssFamily(value?: string | null): string {
  if (!value) return NOTEBOOK_FONTS[0].cssFamily;
  const cleaned = value.trim().replace(/^["']|["']$/g, '').toLowerCase();
  const match = NOTEBOOK_FONTS.find(
    (f) =>
      f.label.toLowerCase() === cleaned ||
      f.id.toLowerCase() === cleaned ||
      f.cssFamily.toLowerCase().startsWith(`"${cleaned}"`) ||
      cleaned.includes(f.id.replace(/-/g, ' ')),
  );
  return match ? match.cssFamily : value;
}

export function getShortFontLabel(value?: string | null): string {
  if (!value) return NOTEBOOK_FONTS[0].label;
  const cleaned = value.trim().replace(/^["']|["']$/g, '').toLowerCase();
  const match = NOTEBOOK_FONTS.find(
    (f) =>
      f.label.toLowerCase() === cleaned ||
      f.id.toLowerCase() === cleaned ||
      f.cssFamily.toLowerCase().includes(f.label.split(' (')[0].toLowerCase()) &&
        cleaned.includes(f.label.split(' (')[0].toLowerCase()),
  );
  if (match) {
    return match.id === 'be-vietnam-pro' ? 'Chữ thường' : match.label;
  }
  return NOTEBOOK_FONTS[0].label;
}
