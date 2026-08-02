import Decimal from "decimal.js";
import type { LiquidityPoint } from "../../lib/tickMath";

interface Props {
  points: LiquidityPoint[];
  currentPrice: Decimal;
}

const WIDTH = 960;
const HEIGHT = 280;
const PADDING = 32;
const MAX_STAGGER_MS = 240;

export function LiquidityChart({ points, currentPrice }: Props) {
  if (points.length === 0) {
    return (
      <div className="chart-wrap">
        <p className="chart-empty">
          No initialized ticks found in the fetched price range around the current price.
        </p>
      </div>
    );
  }

  const prices = points.map((p) => p.price.toNumber());
  const minPrice = Math.min(...prices, currentPrice.toNumber());
  const maxPrice = Math.max(...prices, currentPrice.toNumber());

  // Percentile-clamped linear depth, not a straight max-normalized scale.
  // A real tight-range USDC-USDT pool (BZtgQEyS6eXUXicYPHecYQ7PybqodXQMvkjUbP4R8mUU)
  // had one tick holding 9+ orders of magnitude more liquidity than the
  // rest — normalizing to that single max rounded every other bar to an
  // invisible sliver. A flat log scale fixed the invisibility but flattened
  // the normal case too (e.g. SOL-USDC's clear peak near price became a
  // near-uniform plateau). Normalizing to the 95th percentile instead keeps
  // ordinary pools' peaked shape intact and only clamps genuine outliers to
  // full height — the raw-tick-data toggle always has the literal values.
  const positiveLiquidity = points
    .map((p) => Number(p.liquidity))
    .filter((v) => v > 0)
    .sort((a, b) => a - b);
  const p95Index = Math.floor(0.95 * (positiveLiquidity.length - 1));
  const scaleCeiling = positiveLiquidity[p95Index] || positiveLiquidity[positiveLiquidity.length - 1] || 1;

  const xFor = (price: number) =>
    PADDING + ((price - minPrice) / (maxPrice - minPrice || 1)) * (WIDTH - PADDING * 2);
  const yFor = (liquidity: bigint) => {
    const ratio = Math.min(1, Number(liquidity) / scaleCeiling);
    return HEIGHT - PADDING - ratio * (HEIGHT - PADDING * 2);
  };

  const barWidth = Math.max(1, (WIDTH - PADDING * 2) / points.length - 1);
  const currentX = xFor(currentPrice.toNumber());

  return (
    <div className="chart-wrap">
      <p className="chart-scale-note">
        Liquidity depth vs. price (top 5% of outlier ticks clamped to full height — see raw tick data for exact values)
      </p>
      <svg width={WIDTH} height={HEIGHT} role="img" aria-label="Active liquidity depth versus price">
        {points.map((p, i) => (
          <rect
            key={p.tick}
            className="liquidity-bar"
            x={xFor(p.price.toNumber())}
            y={yFor(p.liquidity)}
            width={barWidth}
            // Number(bigint) loses precision for very large liquidity values,
            // which can make this a hair negative (e.g. -6.6e-6) when a bar
            // should be exactly full height — clamp to 0 (confirmed via a
            // real tight stablecoin pool where <rect> rejected the negative).
            height={Math.max(0, HEIGHT - PADDING - yFor(p.liquidity))}
            fill="var(--primary)"
            style={{ animationDelay: `${Math.min(i, MAX_STAGGER_MS)}ms` }}
          />
        ))}
        <line
          x1={currentX}
          x2={currentX}
          y1={PADDING}
          y2={HEIGHT - PADDING}
          stroke="var(--destructive)"
          strokeWidth={1.5}
        />
        <text
          x={currentX}
          y={PADDING - 10}
          fill="var(--destructive)"
          textAnchor="middle"
          fontSize={11}
          fontFamily="var(--font-mono)"
        >
          {currentPrice.toSignificantDigits(6).toString()}
        </text>
      </svg>
    </div>
  );
}
