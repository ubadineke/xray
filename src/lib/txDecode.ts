import bs58 from "bs58";
import { PublicKey, type ParsedTransactionWithMeta, type VersionedTransactionResponse } from "@solana/web3.js";
import { getConnection } from "./raydium";
import { identifyProgram, identifyClosedSourceProgram, type OpenSourceProgram } from "./programAddresses";
import { lookupError } from "./errorCodes";
import { BorshReader, readByType, type BorshValue } from "./borsh";
import cpmmIdl from "./idl/raydium_cp_swap.json";
import clmmIdl from "./idl/raydium_clmm.json";

interface IdlArg {
  name: string;
  type: string;
}
interface IdlInstruction {
  name: string;
  discriminator: number[];
  args: IdlArg[];
}
interface Idl {
  instructions: IdlInstruction[];
}

function buildDiscriminatorMap(idl: Idl): Map<string, IdlInstruction> {
  const map = new Map<string, IdlInstruction>();
  for (const ix of idl.instructions) {
    map.set(Buffer.from(ix.discriminator).toString("hex"), ix);
  }
  return map;
}

const CPMM_IX_MAP = buildDiscriminatorMap(cpmmIdl as Idl);
const CLMM_IX_MAP = buildDiscriminatorMap(clmmIdl as Idl);

// AMM v4 is a native (non-Anchor) program — verified against
// raydium-amm's program/src/instruction.rs on 2026-08-02: a single u8 tag
// byte precedes the args, not an 8-byte Anchor sighash discriminator.
const AMM_V4_SWAP_BASE_IN_TAG = 9;
const AMM_V4_SWAP_BASE_OUT_TAG = 11;

export interface DecodedInstruction {
  program: OpenSourceProgram;
  name: string;
  args: Record<string, BorshValue>;
}

export type InstructionResult =
  | { kind: "decoded"; decoded: DecodedInstruction }
  | { kind: "closed-source"; programName: string }
  | { kind: "unknown-raydium-instruction" }
  | { kind: "not-raydium" };

function decodeAnchorIx(program: "CPMM" | "CLMM", data: Buffer): DecodedInstruction | null {
  if (data.length < 8) return null;
  const map = program === "CPMM" ? CPMM_IX_MAP : CLMM_IX_MAP;
  const discriminator = data.subarray(0, 8).toString("hex");
  const ix = map.get(discriminator);
  if (!ix) return null;
  const reader = new BorshReader(Buffer.from(data.subarray(8)));
  const args: Record<string, BorshValue> = {};
  for (const arg of ix.args) {
    args[arg.name] = readByType(reader, arg.type);
  }
  return { program, name: ix.name, args };
}

function decodeAmmV4Ix(data: Buffer): DecodedInstruction | null {
  if (data.length < 1) return null;
  const tag = data.readUInt8(0);
  const reader = new BorshReader(Buffer.from(data.subarray(1)));
  if (tag === AMM_V4_SWAP_BASE_IN_TAG) {
    return {
      program: "AMM_V4",
      name: "swap_base_in",
      args: { amount_in: reader.u64(), minimum_amount_out: reader.u64() },
    };
  }
  if (tag === AMM_V4_SWAP_BASE_OUT_TAG) {
    return {
      program: "AMM_V4",
      name: "swap_base_out",
      args: { max_amount_in: reader.u64(), amount_out: reader.u64() },
    };
  }
  return null;
}

export function decodeInstruction(programId: string, data: Buffer): InstructionResult {
  const openProgram = identifyProgram(programId);
  if (openProgram) {
    const decoded = openProgram === "AMM_V4" ? decodeAmmV4Ix(data) : decodeAnchorIx(openProgram, data);
    if (decoded) return { kind: "decoded", decoded };
    return { kind: "unknown-raydium-instruction" };
  }
  const closedName = identifyClosedSourceProgram(programId);
  if (closedName) return { kind: "closed-source", programName: closedName };
  return { kind: "not-raydium" };
}

export interface FlatInstruction {
  programId: string;
  accounts: string[];
  data: Buffer;
  dataBase58: string;
  isInner: boolean;
  result: InstructionResult;
}

