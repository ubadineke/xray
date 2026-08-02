import { useState } from "react";
import type { FlatInstruction } from "../../lib/txDecode";

interface Props {
  ix: FlatInstruction;
}

export function RawInstructionView({ ix }: Props) {
  const [open, setOpen] = useState(false);
  return (
    <div>
      <button type="button" className="raw-toggle" onClick={() => setOpen((o) => !o)}>
        {open ? "▾" : "▸"} raw instruction data ({ix.data.length} bytes)
      </button>
      {open && (
        <pre
          className="mono"
          style={{
            margin: 0,
            padding: 10,
            fontSize: 11,
            overflowX: "auto",
            border: "1px solid var(--border)",
            borderTop: "none",
            borderRadius: "0 0 var(--radius) var(--radius)",
          }}
        >
          {ix.dataBase58}
        </pre>
      )}
    </div>
  );
}
