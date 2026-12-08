export function EvidenceRecord({ sources, scope, audit }) {
  const invalid = audit?.references.filter((ref) => !ref.valid) || [];
  return (
    <div className="evidence-record" aria-label="Evidence used for this answer">
      <strong>
        {sources.length
          ? "Evidence used for this answer"
          : "No sources in this answer’s brief"}
      </strong>
      <p>
        These are the exact saved sources shared with the experts. Passage links
        check location, not whether a claim is true or supported.
      </p>
      {audit?.missing && (
        <p className="inline-warning">
          The synthesis includes no passage citations. Treat its
          source-dependent claims as untraced.
        </p>
      )}
      {invalid.length > 0 && (
        <p className="inline-warning">
          Unresolved citations:{" "}
          {[...new Set(invalid.map((r) => r.citation))].join(", ")}. These
          references do not exist in the saved brief.
        </p>
      )}
      {sources.map((source) => (
        <details key={source.id} className="source-record">
          <summary>
            {source.id} · {source.title}
          </summary>
          <ol>
            {source.text.split("\n").map((line, i) => (
              <li key={i} id={`${scope}-${source.id}-L${i + 1}`} tabIndex={-1}>
                <span className="source-line-number">L{i + 1}</span>
                <span>{line || "\u00a0"}</span>
              </li>
            ))}
          </ol>
        </details>
      ))}
    </div>
  );
}
