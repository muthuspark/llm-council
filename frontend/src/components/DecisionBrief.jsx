export default function DecisionBrief({ value, onChange, busy }) {
  const updateOption = (i, name) =>
    onChange({
      ...value,
      options: value.options.map((o, n) => (n === i ? name : o)),
    });
  const updateCriterion = (i, update) =>
    onChange({
      ...value,
      criteria: value.criteria.map((c, n) =>
        n === i ? { ...c, ...update } : c,
      ),
    });
  return (
    <fieldset className="decision-brief" disabled={busy}>
      <legend><h2>Set up a decision</h2></legend>
      <p>
        Compare real alternatives, including doing nothing. Name criteria so a
        higher score always means a better outcome. Describe good performance
        concretely.
      </p>
      <div className="decision-fields">
        <div>
          <h3>Your options</h3>
          {value.options.map((option, i) => (
            <div className="decision-field" key={i}>
              <label htmlFor={`decision-option-${i}`}>Option {i + 1}</label>
              <div className="decision-input-row">
                <input
                  id={`decision-option-${i}`}
                  value={option}
                  maxLength={240}
                  placeholder={
                    i ? "e.g. Build in-house" : "e.g. Keep the current tool"
                  }
                  onChange={(e) => updateOption(i, e.target.value)}
                />
                {value.options.length > 2 && (
                  <button
                    type="button"
                    className="quiet-button"
                    aria-label={`Remove option ${i + 1}`}
                    onClick={() =>
                      onChange({
                        ...value,
                        options: value.options.filter((_, n) => n !== i),
                      })
                    }
                  >
                    Remove
                  </button>
                )}
              </div>
            </div>
          ))}
          {value.options.length < 4 && (
            <button
              type="button"
              className="quiet-button"
              onClick={() =>
                onChange({ ...value, options: [...value.options, ""] })
              }
            >
              Add option
            </button>
          )}
        </div>
        <div>
          <h3>What matters to you</h3>
          {value.criteria.map((criterion, i) => (
            <div className="decision-field" key={i}>
              <label htmlFor={`decision-criterion-${i}`}>
                Criterion {i + 1}
              </label>
              <div className="decision-input-row">
                <input
                  id={`decision-criterion-${i}`}
                  value={criterion.name}
                  maxLength={160}
                  placeholder={
                    i ? "e.g. Shorter time to launch" : "e.g. Lower total cost"
                  }
                  onChange={(e) => updateCriterion(i, { name: e.target.value })}
                />
                <label className="sr-only" htmlFor={`decision-weight-${i}`}>
                  Priority for criterion {i + 1}
                </label>
                <input
                  className="decision-weight"
                  id={`decision-weight-${i}`}
                  type="number"
                  min="0"
                  max="10"
                  value={criterion.weight}
                  onChange={(e) =>
                    updateCriterion(i, {
                      weight: Math.min(
                        10,
                        Math.max(0, Math.round(Number(e.target.value))),
                      ),
                    })
                  }
                />
                {value.criteria.length > 2 && (
                  <button
                    type="button"
                    className="quiet-button"
                    aria-label={`Remove criterion ${i + 1}`}
                    onClick={() =>
                      onChange({
                        ...value,
                        criteria: value.criteria.filter((_, n) => n !== i),
                      })
                    }
                  >
                    Remove
                  </button>
                )}
              </div>
              <label className="decision-minimum">
                Required minimum for criterion {i + 1}
                <select
                  aria-label={`Required minimum for criterion ${i + 1}`}
                  value={criterion.minimum ?? ""}
                  onChange={(e) => updateCriterion(i, { minimum: e.target.value === "" ? null : Number(e.target.value) })}
                >
                  <option value="">No minimum, trade-off only</option>
                  {[1, 2, 3, 4, 5].map((n) => (
                    <option key={n} value={n}>{n}/5: {["", "Poor", "Weak", "Adequate", "Good", "Excellent"][n]} or better</option>
                  ))}
                </select>
              </label>
            </div>
          ))}
          {value.criteria.length < 5 && (
            <button
              type="button"
              className="quiet-button"
              onClick={() =>
                onChange({
                  ...value,
                  criteria: [...value.criteria, { name: "", weight: 5 }],
                })
              }
            >
              Add criterion
            </button>
          )}
          <p className="subtle">
            Priority: 0 excludes a criterion, 10 matters most. These are
            trade-offs. Required minima below cannot be offset by other strengths.
          </p>
        </div>
      </div>
      <p>
        Define each minimum concretely in your question (for example, “Adequate affordability means total cost under $500/month”). Any below-minimum expert rating blocks the option; unknowns need evidence. These gates assess model judgments, not verified compliance.
        Describe the decision and known facts in your question below. Add source
        material in Evidence brief. Drafts stay in this browser.
      </p>
    </fieldset>
  );
}
