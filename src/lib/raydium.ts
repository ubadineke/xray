import { Connection, PublicKey } from "@solana/web3.js";
import { PoolInfoLayout, TickArrayLayout, CLMM_PROGRAM_ID } from "@raydium-io/raydium-sdk-v2";
import type { DecodedTick } from "./tickMath";

// api.mainnet-beta.solana.com rejects any request carrying a browser Origin
// header (confirmed 2026-08-02: works via curl/no-Origin, 403s the instant
// an Origin header is present) — it's not usable from a browser at all, not
// just rate-limited. publicnode's endpoint accepts browser-origin requests
// and is used as the default; set VITE_RPC_URL to your own (Helius/Triton
// free tier) if you hit rate limits.
export const RPC_URL = import.meta.env.VITE_RPC_URL || "https://solana-rpc.publicnode.com";

// SOL-USDC CLMM pool, tickSpacing 1, ~$5.9M TVL — resolved live via
// api-v3.raydium.io/pools/info/mint on 2026-08-02. Hardcoded for Phase 1
// only; Phase 2 adds address/pair search.
export const HARDCODED_POOL = "3ucNos4NbumPLZNWztqGHNFFgkHeRMBQAVemeeomsUxv";

const TICK_ARRAY_SIZE = 60;

export function getConnection(): Connection {
  return new Connection(RPC_URL, "confirmed");
}

export interface PoolState {
  address: string;
  mintA: string;
  mintB: string;
  decimalsA: number;
  decimalsB: number;
  tickSpacing: number;
  tickCurrent: number;
  sqrtPriceX64: bigint;
  liquidity: bigint;
}

export async function fetchPoolState(poolAddress: string): Promise<PoolState> {
  const connection = getConnection();
  const poolPubkey = new PublicKey(poolAddress);
  const acc = await connection.getAccountInfo(poolPubkey);
  if (!acc) throw new Error(`Pool account not found: ${poolAddress}`);

  const pool = PoolInfoLayout.decode(acc.data);
  return {
    address: poolAddress,
    mintA: pool.mintA.toBase58(),
    mintB: pool.mintB.toBase58(),
    decimalsA: pool.mintDecimalsA,
    decimalsB: pool.mintDecimalsB,
    tickSpacing: pool.tickSpacing,
    tickCurrent: pool.tickCurrent,
    sqrtPriceX64: BigInt(pool.sqrtPriceX64.toString()),
    liquidity: BigInt(pool.liquidity.toString()),
  };
}

function tickArrayStartIndex(tick: number, tickSpacing: number): number {
  const ticksPerArray = tickSpacing * TICK_ARRAY_SIZE;
  return Math.floor(tick / ticksPerArray) * ticksPerArray;
}

function deriveTickArrayPda(poolAddress: PublicKey, startIndex: number): PublicKey {
  const buf = Buffer.alloc(4);
  buf.writeInt32BE(startIndex, 0);
  const [pda] = PublicKey.findProgramAddressSync(
    [Buffer.from("tick_array"), poolAddress.toBuffer(), buf],
    CLMM_PROGRAM_ID
  );
  return pda;
}

// publicnode's browser-origin traffic gets WAF-blocked on getMultipleAccounts
// once the pubkey array exceeds ~10 entries ("blocked parameter: params.0.#")
// — confirmed 2026-08-02 by binary search (10 ok, 12 blocked). Chunking
// keeps every batch under that ceiling regardless of provider.
const MAX_ACCOUNTS_PER_BATCH = 10;

async function getMultipleAccountsChunked(connection: Connection, pdas: PublicKey[]) {
  const results = [];
  for (let i = 0; i < pdas.length; i += MAX_ACCOUNTS_PER_BATCH) {
    const batch = pdas.slice(i, i + MAX_ACCOUNTS_PER_BATCH);
    results.push(...(await connection.getMultipleAccountsInfo(batch)));
  }
  return results;
}

