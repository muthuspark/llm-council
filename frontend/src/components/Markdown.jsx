import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { useEvidence, citationMarkdown } from "../evidence";

export function Markdown({ children }) {
  const evidence = useEvidence();
  return (
    <div className="prose">
      <ReactMarkdown
        remarkPlugins={[remarkGfm]}
        components={{
          a: ({ href, children }) => (
            <a
              href={href}
              onClick={(event) => {
                if (!evidence || !href?.startsWith(`#${evidence.scope}-`))
                  return;
                const target = document.getElementById(href.slice(1));
                if (!target) return;
                event.preventDefault();
                target.closest("details").open = true;
                target.scrollIntoView({ block: "center" });
                target.focus({ preventScroll: true });
              }}
            >
              {children}
            </a>
          ),
        }}
      >
        {citationMarkdown(children || "", evidence)}
      </ReactMarkdown>
    </div>
  );
}
