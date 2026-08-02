import { useState } from "react";
import { fetchAndDecodeTransaction, type DecodedTransaction } from "../../lib/txDecode";
import { TxSearchBar } from "./TxSearchBar";
import { DecodedSummary } from "./DecodedSummary";
import { RequestInspector } from "./RequestInspector";

type Mode = "decode" | "request";

export function TxDecoderPage() {
  const [mode, setMode] = useState<Mode>("decode");
  const [tx, setTx] = useState<DecodedTransaction | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSearch = async (signature: string) => {
    setLoading(true);
    setError(null);
    setTx(null);
    try {
      const result = await fetchAndDecodeTransaction(signature);
      setTx(result);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setLoading(false);
    }
  };

  return (
    <div>
      <nav className="tabs" style={{ marginBottom: 16 }}>
        <button
          type="button"
          className={mode === "decode" ? "tab-btn active" : "tab-btn"}
          onClick={() => setMode("decode")}
        >
          Decode Transaction
        </button>
        <button
          type="button"
          className={mode === "request" ? "tab-btn active" : "tab-btn"}
          onClick={() => setMode("request")}
        >
          Request Inspector
        </button>
      </nav>

      {mode === "decode" ? (
        <>
          <TxSearchBar onSearch={handleSearch} loading={loading} />

          {loading && <p className="status-line">Fetching and decoding transaction from mainnet-beta...</p>}
          {error && <p className="status-line error">Error: {error}</p>}
          {!loading && !error && !tx && (
            <p className="chart-empty">Paste a mainnet-beta transaction signature above to decode it.</p>
          )}

          {tx && <DecodedSummary tx={tx} />}
        </>
      ) : (
        <RequestInspector />
      )}
    </div>
  );
}