export interface DecodedTransaction {
  signature: string;
  slot: number;
  blockTime: number | null;
  err: unknown;
  logs: string[];
  instructions: FlatInstruction[];
  accountKeys: string[];
  raw: VersionedTransactionResponse;
}

/** Not a real ParsedTransaction fetch — kept as a type import for callers
 * that want the parsed shape from `getParsedTransaction` if ever needed. */
export type { ParsedTransactionWithMeta };

export async function fetchAndDecodeTransaction(signature: string): Promise<DecodedTransaction> {
  const connection = getConnection();
  const tx = await connection.getTransaction(signature, {
    maxSupportedTransactionVersion: 0,
  });
  if (!tx) throw new Error(`Transaction not found: ${signature}`);
  if (!tx.meta) throw new Error(`Transaction has no metadata: ${signature}`);

  const accountKeys = tx.transaction.message.getAccountKeys({
    accountKeysFromLookups: tx.meta.loadedAddresses,
  });
  const keyAt = (i: number): string => accountKeys.get(i)?.toBase58() ?? "unknown";

  const instructions: FlatInstruction[] = [];

  for (const ix of tx.transaction.message.compiledInstructions) {
    const programId = keyAt(ix.programIdIndex);
    const data = Buffer.from(ix.data);
    instructions.push({
      programId,
      accounts: ix.accountKeyIndexes.map(keyAt),
      data,
      dataBase58: bs58.encode(data),
      isInner: false,
      result: decodeInstruction(programId, data),
    });
  }

  for (const group of tx.meta.innerInstructions ?? []) {
    for (const ix of group.instructions) {
      const programId = keyAt(ix.programIdIndex);
      const data = Buffer.from(bs58.decode(ix.data));
      instructions.push({
        programId,
        accounts: ix.accounts.map(keyAt),
        data,
        dataBase58: ix.data,
        isInner: true,
        result: decodeInstruction(programId, data),
      });
    }
  }

  const allAccountKeys: string[] = [];
  for (let i = 0; i < accountKeys.length; i++) allAccountKeys.push(keyAt(i));

  return {
    signature,
    slot: tx.slot,
    blockTime: tx.blockTime ?? null,
    err: tx.meta.err,
    logs: tx.meta.logMessages ?? [],
    instructions,
    accountKeys: allAccountKeys,
    raw: tx,
  };
}

/**
 * Resolves a token account's mint + decimals via pre/postTokenBalances,
 * matched by the account's position in the transaction's full account key
 * list — not by a fixed instruction-account-index guess. Verified this
 * matters: a real AMM v4 swap (FNvGRHfm...QEUL) used an 8-account layout
 * instead of the 17 accounts raydium-amm's source implies (router-optimized
 * account list), so positional guessing on the *instruction's* account
 * indices is unreliable for that program. CPMM and CLMM's Anchor account
 * structs are enforced by the program itself and were confirmed to match
 * their IDLs exactly on real transactions, so those two use direct index
 * lookups into `ix.accounts`; this helper is the version-agnostic fallback
 * (needed for CLMM's plain `swap`, which has no separate mint accounts).
 */
function decimalsForTokenAccount(tx: DecodedTransaction, tokenAccountPubkey: string): { mint: string; decimals: number } | null {
  const accountIndex = tx.accountKeys.indexOf(tokenAccountPubkey);
  if (accountIndex === -1) return null;
  const balances = [...(tx.raw.meta?.preTokenBalances ?? []), ...(tx.raw.meta?.postTokenBalances ?? [])];
  const match = balances.find((b) => b.accountIndex === accountIndex);
  return match ? { mint: match.mint, decimals: match.uiTokenAmount.decimals } : null;
}

const fmtAmount = (amount: bigint, decimals: number | null): string =>
  decimals === null ? amount.toString() : (Number(amount) / 10 ** decimals).toLocaleString(undefined, { maximumFractionDigits: 6 });

/**
 * Human-readable summary for a CPMM swap_base_input/swap_base_output
 * instruction. Uses account position from the IDL's declared `accounts`
 * order (index 10/11 = input/output mint, confirmed against a live swap).
 */
