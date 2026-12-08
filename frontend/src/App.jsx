import Forecasts, { ForecastLedger } from "./components/Forecasts";
import DecisionCommitments, { DecisionQueue } from "./components/DecisionCommitments";
import DecisionRobustness from "./components/DecisionRobustness";
import DecisionAlignment from "./components/DecisionAlignment";
import EvidenceTriage from "./components/EvidenceTriage";
import { DecisionRevisionForm } from "./components/DecisionRevision";
import { useEffect, useRef, useState } from "react";
import {
  ArrowUp,
  ArrowUpRight,
  ChevronDown,
  ChevronRight,
  CircleHelp,
  Download,
  FlaskConical,
  History,
  Menu,
  MessageSquare,
  Moon,
  MoreHorizontal,
  PanelRightClose,
  Plus,
  Search,
  Settings2,
  ShieldCheck,
  Square,
  Sun,
  Trash2,
  X,
  Pencil,
  Lightbulb,
  Code2,
  Scale,
  ExternalLink,
} from "lucide-react";
import CouncilResult, { Markdown, ModelMark } from "./components/CouncilResult";
import AlternativePaths, {
  ForkAnswer,
  PathSnapshots,
} from "./components/AlternativePaths";
import CouncilInterview, { InterviewRecord } from "./components/CouncilInterview";
import ExpertSettings from "./components/ExpertSettings";
import CouncilMemory, { SaveLesson } from "./components/CouncilMemory";
import EvidenceBrief from "./components/EvidenceBrief";
import RealityChecks from "./components/RealityChecks";
import DecisionBrief from "./components/DecisionBrief";
import { decisionError, emptyDecision } from "./decision";
import { modelName } from "./models";
import { api } from "./api";
import "./App.css";

function stored(key, fallback) {
  try {
    return JSON.parse(localStorage.getItem(key)) ?? fallback;
  } catch {
    return fallback;
  }
}
const starterPrompts = [
  {
    icon: <Scale size={18} />,
    title: "Compare options in Decision Lab",
    category: "STRATEGY",
    prompt:
      "Help me make a difficult decision. Ask me about the options, constraints, and what matters most, then compare the trade-offs.",
  },
  {
    icon: <Code2 size={18} />,
    title: "Find the strongest approach",
    category: "ENGINEERING",
    prompt:
      "I want to compare technical approaches to a problem. Ask me what I am building and the constraints before recommending an architecture.",
  },
  {
    icon: <Lightbulb size={18} />,
    title: "See what you might be missing",
    category: "RESEARCH",
    prompt:
      "Help me investigate an idea from multiple perspectives. Ask me for the idea, then identify assumptions, counterarguments, and questions worth exploring.",
  },
];

function Logo({ large = false }) {
  return (
    <span className={`brand-symbol ${large ? "large" : ""}`} aria-hidden="true">
      <span />
      <span />
      <span />
      <span />
    </span>
  );
}

function memoryExport(records = []) {
  return records
    .map(
      (record) =>
        `### Lesson: ${record.title}\n\nApplies when: ${record.applies_when}\n\n${record.lesson}\n\nOriginal record (user-approved, not independently verified):\n\n${JSON.stringify(record.provenance, null, 2)}`,
    )
    .join("\n\n");
}
function exportConversation(conversation) {
  const text = [
    `# ${conversation.title || "Council conversation"}`,
    memoryExport(conversation.memories),
    conversation.fork
      ? `## Path origin\n\n${JSON.stringify(conversation.fork, null, 2)}`
      : "",
    ...(conversation.sources || []).map(
      (s) => `## Working evidence: ${s.id} · ${s.title}\n\n${s.text}`,
    ),
    ...(conversation.experiments || []).map(
      (item) =>
        `## Reality check on answer ${Math.floor(item.source_index / 2) + 1}\n\nSaved: ${item.created_at}\n\nTest: ${item.plan}\n\nSuccess criterion: ${item.criterion}\n\nLatest observations: ${item.outcome || "Not recorded"}`,
    ),
    ...(conversation.forecasts || []).map(record => `## Prospective forecast: ${record.event}\n\nLocked predictions and user-reported outcomes.\n\n${JSON.stringify(record, null, 2)}`),
    ...(conversation.commitments || []).map(record => `## Decision commitment: ${record.choice}\n\nUser decision and reported observations, not verified evidence.\n\n${JSON.stringify(record, null, 2)}`),
    ...conversation.messages.map((message) =>
      message.role === "user"
        ? `## You\n\n${message.content}`
        : `## ${message.metadata?.mode === "reality_check" ? "Reality review" : message.metadata?.mode === "stress_test" ? "Stress-tested recommendation" : "Council synthesis"}${message.metadata?.interrupted ? " (stopped)" : message.metadata?.error ? " (failed)" : ""}\n\n${message.metadata?.interview ? `### Council interview\n\n${JSON.stringify(message.metadata.interview, null, 2)}\n\n` : ""}${message.metadata?.paths ? `### Conclusions compared\n\n${JSON.stringify(message.metadata.paths, null, 2)}\n\n` : ""}${message.metadata?.revision ? `### Decision revision: exact baseline and user reports\n\n${JSON.stringify(message.metadata.revision, null, 2)}\n\n### Calculated revision changes\n\n${JSON.stringify(message.metadata.revision_changes, null, 2)}\n\n` : ""}${message.metadata?.alignment ? `### Stakeholder alignment: saved priorities\n\n${JSON.stringify(message.metadata.alignment, null, 2)}\n\n` : ""}${memoryExport(message.metadata?.memories)}\n\n${message.metadata?.decision ? `### Decision Lab: original brief\n\n${JSON.stringify(message.metadata.decision, null, 2)}\n\n` : ""}${message.metadata?.experiment ? `### Test record reviewed\n\n${JSON.stringify(message.metadata.experiment, null, 2)}\n\n` : ""}${
            message.metadata?.sources
              ?.map(
                (s) =>
                  `### Evidence snapshot: ${s.id} · ${s.title}\n\n${s.text
                    .split("\n")
                    .map((line, i) => `L${i + 1}: ${line}`)
                    .join("\n")}`,
              )
              .join("\n\n") || ""
          }\n\n${message.stage3?.response || "Not completed"}\n\n### ${message.metadata?.mode === "stress_test" ? "Independent objections" : "Model answers"}\n\n${(message.stage1 || []).map((answer) => `#### ${answer.model}\n\n${answer.response}`).join("\n\n")}\n\n### ${message.metadata?.mode === "stress_test" ? "Expert replies" : "Peer reviews"}\n\n${(message.stage2 || []).map((review) => `#### ${review.model}\n\n${review.ranking || review.response}`).join("\n\n")}`,
    ),
  ].join("\n\n");
  const url = URL.createObjectURL(
    new Blob([text], { type: "text/markdown;charset=utf-8" }),
  );
  const link = document.createElement("a");
  link.href = url;
  link.download = `${(conversation.title || "council").replace(/[^a-z0-9]+/gi, "-").toLowerCase()}.md`;
  link.click();
  URL.revokeObjectURL(url);
}

