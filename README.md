# Raydium X-Ray

Independent, open-source developer tool for inspecting live Raydium CLMM
pool liquidity and decoding Raydium transactions in plain English. Not
affiliated with or endorsed by Raydium. Read-only — no wallet connection,
no signing, ever.

Built as a portfolio piece to accompany a job application for a Raydium
Developer Relations Engineer role.

**Live demo:** not yet deployed — runs locally via `npm run dev`. See
[Deploying](#deploying) below to publish it (`npx vercel deploy --prod` or
`npx netlify deploy --prod` from this directory, under your own account).

## What it does

**Pool Inspector** — decodes a CLMM pool's live on-chain state (price, tick,
liquidity) and its tick arrays, walks them into a liquidity-depth-vs-price
chart, and shows the raw decoded tick data underneath so the chart is never
the only source of truth.

![Pool Inspector](docs/pool-inspector.png)

**Transaction Decoder** — fetches a real transaction, identifies every
Raydium program instruction in it (top-level and CPI'd), and explains
swaps in plain English with a before/after balance diff. Failed
transactions get their on-chain error code mapped back to Raydium's
documented error tables.

![Transaction Decoder](docs/tx-decoder.png)

**Request Inspector** (same screen, second tab) — fires a live request at a
documented Raydium REST endpoint and diffs the real response against the
OpenAPI spec's declared shape, flagging drift.

## Scope — what this does and doesn't decode

Raydium's program family is only partially open-source. This tool decodes
instruction data in full **only** for the three programs with public
source:

| Program | Source | Decoded? |
|---|---|---|
| AMM v4 (`675kPX9M...`) | [raydium-amm](https://github.com/raydium-io/raydium-amm) | Swap error codes only — see note below |
| CPMM (`CPMMoo8L...`) | [raydium-cp-swap](https://github.com/raydium-io/raydium-cp-swap) | Full — all instructions, swap in plain English |
| CLMM (`CAMMCzo5...`) | [raydium-clmm](https://github.com/raydium-io/raydium-clmm) | Full — all instructions, swap in plain English |
| Farm v3/v5/v6, Stable AMM, LaunchLab, Routing, LP Lock | closed-source | Never — program name/ID + raw instruction data only |

**Why AMM v4 swaps aren't labeled with token amounts:** AMM v4 is a native
(non-Anchor) program, and unlike CPMM/CLMM's Anchor-enforced account
structs, its account layout varies by caller. A real AMM v4 swap
transaction was found using only 8 accounts where the program's own source
implies 17 — positional guessing at which account is the input/output
token would be fabricating data, not decoding it. The instruction still
decodes structurally (tag byte + raw args) and error codes still map
correctly; only the "swapped X for Y" sentence is withheld.

This limitation is a real, current fact about how AMM v4 is actually
invoked on mainnet, not a shortcut — confirmed by fetching and inspecting
live transactions, not assumed from documentation.

## Setup

```bash
npm install
npm run dev
```

Optionally set `VITE_RPC_URL` in a `.env.local` file to your own RPC
endpoint (Helius/Triton free tier or similar) — see [Known
gotchas](#known-gotchas-found-by-actually-running-this) below for why the
default public endpoint has real limits.

## Verified facts (last checked 2026-08-02)

- SDK pinned to `@raydium-io/raydium-sdk-v2@0.2.60-alpha` (checked via
  `npm view`, not assumed), which depends on `@solana/web3.js@^1.95.3` —
  **not** migrated to `@solana/kit`.
- All program IDs (open- and closed-source) verified live on mainnet-beta
  via `solana program show` / `getParsedAccountInfo`, all sharing upgrade
  authority `FytDrVzDybM1TwFQPGb8qaxZR7dBCzNeqT3vtQsceZQK`. Run
  `npm run verify:program-ids` to re-check at any time — it also diffs the
  bundled CPMM/CLMM IDLs against the live on-chain IDL.
- **Known IDL drift (real, not a bug in this tool):** CLMM's on-chain IDL
  has 4 instructions (`close_permission_pda`, `create_permission_pda`,
  `create_permissioned_pool`, `close_support_mint_associated`) and one error
  code (`6051 InvalidTickArrayBitmapExtensionAccount`) not present in the
  bundled GitHub IDL or Raydium's own docs. `verify:program-ids` re-detects
  this every run.
- Tick array account layout (`TickArrayLayout`, `PoolInfoLayout`) confirmed
  by fetching and byte-decoding real pool/tick-array accounts, not assumed
  from writeups.

## Known gotchas (found by actually running this)

- `api.mainnet-beta.solana.com` rejects **any** request carrying a browser
  `Origin` header (confirmed via curl: works with no Origin, 403s the
  instant one's present) — it cannot be used as a client-side RPC at all,
  not just rate-limited. `https://solana-rpc.publicnode.com` is the default
  instead.
- publicnode's browser-origin traffic gets WAF-blocked on
  `getMultipleAccounts` once the pubkey array exceeds ~10 entries
  (`"blocked parameter: params.0.#"`, confirmed by binary search) — tick
  array fetches are batched in chunks of 10 (`src/lib/raydium.ts`).
- Solana's `InstructionError` only ever names the **top-level** instruction
  index. If that instruction CPI'd into Raydium (an arb bot or aggregator
  route), naively indexing top-level instructions misattributes the error
  to the wrapper program. Fixed by parsing the transaction logs for the
  actual failing program's `custom program error` line
  (`src/lib/txDecode.ts`, `findFailureInLogs`).
- A naive "sum liquidityNet from zero at the edge of the fetched tick
  window" breaks the moment the window doesn't reach the pool's true
  liquidity origin — the walk is anchored on the pool's real reported
  `liquidity` at the current tick instead, and walks outward
  (`src/lib/tickMath.ts`).
- A real stablecoin pool had one tick holding ~9 orders of magnitude more
  liquidity than the rest, which crushed every other bar to sub-pixel
  height on a plain linear scale. The chart normalizes to the 95th
  percentile liquidity value instead of the true max, clamping genuine
  outliers to full height rather than letting them flatten everything else
  (`src/components/PoolInspector/LiquidityChart.tsx`).

## Verified real schema drift (Request Inspector)

Confirmed independently (not just via the OpenAPI spec) by calling the live
APIs directly:

- `GET /pools/info/mint` (api-v3): docs declare `mint1`/`mint2` and
  `lpMint`/`lpPrice`; the live response actually returns `mintA`/`mintB`,
  omits `lpMint`/`lpPrice` entirely for CLMM pools (they only exist for
  Standard/CPMM pools), and includes ~15 undocumented fields.
- `GET /compute/swap-base-in` (route-api-v2): docs declare
  `priceImpact`/`routes`; the live response actually returns
  `priceImpactPct`/`routePlan`, plus several undocumented fields.

Both are live, reproducible right now via the Request Inspector tab — this
isn't a staged example.

## Tech stack

Vite + React + TypeScript, plain CSS (no Tailwind/shadcn — see `brand.md`
for the palette/typography if you want to re-theme it),
`@raydium-io/raydium-sdk-v2` + `@solana/web3.js` for on-chain decoding, the
real CPMM/CLMM Anchor IDLs from
[raydium-idl](https://github.com/raydium-io/raydium-idl) for instruction
decoding.

## Deploying

No backend required — everything runs client-side against public RPC/API
endpoints.

```bash
npm run build
npx vercel deploy --prod     # or: npx netlify deploy --prod
```

Set `VITE_RPC_URL` as an environment variable in your hosting provider's
dashboard if you want to use your own RPC instead of the public default.

## Definition of done

- [x] Pool Inspector works against 3 real, different mainnet CLMM pools
      (wide-range SOL-USDC, tight stablecoin USDC-USDT, a genuinely empty
      low-liquidity pool) without crashing or showing garbage numbers.
- [x] Transaction Decoder explains a real successful and failed swap for
      each of AMM v4, CPMM, and CLMM.
- [x] Closed-source program instructions render the raw-data fallback
      (verified against real LaunchLab and Farm v6 transactions).
- [x] Request Inspector flags real schema mismatches (verified above; not
      staged).
- [x] README states SDK version, last-verified date, and scope limitations
      honestly.
- [x] No wallet connection, no private key handling, no signing anywhere in
      the codebase.
- [ ] Deployed to a public URL and confirmed working from a fresh
      browser/incognito session — see [Deploying](#deploying).
