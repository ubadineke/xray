import { useState } from "react";
import type { DecodedTick } from "../../lib/tickMath";

interface Props {
  ticks: DecodedTick[];
}

export function RawTickData({ ticks }: Props) {
  const [open, setOpen] = useState(false);
  const sorted = [...ticks].sort((a, b) => a.tick - b.tick);

  return (
    <div className="raw-tick-data">
      <button type="button" className="raw-toggle" onClick={() => setOpen((o) => !o)}>
        {open ? "▾" : "▸"} View raw tick data ({sorted.length} initialized ticks)
      </button>
      {open && (
        <div className="raw-tick-table-wrap">
          <table className="raw-tick-table">
            <thead>
              <tr>
                <th>tick</th>
                <th>liquidityNet</th>
                <th>liquidityGross</th>
                <th>orderPhase</th>
                <th>ordersAmount</th>
                <th>partFilledOrdersRemaining</th>
              </tr>
            </thead>
            <tbody>
              {sorted.map((t) => (
                <tr key={t.tick}>
                  <td>{t.tick}</td>
                  <td>{t.liquidityNet.toString()}</td>
                  <td>{t.liquidityGross.toString()}</td>
                  <td>{t.orderPhase.toString()}</td>
                  <td>{t.ordersAmount.toString()}</td>
                  <td>{t.partFilledOrdersRemaining.toString()}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
