import type { TokenBalanceDiff } from "../../lib/txDecode";

interface Props {
  diffs: TokenBalanceDiff[];
}

export function BalanceDiff({ diffs }: Props) {
  if (diffs.length === 0) {
    return <p className="chart-empty">No token balance changes found for this transaction.</p>;
  }

  return (
    <div className="raw-tick-table-wrap" style={{ maxHeight: 240 }}>
      <table className="raw-tick-table">
        <thead>
          <tr>
            <th>owner</th>
            <th>mint</th>
            <th>before</th>
            <th>after</th>
            <th>change</th>
          </tr>
        </thead>
        <tbody>
          {diffs.map((d, i) => (
            <tr key={i}>
              <td>{d.owner.slice(0, 4)}...{d.owner.slice(-4)}</td>
              <td>{d.mint.slice(0, 4)}...{d.mint.slice(-4)}</td>
              <td>{d.pre.toLocaleString(undefined, { maximumFractionDigits: d.decimals })}</td>
              <td>{d.post.toLocaleString(undefined, { maximumFractionDigits: d.decimals })}</td>
              <td style={{ color: d.delta >= 0 ? "var(--primary)" : "var(--destructive)" }}>
                {d.delta >= 0 ? "+" : ""}
                {d.delta.toLocaleString(undefined, { maximumFractionDigits: d.decimals })}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