export function explainCpmmSwap(ix: FlatInstruction, tx: DecodedTransaction): string | null {
  if (ix.result.kind !== "decoded" || ix.result.decoded.program !== "CPMM") return null;
  const { name, args } = ix.result.decoded;
  if (name !== "swap_base_input" && name !== "swap_base_output") return null;

  const inputMint = ix.accounts[10];
  const outputMint = ix.accounts[11];
  const decimalsFor = (mint: string): number | null => {
    const balances = [...(tx.raw.meta?.preTokenBalances ?? []), ...(tx.raw.meta?.postTokenBalances ?? [])];
    return balances.find((b) => b.mint === mint)?.uiTokenAmount.decimals ?? null;
  };
  const inDecimals = decimalsFor(inputMint);
  const outDecimals = decimalsFor(outputMint);

  if (name === "swap_base_input") {
    const amountIn = args.amount_in as bigint;
    const minOut = args.minimum_amount_out as bigint;
    return `Swapped ${fmtAmount(amountIn, inDecimals)} of mint ${inputMint.slice(0, 4)}... for at least ${fmtAmount(minOut, outDecimals)} of mint ${outputMint.slice(0, 4)}... via a CPMM pool.`;
  }
  const maxIn = args.max_amount_in as bigint;
  const amountOut = args.amount_out as bigint;
  return `Swapped up to ${fmtAmount(maxIn, inDecimals)} of mint ${inputMint.slice(0, 4)}... for exactly ${fmtAmount(amountOut, outDecimals)} of mint ${outputMint.slice(0, 4)}... via a CPMM pool.`;
}

/**
 * Human-readable summary for CLMM's swap/swap_v2 instructions. Both share
 * `input_token_account`/`output_token_account` at accounts[3]/[4] (verified
 * against a live swap_v2 tx); resolves mint/decimals via the token-account
 * pubkey rather than a mint-field index since plain `swap` (v1) has no
 * separate mint accounts at all.
 */
export function explainClmmSwap(ix: FlatInstruction, tx: DecodedTransaction): string | null {
  if (ix.result.kind !== "decoded" || ix.result.decoded.program !== "CLMM") return null;
  const { name, args } = ix.result.decoded;
  if (name !== "swap" && name !== "swap_v2") return null;

  const inputTokenAccount = ix.accounts[3];
  const outputTokenAccount = ix.accounts[4];
  const inputInfo = decimalsForTokenAccount(tx, inputTokenAccount);
  const outputInfo = decimalsForTokenAccount(tx, outputTokenAccount);

  const amount = args.amount as bigint;
  const threshold = args.other_amount_threshold as bigint;
  const isBaseInput = args.is_base_input as boolean;

  const inputLabel = inputInfo ? `mint ${inputInfo.mint.slice(0, 4)}...` : "the input token";
  const outputLabel = outputInfo ? `mint ${outputInfo.mint.slice(0, 4)}...` : "the output token";

  if (isBaseInput) {
    return `Swapped ${fmtAmount(amount, inputInfo?.decimals ?? null)} of ${inputLabel} for at least ${fmtAmount(threshold, outputInfo?.decimals ?? null)} of ${outputLabel} via a CLMM pool.`;
  }
  return `Swapped up to ${fmtAmount(threshold, inputInfo?.decimals ?? null)} of ${inputLabel} for exactly ${fmtAmount(amount, outputInfo?.decimals ?? null)} of ${outputLabel} via a CLMM pool.`;
}

/** Tries every known plain-English explainer for an instruction; returns
 * null (structured args are shown instead) if none apply — e.g. AMM v4
 * swaps, where a real transaction was found using a shortened, non-standard
 * account layout that makes positional mint lookup unreliable, so this
 * tool shows decoded raw args rather than fabricate a labeled sentence. */
export function explainInstruction(ix: FlatInstruction, tx: DecodedTransaction): string | null {
  return explainCpmmSwap(ix, tx) ?? explainClmmSwap(ix, tx);
}

interface CustomInstructionError {
  InstructionError?: [number, { Custom?: number } | string];
}

/**
 * Solana's `InstructionError` only ever names the TOP-LEVEL instruction
 * index — if that instruction CPI'd into Raydium (e.g. an arb bot or an
 * aggregator route), the index points at the wrapper program, not the
 * program that actually raised the error. Confirmed on a real failed CPMM
 * swap (3Dpbf7fF...2deU) where instruction 4 was an unrelated "ExecuteArb"
 * program that CPI'd into CPMM — indexing top-level instructions alone
 * would have (wrongly) reported the arb bot as "a closed-source Raydium
 * program." The logs are more precise: each CPI frame logs its own
 * "Program <id> failed: custom program error: 0x.." line, so walk the logs
 * and take the first such line whose program is one we can identify.
 */
