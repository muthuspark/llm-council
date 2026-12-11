import { Region } from "./Region";
import { useEffect, useState } from "react";
import { api } from "../api";
const states = { due: "Review due", upcoming: "Upcoming", reconsider: "Needs reconsideration", closed: "Closed" };

export default function DecisionQueue({ revision, busy, onSelect }) {
  const [open, setOpen] = useState(false);
  const [data, setData] = useState(null);
  const [error, setError] = useState("");
  const [reload, setReload] = useState(0);
  const [filter, setFilter] = useState("open");
  useEffect(() => {
    let active = true;
    api.listCommitments().then(result => {
      if (!Array.isArray(result?.items) || typeof result.today !== "string") throw new Error("Could not read the decision queue. Refresh to try again.");
      if (active) { setData(result); setError(""); } })
      .catch(err => { if (active) setError(err.message); });
    return () => { active = false; };
  }, [revision, reload, open]);
  const attention = data?.items.filter(i => ["due", "reconsider"].includes(i.state)).length || 0;
  return <Region className="decision-queue" label="Decision review queue">
    <button className="secondary-button" aria-expanded={open} onClick={() => setOpen(!open)}>
      Decision review queue{attention ? ` · ${attention} need attention` : ""}
    </button>
    {open && <>
      <h3>Bring decisions back to reality</h3>
      <p>Review your commitments across conversations. Dates use the UTC calendar; this queue refreshes when opened. No background reminders are sent.</p>
      <label>Show decisions<select aria-label="Show decisions" value={filter} onChange={e => setFilter(e.target.value)}>
        <option value="open">All open</option><option value="attention">Need attention</option><option value="closed">Closed</option><option value="all">All decisions</option>
      </select></label>
      <button className="secondary-button" onClick={() => setReload(n => n + 1)}>Refresh decision queue</button>
      {error && <p role="alert">{error}</p>}
      {!data && !error && <p role="status">Loading saved decisions…</p>}
      {data && <>
        <p className="reality-hint">As of {data.today} (UTC). {data.items.length} saved decisions.</p>
        {!data.items.some(i => filter === "all" || (filter === "closed" ? i.state === "closed" : filter === "attention" ? ["due", "reconsider"].includes(i.state) : i.state !== "closed")) && <p>No decisions in this view. Use “Commit to a decision” below a completed council answer to save your next action and review date.</p>}
        {data.items.filter(i => filter === "all" || (filter === "closed" ? i.state === "closed" : filter === "attention" ? ["due", "reconsider"].includes(i.state) : i.state !== "closed")).map(item => <article className="commitment-queue-item" key={item.id}>
          <strong>{item.choice}</strong><span>{states[item.state]}{item.review_on ? ` · ${item.review_on}` : ""}</span>
          <p>{item.owner}: {item.action}</p><p><strong>Reconsider if:</strong> {item.tripwire}</p>
          <button className="secondary-button" disabled={busy} onClick={() => onSelect(item.conversation_id, item.id)}>Open decision in {item.title}</button>
        </article>)}
      </>}
    </>}
  </Region>;
}

