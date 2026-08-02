// Verified live on mainnet-beta via `solana program show <id> -u mainnet-beta`
// on 2026-08-02, cross-checked against docs.raydium.io/reference/program-addresses.
// All share upgrade authority FytDrVzDybM1TwFQPGb8qaxZR7dBCzNeqT3vtQsceZQK.
// Open-source (see raydium-io GitHub org): raydium-amm, raydium-cp-swap, raydium-clmm, raydium-idl.

export const PROGRAM_IDS = {
  AMM_V4: "675kPX9MHTjS2zt1qfr1NYHuzeLXfQM9H24wFSUt1Mp8",
  CPMM: "CPMMoo8L3F4NbTegBCKVNunggL7H1ZpdTHKxQB5qKP1C",
  CLMM: "CAMMCzo5YL8w4VFF8KVHrK22GGUsp5VTaW7grrKgrWqK",
} as const;

export type OpenSourceProgram = keyof typeof PROGRAM_IDS;

export function identifyProgram(programId: string): OpenSourceProgram | null {
  const entry = (Object.entries(PROGRAM_IDS) as [OpenSourceProgram, string][]).find(
    ([, id]) => id === programId
  );
  return entry ? entry[0] : null;
}

// Closed-source: no public repo exists for these under github.com/raydium-io.
// Instructions from these programs are never decoded — only identified by
// name/ID, with raw data shown. Raydium's docs list no separate "Perps"
// program address; omitted rather than guessed.
export const CLOSED_SOURCE_PROGRAM_IDS: Record<string, string> = {
  "Stable AMM": "5quBtoiQqxF9Jv6KYKctB59NT3gtJD2Y65kdnB1Uev3h",
  "Farm v3": "EhhTKczWMGQt46ynNeRX1WfeagwwJd7ufHvCDjRxjo5Q",
  "Farm v5": "9KEPoZmtHUrBbhWN1v1KWLMkkvwY6WLtAVUCPRtRjP4z",
  "Farm v6": "FarmqiPv5eAj3j1GMdMCMUGXqPUvmquZtMy86QH6rzhG",
  LaunchLab: "LanMV9sAd7wArD4vJFi2qDdfnVhFxYSUg6eADduJ3uj",
  Routing: "routeUGWgWzqBWFcrCfv8tritsqukccJPu3q5GPP3xS",
  "Burn & Earn / LP Lock": "LockrWmn6K5twhz3y9w1dQERbmgSaRkfnTeTKbpofwE",
};

export function identifyClosedSourceProgram(programId: string): string | null {
  const entry = Object.entries(CLOSED_SOURCE_PROGRAM_IDS).find(([, id]) => id === programId);
  return entry ? entry[0] : null;
}
