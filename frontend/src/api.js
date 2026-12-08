const API_BASE = import.meta.env?.VITE_API_BASE_URL || "http://localhost:8001";

async function request(path, options = {}) {
  const response = await fetch(`${API_BASE}${path}`, {
    ...options,
    headers: { "Content-Type": "application/json", ...options.headers },
  });
  if (!response.ok) {
    const error = await response.json().catch(() => ({}));
    throw new Error(
      typeof error.detail === "string"
        ? error.detail
        : `Request failed (${response.status}). Please try again.`,
    );
  }
  return response.json();
}

export const api = {
  lockEvidencePlan: (id, forecastId, plan) => request(`/api/conversations/${id}/forecasts/${forecastId}/evidence-plan`, { method: "POST", body: JSON.stringify(plan) }),
  observeEvidence: (id, forecastId, observation) => request(`/api/conversations/${id}/forecasts/${forecastId}/evidence-observation`, { method: "POST", body: JSON.stringify(observation) }),
  backtest: (configurations = null) => request("/api/forecasts/backtest", { method: "POST", body: JSON.stringify({ configurations }) }),
  listForecasts: () => request('/api/forecasts'),
  createForecast: (id, record) => request(`/api/conversations/${id}/forecasts`, { method: 'POST', body: JSON.stringify(record) }),
  forecastCouncil: (id, forecastId, options) => request(`/api/conversations/${id}/forecasts/${forecastId}/council`, { method: 'POST', body: JSON.stringify(options) }),
  resolveForecast: (id, forecastId, record) => request(`/api/conversations/${id}/forecasts/${forecastId}/resolve`, { method: 'POST', body: JSON.stringify(record) }),
  outcomeLessons: (id, commitmentId) => request(`/api/conversations/${id}/commitments/${commitmentId}/lessons`),
  learnFromOutcome: (id, commitmentId, record) => request(`/api/conversations/${id}/commitments/${commitmentId}/lessons`, { method: "POST", body: JSON.stringify(record) }),
  listCommitments: () => request("/api/commitments"),
  createCommitment: (id, record) => request(`/api/conversations/${id}/commitments`, { method: "POST", body: JSON.stringify(record) }),
  reviewCommitment: (id, commitmentId, review) => request(`/api/conversations/${id}/commitments/${commitmentId}/reviews`, { method: "POST", body: JSON.stringify(review) }),
  robustness: (id, index) => request(`/api/conversations/${id}/answers/${index}/robustness`),
  saveAlignment: (id, record) => request(`/api/conversations/${id}/alignment`, {
    method: "PUT", body: JSON.stringify(record),
  }),
  listMemories: () => request("/api/memories"),
  createMemory: (record) =>
    request("/api/memories", { method: "POST", body: JSON.stringify(record) }),
  deleteMemory: (id) => request(`/api/memories/${id}`, { method: "DELETE" }),
  changeMemory: (conversationId, id, remove) =>
    request(`/api/conversations/${conversationId}/memories/${id}`, {
      method: remove ? "DELETE" : "POST",
    }),
  config: () => request("/api/config"),
  listConversations: () => request("/api/conversations"),
  createConversation: () =>
    request("/api/conversations", { method: "POST", body: "{}" }),
  getConversation: (id) => request(`/api/conversations/${id}`),
  forkConversation: (id, sourceIndex, title) =>
    request(`/api/conversations/${id}/fork`, {
      method: "POST",
      body: JSON.stringify({ source_index: sourceIndex, title }),
    }),
  startInterview: (id, options) =>
    request(`/api/conversations/${id}/interview`, {
      method: "POST", body: JSON.stringify(options),
    }),
  saveInterview: (id, interviewId, answers) =>
    request(`/api/conversations/${id}/interview/${interviewId}`, {
      method: "PATCH", body: JSON.stringify({ answers }),
    }),
  listPaths: (id) => request(`/api/conversations/${id}/paths`),
  renameConversation: (id, title) =>
    request(`/api/conversations/${id}`, {
      method: "PATCH",
      body: JSON.stringify({ title }),
    }),
  deleteConversation: (id) =>
    request(`/api/conversations/${id}`, { method: "DELETE" }),
  addSource: (id, source) =>
    request(`/api/conversations/${id}/sources`, {
      method: "POST",
      body: JSON.stringify(source),
    }),
  removeSource: (id, sourceId) =>
    request(`/api/conversations/${id}/sources/${sourceId}`, {
      method: "DELETE",
    }),
  createExperiment: (id, experiment) =>
    request(`/api/conversations/${id}/experiments`, {
      method: "POST",
      body: JSON.stringify(experiment),
    }),
  recordOutcome: (id, experimentId, outcome) =>
    request(`/api/conversations/${id}/experiments/${experimentId}`, {
      method: "PATCH",
      body: JSON.stringify({ outcome }),
    }),
  async sendMessageStream(id, content, onEvent, options = {}) {
    const response = await fetch(
      `${API_BASE}/api/conversations/${id}/message/stream`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          content,
          revise_of: options.reviseOf,
          challenge_of: options.challengeOf,
          experiment_id: options.experimentId,
          decision: options.decision,
          path_ids: options.pathIds,
          interview_id: options.interviewId,
          models: options.models,
          chairman: options.chairman,
          expert_settings: options.expertSettings,
        }),
        signal: options.signal,
      },
    );
    if (!response.ok) {
      const error = await response.json().catch(() => ({}));
      throw new Error(
        typeof error.detail === "string"
          ? error.detail
          : "Failed to start council. Please try again.",
      );
    }
    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let buffer = "";
    let complete = false;
    try {
      while (true) {
        const { done, value } = await reader.read();
        buffer += decoder.decode(value, { stream: !done });
        const lines = buffer.split("\n");
        buffer = lines.pop();
        for (const line of lines) {
          if (!line.startsWith("data: ")) continue;
          const event = JSON.parse(line.slice(6));
          if (event.type === "error") throw new Error(event.message);
          if (event.type === "complete") complete = true;
          onEvent(event.type, event);
        }
        if (done) break;
      }
      if (!complete)
        throw new Error(
          "Connection closed before the council finished. Please try again.",
        );
    } finally {
      await reader.cancel().catch(() => {});
      reader.releaseLock();
    }
  },
};
