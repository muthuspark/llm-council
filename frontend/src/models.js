const experts = {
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
