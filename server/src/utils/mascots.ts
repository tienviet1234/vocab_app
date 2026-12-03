/**
 * The collectible mascots — original characters drawn as SVG from these
 * parameters (src/features/boxes/MascotArt.tsx). Shared by server (which picks
 * them) and client (which draws them). Never rename or reuse an id: opened boxes
 * store it.
 */

export const RARITIES = ['common', 'rare', 'epic', 'legendary'] as const
export type Rarity = (typeof RARITIES)[number]

export const RARITY_INFO: Record<Rarity, { label: string; stars: number }> = {
  common: { label: 'Thường', stars: 1 },
  rare: { label: 'Hiếm', stars: 2 },
  epic: { label: 'Siêu hiếm', stars: 3 },
  legendary: { label: 'Huyền thoại', stars: 4 },
}

export type Accessory =
  | 'sprout' | 'mushroom' | 'catEars' | 'bunnyEars' | 'glasses' | 'bow' | 'antenna'
  | 'book' | 'horns' | 'pencil' | 'star' | 'flower' | 'headphones' | 'crown' | 'unicornHorn' | 'partyHat'

export interface Mascot {
  id: string
  name: string
  rarity: Rarity
  /** Body colour and a lighter belly colour (hex). */
  body: string
  belly: string
  accessories: Accessory[]
  /** One line shown in the collection. */
  blurb: string
}

export const MASCOTS: Mascot[] = [
  { id: 'mam-xanh', name: 'Mầm Xanh', rarity: 'common', body: '#5CC46B', belly: '#C9F2C4', accessories: ['sprout'], blurb: 'Mỗi từ mới là một giọt nước tưới mầm.' },
  { id: 'be-nam', name: 'Bé Nấm', rarity: 'common', body: '#F2E3C9', belly: '#FFF7EA', accessories: ['mushroom'], blurb: 'Lớn nhanh sau mỗi buổi học.' },
  { id: 'meo-muop', name: 'Mèo Mướp', rarity: 'common', body: '#F3A045', belly: '#FFE1BA', accessories: ['catEars'], blurb: 'Tò mò mọi chữ cái.' },
  { id: 'tho-bong', name: 'Thỏ Bông', rarity: 'common', body: '#F7B6CF', belly: '#FFE6F0', accessories: ['bunnyEars'], blurb: 'Nghe giỏi nhất lớp.' },
  { id: 'coc-com', name: 'Cóc Cốm', rarity: 'common', body: '#A6D84A', belly: '#E8F7C7', accessories: ['glasses'], blurb: 'Đeo kính để đọc chữ nhỏ.' },
  { id: 'banh-bao', name: 'Bánh Bao', rarity: 'common', body: '#FFF1DC', belly: '#FFFFFF', accessories: ['bow'], blurb: 'Mềm mềm, ấm áp.' },
  { id: 'may-bong', name: 'Mây Bông', rarity: 'common', body: '#9BD3F7', belly: '#E3F4FF', accessories: ['antenna'], blurb: 'Bay qua từng trang sách.' },
  { id: 'cu-chu', name: 'Cú Chữ', rarity: 'rare', body: '#A9805B', belly: '#EBD6BE', accessories: ['glasses', 'book'], blurb: 'Thức khuya đọc từ điển.' },
  { id: 'rong-con', name: 'Rồng Con', rarity: 'rare', body: '#3FB59A', belly: '#BDEBDD', accessories: ['horns'], blurb: 'Phun ra… chữ cái!' },
  { id: 'but-chi-chip', name: 'Bút Chì Chíp', rarity: 'rare', body: '#FFD23F', belly: '#FFF2B8', accessories: ['pencil'], blurb: 'Viết đúng chính tả từng chữ.' },
  { id: 'sao-bang', name: 'Sao Băng', rarity: 'rare', body: '#8E7CF0', belly: '#DCD5FF', accessories: ['star'], blurb: 'Ước gì nhớ hết từ mới.' },
  { id: 'keo-bong', name: 'Kẹo Bông', rarity: 'rare', body: '#FF9EC4', belly: '#FFDDEB', accessories: ['flower'], blurb: 'Ngọt như một câu đúng.' },
  { id: 'dj-am-thanh', name: 'DJ Âm Thanh', rarity: 'rare', body: '#5B7BE8', belly: '#CBD6FF', accessories: ['headphones'], blurb: 'Nghe là nhớ.' },
  { id: 'vua-tu-vung', name: 'Vua Từ Vựng', rarity: 'epic', body: '#4C6FD8', belly: '#C8D5FF', accessories: ['crown', 'book'], blurb: 'Cai quản cả cuốn từ điển.' },
  { id: 'ky-lan-sac-mau', name: 'Kỳ Lân Sắc Màu', rarity: 'epic', body: '#F4F0FF', belly: '#FFFFFF', accessories: ['unicornHorn', 'star'], blurb: 'Chỉ xuất hiện với người chăm chỉ.' },
  { id: 'nhi-tiec-tung', name: 'Nhí Tiệc Tùng', rarity: 'epic', body: '#FF7A59', belly: '#FFD7CB', accessories: ['partyHat'], blurb: 'Ăn mừng mỗi chuỗi ngày học.' },
  { id: 'rong-vang-tri-thuc', name: 'Rồng Vàng Tri Thức', rarity: 'legendary', body: '#F4B400', belly: '#FFE79A', accessories: ['crown', 'horns'], blurb: 'Huyền thoại của những người không bỏ cuộc.' },
]

export const MASCOT_BY_ID = new Map(MASCOTS.map((m) => [m.id, m]))
