import type { Brand, CategoryId, Colour, Style } from './types.ts';

export const BUSINESS = { name: 'Alder Road Supply', asOf: Date.UTC(2026, 11, 28) };

export const BRANDS: Brand[] = [
  { code: 'KES', name: 'Kestrel', maker: 'Kestrel Footwear', leadDays: 38, pack: 4 },
  { code: 'ODD', name: 'Oddå', maker: 'Oddå Outerwear', leadDays: 45, pack: 5 },
  { code: 'VRD', name: 'Varden', maker: 'Varden Knit Co.', leadDays: 24, pack: 6 },
  { code: 'LOM', name: 'Loam', maker: 'Loam Goods', leadDays: 14, pack: 6 },
];

export const COLOURS: Colour[] = [
  { code: 'INK', name: 'Ink', hex: '#27344B' },
  { code: 'MOS', name: 'Moss', hex: '#5E7A4C' },
  { code: 'GLC', name: 'Glacier', hex: '#86B6C6' },
  { code: 'SLT', name: 'Slate', hex: '#798693' },
  { code: 'CHK', name: 'Chalk', hex: '#D8D3C6' },
  { code: 'SND', name: 'Sand', hex: '#C2A273' },
  { code: 'EMB', name: 'Ember', hex: '#A8412F' },
  { code: 'PLM', name: 'Plum', hex: '#6F4566' },
];

export const CATEGORIES: { id: CategoryId; name: string }[] = [
  { id: 'trail', name: 'Trail shoes' },
  { id: 'boots', name: 'Boots' },
  { id: 'shells', name: 'Shell jackets' },
  { id: 'insulation', name: 'Insulation' },
  { id: 'layers', name: 'Base layers' },
  { id: 'knitwear', name: 'Knitwear' },
  { id: 'tees', name: 'Tees and shirts' },
  { id: 'shorts', name: 'Shorts' },
];

export const APPAREL_SIZES = ['XS', 'S', 'M', 'L', 'XL', 'XXL'];
export const FOOTWEAR_SIZES = ['39', '40', '41', '42', '43', '44', '45', '46'];

const style = (
  brand: string,
  code: string,
  name: string,
  category: CategoryId,
  price: number,
  colours: string[],
): Style => ({
  brand,
  code,
  name,
  category,
  price,
  cost: Math.round(price * 0.44),
  colours,
  sizes: category === 'trail' || category === 'boots' ? FOOTWEAR_SIZES : APPAREL_SIZES,
});

export const STYLES: Style[] = [
  style('KES', 'RDG', 'Ridgeline Runner', 'trail', 139, ['INK', 'MOS', 'SND', 'EMB']),
  style('KES', 'TRN', 'Tarn Approach', 'trail', 124, ['SLT', 'SND', 'MOS', 'EMB']),
  style('KES', 'SCR', 'Scree Boot', 'boots', 189, ['INK', 'SND', 'MOS', 'PLM']),
  style('ODD', 'STW', 'Stormwall Shell', 'shells', 229, ['INK', 'MOS', 'GLC', 'EMB']),
  style('ODD', 'HLF', 'Halflight Down', 'insulation', 249, ['INK', 'SLT', 'PLM', 'CHK']),
  style('ODD', 'SKY', 'Skerry Vest', 'insulation', 149, ['INK', 'MOS', 'SND', 'EMB']),
  style('VRD', 'MRC', 'Merino Crew', 'layers', 79, ['INK', 'SLT', 'MOS', 'CHK']),
  style('VRD', 'FEL', 'Fell Knit', 'knitwear', 119, ['CHK', 'MOS', 'PLM', 'SLT']),
  style('VRD', 'DRF', 'Drift Fleece', 'knitwear', 109, ['GLC', 'SND', 'INK', 'EMB']),
  style('LOM', 'FTE', 'Field Tee', 'tees', 34, ['CHK', 'INK', 'MOS', 'GLC']),
  style('LOM', 'CMP', 'Camp Shirt', 'tees', 72, ['SND', 'GLC', 'SLT', 'EMB']),
  style('LOM', 'TSH', 'Ridge Short', 'shorts', 64, ['SLT', 'SND', 'MOS', 'INK']),
];

const index = <T extends { code: string }>(list: T[]) => new Map(list.map((x) => [x.code, x]));
export const brandBy = index(BRANDS);
export const styleBy = index(STYLES);
export const colourBy = index(COLOURS);
export const categoryName = new Map(CATEGORIES.map((c) => [c.id, c.name]));
