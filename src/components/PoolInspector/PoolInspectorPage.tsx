import { useEffect, useState } from "react";
import {
  fetchPoolState,
  fetchNearbyTicks,
  fetchPoolApiMeta,
  resolvePoolByMintPair,
  HARDCODED_POOL,
  type PoolState,
  type PoolApiMeta,
} from "../../lib/raydium";
import { walkLiquidity, sqrtPriceX64ToPrice, type LiquidityPoint, type DecodedTick } from "../../lib/tickMath";
import { PoolSearchBar } from "./PoolSearchBar";
import { StatCards } from "./StatCards";
import { LiquidityChart } from "./LiquidityChart";
import { RawTickData } from "./RawTickData";

export function PoolInspectorPage() {
  const [poolAddress, setPoolAddress] = useState(HARDCODED_POOL);
  const [pool, setPool] = useState<PoolState | null>(null);
  const [ticks, setTicks] = useState<DecodedTick[]>([]);
  const [points, setPoints] = useState<LiquidityPoint[]>([]);
  const [apiMeta, setApiMeta] = useState<PoolApiMeta | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      setLoading(true);
      setError(null);
      try {
        const poolState = await fetchPoolState(poolAddress);
        const [nearbyTicks, meta] = await Promise.all([
          fetchNearbyTicks(poolAddress, poolState.tickCurrent, poolState.tickSpacing),
          fetchPoolApiMeta(poolAddress),
        ]);
        if (cancelled) return;
        setPool(poolState);
        setTicks(nearbyTicks);
        setPoints(
          walkLiquidity(
            nearbyTicks,
            poolState.tickCurrent,
            poolState.liquidity,
            poolState.decimalsA,
            poolState.decimalsB
          )
        );
        setApiMeta(meta);
      } catch (e) {
        if (!cancelled) setError(e instanceof Error ? e.message : String(e));
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [poolAddress]);

  const handleSearchAddress = (address: string) => setPoolAddress(address);

  const handleSearchPair = async (mint1: string, mint2: string) => {
    setLoading(true);
    setError(null);
    try {
      const resolved = await resolvePoolByMintPair(mint1, mint2);
      setPoolAddress(resolved);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      setLoading(false);
    }
  };

  return (
    <div>
      <PoolSearchBar onSearchAddress={handleSearchAddress} onSearchPair={handleSearchPair} loading={loading} />

      {loading && <p className="status-line">Loading pool state from mainnet-beta...</p>}
      {error && <p className="status-line error">Error: {error}</p>}

      {!loading && !error && pool && (
        <>
          <StatCards
            pool={pool}
            currentPrice={sqrtPriceX64ToPrice(pool.sqrtPriceX64, pool.decimalsA, pool.decimalsB)}
            apiMeta={apiMeta}
          />
          <LiquidityChart
            points={points}
            currentPrice={sqrtPriceX64ToPrice(pool.sqrtPriceX64, pool.decimalsA, pool.decimalsB)}
          />
          <RawTickData ticks={ticks} />
        </>
      )}
    </div>
  );
}
