// Documented shapes below are transcribed directly from Raydium's own
// OpenAPI specs (docs.raydium.io/api-reference/openapi/api-v3.yaml and
// route-api-v2.yaml, fetched 2026-08-02) — not guessed. This is
// schema-verification, not uptime-checking: the value is catching drift
// between docs and reality, and "no mismatch found" is a valid result.

export type FieldType = "string" | "number" | "boolean" | "object" | "array";

export interface FieldSchema {
  type: FieldType;
  nullable?: boolean;
}

export interface EndpointDef {
  id: string;
  label: string;
  description: string;
  method: "GET";
  paramFields: { name: string; label: string; defaultValue: string }[];
  buildUrl: (params: Record<string, string>) => string;
  /** Pulls the object to schema-check out of the raw JSON response. */
  extractForDiff: (json: unknown) => Record<string, unknown> | null;
  documentedSchemaLabel: string;
  documentedFields: Record<string, FieldSchema>;
}

const PoolInfoItemSchema: Record<string, FieldSchema> = {
  id: { type: "string" },
  type: { type: "string" },
  programId: { type: "string" },
  lpMint: { type: "string" },
  mint1: { type: "object" },
  mint2: { type: "object" },
  tvl: { type: "number" },
  lpPrice: { type: "number" },
  farmOngoingCount: { type: "number" },
  day: { type: "object" },
  week: { type: "object" },
  month: { type: "object" },
};

const ComputeSwapDataSchema: Record<string, FieldSchema> = {
  inputAmount: { type: "string" },
  outputAmount: { type: "string" },
  priceImpact: { type: "string" },
  routes: { type: "array" },
};

export const ENDPOINTS: EndpointDef[] = [
  {
    id: "pools-info-ids",
    label: "GET /pools/info/ids (api-v3)",
    description: "Pool info by pool address. docs.raydium.io/api-reference/openapi/api-v3.yaml",
    method: "GET",
    paramFields: [{ name: "ids", label: "Pool address", defaultValue: "3ucNos4NbumPLZNWztqGHNFFgkHeRMBQAVemeeomsUxv" }],
    buildUrl: (p) => `https://api-v3.raydium.io/pools/info/ids?ids=${encodeURIComponent(p.ids)}`,
    extractForDiff: (json) => {
      const arr = (json as { data?: unknown[] })?.data;
      return Array.isArray(arr) && arr.length > 0 ? (arr[0] as Record<string, unknown>) : null;
    },
    documentedSchemaLabel: "PoolInfoItem",
    documentedFields: PoolInfoItemSchema,
  },
  {
    id: "pools-info-mint",
    label: "GET /pools/info/mint (api-v3)",
    description: "Pool info by token mint pair. docs.raydium.io/api-reference/openapi/api-v3.yaml",
    method: "GET",
    paramFields: [
      { name: "mint1", label: "Mint A", defaultValue: "So11111111111111111111111111111111111111112" },
      { name: "mint2", label: "Mint B", defaultValue: "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v" },
    ],
    buildUrl: (p) =>
      `https://api-v3.raydium.io/pools/info/mint?mint1=${encodeURIComponent(p.mint1)}&mint2=${encodeURIComponent(p.mint2)}&poolType=concentrated&poolSortField=liquidity&sortType=desc&pageSize=1&page=1`,
    extractForDiff: (json) => {
      const arr = (json as { data?: { data?: unknown[] } })?.data?.data;
      return Array.isArray(arr) && arr.length > 0 ? (arr[0] as Record<string, unknown>) : null;
    },
    documentedSchemaLabel: "PoolInfoItem",
    documentedFields: PoolInfoItemSchema,
  },
  {
    id: "compute-swap-base-in",
    label: "GET /compute/swap-base-in (route-api-v2)",
    description: "Swap quote computation. docs.raydium.io/api-reference/openapi/route-api-v2.yaml",
    method: "GET",
    paramFields: [
      { name: "inputMint", label: "Input mint", defaultValue: "So11111111111111111111111111111111111111112" },
      { name: "outputMint", label: "Output mint", defaultValue: "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v" },
      { name: "amount", label: "Amount (base units)", defaultValue: "1000000" },
      { name: "slippageBps", label: "Slippage (bps)", defaultValue: "50" },
    ],
    buildUrl: (p) =>
      `https://transaction-v1.raydium.io/compute/swap-base-in?inputMint=${encodeURIComponent(p.inputMint)}&outputMint=${encodeURIComponent(p.outputMint)}&amount=${encodeURIComponent(p.amount)}&slippageBps=${encodeURIComponent(p.slippageBps)}&txVersion=V0`,
    extractForDiff: (json) => (json as { data?: Record<string, unknown> })?.data ?? null,
    documentedSchemaLabel: "ComputeSwapResponse.data",
    documentedFields: ComputeSwapDataSchema,
  },
];

export interface SchemaMismatch {
  kind: "missing" | "extra" | "type-mismatch" | "null-not-nullable";
  field: string;
  detail: string;
}

function actualType(value: unknown): FieldType | "null" | "undefined" {
  if (value === undefined) return "undefined";
  if (value === null) return "null";
  if (Array.isArray(value)) return "array";
  return typeof value as FieldType;
}

/** Diffs a live response object against the documented field schema.
 * Reports missing/extra fields, type mismatches, and unexpected nulls —
 * never guesses at what a mismatch "should" mean, just reports the fact. */
export function diffSchema(
  actual: Record<string, unknown>,
  documented: Record<string, FieldSchema>
): SchemaMismatch[] {
  const mismatches: SchemaMismatch[] = [];

  for (const [field, schema] of Object.entries(documented)) {
    const at = actualType(actual[field]);
    if (at === "undefined") {
      mismatches.push({ kind: "missing", field, detail: `Documented field "${field}" is missing from the live response.` });
      continue;
    }
    if (at === "null") {
      if (!schema.nullable) {
        mismatches.push({ kind: "null-not-nullable", field, detail: `"${field}" is null but the docs don't mark it nullable.` });
      }
      continue;
    }
    if (at !== schema.type) {
      mismatches.push({
        kind: "type-mismatch",
        field,
        detail: `"${field}" documented as ${schema.type} but the live response has ${at}.`,
      });
    }
  }

  for (const field of Object.keys(actual)) {
    if (!(field in documented)) {
      mismatches.push({ kind: "extra", field, detail: `"${field}" appears in the live response but isn't documented.` });
    }
  }

  return mismatches;
}
