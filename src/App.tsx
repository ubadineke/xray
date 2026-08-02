import { useState } from "react";
import { PoolInspectorPage } from "./components/PoolInspector/PoolInspectorPage";
import { TxDecoderPage } from "./components/TxDecoder/TxDecoderPage";

type Tab = "pool" | "tx";

function App() {
  const [tab, setTab] = useState<Tab>("pool");

  return (
    <div className="app">
      <header className="app-header">
        <h1 className="app-title">Raydium X-Ray</h1>
        <p className="app-subtitle">
          Independent, open-source tool. Not affiliated with Raydium. Read-only, live mainnet-beta data.
        </p>
      </header>

      <nav className="tabs">
        <button
          type="button"
          className={tab === "pool" ? "tab-btn active" : "tab-btn"}
          onClick={() => setTab("pool")}
        >
          Pool Inspector
        </button>
        <button
          type="button"
          className={tab === "tx" ? "tab-btn active" : "tab-btn"}
          onClick={() => setTab("tx")}
        >
          Transaction Decoder
        </button>
      </nav>

      {tab === "pool" ? <PoolInspectorPage /> : <TxDecoderPage />}
    </div>
  );
}

export default App;