function findFailureInLogs(tx: DecodedTransaction): { programId: string; code: number } | null {
  const re = /^Program (\w+) failed: custom program error: (0x[0-9a-fA-F]+)$/;
  for (const line of tx.logs) {
    const match = re.exec(line);
    if (!match) continue;
    return { programId: match[1], code: parseInt(match[2], 16) };
  }
  return null;
}

/**
 * Maps a failed transaction's on-chain error back to Raydium's documented
 * error table where the program is open-source. Per spec: if the code
 * isn't in the public table, say so rather than guessing — never fabricate
 * a meaning for an unmapped code.
 */
export function explainError(tx: DecodedTransaction): string | null {
  const err = tx.err as CustomInstructionError | null;
  if (!err) return null;
  if (!err.InstructionError) return `Transaction failed: ${JSON.stringify(err)}`;

  const [index, detail] = err.InstructionError;
  const topLevelCode = typeof detail === "object" ? detail.Custom : undefined;

  if (topLevelCode === undefined) {
    return `Instruction ${index} failed: ${typeof detail === "string" ? detail : JSON.stringify(detail)}`;
  }

  const logHit = findFailureInLogs(tx);
  const programId = logHit?.programId ?? tx.instructions.filter((i) => !i.isInner)[index]?.programId;
  const code = logHit?.code ?? topLevelCode;

  if (!programId) {
    return `Instruction ${index} failed with custom error code ${code}.`;
  }
  const openProgram = identifyProgram(programId);
  if (!openProgram) {
    const closedName = identifyClosedSourceProgram(programId);
    if (closedName) {
      return `${closedName} instruction failed with custom error code ${code}. This program's source is not publicly available, so the error code can't be mapped to a message.`;
    }
    return `Instruction ${index} (program ${programId}, not a Raydium program) failed with custom error code ${code}.`;
  }
  const entry = lookupError(openProgram, code);
  if (!entry) {
    return `${openProgram} instruction failed with custom error code ${code}, which is not in the public error table — showing the raw code rather than guessing at its meaning.`;
  }
  return `${openProgram} instruction failed: ${entry.name} — ${entry.message}.`;
}

export interface TokenBalanceDiff {
  mint: string;
  owner: string;
  decimals: number;
  pre: number;
  post: number;
  delta: number;
}

/** Before/after token balance diff for every account touched, most useful
 * filtered to the transaction's fee payer (signer) per spec 4.2.6. */
export function computeBalanceDiffs(tx: DecodedTransaction): TokenBalanceDiff[] {
  const meta = tx.raw.meta;
  if (!meta) return [];
  const pre = meta.preTokenBalances ?? [];
  const post = meta.postTokenBalances ?? [];

  const byKey = new Map<string, TokenBalanceDiff>();
  for (const b of pre) {
    const key = `${b.accountIndex}:${b.mint}`;
    byKey.set(key, {
      mint: b.mint,
      owner: b.owner ?? "unknown",
      decimals: b.uiTokenAmount.decimals,
      pre: b.uiTokenAmount.uiAmount ?? 0,
      post: 0,
      delta: 0,
    });
  }
  for (const b of post) {
    const key = `${b.accountIndex}:${b.mint}`;
    const existing = byKey.get(key);
    const postAmount = b.uiTokenAmount.uiAmount ?? 0;
    if (existing) {
      existing.post = postAmount;
      existing.delta = postAmount - existing.pre;
    } else {
      byKey.set(key, {
        mint: b.mint,
        owner: b.owner ?? "unknown",
        decimals: b.uiTokenAmount.decimals,
        pre: 0,
        post: postAmount,
        delta: postAmount,
      });
    }
  }
  return [...byKey.values()].filter((d) => d.delta !== 0);
}

export function isSignatureFormat(input: string): boolean {
  try {
    const decoded = bs58.decode(input.trim());
    return decoded.length === 64;
  } catch {
    return false;
  }
}

export { PublicKey };
