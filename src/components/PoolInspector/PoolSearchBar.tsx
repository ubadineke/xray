import { useState } from "react";

interface Props {
  onSearchAddress: (address: string) => void;
  onSearchPair: (mint1: string, mint2: string) => void;
  loading: boolean;
}

export function PoolSearchBar({ onSearchAddress, onSearchPair, loading }: Props) {
  const [mode, setMode] = useState<"address" | "pair">("address");
  const [address, setAddress] = useState("");
  const [mint1, setMint1] = useState("");
  const [mint2, setMint2] = useState("");

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (mode === "address") {
      if (address.trim()) onSearchAddress(address.trim());
    } else {
      if (mint1.trim() && mint2.trim()) onSearchPair(mint1.trim(), mint2.trim());
    }
  };

  return (
    <form className="search-bar" onSubmit={handleSubmit}>
      <div className="search-mode-toggle">
        <button
          type="button"
          className={mode === "address" ? "mode-btn active" : "mode-btn"}
          onClick={() => setMode("address")}
        >
          Pool address
        </button>
        <button
          type="button"
          className={mode === "pair" ? "mode-btn active" : "mode-btn"}
          onClick={() => setMode("pair")}
        >
          Token pair
        </button>
      </div>

      {mode === "address" ? (
        <>
          <label className="sr-only" htmlFor="pool-address-input">
            CLMM pool address
          </label>
          <input
            id="pool-address-input"
            className="search-input"
            type="text"
            autoComplete="off"
            placeholder="CLMM pool address..."
            value={address}
            onChange={(e) => setAddress(e.target.value)}
          />
        </>
      ) : (
        <div className="pair-inputs">
          <label className="sr-only" htmlFor="mint-a-input">
            Mint A address
          </label>
          <input
            id="mint-a-input"
            className="search-input"
            type="text"
            autoComplete="off"
            placeholder="Mint A address..."
            value={mint1}
            onChange={(e) => setMint1(e.target.value)}
          />
          <label className="sr-only" htmlFor="mint-b-input">
            Mint B address
          </label>
          <input
            id="mint-b-input"
            className="search-input"
            type="text"
            autoComplete="off"
            placeholder="Mint B address..."
            value={mint2}
            onChange={(e) => setMint2(e.target.value)}
          />
        </div>
      )}

      <button type="submit" className="search-submit" disabled={loading}>
        {loading ? "Loading..." : "Inspect"}
      </button>
    </form>
  );
}
