export interface CoverColorOption {
  id: string;
  label: string;
  cover: string;
  spine: string;
  accent: string;
  ribbon: string;
}

export const COVER_COLORS: CoverColorOption[] = [
  {
    id: 'ink-blue',
    label: 'Xanh mực',
    cover: '#2A5182',
    spine: '#193352',
    accent: '#12243B',
    ribbon: '#D9534F',
  },
  {
    id: 'burgundy',
    label: 'Đỏ đô',
    cover: '#7D2E3B',
    spine: '#551D26',
    accent: '#3C131A',
    ribbon: '#D4A359',
  },
  {
    id: 'moss-green',
    label: 'Xanh rêu',
    cover: '#2F5D4A',
    spine: '#1E3E31',
    accent: '#142B22',
    ribbon: '#C96F53',
  },
  {
    id: 'ochre',
    label: 'Vàng đất',
    cover: '#A67A2E',
    spine: '#75531B',
    accent: '#523910',
    ribbon: '#8F312E',
  },
  {
    id: 'leather-brown',
    label: 'Nâu da',
    cover: '#6B4A35',
    spine: '#4A3122',
    accent: '#322015',
    ribbon: '#C95A49',
  },
  {
    id: 'plum',
    label: 'Tím than',
    cover: '#4E3A63',
    spine: '#352645',
    accent: '#23192F',
    ribbon: '#D6A154',
  },
  {
    id: 'slate',
    label: 'Xám khói',
    cover: '#47525E',
    spine: '#2F3740',
    accent: '#1E242B',
    ribbon: '#B84A4A',
  },
  {
    id: 'sea-blue',
    label: 'Xanh biển',
    cover: '#2B6E7A',
    spine: '#1B4B54',
    accent: '#11333A',
    ribbon: '#D8824B',
  },
];

export const DEFAULT_COVER_COLOR = COVER_COLORS[0].cover;

export function getCoverOption(coverHex: string): CoverColorOption {
  const normalized = coverHex.trim().toLowerCase();
  return (
    COVER_COLORS.find((opt) => opt.cover.toLowerCase() === normalized) ?? COVER_COLORS[0]
  );
}
