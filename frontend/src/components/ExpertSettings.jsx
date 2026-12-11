import { Check, ChevronDown, RotateCcw } from "lucide-react";
import { portraitCredits } from "../models";
import { ModelMark } from "./ModelMark";

export default function ExpertSettings({
  config,
  selected,
  setSelected,
  settings,
  setSettings,
  busy,
}) {
  function change(id, key, value) {
    setSettings((previous) => ({
      ...previous,
      [id]: { ...previous[id], [key]: value },
    }));
  }
  return (
    <div className="member-list expert-list">
      <p className="personality-disclaimer">AI perspectives inspired by public ideas. These are not the real people or their endorsements.</p>
      {(config?.experts || []).map((expert) => {
        const current = { ...expert, ...settings[expert.id] };
        return (
          <section className="expert-card" key={expert.id}>
            <label
              className={`member-row ${selected.includes(expert.id) ? "is-selected" : ""}`}
            >
              <ModelMark model={expert.id} />
              <span>
                <strong>{expert.name}</strong>
                <small>{expert.subtitle}</small>
              </span>
              <input
                type="checkbox"
                aria-label={`Include ${expert.name}`}
                checked={selected.includes(expert.id)}
                disabled={busy}
                onChange={() =>
                  setSelected(
                    selected.includes(expert.id)
                      ? selected.filter((id) => id !== expert.id)
                      : [...selected, expert.id],
                  )
                }
              />
              <span className="custom-check">
                {selected.includes(expert.id) && <Check size={12} />}
              </span>
            </label>
            <details className="personality-editor">
              <summary>
                Personality & model
                <ChevronDown size={12} />
              </summary>
            <div className="expert-parameters">
              <span>{current.model}</span>
              <span>
                T {current.temperature.toFixed(2)} · p{" "}
                {current.top_p.toFixed(2)}
              </span>
            </div>
              <p>{expert.description}</p>
              <label htmlFor={`model-${expert.id}`}>Local model</label>
              <select
                id={`model-${expert.id}`}
                aria-label={`${expert.name} local model`}
                value={current.model}
                disabled={busy || !config.local_models?.length}
                onChange={(event) =>
                  change(expert.id, "model", event.target.value)
                }
              >
                {(config.local_models || []).map((model) => (
                  <option key={model} value={model}>
                    {model}
                  </option>
                ))}
              </select>
              <label htmlFor={`prompt-${expert.id}`}>
                Personality system prompt
              </label>
              <textarea
                id={`prompt-${expert.id}`}
                aria-label={`${expert.name} personality prompt`}
                value={current.system_prompt}
                minLength={20}
                maxLength={12000}
                rows={6}
                disabled={busy}
                onChange={(event) =>
                  change(expert.id, "system_prompt", event.target.value)
                }
              />
              <label htmlFor={`temperature-${expert.id}`}>
                Temperature <output>{current.temperature.toFixed(2)}</output>
              </label>
              <input
                id={`temperature-${expert.id}`}
                aria-label={`${expert.name} temperature`}
                type="range"
                min="0"
                max="1.5"
                step="0.05"
                value={current.temperature}
                disabled={busy}
                onChange={(event) =>
                  change(expert.id, "temperature", Number(event.target.value))
                }
              />
              <label htmlFor={`top-p-${expert.id}`}>
                Top-p <output>{current.top_p.toFixed(2)}</output>
              </label>
              <input
                id={`top-p-${expert.id}`}
                aria-label={`${expert.name} top-p`}
                type="range"
                min="0.05"
                max="1"
                step="0.05"
                value={current.top_p}
                disabled={busy}
                onChange={(event) =>
                  change(expert.id, "top_p", Number(event.target.value))
                }
              />
              <button
                type="button"
                className="quiet-button"
                disabled={busy}
                onClick={() =>
                  setSettings((previous) => ({
                    ...previous,
                    [expert.id]: {
                      model: config.local_models.includes(expert.model)
                        ? expert.model
                        : config.local_models[0] || expert.model,
                      system_prompt: expert.system_prompt,
                      temperature: expert.temperature,
                      top_p: expert.top_p,
                    },
                  }))
                }
              >
                <RotateCcw size={12} />
                Reset personality
              </button>
            </details>
          </section>
        );
      })}
      <p className="personality-note">
        Different prompts and sampling settings encourage different
        perspectives. They do not guarantee independent reasoning or factual
        accuracy.
      </p>
      <details className="portrait-credits">
        <summary>Portrait sources</summary>
        {portraitCredits.map((credit) => (
          <p key={credit.name}>
            <a href={credit.source} target="_blank" rel="noreferrer">{credit.name}</a>
            {": "}{credit.author}. <a href={credit.licenseUrl} target="_blank" rel="noreferrer">{credit.license}</a>.
            {" "}{credit.note}
          </p>
        ))}
      </details>
    </div>
  );
}
