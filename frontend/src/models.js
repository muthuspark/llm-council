import portraits from "./portraits.json";

const experts = {
  "elon-musk": { name: "Elon Musk", lens: "First principles & ambitious ideas", mark: "EM" },
  "marie-curie": { name: "Marie Curie", lens: "Evidence & careful experiments", mark: "MC" },
  "mahatma-gandhi": { name: "Mahatma Gandhi", lens: "Ethics & human dignity", mark: "MG" },
  "charlie-munger": { name: "Charlie Munger", lens: "Judgment & long-term consequences", mark: "CM" },
  "benjamin-franklin": { name: "Benjamin Franklin", lens: "Practical synthesis & common ground", mark: "BF" },
  analyst: { name: "Analyst", lens: "Evidence & first principles", mark: "A" },
  skeptic: {
    name: "Skeptic",
    lens: "Counterarguments & failure modes",
    mark: "S",
  },
  inventor: {
    name: "Inventor",
    lens: "Alternatives & unexpected connections",
    mark: "I",
  },
  pragmatist: {
    name: "Pragmatist",
    lens: "Constraints & practical next steps",
    mark: "P",
  },
  moderator: { name: "Moderator", lens: "Balanced synthesis", mark: "M" },
};
export const modelName = (id = "") =>
  experts[id]?.name || id.split("/").slice(1).join("/") || id;
export const perspectiveName = (id = "") =>
  experts[id]?.lens || "Archived answer";
export const expertMark = (id = "") => experts[id]?.mark || "?";

export const expertPortrait = (id = "") => portraits[id];
export const portraitCredits = Object.values(portraits);
