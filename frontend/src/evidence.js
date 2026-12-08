import { createContext, useContext } from "react";
export const EvidenceContext = createContext(null);
export const useEvidence = () => useContext(EvidenceContext);
export function citationMarkdown(text, evidence) {
  if (!evidence) return text;
  return text.replace(
    /\[(S\d+):L(\d+)(?:-L?(\d+))?(?::[^\]\n]{0,500})?\]/g,
    (token, id, first, last) => {
      const source = evidence.sources.find((s) => s.id === id);
      const start = Number(first),
        end = Number(last || first);
      if (
        !source ||
        start < 1 ||
        end < start ||
        end > source.text.split("\n").length
      )
        return `${token} (unresolved reference)`;
      return `[${token.slice(1, -1)}](#${evidence.scope}-${id}-L${start})`;
    },
  );
}
