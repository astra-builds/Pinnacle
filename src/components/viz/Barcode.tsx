import { code39Bars } from '../../domain/barcode.ts';

export function Barcode({ value, height = 46 }: { value: string; height?: number }) {
  const { bars, width } = code39Bars(value);
  return (
    <svg
      className="barcode"
      viewBox={`-10 0 ${width + 20} ${height}`}
      preserveAspectRatio="none"
      height={height}
      role="img"
      aria-label={`Barcode for ${value}`}
    >
      <rect x="-10" width={width + 20} height={height} fill="#fff" />
      {bars.map((b) => (
        <rect key={b.x} x={b.x} width={b.w} height={height} fill="#000" />
      ))}
    </svg>
  );
}
