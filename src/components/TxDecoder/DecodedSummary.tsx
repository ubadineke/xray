import type { DecodedTransaction, FlatInstruction } from "../../lib/txDecode";
import { explainInstruction, explainError, computeBalanceDiffs } from "../../lib/txDecode";
import { RawInstructionView } from "./RawInstructionView";
import { BalanceDiff } from "./BalanceDiff";

interface Props {
  tx: DecodedTransaction;
}

function formatArgs(args: Record<string, unknown>): string {
  return Object.entries(args)
    .map(([k, v]) => `${k}=${typeof v === "bigint" ? v.toString() : String(v)}`)
    .join(", ");
}

function InstructionRow({ ix, tx }: { ix: FlatInstruction; tx: DecodedTransaction }) {
  if (ix.result.kind === "not-raydium") return null;

  if (ix.result.kind === "closed-source") {
    return (
      <div className="tx-instruction">
        <p className="body">
          <strong>{ix.result.programName}</strong> ({ix.programId.slice(0, 4)}...{ix.programId.slice(-4)}) —
          this program's source is not publicly available. Showing raw instruction data only.
        </p>
        <RawInstructionView ix={ix} />
      </div>
    );
  }

  if (ix.result.kind === "unknown-raydium-instruction") {
    return (
      <div className="tx-instruction">
        <p className="body">
          Recognized as a Raydium program instruction, but this specific instruction type isn't decoded yet.
        </p>
        <RawInstructionView ix={ix} />
      </div>
    );
  }

  const { program, name, args } = ix.result.decoded;
  const plainEnglish = explainInstruction(ix, tx);

  return (
    <div className="tx-instruction">
      <p className="body">
        {plainEnglish ?? (
          <>
            <strong>{program}</strong> instruction <code>{name}</code>: {formatArgs(args)}
          </>
        )}
      </p>
      <RawInstructionView ix={ix} />
    </div>
  );
}

export function DecodedSummary({ tx }: Props) {
  const raydiumInstructions = tx.instructions.filter((i) => i.result.kind !== "not-raydium");
  const errorMessage = explainError(tx);
  const diffs = computeBalanceDiffs(tx);

  return (
    <div>
      <div className="stat-cards" style={{ marginBottom: 16 }}>
        <div className="stat-card">
          <div className="stat-label">Status</div>
          <div className="stat-value" style={{ color: tx.err ? "var(--destructive)" : "var(--primary)" }}>
            {tx.err ? "Failed" : "Success"}
          </div>
        </div>
        <div className="stat-card">
          <div className="stat-label">Slot</div>
          <div className="stat-value">{tx.slot}</div>
        </div>
        <div className="stat-card">
          <div className="stat-label">Block time</div>
          <div className="stat-value" style={{ fontSize: 13 }}>
            {tx.blockTime ? new Date(tx.blockTime * 1000).toISOString() : "unknown"}
          </div>
        </div>
        <div className="stat-card">
          <div className="stat-label">Raydium instructions</div>
          <div className="stat-value">{raydiumInstructions.length}</div>
        </div>
      </div>

      {errorMessage && <p className="status-line error" style={{ textAlign: "left", padding: "0 0 16px" }}>{errorMessage}</p>}

      {raydiumInstructions.length === 0 ? (
        <p className="chart-empty">
          No Raydium program instructions found in this transaction.
        </p>
      ) : (
        <div className="chart-wrap" style={{ display: "flex", flexDirection: "column", gap: 12 }}>
          {raydiumInstructions.map((ix, i) => (
            <InstructionRow key={i} ix={ix} tx={tx} />
          ))}
        </div>
      )}

      <h2 style={{ fontSize: 14, margin: "24px 0 8px" }}>Balance changes</h2>
      <div className="chart-wrap">
        <BalanceDiff diffs={diffs} />
      </div>
    </div>
  );
}
