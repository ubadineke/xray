import { useState } from "react";
import Decimal from "decimal.js";
import type { PoolState, PoolApiMeta } from "../../lib/raydium";

interface Props {
  pool: PoolState;
  currentPrice: Decimal;
  apiMeta: PoolApiMeta | null;
}

function StatCard({ label, value, sub }: { label: string; value: string; sub?: string }) {
  return (
    <div className="stat-card">
      <div className="stat-label">{label}</div>
      <div className="stat-value">{value}</div>
      {sub && <div className="stat-sub">{sub}</div>}
    </div>
  );
}

export function StatCards({ pool, currentPrice, apiMeta }: Props) {
  const [copied, setCopied] = useState(false);

  const copyAddress = async () => {
    await navigator.clipboard.writeText(pool.address);
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  };

  const symbolA = apiMeta?.symbolA ?? pool.mintA.slice(0, 4);
  const symbolB = apiMeta?.symbolB ?? pool.mintB.slice(0, 4);

  return (
    <div className="stat-cards">
      <StatCard label="Current price" value={currentPrice.toSignificantDigits(8).toString()} sub={`${symbolB} per ${symbolA}`} />
      <StatCard label="Active liquidity (L)" value={pool.liquidity.toString()} sub="raw CLMM liquidity units" />
      {apiMeta && <StatCard label="Pool TVL" value={`$${apiMeta.tvlUsd.toLocaleString(undefined, { maximumFractionDigits: 0 })}`} sub="via Raydium API" />}
      <StatCard label="Tick spacing" value={pool.tickSpacing.toString()} sub={`current tick ${pool.tickCurrent}`} />
      {apiMeta && <StatCard label="Fee tier" value={`${apiMeta.feeRatePct.toFixed(3)}%`} />}
      <div className="stat-card">
        <div className="stat-label">Pool address</div>
        <div className="stat-value stat-address" title={pool.address}>
          {pool.address.slice(0, 6)}...{pool.address.slice(-6)}
          <button type="button" className="copy-btn" onClick={copyAddress}>
            {copied ? "copied" : "copy"}
          </button>
        </div>
      </div>
    </div>
  );
}