// Fixed array-count windows don't generalize: a tickSpacing=1 stablecoin
// pool covers a tiny price range per array, while a tickSpacing=60 volatile
// pair covers a huge one. Instead, size the window from a target price
// range so both a tight stablecoin pool and a wide-range pool get sane
// coverage — capped so a single search never fires more than ~50 batched
// account fetches.
const TARGET_PRICE_RANGE_RATIO = 0.5; // cover roughly [price*0.5, price*1.5]
const MAX_WINDOW_ARRAYS = 25;
const MIN_WINDOW_ARRAYS = 3;

function computeWindowArrays(tickSpacing: number): number {
  const tickRange = Math.log(1 + TARGET_PRICE_RANGE_RATIO) / Math.log(1.0001);
  const ticksPerArray = tickSpacing * TICK_ARRAY_SIZE;
  const arrays = Math.ceil(tickRange / ticksPerArray);
  return Math.min(MAX_WINDOW_ARRAYS, Math.max(MIN_WINDOW_ARRAYS, arrays));
}

export async function fetchNearbyTicks(
  poolAddress: string,
  tickCurrent: number,
  tickSpacing: number,
  windowArrays = computeWindowArrays(tickSpacing)
): Promise<DecodedTick[]> {
  const connection = getConnection();
  const poolPubkey = new PublicKey(poolAddress);
  const ticksPerArray = tickSpacing * TICK_ARRAY_SIZE;
  const centerStart = tickArrayStartIndex(tickCurrent, tickSpacing);

  const startIndexes: number[] = [];
  for (let i = -windowArrays; i <= windowArrays; i++) {
    startIndexes.push(centerStart + i * ticksPerArray);
  }

  const pdas = startIndexes.map((idx) => deriveTickArrayPda(poolPubkey, idx));
  const accounts = await getMultipleAccountsChunked(connection, pdas);

  const ticks: DecodedTick[] = [];
  for (const acc of accounts) {
    if (!acc) continue;
    const decoded = TickArrayLayout.decode(acc.data);
    for (const t of decoded.ticks) {
      if (t.liquidityGross.toString() === "0") continue;
      ticks.push({
        tick: t.tick,
        liquidityNet: BigInt(t.liquidityNet.toString()),
        liquidityGross: BigInt(t.liquidityGross.toString()),
        orderPhase: BigInt(t.orderPhase.toString()),
        ordersAmount: BigInt(t.ordersAmount.toString()),
        partFilledOrdersRemaining: BigInt(t.partFilledOrdersRemaining.toString()),
      });
    }
  }
  return ticks;
}

const API_V3_BASE = "https://api-v3.raydium.io";

export interface PoolApiMeta {
  symbolA: string;
  symbolB: string;
  feeRatePct: number;
  tvlUsd: number;
  priceUsd: number;
}

interface ApiPoolEntry {
  id: string;
  mintA: { symbol: string };
  mintB: { symbol: string };
  feeRate: number;
  tvl: number;
  price: number;
}

/** Supplementary metadata (fee tier, TVL) from Raydium's own API — the
 * on-chain decode above remains the source of truth for price/tick/liquidity;
 * this just adds numbers that aren't cheaply derivable on-chain (USD TVL). */
export async function fetchPoolApiMeta(poolAddress: string): Promise<PoolApiMeta | null> {
  const res = await fetch(`${API_V3_BASE}/pools/info/ids?ids=${poolAddress}`);
  if (!res.ok) return null;
  const json = await res.json();
  const entry: ApiPoolEntry | undefined = json?.data?.[0];
  if (!entry) return null;
  return {
    symbolA: entry.mintA.symbol,
    symbolB: entry.mintB.symbol,
    feeRatePct: entry.feeRate * 100,
    tvlUsd: entry.tvl,
    priceUsd: entry.price,
  };
}

/** Resolves a token pair to its highest-liquidity CLMM pool address. */
export async function resolvePoolByMintPair(mint1: string, mint2: string): Promise<string> {
  const url = `${API_V3_BASE}/pools/info/mint?mint1=${mint1}&mint2=${mint2}&poolType=concentrated&poolSortField=liquidity&sortType=desc&pageSize=1&page=1`;
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Raydium API request failed: ${res.status}`);
  const json = await res.json();
  const entry: ApiPoolEntry | undefined = json?.data?.data?.[0];
  if (!entry) throw new Error(`No CLMM pool found for this token pair`);
  return entry.id;
}
