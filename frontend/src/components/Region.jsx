import { createContext, createElement, useContext } from "react";

const RegionContext = createContext("");

export function RegionScope({ label, children }) {
  const parent = useContext(RegionContext);
  return <RegionContext.Provider value={parent ? `${parent}, ${label}` : label}>{children}</RegionContext.Provider>;
}

export function Region({ as = "section", label, children, ...props }) {
  const scope = useContext(RegionContext);
  return createElement(as, { ...props, "aria-label": scope ? `${label}, ${scope}` : label }, children);
}
