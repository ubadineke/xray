import { useState } from "react";
import { isSignatureFormat } from "../../lib/txDecode";

interface Props {
  onSearch: (signature: string) => void;
  loading: boolean;
}

export function TxSearchBar({ onSearch, loading }: Props) {
  const [signature, setSignature] = useState("");
  const [touched, setTouched] = useState(false);

  const trimmed = signature.trim();
  const isValid = trimmed.length === 0 || isSignatureFormat(trimmed);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setTouched(true);
    if (trimmed && isSignatureFormat(trimmed)) onSearch(trimmed);
  };

  return (
    <form className="search-bar" onSubmit={handleSubmit}>
      <label className="sr-only" htmlFor="tx-signature-input">
        Transaction signature
      </label>
      <input
        id="tx-signature-input"
        className="search-input"
        type="text"
        autoComplete="off"
        placeholder="Transaction signature (base58)..."
        value={signature}
        onChange={(e) => setSignature(e.target.value)}
        onBlur={() => setTouched(true)}
        aria-invalid={touched && !isValid}
      />
      <button type="submit" className="search-submit" disabled={loading}>
        {loading ? "Decoding..." : "Decode"}
      </button>
      {touched && !isValid && (
        <p className="status-line error" style={{ padding: 0, flexBasis: "100%" }}>
          Doesn't look like a base58 transaction signature.
        </p>
      )}
    </form>
  );
}
