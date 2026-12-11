import { ChevronDown, Check } from "lucide-react";
import { ModelMark } from "./ModelMark";
import { modelName } from "../models";

export default function CouncilIntro({ config, selected, chairman, onChange, onSettings, busy }) {
  const people = config?.experts || [];
  if (!people.length) return null;
  return (
    <details className="council-intro">
      <summary>
        <span className="council-faces" aria-hidden="true">
          {selected.slice(0, 4).map(id => <ModelMark key={id} model={id} small />)}
        </span>
        <span>{selected.length ? `${selected.length} perspectives for your question` : "Choose your council"}<small>Meet your council</small></span>
        <ChevronDown size={16} aria-hidden="true" />
      </summary>
      <div className="council-intro-content">
        <p>Different ways of thinking. You choose who takes part.</p>
        <fieldset disabled={busy}>
          <legend className="sr-only">Choose perspectives for your question</legend>
          {people.map(person => (
            <label className="council-person" key={person.id}>
              <ModelMark model={person.id} />
              <span><strong>{person.name}</strong><small>{person.subtitle}</small></span>
              <input type="checkbox" aria-label={`Invite ${person.name}`} checked={selected.includes(person.id)}
                onChange={() => onChange(selected.includes(person.id) ? selected.filter(id => id !== person.id) : [...selected, person.id])} />
              <span className={`person-invited ${selected.includes(person.id) ? "selected" : ""}`} aria-hidden="true">
                {selected.includes(person.id) && <Check size={13} />}
              </span>
            </label>
          ))}
        </fieldset>
        {selected.length === 0 && <p className="inline-warning">Choose at least one perspective before asking.</p>}
        <p className="council-host"><ModelMark model={chairman} small /><span>{modelName(chairman)} brings the advice together.</span></p>
        <div className="council-intro-footer">
          <p>AI interpretations of public ideas, not the real people.</p>
          <button type="button" className="quiet-button" onClick={onSettings}>Advanced settings</button>
        </div>
      </div>
    </details>
  );
}
