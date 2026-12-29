import {
  APPAREL_SIZES,
  brandBy,
  BRANDS,
  CATEGORIES,
  categoryName,
  colourBy,
  COLOURS,
  FOOTWEAR_SIZES,
  styleBy,
  STYLES,
} from './catalogue.ts';
import type { Lens, Sku } from './types.ts';

export type DimensionId = 'brand' | 'style' | 'category' | 'colour' | 'size';

export interface Dimension {
  id: DimensionId;
  label: string;
  of: (s: Sku) => string;
  name: (code: string) => string;
  order: string[];
  /** How to narrow the app to one value, when the SKU code has a slot for it. */
  lens?: (code: string) => Lens;
}

export const DIMENSIONS: Record<DimensionId, Dimension> = {
  brand: {
    id: 'brand',
    label: 'Brand',
    of: (s) => s.brand,
    name: (c) => brandBy.get(c)!.name,
    order: BRANDS.map((b) => b.code),
    lens: (brand) => ({ brand }),
  },
  style: {
    id: 'style',
    label: 'Style',
    of: (s) => s.style,
    name: (c) => styleBy.get(c)!.name,
    order: STYLES.map((s) => s.code),
    lens: (style) => ({ style }),
  },
  category: {
    id: 'category',
    label: 'Category',
    of: (s) => styleBy.get(s.style)!.category,
    name: (c) => categoryName.get(c as never)!,
    order: CATEGORIES.map((c) => c.id),
  },
  colour: {
    id: 'colour',
    label: 'Colour',
    of: (s) => s.colour,
    name: (c) => colourBy.get(c)!.name,
    order: COLOURS.map((c) => c.code),
    lens: (colour) => ({ colour }),
  },
  size: {
    id: 'size',
    label: 'Size',
    of: (s) => s.size,
    name: (c) => c,
    order: [...APPAREL_SIZES, ...FOOTWEAR_SIZES],
    lens: (size) => ({ size }),
  },
};
