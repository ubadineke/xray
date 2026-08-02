import { useState } from "react";
import { ENDPOINTS, diffSchema, type SchemaMismatch } from "../../lib/requestInspector";

export function RequestInspector() {
  const [endpointId, setEndpointId] = useState(ENDPOINTS[0].id);
  const endpoint = ENDPOINTS.find((e) => e.id === endpointId) ?? ENDPOINTS[0];

  const [params, setParams] = useState<Record<string, string>>(
    Object.fromEntries(endpoint.paramFields.map((f) => [f.name, f.defaultValue]))
  );
  const [response, setResponse] = useState<unknown>(null);
  const [mismatches, setMismatches] = useState<SchemaMismatch[] | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleEndpointChange = (id: string) => {
    const next = ENDPOINTS.find((e) => e.id === id) ?? ENDPOINTS[0];
    setEndpointId(id);
    setParams(Object.fromEntries(next.paramFields.map((f) => [f.name, f.defaultValue])));
    setResponse(null);
    setMismatches(null);
    setError(null);
  };

  const handleFire = async () => {
    setLoading(true);
    setError(null);
    setResponse(null);
    setMismatches(null);
    try {
      const url = endpoint.buildUrl(params);
      const res = await fetch(url);
      const json = await res.json();
      setResponse(json);
      const forDiff = endpoint.extractForDiff(json);
      if (forDiff) {
        setMismatches(diffSchema(forDiff, endpoint.documentedFields));
      } else {
        setMismatches([]);
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setLoading(false);
    }
  };

  return (
    <div>
      <div className="search-bar" style={{ flexWrap: "wrap" }}>
        <label className="sr-only" htmlFor="endpoint-select">
          Endpoint
        </label>
        <select
          id="endpoint-select"
          className="search-input"
          style={{ flex: "0 0 auto", minWidth: 280 }}
          value={endpointId}
          onChange={(e) => handleEndpointChange(e.target.value)}
        >
          {ENDPOINTS.map((e) => (
            <option key={e.id} value={e.id}>
              {e.label}
            </option>
          ))}
        </select>
        <button type="button" className="search-submit" onClick={handleFire} disabled={loading}>
          {loading ? "Firing..." : "Fire request"}
        </button>
      </div>

      <p className="app-subtitle" style={{ marginBottom: 16 }}>
        {endpoint.description} — diffed against documented shape <code>{endpoint.documentedSchemaLabel}</code>
      </p>

      <div className="pair-inputs" style={{ marginBottom: 16, flexWrap: "wrap" }}>
        {endpoint.paramFields.map((f) => (
          <div key={f.name} style={{ flex: "1 1 200px" }}>
            <label className="sr-only" htmlFor={`param-${f.name}`}>
              {f.label}
            </label>
            <input
              id={`param-${f.name}`}
              className="search-input"
              type="text"
              autoComplete="off"
              placeholder={f.label}
              value={params[f.name] ?? ""}
              onChange={(e) => setParams((p) => ({ ...p, [f.name]: e.target.value }))}
            />
          </div>
        ))}
      </div>

      {error && <p className="status-line error">Error: {error}</p>}

      {mismatches && (
        <div className="chart-wrap" style={{ marginBottom: 16 }}>
          <p className="chart-scale-note" style={{ marginBottom: 12 }}>
            Schema check ({mismatches.length} mismatch{mismatches.length === 1 ? "" : "es"})
          </p>
          {mismatches.length === 0 ? (
            <p className="body">No mismatch found — live response matches the documented shape.</p>
          ) : (
            <ul style={{ margin: 0, paddingLeft: 20 }}>
              {mismatches.map((m, i) => (
                <li key={i} className="body" style={{ marginBottom: 6 }}>
                  <code>{m.kind}</code> — {m.detail}
                </li>
              ))}
            </ul>
          )}
        </div>
      )}

      {response !== null && (
        <div>
          <p className="chart-scale-note">Raw response</p>
          <pre
            className="mono raw-tick-table-wrap"
            style={{ padding: 12, fontSize: 11, maxHeight: 320, margin: 0 }}
          >
            {JSON.stringify(response, null, 2)}
          </pre>
        </div>
      )}
    </div>
  );
}
