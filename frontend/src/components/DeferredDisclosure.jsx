import { Region } from "./Region";
import { createElement, useState } from "react";

// Keep closed analysis tools out of the module graph until the user needs them.
export default function DeferredDisclosure({ tool: Tool, title, regionName, className, hint, initiallyActive = false, ...props }) {
  const [active, setActive] = useState(initiallyActive);
  if (active) return createElement(Tool, { ...props, initialOpen: !initiallyActive });
  return <Region className={className} label={regionName}>
    <button className="secondary-button" aria-expanded={false} onClick={() => setActive(true)}>{title}</button>
    {hint && <p className="reality-hint">{hint}</p>}
  </Region>;
}
