export type CategoryId = 'shells' | 'insulation' | 'layers' | 'knitwear' | 'trail' | 'boots' | 'tees' | 'shorts';

export interface Brand {
  code: string;
  name: string;
  maker: string;
  /** Days from placing an order to stock on the shelf. */
  leadDays: number;
  /** Units per supplier carton; orders round up to this. */
  pack: number;
}

export interface Style {
  code: string;
  brand: string;
  name: string;
  category: CategoryId;
  price: number;
  cost: number;
  colours: string[];
  sizes: string[];
}

export interface Colour {
  code: string;
  name: string;
  hex: string;
}

export interface Sku {
  /** e.g. KES-RDG-MOS-42 */
  code: string;
  brand: string;
  style: string;
  colour: string;
  size: string;
  price: number;
  cost: number;
}

export interface SkuRecord extends Sku {
  /** Units sold per week, oldest first. */
  history: number[];
  onHand: number;
  incoming: { qty: number; days: number } | null;
  isNew?: boolean;
}

export type StockState = 'short' | 'ok' | 'heavy';

export interface Recommendation {
  qty: number;
  cost: number;
  /** Units that would otherwise be lost before the next order cycle. */
  protectedUnits: number;
  protectedValue: number;
  /** True when stock runs out before an order placed today can arrive. */
  late: boolean;
  score: number;
}

export interface SkuModel extends SkuRecord {
  forecast: number[];
  sigma: number;
  /** Year-on-year demand change for this style and colour, e.g. 0.2 = +20%. */
  growth: number;
  leadDays: number;
  weekly: number;
  runoutDays: number;
  state: StockState;
  rec: Recommendation | null;
}

export interface Lens {
  brand?: string;
  style?: string;
  colour?: string;
  size?: string;
}