export default function App() {
  const [commitmentRevision, setCommitmentRevision] = useState(0);
  const [forecastRevision, setForecastRevision] = useState(0);
  const [conversations, setConversations] = useState([]);
  const [memoryRevision, setMemoryRevision] = useState(0);
  const [conversation, setConversation] = useState(null);
  const [config, setConfig] = useState(null);
  const [models, setModels] = useState(() =>
    stored("council.local.experts", null),
  );
  const [chairman, setChairman] = useState(() =>
    stored("council.local.chairman", ""),
  );
  const [expertSettings, setExpertSettings] = useState(() =>
    stored("council.local.settings", {}),
  );
  const [draft, setDraft] = useState(() => stored("council.draft", ""));
  const [decisionMode, setDecisionMode] = useState(() =>
    stored("council.decision.mode", false),
  );
  const [decisionDraft, setDecisionDraft] = useState(() =>
    stored("council.decision.draft", emptyDecision),
  );
  useEffect(() => {
    localStorage.setItem("council.decision.mode", JSON.stringify(decisionMode));
    localStorage.setItem(
      "council.decision.draft",
      JSON.stringify(decisionDraft),
    );
  }, [decisionMode, decisionDraft]);
  const [query, setQuery] = useState("");
  const [busy, setBusy] = useState(false);
  const [interviewing, setInterviewing] = useState(false);
  const [savingEvidence, setSavingEvidence] = useState(false);
  const [initializing, setInitializing] = useState(true);
  const [error, setError] = useState("");
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [rename, setRename] = useState(null);
  const [deleting, setDeleting] = useState(false);
  const [theme, setTheme] = useState(() => stored("council.theme", "light"));
  const [elapsed, setElapsed] = useState(0);
  const [helpOpen, setHelpOpen] = useState(false);
  const abortRef = useRef(null);
  const composerRef = useRef(null);
  const searchRef = useRef(null);
  const messagesRef = useRef(null);
  const sendLock = useRef(false);
  const pendingEvidenceConversation = useRef(null);
  const selectionVersion = useRef(0);
  const dialogOpen = rename !== null || deleting || helpOpen;
  const selectedModels = models || config?.council || [];
  const selectedChairman = chairman || config?.chairman || "";

  useEffect(() => {
    let active = true;
    Promise.all([api.config(), api.listConversations()])
      .then(async ([settings, list]) => {
        if (!active) return;
        setConfig(settings);
        localStorage.removeItem("council.models");
        localStorage.removeItem("council.chairman");
        setExpertSettings((previous) =>
          Object.fromEntries(
            (settings.experts || []).map((expert) => {
              const old = previous[expert.id] || {};
              const selectedModel = settings.local_models.includes(old.model)
                ? old.model
                : settings.local_models.includes(expert.model)
                  ? expert.model
                  : settings.local_models[0] || expert.model;
              return [
                expert.id,
                {
                  model: selectedModel,
                  system_prompt: old.system_prompt || expert.system_prompt,
                  temperature: old.temperature ?? expert.temperature,
                  top_p: old.top_p ?? expert.top_p,
                },
              ];
            }),
          ),
        );
        setConversations(list);
        setModels((previous) =>
          previous?.filter((model) => settings.models.includes(model)).length
            ? previous.filter((model) => settings.models.includes(model))
            : settings.council,
        );
        setChairman((previous) =>
          settings.models.includes(previous) ? previous : settings.chairman,
        );
        const id = stored("council.selected", null);
        if (id && list.some((item) => item.id === id)) {
          const saved = await api.getConversation(id);
          if (active) setConversation(saved);
        }
      })
      .catch((err) => {
        if (active) setError(err.message);
      })
      .finally(() => {
        if (active) setInitializing(false);
      });
    return () => {
      active = false;
    };
  }, []);
  useEffect(() => {
    localStorage.setItem(
      "council.local.settings",
      JSON.stringify(expertSettings),
    );
  }, [expertSettings]);
  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    localStorage.setItem("council.theme", JSON.stringify(theme));
  }, [theme]);
  useEffect(() => {
    localStorage.setItem("council.draft", JSON.stringify(draft));
  }, [draft]);
  useEffect(() => {
    if (models)
      localStorage.setItem("council.local.experts", JSON.stringify(models));
  }, [models]);
  useEffect(() => {
    if (chairman)
      localStorage.setItem("council.local.chairman", JSON.stringify(chairman));
  }, [chairman]);
  useEffect(() => {
    function keyboard(event) {
      if ((event.metaKey || event.ctrlKey) && event.key === "k") {
        event.preventDefault();
        setSidebarOpen(true);
        searchRef.current?.focus();
      }
      if (
        (event.metaKey || event.ctrlKey) &&
        event.shiftKey &&
        event.key.toLowerCase() === "o" &&
        !sendLock.current
      ) {
        event.preventDefault();
        selectionVersion.current++;
        setConversation(null);
        localStorage.removeItem("council.selected");
        setDraft("");
        composerRef.current?.focus();
      }
      if (event.key === "Escape") {
        setSidebarOpen(false);
        setSettingsOpen(false);
        setMenuOpen(false);
        setHelpOpen(false);
      }
    }
    window.addEventListener("keydown", keyboard);
    return () => window.removeEventListener("keydown", keyboard);
  }, []);
  useEffect(() => {
    if (!dialogOpen) return;
    const previous = document.activeElement;
    const dialog = document.querySelector('[aria-modal="true"]');
    const elements = () => [
      ...dialog.querySelectorAll("button:not(:disabled),input,a[href]"),
    ];
    elements()[0]?.focus();
    function trap(event) {
      if (event.key === "Escape") {
        setRename(null);
      setCommitmentRevision(n => n + 1);
        setDeleting(false);
        setHelpOpen(false);
      }
      if (event.key !== "Tab") return;
      const controls = elements();
      if (event.shiftKey && document.activeElement === controls[0]) {
        event.preventDefault();
        controls.at(-1)?.focus();
      } else if (
        !event.shiftKey &&
        document.activeElement === controls.at(-1)
      ) {
        event.preventDefault();
        controls[0]?.focus();
      }
    }
    dialog.addEventListener("keydown", trap);
    return () => {
      dialog.removeEventListener("keydown", trap);
      previous?.focus();
    };
  }, [dialogOpen]);
  useEffect(() => {
    if (!busy) return;
    const started = Date.now();
    const timer = setInterval(
      () => setElapsed(Math.floor((Date.now() - started) / 1000)),
      1000,
    );
    return () => clearInterval(timer);
  }, [busy]);

  async function selectConversation(id, commitmentId, forecastId) {
    if (sendLock.current) return;
    const version = ++selectionVersion.current;
    try {
      const saved = await api.getConversation(id);
      if (version !== selectionVersion.current) return;
      setConversation(saved);
      if (commitmentId || forecastId) requestAnimationFrame(() => {
        const target = document.getElementById(forecastId ? `forecast-${forecastId}` : `commitment-${commitmentId}`);
        target?.scrollIntoView({ block: "start" }); target?.focus({ preventScroll: true });
      });
      localStorage.setItem("council.selected", JSON.stringify(id));
      setSidebarOpen(false);
      setMenuOpen(false);
      setError("");
    } catch (err) {
      setError(err.message);
    }
  }
  function newConversation() {
    if (busy) return;
    selectionVersion.current++;
    pendingEvidenceConversation.current = null;
    setConversation(null);
    localStorage.removeItem("council.selected");
    setDraft("");
    setError("");
    setSidebarOpen(false);
    setMenuOpen(false);
    composerRef.current?.focus();
  }
  function updateAssistant(update) {
    setConversation((previous) => {
      if (!previous) return previous;
      const messages = [...previous.messages];
      const last = messages.at(-1);
      if (last?.role !== "assistant") return previous;
      messages[messages.length - 1] = { ...last, ...update(last) };
      return { ...previous, messages };
    });
  }
  async function sendMessage(
    event,
    challengeOf,
    challengeText,
    experiment,
    pathIds,
    interview,
    reviseOf,
  ) {
    event?.preventDefault();
    const submitted = challengeText ?? draft;
    if (
      !submitted.trim() ||
      sendLock.current ||
      !selectedModels.length ||
      !config
    )
      return;
    const decision = interview
      ? interview.decision || undefined
      : decisionMode && challengeOf == null && !experiment && !pathIds && reviseOf == null
        ? decisionDraft
        : undefined;
    if (decision && decisionError(decision)) {
      setError(decisionError(decision));
      return;
    }
    sendLock.current = true;
    setBusy(true);
    setElapsed(0);
    setError("");
    const content = submitted.trim();
    let activeConversation = conversation;
    let runStarted = false;
    let completed = false;
    const controller = new AbortController();
    abortRef.current = controller;
    try {
      if (!activeConversation) {
        activeConversation = await api.createConversation();
        setConversations((previous) => [
          { ...activeConversation, message_count: 0 },
          ...previous,
        ]);
        localStorage.setItem(
          "council.selected",
          JSON.stringify(activeConversation.id),
        );
      }
      setConversation({
        ...activeConversation,
        messages: [
          ...activeConversation.messages,
          {
            role: "user",
            content: experiment
              ? `Reality check: ${experiment.plan}\n\nObserved: ${experiment.outcome}`
              : challengeOf != null
                ? `Stress-test answer ${Math.floor(challengeOf / 2) + 1}: ${content}`
                : content,
          },
          {
            role: "assistant",
            metadata: experiment
              ? {
                  mode: "reality_check",
                  source_index: experiment.source_index,
                  experiment,
                }
              : challengeOf != null
                ? { mode: "stress_test", challenge_of: challengeOf }
                : decision
                  ? { mode: "decision_lab", decision }
                  : {},
            stage1: [],
            stage2: [],
            phase: "stage1",
            progress: [],
            runModels: selectedModels,
          },
        ],
      });
      if (challengeOf == null && !experiment && reviseOf == null) setDraft("");
      requestAnimationFrame(() =>
        messagesRef.current?.scrollTo({
          top: messagesRef.current.scrollHeight,
          behavior: "smooth",
        }),
      );
      await api.sendMessageStream(
        activeConversation.id,
        content,
        (type, event) => {
          if (type === "stage1_start") {
            runStarted = true;
            if (decision) setDecisionMode(false);
          }
          if (type === "model_complete")
            updateAssistant((last) => ({
              progress: [
                ...last.progress,
                { model: event.model, success: event.success },
              ],
            }));
          else if (type.endsWith("_start"))
            updateAssistant(() => ({ phase: type.replace("_start", "") }));
          else if (/^stage[123]_complete$/.test(type))
            updateAssistant((last) => ({
              [type.replace("_complete", "")]: event.data,
              metadata: { ...last.metadata, ...event.metadata },
            }));
          else if (type === "title_complete")
            setConversation((previous) => ({
              ...previous,
              title: event.data.title,
            }));
          else if (type === "complete")
            updateAssistant(() => ({ phase: null }));
        },
        {
          challengeOf,
          reviseOf,
          experimentId: experiment?.id,
          pathIds,
          interviewId: interview?.id,
          decision,
          models: selectedModels,
          chairman: selectedChairman,
          expertSettings,
          signal: controller.signal,
        },
      );
      completed = true;
    } catch (err) {
      const stopped = err.name === "AbortError";
      if (!stopped) setError(err.message);
      if (!runStarted && challengeOf == null && !experiment && reviseOf == null) setDraft(content);
      updateAssistant((last) => ({
        phase: null,
        metadata: { ...last.metadata, interrupted: stopped, error: !stopped },
        stage3: last.stage3 || {
          model: selectedChairman,
          response: stopped
            ? "Council stopped before synthesis completed."
            : `Error: ${err.message}`,
        },
      }));
      if (stopped) await new Promise((resolve) => setTimeout(resolve, 350));
    } finally {
      if (activeConversation) {
        try {
          const saved = await api.getConversation(activeConversation.id);
          setConversation(saved);
          setConversations(await api.listConversations());
        } catch {
          /* Keep in-memory work when the connection drops. */
        }
      }
      abortRef.current = null;
      sendLock.current = false;
      setBusy(false);
      composerRef.current?.focus();
    }
    return completed;
  }
  async function startInterview() {
    if (sendLock.current || !draft.trim()) return;
    if (decisionMode && decisionError(decisionDraft)) {
      setError(decisionError(decisionDraft));
      return;
    }
    sendLock.current = true;
    setBusy(true);
    setInterviewing(true);
    setSavingEvidence(true);
    setError("");
    let current = conversation;
    try {
      if (!current) {
        current = await api.createConversation();
        setConversation(current);
        localStorage.setItem("council.selected", JSON.stringify(current.id));
      }
      const record = await api.startInterview(current.id, {
        content: draft.trim(), models: selectedModels, chairman: selectedChairman,
        expert_settings: expertSettings, decision: decisionMode ? decisionDraft : undefined,
      });
      setConversation(await api.getConversation(current.id).catch(() => ({ ...current, interview: record })));
      setConversations(await api.listConversations().catch(() => conversations));
      requestAnimationFrame(() => messagesRef.current?.scrollTo({ top: 0 }));
    } catch (err) { setError(err.message); }
    finally {
      sendLock.current = false;
      setBusy(false);
      setInterviewing(false);
      setSavingEvidence(false);
    }
  }
  async function runInterview(answers) {
    if (sendLock.current) throw new Error("Wait for the council to finish.");
    sendLock.current = true;
    setBusy(true);
    let record;
    try {
      record = await api.saveInterview(conversation.id, conversation.interview.id, answers);
      setConversation((previous) => ({ ...previous, interview: record }));
    } finally {
      sendLock.current = false;
      setBusy(false);
    }
    await sendMessage(null, undefined, record.content, undefined, undefined, record);
  }
  async function forkAnswer(index, title) {
    if (sendLock.current) return;
    sendLock.current = true;
    setBusy(true);
    try {
      const branch = await api.forkConversation(conversation.id, index, title);
      selectionVersion.current++;
      setConversation(branch);
      localStorage.setItem("council.selected", JSON.stringify(branch.id));
      setConversations(
        await api.listConversations().catch(() => conversations),
      );
      setDecisionMode(false);
      setDraft("");
      setError("");
      requestAnimationFrame(() =>
        messagesRef.current?.scrollTo({
          top: messagesRef.current.scrollHeight,
        }),
      );
      composerRef.current?.focus();
    } finally {
      sendLock.current = false;
      setBusy(false);
    }
  }
  async function changeEvidence(source, removeId) {
    if (sendLock.current) throw new Error("Wait for the council to finish.");
    sendLock.current = true;
    setBusy(true);
    setSavingEvidence(true);
    let current = conversation || pendingEvidenceConversation.current;
    try {
      if (!current) {
        current = await api.createConversation();
        pendingEvidenceConversation.current = current;
      }
      const saved = removeId
        ? await api.removeSource(current.id, removeId)
        : await api.addSource(current.id, source);
      if (!removeId)
        localStorage.removeItem(`council.evidence.draft.${current.id}`);
      setConversation(saved);
      pendingEvidenceConversation.current = null;
      localStorage.setItem("council.selected", JSON.stringify(current.id));
      setConversations(
        await api.listConversations().catch(() => conversations),
      );
    } finally {
      sendLock.current = false;
      setBusy(false);
      setSavingEvidence(false);
    }
  }
  async function changeMemory(id, remove) {
    if (sendLock.current) throw new Error("Wait for the council to finish.");
    sendLock.current = true;
    setBusy(true);
    setSavingEvidence(true);
    let current = conversation || pendingEvidenceConversation.current;
    try {
      if (!current) {
        current = await api.createConversation();
        pendingEvidenceConversation.current = current;
      }
      const saved = await api.changeMemory(current.id, id, remove);
      setConversation(saved);
      pendingEvidenceConversation.current = null;
      localStorage.setItem("council.selected", JSON.stringify(current.id));
      setConversations(
        await api.listConversations().catch(() => conversations),
      );
    } finally {
      sendLock.current = false;
      setBusy(false);
      setSavingEvidence(false);
    }
  }
  async function renameConversation(event) {
    event.preventDefault();
    try {
      const saved = await api.renameConversation(conversation.id, rename);
      setConversation(saved);
      setConversations(await api.listConversations());
      setRename(null);
    } catch (err) {
      setError(err.message);
    }
  }
  async function deleteConversation() {
    try {
      await api.deleteConversation(conversation.id);
      setConversations((previous) =>
        previous.filter((item) => item.id !== conversation.id),
      );
      setDeleting(false);
      setCommitmentRevision(n => n + 1);
      setForecastRevision(n => n + 1);
      newConversation();
    } catch (err) {
      setError(err.message);
    }
  }
  const filtered = conversations.filter((item) =>
    (item.title || "Untitled").toLowerCase().includes(query.toLowerCase()),
  );
  const lastMessage = conversation?.messages.at(-1);
  const retryInterview = lastMessage?.metadata?.interview?.id === conversation?.interview?.id &&
    (lastMessage?.metadata?.error || lastMessage?.metadata?.interrupted);
  const pendingInterview = conversation?.interview &&
    (conversation.interview.message_count === conversation.messages.length || retryInterview)
    ? conversation.interview : null;
  const hasMessages = conversation?.messages.length > 0;
  const localModelCount = config?.local_models?.length || 0;
  function saveExperiment(saved) {
    const id = conversation.id;
    setConversation((previous) => {
      if (previous?.id !== id) return previous;
      const experiments = previous.experiments || [];
      return {
        ...previous,
        experiments: experiments.some((item) => item.id === saved.id)
          ? experiments.map((item) => (item.id === saved.id ? saved : item))
          : [...experiments, saved],
      };
    });
  }
  return (
    <div className="app-shell">
      <a className="skip-link" href="#composer">
        Skip to question
      </a>
      {sidebarOpen && (
        <button
          className="mobile-scrim"
          aria-label="Dismiss navigation overlay"
          onClick={() => setSidebarOpen(false)}
        />
      )}
      <aside
        className={`sidebar ${sidebarOpen ? "is-open" : ""}`}
        aria-label="Conversations"
      >
        <button
          className="icon-button sidebar-close"
          aria-label="Close navigation"
          onClick={() => setSidebarOpen(false)}
        >
          <X size={18} />
        </button>
        <button className="brand" onClick={newConversation} disabled={busy}>
          <Logo />
          <span>
            council<span className="brand-period">.</span>
          </span>
          <span className="brand-local">LOCAL</span>
        </button>
        <button
          className="new-button"
          onClick={newConversation}
          disabled={busy}
        >
          <Plus size={17} />
          New conversation<span className="key-hint">⌘ ⇧ O</span>
        </button>
        <label className="search-box">
          <Search size={15} />
          <input
            ref={searchRef}
            aria-label="Search conversations"
            placeholder="Search conversations"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
          />
          <kbd>⌘ K</kbd>
        </label>
        <div className="sidebar-label">
          <History size={13} />
          YOUR CONVERSATIONS<span>{conversations.length}</span>
        </div>
        <nav className="conversation-list">
          {initializing ? (
            <div className="sidebar-skeleton">
              <span />
              <span />
              <span />
            </div>
          ) : filtered.length ? (
            filtered.map((item) => (
              <button
                className={`conversation-link ${conversation?.id === item.id ? "active" : ""}`}
                key={item.id}
                disabled={busy}
                onClick={() => selectConversation(item.id)}
              >
                <MessageSquare size={15} />
                <span>{item.title || "New conversation"}</span>
                <ChevronRight size={13} />
              </button>
            ))
          ) : (
            <div className="history-empty">
              {query
                ? "No conversations match your search."
                : "Your questions and the council’s answers will live here."}
            </div>
          )}
        </nav>
        <div className="sidebar-bottom">
          <div className="private-note">
            <ShieldCheck size={17} />
            <div>
              <strong>Your workspace, your machine</strong>
              <span>History saved on this device’s server</span>
            </div>
          </div>
          <div className="sidebar-footer">
            <span className="workspace-avatar">Y</span>
            <span>
              Personal workspace<small>Local Ollama experts</small>
            </span>
            <button
              className="icon-button"
              onClick={() => setTheme(theme === "light" ? "dark" : "light")}
              aria-label={`Switch to ${theme === "light" ? "dark" : "light"} theme`}
            >
              {theme === "light" ? <Moon size={17} /> : <Sun size={17} />}
            </button>
          </div>
        </div>
      </aside>
      <div className="workspace">
        <header className="topbar">
          <div className="breadcrumb">
            <button
              className="icon-button mobile-menu"
              onClick={() => setSidebarOpen(!sidebarOpen)}
              aria-label="Open navigation"
              aria-expanded={sidebarOpen}
            >
              <Menu size={19} />
            </button>
            <FlaskConical size={17} />
            <span>Workspace</span>
            <ChevronRight size={13} />
            <strong>{conversation?.title || "New conversation"}</strong>
          </div>
          <div className="top-actions">
            <span className={`connection-state ${config ? "" : "offline"}`}>
              <span />
              {config ? "Local workspace" : "Connecting"}
            </span>
            {hasMessages && (
              <>
                <button
                  className="icon-button"
                  aria-label="Export conversation as Markdown"
                  title="Export conversation"
                  onClick={() => exportConversation(conversation)}
                >
                  <Download size={17} />
                </button>
                <div className="menu-wrapper">
                  <button
                    className="icon-button"
                    aria-label="Conversation actions"
                    aria-expanded={menuOpen}
                    disabled={busy}
                    onClick={() => setMenuOpen(!menuOpen)}
                  >
                    <MoreHorizontal size={19} />
                  </button>
                  {menuOpen && (
                    <div className="action-menu">
                      <button
                        onClick={() => {
                          setRename(conversation.title);
                          setMenuOpen(false);
                        }}
                      >
                        <Pencil size={15} />
                        Rename conversation
                      </button>
                      <button
                        className="danger"
                        onClick={() => {
                          setDeleting(true);
                          setMenuOpen(false);
                        }}
                      >
                        <Trash2 size={15} />
                        Delete conversation
                      </button>
                    </div>
                  )}
                </div>
              </>
            )}
            <button
              className={`icon-button ${settingsOpen ? "selected" : ""}`}
              aria-label="Configure council"
              aria-expanded={settingsOpen}
              onClick={() => setSettingsOpen(!settingsOpen)}
            >
              <Settings2 size={18} />
            </button>
          </div>
        </header>
        <div className="workspace-body">
          <main className={`main-panel ${hasMessages ? "has-messages" : ""}`}>
            <div className="messages-scroll" ref={messagesRef}>
              {!initializing && <ForecastLedger revision={forecastRevision} busy={busy} onSelect={(id, forecastId) => selectConversation(id, null, forecastId)} />}
              {!initializing && <DecisionQueue revision={commitmentRevision} busy={busy} onSelect={selectConversation} />}
              {!initializing && (
                <EvidenceBrief
                  key={conversation?.id || "new"}
                  conversation={conversation}
                  busy={busy}
                  onAdd={(source) => changeEvidence(source)}
                  onRemove={(id) => changeEvidence(null, id)}
                />
              )}
              {!initializing && (
                <CouncilMemory
                  revision={memoryRevision}
                  conversation={conversation}
                  busy={busy}
                  onChange={changeMemory}
                />
              )}
              {!initializing && hasMessages && (
                <AlternativePaths
                  key={`paths-${conversation.id}`}
                  conversation={conversation}
                  busy={busy}
                  canRun={!!config?.ollama?.ready && !!selectedModels.length}
                  onSelect={selectConversation}
                  onCompare={(text, ids) =>
                    sendMessage(null, undefined, text, undefined, ids)
                  }
                />
              )}
              {!initializing && decisionMode && (
                <DecisionBrief
                  value={decisionDraft}
                  onChange={setDecisionDraft}
                  busy={busy}
                />
              )}
              {interviewing && <p className="interview-progress" role="status">Experts are independently finding the facts that could change their advice. Waiting for local models…</p>}
              {pendingInterview && <CouncilInterview key={pendingInterview.id} record={pendingInterview} busy={busy} canRun={!!config?.ollama?.ready && !!selectedModels.length} onRun={runInterview} />}
              {initializing ? (
                <div className="loading-workspace">
                  <Logo large />
                  <p>Opening your workspace…</p>
                </div>
              ) : !hasMessages && (decisionMode || pendingInterview || interviewing) ? null : !hasMessages ? (
                <div className="welcome">
                  <div className="welcome-label">
                    <span className="status-dot" />
                    INDEPENDENT MINDS. ONE TABLE.
                  </div>
                  <h1>
                    Give your question
                    <br />
                    more than one perspective<span>.</span>
                  </h1>
                  <p className="welcome-description">
                    A single answer is a starting point. Let your council think
                    independently, challenge each other, and bring you a
                    considered response.
                  </p>
                  <div className="council-lineup">
                    <div className="lineup-marks">
                      {selectedModels.map((model) => (
                        <ModelMark key={model} model={model} />
                      ))}
                    </div>
                    <div>
                      <strong>
                        {selectedModels.length}{" "}
                        {selectedModels.length === 1 ? "mind" : "minds"} at the
                        table
                      </strong>
                      <span>
                        {localModelCount} local models · 3 stages of
                        deliberation
                      </span>
                    </div>
                    <button
                      className="quiet-button"
                      onClick={() => setSettingsOpen(true)}
                    >
                      Configure
                      <ArrowUpRight size={14} />
                    </button>
                  </div>
                  <div className="starter-heading">
                    A FEW WAYS TO START<span>Make the question yours</span>
                  </div>
                  <div className="starter-list">
                    {starterPrompts.map(({ icon, title, category, prompt }) => (
                      <button
                        key={title}
                        onClick={() => {
                          if (category === "STRATEGY") {
                            setDecisionMode(true);
                            setDraft(
                              "Help me choose between these options. Here is what I know: ",
                            );
                            messagesRef.current?.scrollTo({
                              top: 0,
                              behavior: "smooth",
                            });
                          } else setDraft(prompt);
                          composerRef.current?.focus();
                        }}
                      >
                        {icon}
                        <span>{title}</span>
                        <span className="starter-category">{category}</span>
                        <ArrowUpRight size={16} />
                      </button>
                    ))}
                  </div>
                </div>
              ) : (
                <div className="conversation-content">
                  {conversation.messages.map((message, index) =>
                    message.role === "user" ? (
                      <section className="user-question" key={index}>
                        <div className="user-byline">
                          <span className="you-avatar">Y</span>
                          <strong>You</strong>
                          <span>QUESTION {Math.floor(index / 2) + 1}</span>
                        </div>
                        <Markdown>{message.content}</Markdown>
                      </section>
                    ) : (
                      <CouncilResult
                        key={`${conversation.id}-${index}`}
                        message={message}
                        models={message.runModels || selectedModels}
                        onError={setError}
                        messageIndex={index}
                        sourceResponse={
                          conversation.messages[
                            message.metadata?.source_index ??
                              message.metadata?.challenge_of
                          ]?.stage3?.response
                        }
                        busy={
                          busy ||
                          initializing ||
                          !config?.ollama?.ready ||
                          !selectedModels.length
                        }
                        onChallenge={(text) => sendMessage(null, index, text)}
                      >
                        {!message.phase && message.metadata?.interview && (
                          <InterviewRecord record={message.metadata.interview} />
                        )}
                        {!message.phase &&
                          message.stage3?.response?.trim() &&
                          !message.stage3.response.startsWith("Error:") &&
                          !message.metadata?.error &&
                          !message.metadata?.interrupted && (
                            <>
                              <Forecasts
                                conversationId={conversation.id}
                                sourceIndex={index}
                                records={(conversation.forecasts || []).filter(r => r.source_index === index)}
                                busy={busy || initializing}
                                canRun={!!config?.ollama?.ready && !!selectedModels.length}
                                onSaved={record => {
                                  setConversation(previous => previous?.id === conversation.id ? { ...previous,
                                    forecasts: previous.forecasts?.some(r => r.id === record.id)
                                      ? previous.forecasts.map(r => r.id === record.id ? record : r)
                                      : [...(previous.forecasts || []), record],
                                  } : previous);
                                  setForecastRevision(n => n + 1);
                                }}
                                onReload={async () => {
                                  const saved = await api.getConversation(conversation.id);
                                  setConversation(previous => previous?.id === conversation.id ? { ...previous, forecasts: saved.forecasts } : previous);
                                  setForecastRevision(n => n + 1);
                                }}
                                onCollect={async forecastId => {
                                  if (sendLock.current) throw new Error("Wait for the council to finish.");
                                  sendLock.current = true; setBusy(true); setSavingEvidence(true);
                                  try {
                                    return await api.forecastCouncil(conversation.id, forecastId, { models: selectedModels, expert_settings: expertSettings });
                                  } finally { sendLock.current = false; setBusy(false); setSavingEvidence(false); }
                                }}
                              />
                              <DecisionCommitments
                                onLessonSaved={() => setMemoryRevision(n => n + 1)}
                                conversationId={conversation.id}
                                sourceIndex={index}
                                records={(conversation.commitments || []).filter(r => r.source_index === index)}
                                busy={busy || initializing}
                                canRun={!!config?.ollama?.ready && !!selectedModels.length}
                                options={message.metadata?.decision?.options}
                                onReassess={message.metadata?.decision ? (report) => sendMessage(null, undefined, report, undefined, undefined, undefined, index) : undefined}
                                onSaved={(record) => {
                                  setConversation(previous => previous?.id === conversation.id ? { ...previous,
                                    commitments: [...(previous.commitments || []).filter(r => r.id !== record.id), record],
                                  } : previous);
                                  setCommitmentRevision(n => n + 1);
                                }}
                                onReload={async () => {
                                  const saved = await api.getConversation(conversation.id);
                                  setConversation(previous => previous?.id === conversation.id ? { ...previous, commitments: saved.commitments } : previous);
                                  setCommitmentRevision(n => n + 1);
                                }}
                              />
                              {message.metadata?.decision && message.stage1?.some((a) => a.ratings) && (
                                <EvidenceTriage
                                  brief={message.metadata.decision}
                                  assessments={message.stage1.filter((a) => a.ratings)}
                                  failed={message.metadata.failed_models}
                                  conversationId={conversation.id}
                                  sourceIndex={index}
                                  sources={message.metadata.sources}
                                  busy={busy || initializing}
                                  onSaved={saveExperiment}
                                />
                              )}
                              {message.metadata?.decision && message.stage1?.some((a) => a.ratings) && (
                                <DecisionAlignment
                                  brief={message.metadata.decision}
                                  assessments={message.stage1.filter((a) => a.ratings)}
                                  failed={message.metadata.failed_models}
                                  saved={message.metadata.alignment}
                                  conversationId={conversation.id}
                                  sourceIndex={index}
                                  sources={message.metadata.sources}
                                  busy={busy || initializing}
                                  onSaved={(record) => setConversation((previous) => previous?.id === conversation.id ? {
                                    ...previous, messages: previous.messages.map((m, i) => i === index
                                      ? { ...m, metadata: { ...m.metadata, alignment: record } } : m),
                                  } : previous)}
                                />
                              )}
                              {message.metadata?.decision && (
                                <DecisionRobustness conversationId={conversation.id} sourceIndex={index} />
                              )}
                              {message.metadata?.decision && (
                                <DecisionRevisionForm
                                  conversationId={conversation.id}
                                  index={index}
                                  busy={busy || initializing}
                                  canRun={!!config?.ollama?.ready && !!selectedModels.length}
                                  count={selectedModels.length * 2 + 1}
                                  onRevise={(report) => sendMessage(null, undefined, report, undefined, undefined, undefined, index)}
                                />
                              )}
                              <PathSnapshots paths={message.metadata?.paths} />
                              <ForkAnswer
                                index={index}
                                busy={busy || initializing}
                                onFork={forkAnswer}
                              />
                              <SaveLesson
                                conversationId={conversation.id}
                                sourceIndex={index}
                                busy={busy || initializing}
                                onSaved={() =>
                                  setMemoryRevision((value) => value + 1)
                                }
                              />
                              <RealityChecks
                                conversation={conversation}
                                sourceIndex={index}
                                busy={busy || initializing}
                                canRun={
                                  !!config?.ollama?.ready &&
                                  !!selectedModels.length
                                }
                                count={selectedModels.length * 2 + 1}
                                onSaved={saveExperiment}
                                onReview={(experiment) =>
                                  sendMessage(
                                    null,
                                    undefined,
                                    "Review the saved reality check observations.",
                                    experiment,
                                  )
                                }
                              />
                            </>
                          )}
                      </CouncilResult>
                    ),
                  )}
                </div>
              )}
            </div>
            <div className="composer-area">
              {error && (
                <div className="error-banner" role="alert">
                  <span>{error}</span>
                  <button
                    className="icon-button"
                    aria-label="Dismiss error"
                    onClick={() => setError("")}
                  >
                    <X size={16} />
                  </button>
                </div>
              )}
              <div
                className="decision-mode-switch"
                role="group"
                aria-label="Question mode"
              >
                <button
                  type="button"
                  className="quiet-button"
                  aria-pressed={!decisionMode}
                  disabled={busy}
                  onClick={() => setDecisionMode(false)}
                >
                  Ask a question
                </button>
                <button
                  type="button"
                  className="quiet-button"
                  aria-pressed={decisionMode}
                  disabled={busy}
                  onClick={() => {
                    setDecisionMode(true);
                    messagesRef.current?.scrollTo({
                      top: 0,
                      behavior: "smooth",
                    });
                  }}
                >
                  Compare options
                </button>
              </div>
              <form
                className={`composer ${busy ? "is-working" : ""}`}
                onSubmit={sendMessage}
              >
                <label className="sr-only" htmlFor="composer">
                  {hasMessages
                    ? "Ask a follow-up question"
                    : "Ask the council a question"}
                </label>
                <textarea
                  id="composer"
                  ref={composerRef}
                  rows={2}
                  placeholder={
                    hasMessages
                      ? "Ask a follow-up. The council remembers the conversation."
                      : "What would you like to think through?"
                  }
                  value={draft}
                  onChange={(event) => setDraft(event.target.value)}
                  onKeyDown={(event) => {
                    if (
                      event.key === "Enter" &&
                      !event.shiftKey &&
                      !event.nativeEvent.isComposing
                    ) {
                      event.preventDefault();
                      sendMessage();
                    }
                  }}
                  disabled={busy || initializing}
                />
                <div className="composer-toolbar">
                  <button
                    type="button"
                    className="council-picker"
                    onClick={() => setSettingsOpen(!settingsOpen)}
                  >
                    <Logo />
                    <span>
                      {selectedModels.length} council{" "}
                      {selectedModels.length === 1 ? "member" : "members"}
                    </span>
                    <ChevronDown size={13} />
                  </button>
                  <div className="send-controls">
                    <button type="button" className="quiet-button interview-trigger"
                      onClick={startInterview} disabled={busy || initializing || !draft.trim() || !selectedModels.length || !config?.ollama?.ready}
                      title={`Ask each expert what missing fact could change the advice. Adds ${selectedModels.length} local generations before deliberation.`}>
                      Interview first
                    </button>
                    {busy && !savingEvidence ? (
                      <>
                        <span className="elapsed">{elapsed}s</span>
                        <button
                          type="button"
                          className="send-button stop-button"
                          onClick={() => abortRef.current?.abort()}
                          aria-label="Stop council"
                        >
                          <Square size={14} fill="currentColor" />
                        </button>
                      </>
                    ) : (
                      <>
                        <span className="enter-hint">↵ to send</span>
                        <button
                          className="send-button"
                          type="submit"
                          disabled={
                            busy ||
                            !draft.trim() ||
                            !selectedModels.length ||
                            initializing ||
                            !config?.ollama?.ready
                          }
                          aria-label="Send question to council"
                        >
                          <ArrowUp size={18} />
                        </button>
                      </>
                    )}
                  </div>
                </div>
              </form>
              <div className="composer-footnote">
                <span>
                  {decisionMode
                    ? "Decision Lab: independent ratings, peer review, interactive trade-offs."
                    : "Independent answers. Anonymous review. One synthesis."}
                </span>
                <button
                  onClick={() => setHelpOpen(true)}
                  aria-label="How the council works"
                >
                  <CircleHelp size={13} />
                </button>
              </div>
            </div>
          </main>
          <aside
            className={`council-panel ${settingsOpen ? "is-open" : ""}`}
            aria-label="Council configuration"
          >
            <div className="panel-heading">
              <span>
                <span className="eyebrow">THE ROUND TABLE</span>
                <h2>Your council</h2>
              </span>
              <button
                className="icon-button"
                aria-label="Close council configuration"
                onClick={() => setSettingsOpen(false)}
              >
                <PanelRightClose size={17} />
              </button>
            </div>
            <p className="panel-description">
              Different strengths.
              <br />A more considered answer.
            </p>
            <div className="panel-section-title">
              EXPERT PERSONALITIES<span>{selectedModels.length} selected</span>
            </div>
            <ExpertSettings
              config={config}
              selected={selectedModels}
              setSelected={setModels}
              settings={expertSettings}
              setSettings={setExpertSettings}
              busy={busy}
            />
            {selectedModels.length < 2 && (
              <p className="selection-note">
                Choose at least two members for a useful comparison.
              </p>
            )}
            <div className="chairman-section">
              <label className="panel-section-title" htmlFor="chairman">
                CHAIRMAN<span>Final synthesis</span>
              </label>
              <div className="chairman-select">
                <ModelMark model={selectedChairman} small />
                <select
                  id="chairman"
                  aria-label="Chairman expert"
                  value={selectedChairman}
                  disabled={busy}
                  onChange={(event) => setChairman(event.target.value)}
                >
                  {[
                    ...new Set(
                      [...(config?.models || []), config?.chairman].filter(
                        Boolean,
                      ),
                    ),
                  ].map((model) => (
                    <option key={model} value={model}>
                      {modelName(model)}
                    </option>
                  ))}
                </select>
                <ChevronDown size={14} />
              </div>
              <p>
                Brings the answers and peer reviews into one final response.
              </p>
            </div>
            <div className="how-it-works">
              <span className="panel-section-title">
                A BETTER SECOND OPINION
              </span>
              {[
                [
                  "01",
                  "Independent thinking",
                  "Every personality answers on its own.",
                ],
                ["02", "Honest peer review", "Answers are ranked anonymously."],
                [
                  "03",
                  "Considered synthesis",
                  "The chairman connects the findings.",
                ],
              ].map(([number, title, description]) => (
                <div className="process-row" key={number}>
                  <span>{number}</span>
                  <div>
                    <strong>{title}</strong>
                    <p>{description}</p>
                  </div>
                </div>
              ))}
            </div>
            <div className="provider-status">
              <span className="status-dot" />
              <span>
                {config?.ollama?.ready
                  ? "Ollama connected · local only"
                  : "Ollama needs attention"}
                <small>
                  {localModelCount} downloaded models. Cloud models blocked.
                </small>
              </span>
              <ShieldCheck size={16} />
            </div>
            <p className="usage-note">
              {selectedModels.length * 2 + 1} local generations per question. No
              API keys or paid calls.
              {config?.ollama?.concurrency === 1
                ? " Experts run one at a time to limit memory use."
                : ""}
            </p>
            {config && !config.ollama?.ready && (
              <p className="inline-warning">
                {config.ollama?.error ||
                  "No downloaded local models found. Run ollama pull qwen3.6:35b-a3b."}
              </p>
            )}
          </aside>
        </div>
      </div>
      {rename !== null && (
        <div className="dialog-backdrop">
          <form
            className="dialog"
            role="dialog"
            aria-modal="true"
            aria-labelledby="rename-title"
            onSubmit={renameConversation}
          >
            <h2 id="rename-title">Rename conversation</h2>
            <label htmlFor="conversation-title">Conversation title</label>
            <input
              id="conversation-title"
              value={rename}
              onChange={(event) => setRename(event.target.value)}
              maxLength={100}
              autoFocus
            />
            <div>
              <button
                type="button"
                className="secondary-button"
                onClick={() => setRename(null)}
              >
                Cancel
              </button>
              <button className="primary-button" disabled={!rename.trim()}>
                Save title
              </button>
            </div>
          </form>
        </div>
      )}
      {deleting && (
        <div className="dialog-backdrop">
          <div
            className="dialog"
            role="alertdialog"
            aria-modal="true"
            aria-labelledby="delete-title"
          >
            <h2 id="delete-title">Delete this conversation?</h2>
            <p>
              This removes its questions, answers, and reviews from local
              storage. Saved lessons and their copies in Council Memory are
              kept.
            </p>
            <div>
              <button
                className="secondary-button"
                autoFocus
                onClick={() => setDeleting(false)}
              >
                Keep conversation
              </button>
              <button
                className="primary-button destructive"
                onClick={deleteConversation}
              >
                Delete conversation
              </button>
            </div>
          </div>
        </div>
      )}
      {helpOpen && (
        <div className="dialog-backdrop">
          <div
            className="dialog help-dialog"
            role="dialog"
            aria-modal="true"
            aria-labelledby="help-title"
          >
            <div className="help-heading">
              <Logo />
              <button
                className="icon-button"
                onClick={() => setHelpOpen(false)}
                aria-label="Close help"
              >
                <X size={18} />
              </button>
            </div>
            <h2 id="help-title">
              More perspectives, with the reasoning in view.
            </h2>
            <p>
              The local experts answer from different personality prompts,
              compare anonymous responses, and asks a chairman to synthesize the
              result. Read the synthesis or inspect every answer and review.
            </p>
            <p>
              All generation runs on local Ollama models. Follow-up questions
              include recent conversation history. Rankings reflect model
              opinions and are not a guarantee of correctness. Verify important
              claims.
            </p>
            <a
              href="https://github.com/karpathy/llm-council"
              target="_blank"
              rel="noreferrer"
            >
              Inspired by Karpathy’s LLM Council
              <ExternalLink size={14} />
            </a>
            <div className="help-shortcuts">
              <span>
                Search conversations<kbd>⌘ / Ctrl K</kbd>
              </span>
              <span>
                New conversation<kbd>⌘ / Ctrl ⇧ O</kbd>
              </span>
              <span>
                New line<kbd>Shift ↵</kbd>
              </span>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
