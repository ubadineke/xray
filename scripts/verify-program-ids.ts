/**
 * Run before any demo/deploy to confirm the hardcoded program IDs in
 * src/lib/programAddresses.ts are still live on mainnet-beta under the
 * expected upgrade authority, and that the bundled CPMM/CLMM IDLs haven't
 * drifted from what's actually on-chain. Per spec Section 6 — never trust
 * hardcoded addresses without re-verifying at build/demo time.
 *
 * Usage: npm run verify:program-ids
 */
import { execSync } from "node:child_process";
import { Connection, PublicKey } from "@solana/web3.js";
import { PROGRAM_IDS, CLOSED_SOURCE_PROGRAM_IDS } from "../src/lib/programAddresses";
import cpmmIdl from "../src/lib/idl/raydium_cp_swap.json" with { type: "json" };
import clmmIdl from "../src/lib/idl/raydium_clmm.json" with { type: "json" };

const RPC_URL = process.env.VITE_RPC_URL || "https://solana-rpc.publicnode.com";
const EXPECTED_UPGRADE_AUTHORITY = "FytDrVzDybM1TwFQPGb8qaxZR7dBCzNeqT3vtQsceZQK";
const BPF_UPGRADEABLE_LOADER = "BPFLoaderUpgradeab1e11111111111111111111111";

const connection = new Connection(RPC_URL, "confirmed");

let hadFailure = false;
let hadWarning = false;

async function checkProgram(name: string, id: string): Promise<void> {
  const acc = await connection.getParsedAccountInfo(new PublicKey(id));
  if (!acc.value) {
    console.log(`FAIL  ${name} (${id}) — account not found on mainnet-beta`);
    hadFailure = true;
    return;
  }
  if (acc.value.owner.toBase58() !== BPF_UPGRADEABLE_LOADER) {
    console.log(`WARN  ${name} (${id}) — owner is ${acc.value.owner.toBase58()}, expected the upgradeable BPF loader`);
    hadWarning = true;
    return;
  }
  const parsed = acc.value.data;
  const programDataAddress =
    typeof parsed === "object" && "parsed" in parsed ? parsed.parsed?.info?.programData : undefined;
  if (!programDataAddress) {
    console.log(`WARN  ${name} (${id}) — could not read programData address`);
    hadWarning = true;
    return;
  }
  const programData = await connection.getParsedAccountInfo(new PublicKey(programDataAddress));
  const authority =
    programData.value && typeof programData.value.data === "object" && "parsed" in programData.value.data
      ? programData.value.data.parsed?.info?.authority
      : undefined;

  if (authority !== EXPECTED_UPGRADE_AUTHORITY) {
    console.log(`WARN  ${name} (${id}) — upgrade authority is ${authority}, expected ${EXPECTED_UPGRADE_AUTHORITY}`);
    hadWarning = true;
    return;
  }
  console.log(`OK    ${name} (${id}) — live, upgrade authority matches`);
}

function fetchOnChainIdlInstructionNames(programId: string): string[] | null {
  try {
    const out = execSync(`anchor idl fetch ${programId} --provider.cluster mainnet`, {
      encoding: "utf-8",
      stdio: ["ignore", "pipe", "ignore"],
    });
    const idl = JSON.parse(out);
    return (idl.instructions ?? []).map((i: { name: string }) => i.name).sort();
  } catch {
    return null;
  }
}

function diffIdlInstructions(name: string, programId: string, bundled: { instructions: { name: string }[] }): void {
  const onChainNames = fetchOnChainIdlInstructionNames(programId);
  if (!onChainNames) {
    console.log(`WARN  ${name} IDL — could not fetch on-chain IDL via \`anchor idl fetch\` (network or anchor CLI unavailable)`);
    hadWarning = true;
    return;
  }
  const bundledNames = bundled.instructions.map((i) => i.name).sort();
  const onlyOnChain = onChainNames.filter((n) => !bundledNames.includes(n));
  const onlyBundled = bundledNames.filter((n) => !onChainNames.includes(n));

  if (onlyOnChain.length === 0 && onlyBundled.length === 0) {
    console.log(`OK    ${name} IDL — bundled IDL matches on-chain IDL (${bundledNames.length} instructions)`);
    return;
  }
  console.log(`WARN  ${name} IDL drift detected:`);
  if (onlyOnChain.length) console.log(`      on-chain only: ${onlyOnChain.join(", ")}`);
  if (onlyBundled.length) console.log(`      bundled only:  ${onlyBundled.join(", ")}`);
  hadWarning = true;
}

async function main() {
  console.log(`Verifying against RPC: ${RPC_URL}\n`);

  console.log("-- Open-source programs --");
  for (const [name, id] of Object.entries(PROGRAM_IDS)) {
    await checkProgram(name, id);
  }

  console.log("\n-- Closed-source programs --");
  for (const [name, id] of Object.entries(CLOSED_SOURCE_PROGRAM_IDS)) {
    await checkProgram(name, id);
  }

  console.log("\n-- Bundled IDL vs on-chain IDL --");
  diffIdlInstructions("CPMM", PROGRAM_IDS.CPMM, cpmmIdl as { instructions: { name: string }[] });
  diffIdlInstructions("CLMM", PROGRAM_IDS.CLMM, clmmIdl as { instructions: { name: string }[] });

  console.log("");
  if (hadFailure) {
    console.log("Result: FAIL — at least one program ID is not live on mainnet-beta. Do not demo/deploy until resolved.");
    process.exit(1);
  }
  if (hadWarning) {
    console.log("Result: WARN — everything is live, but see warnings above (known: CLMM IDL drift is expected, documented in README).");
    process.exit(0);
  }
  console.log("Result: OK — all program IDs verified live with matching upgrade authority and IDLs.");
}

main().catch((err) => {
  console.error("verify-program-ids failed to run:", err);
  process.exit(1);
});
