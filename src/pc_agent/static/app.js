(() => {
  const $ = (id) => document.getElementById(id);

  const SAFETY_HINTS = {
    "dry-run": "Только планирование: команды и изменения на ПК не выполняются.",
    confirm: "Запрашивает разрешение для действий MEDIUM и HIGH.",
    "auto-safe": "Автовыполнение LOW и MEDIUM; HIGH всегда требует подтверждения.",
    "full-auto": "Полная свобода без подтверждений: выполняет все действия сам (для ВМ).",
  };

  const VIEW_TITLES = {
    chat: "Чат агента",
    tools: "Инструменты ПК",
    audit: "Журнал аудита",
    settings: "Настройки",
  };

  const state = {
    seenEvents: new Set(),
    pendingApprovals: new Map(),
    running: false,
    safetyMode: "confirm",
    eventSource: null,
  };

  function showToast(text) {
    const el = $("toast");
    el.textContent = text;
    el.classList.remove("hidden");
    clearTimeout(showToast._timer);
    showToast._timer = setTimeout(() => el.classList.add("hidden"), 2800);
  }

  function setAgentState(label, kind = "") {
    const pill = $("agentStatePill");
    pill.textContent = label;
    pill.className = `state-pill ${kind}`.trim();
    $("stopBtn").disabled = !state.running;
    $("sendBtn").disabled = state.running;
  }

  function updateApprovalBadge() {
    const count = state.pendingApprovals.size;
    const badge = $("approvalBadge");
    badge.textContent = String(count);
    badge.classList.toggle("hidden", count === 0);
    if (count > 0) {
      setAgentState("Ждёт подтверждения", "waiting");
    } else if (state.running) {
      setAgentState("Выполняет…", "running");
    } else {
      setAgentState("Готов", "");
    }
  }

  function hideEmptyState() {
    const empty = $("emptyState");
    if (empty) empty.classList.add("hidden");
  }

  function scrollChatBottom() {
    const feed = $("chatFeed");
    feed.scrollTop = feed.scrollHeight;
  }

  function riskBadge(risk) {
    const span = document.createElement("span");
    const safeRisk = ["low", "medium", "high"].includes(risk) ? risk : "medium";
    span.className = `risk-badge risk-${safeRisk}`;
    span.textContent = safeRisk.toUpperCase();
    return span;
  }

  function appendMessage(role, text, metaText = "") {
    hideEmptyState();
    const box = document.createElement("div");
    box.className = role === "user" ? "msg msg-user" : "msg msg-assistant";
    if (metaText) {
      const meta = document.createElement("div");
      meta.className = "msg-meta";
      meta.textContent = metaText;
      box.appendChild(meta);
    }
    const body = document.createElement("div");
    body.textContent = text;
    box.appendChild(body);
    $("chatFeed").appendChild(box);
    scrollChatBottom();
  }

  function appendError(text) {
    hideEmptyState();
    const box = document.createElement("div");
    box.className = "msg-error";
    box.textContent = text;
    $("chatFeed").appendChild(box);
    scrollChatBottom();
  }

  function appendToolCard(data, statusLabel) {
    hideEmptyState();
    const card = document.createElement("div");
    card.className = "tool-card";

    const head = document.createElement("div");
    head.className = "card-head";

    const title = document.createElement("div");
    title.className = "card-title";
    title.textContent = data.tool || "tool";
    title.appendChild(riskBadge(data.risk || "medium"));

    const status = document.createElement("span");
    status.className = "muted";
    status.textContent = statusLabel;

    head.appendChild(title);
    head.appendChild(status);
    card.appendChild(head);

    const content = data.output ?? data.reason ?? data.error ?? JSON.stringify(data.arguments || {}, null, 2);
    if (content) {
      const pre = document.createElement("pre");
      pre.className = "code-block";
      pre.textContent = String(content);
      card.appendChild(pre);
    }

    $("chatFeed").appendChild(card);
    scrollChatBottom();
  }

  function appendApprovalCard(data) {
    if (state.pendingApprovals.has(data.approval_id)) return;
    hideEmptyState();

    const card = document.createElement("div");
    card.className = "approval-card";
    card.dataset.approvalId = data.approval_id;

    const head = document.createElement("div");
    head.className = "card-head";

    const title = document.createElement("div");
    title.className = "card-title";
    title.textContent = `Подтверждение: ${data.tool}`;
    title.appendChild(riskBadge(data.risk || "high"));

    head.appendChild(title);
    card.appendChild(head);

    if (data.description) {
      const desc = document.createElement("div");
      desc.className = "muted";
      desc.textContent = data.description;
      card.appendChild(desc);
    }

    const pre = document.createElement("pre");
    pre.className = "code-block";
    pre.textContent = JSON.stringify(data.arguments || {}, null, 2);
    card.appendChild(pre);

    const actions = document.createElement("div");
    actions.className = "approval-actions";

    const approveBtn = document.createElement("button");
    approveBtn.className = "btn btn-approve btn-sm";
    approveBtn.type = "button";
    approveBtn.textContent = "Разрешить";

    const denyBtn = document.createElement("button");
    denyBtn.className = "btn btn-danger btn-sm";
    denyBtn.type = "button";
    denyBtn.textContent = "Отклонить";

    const sendDecision = async (decision) => {
      approveBtn.disabled = true;
      denyBtn.disabled = true;
      try {
        await api(`/api/approvals/${data.approval_id}`, {
          method: "POST",
          body: JSON.stringify({ decision }),
        });
        state.pendingApprovals.delete(data.approval_id);
        actions.remove();
        const note = document.createElement("div");
        note.className = "muted";
        note.style.marginTop = "8px";
        note.textContent = decision === "approve" ? "Разрешено пользователем." : "Отклонено пользователем.";
        card.appendChild(note);
        updateApprovalBadge();
      } catch (err) {
        approveBtn.disabled = false;
        denyBtn.disabled = false;
        showToast(err.message);
      }
    };

    approveBtn.addEventListener("click", () => sendDecision("approve"));
    denyBtn.addEventListener("click", () => sendDecision("deny"));

    actions.appendChild(approveBtn);
    actions.appendChild(denyBtn);
    card.appendChild(actions);

    $("chatFeed").appendChild(card);
    state.pendingApprovals.set(data.approval_id, card);
    updateApprovalBadge();
    scrollChatBottom();
  }

  async function api(url, options = {}) {
    const resp = await fetch(url, {
      headers: { "Content-Type": "application/json" },
      ...options,
    });
    if (!resp.ok) {
      let detail = `Ошибка ${resp.status}`;
      try {
        const payload = await resp.json();
        if (payload.detail) detail = payload.detail;
      } catch (_) {}
      throw new Error(detail);
    }
    return resp.json();
  }

  function renderSafetyMode(mode) {
    state.safetyMode = mode;
    document.querySelectorAll("#safetyModes button").forEach((btn) => {
      btn.classList.toggle("active", btn.dataset.mode === mode);
    });
    $("safetyHint").textContent = SAFETY_HINTS[mode] || "";
  }

  async function refreshStatus() {
    try {
      const data = await api("/api/status");
      $("appVersion").textContent = `v${data.version} · ${data.platform}`;
      $("workspacePath").textContent = data.workspace_dir;
      $("lmUrlMeta").textContent = data.lm_studio.base_url;
      state.running = Boolean(data.running);
      renderSafetyMode(data.safety_mode);

      const dot = $("lmDot");
      if (data.lm_studio.connected) {
        dot.className = "dot ok";
        const count = data.lm_studio.models.length;
        $("lmStatusText").textContent = count > 0 ? `LM Studio онлайн (${count} мод.)` : "LM Studio без модели";
      } else {
        dot.className = "dot err";
        $("lmStatusText").textContent = "LM Studio не подключена";
      }

      const select = $("modelSelect");
      const currentValue = data.selected_model || "";
      select.innerHTML = "";
      const autoOpt = document.createElement("option");
      autoOpt.value = "";
      autoOpt.textContent = "Автовыбор загруженной модели";
      select.appendChild(autoOpt);
      for (const m of data.lm_studio.models) {
        const opt = document.createElement("option");
        opt.value = m;
        opt.textContent = m;
        select.appendChild(opt);
      }
      select.value = currentValue;

      for (const pending of data.pending_approvals || []) {
        appendApprovalCard(pending);
      }
      updateApprovalBadge();
      renderCapabilities(data.capabilities || {});
    } catch (err) {
      $("lmDot").className = "dot err";
      $("lmStatusText").textContent = "Сервер недоступен";
    }
  }

  function renderCapabilities(caps) {
    const row = $("capsRow");
    if (!row) return;
    const labels = [
      ["clipboard", "Буфер обмена (pyperclip)"],
      ["screenshot", "Скриншоты (Pillow)"],
      ["gui_control", "Мышь и клавиатура (pyautogui)"],
    ];
    row.innerHTML = "";
    for (const [key, label] of labels) {
      const pill = document.createElement("div");
      pill.className = "cap-pill";
      const dot = document.createElement("span");
      dot.className = `dot ${caps[key] ? "ok" : "err"}`;
      const txt = document.createElement("span");
      txt.textContent = `${label}: ${caps[key] ? "готово" : "не установлено"}`;
      pill.appendChild(dot);
      pill.appendChild(txt);
      row.appendChild(pill);
    }
  }

  async function loadTools() {
    const data = await api("/api/tools");
    const grid = $("toolsGrid");
    grid.innerHTML = "";
    for (const tool of data.tools || []) {
      const card = document.createElement("div");
      card.className = "tool-item";

      const head = document.createElement("div");
      head.className = "card-head";
      const title = document.createElement("div");
      title.className = "card-title";
      title.textContent = tool.name;
      head.appendChild(title);
      head.appendChild(riskBadge(tool.risk));

      const cat = document.createElement("div");
      cat.className = "cat-tag";
      cat.textContent = tool.category;

      const desc = document.createElement("p");
      desc.textContent = tool.description;

      card.appendChild(head);
      card.appendChild(cat);
      card.appendChild(desc);
      grid.appendChild(card);
    }
  }

  async function loadAudit() {
    const data = await api("/api/audit?limit=120");
    const tbody = $("auditBody");
    tbody.innerHTML = "";
    const entries = data.entries || [];
    if (entries.length === 0) {
      const tr = document.createElement("tr");
      const td = document.createElement("td");
      td.colSpan = 5;
      td.className = "muted";
      td.textContent = "Пока нет записей.";
      tr.appendChild(td);
      tbody.appendChild(tr);
      return;
    }
    for (const item of entries) {
      const tr = document.createElement("tr");
      const ts = new Date(item.ts).toLocaleTimeString("ru-RU");
      const cells = [ts, item.event || "—", item.tool || "—"];
      cells.forEach((val, idx) => {
        const td = document.createElement("td");
        if (idx === 2) {
          const code = document.createElement("code");
          code.textContent = val;
          td.appendChild(code);
        } else {
          td.textContent = val;
        }
        tr.appendChild(td);
      });
      const riskTd = document.createElement("td");
      if (item.risk) riskTd.appendChild(riskBadge(item.risk));
      else riskTd.textContent = "—";
      tr.appendChild(riskTd);

      const sumTd = document.createElement("td");
      sumTd.textContent = item.summary || item.decision || "—";
      tr.appendChild(sumTd);
      tbody.appendChild(tr);
    }
  }

  async function loadSettings() {
    const cfg = await api("/api/settings");
    $("cfgBaseUrl").value = cfg.lm_studio_base_url || "";
    $("cfgApiKey").value = cfg.api_key || "";
    $("cfgModel").value = cfg.model || "";
    $("cfgWorkspace").value = cfg.workspace_dir || "";
    $("cfgMaxSteps").value = cfg.max_steps ?? 0;
    $("cfgTemp").value = cfg.temperature ?? 0.2;
    $("cfgGuards").checked = Boolean(cfg.enable_safety_guards);
    $("cfgRestrict").checked = Boolean(cfg.restrict_writes_to_workspace);
    $("cfgPrompt").value = cfg.system_prompt || "";
  }

  function handleEvent(evt) {
    if (!evt || !evt.id || state.seenEvents.has(evt.id)) return;
    state.seenEvents.add(evt.id);
    const d = evt.data || {};

    switch (evt.type) {
      case "user_message":
        appendMessage("user", d.text || "", "Вы");
        break;
      case "run_started":
        state.running = true;
        setAgentState(`Работает (${d.model})`, "running");
        break;
      case "assistant_thinking":
        state.running = true;
        if (state.pendingApprovals.size === 0) {
          setAgentState(`Шаг ${d.step}: думает…`, "running");
        }
        break;
      case "assistant_message":
        appendMessage("assistant", d.text || "", d.model ? `Агент · ${d.model}` : "Агент");
        break;
      case "tool_proposed":
        // Shown cleanly when approval or execution completes
        break;
      case "approval_required":
        appendApprovalCard(d);
        break;
      case "tool_executed":
        appendToolCard(d, d.dry_run ? "DRY-RUN" : d.ok ? "Выполнено" : "Ошибка");
        break;
      case "tool_denied":
        appendToolCard(d, "Заблокировано / Отклонено");
        break;
      case "tool_error":
        appendToolCard(d, "Ошибка инструмента");
        break;
      case "run_error":
        appendError(d.error || "Неизвестная ошибка выполнения.");
        break;
      case "run_stopped":
        appendError(d.reason || "Остановлено пользователем.");
        break;
      case "run_finished":
        state.running = false;
        state.pendingApprovals.clear();
        updateApprovalBadge();
        break;
      case "conversation_reset":
        state.pendingApprovals.clear();
        $("chatFeed").querySelectorAll(".msg,.msg-error,.tool-card,.approval-card").forEach((el) => el.remove());
        const empty = $("emptyState");
        if (empty) empty.classList.remove("hidden");
        updateApprovalBadge();
        break;
      case "settings_updated":
        if (d.safety_mode) renderSafetyMode(d.safety_mode);
        break;
    }
  }

  function connectEvents() {
    if (state.eventSource) state.eventSource.close();
    const es = new EventSource("/api/events");
    es.onmessage = (msg) => {
      try {
        handleEvent(JSON.parse(msg.data));
      } catch (_) {}
    };
    state.eventSource = es;
  }

  function switchView(viewName) {
    document.querySelectorAll(".nav-item").forEach((btn) => {
      btn.classList.toggle("active", btn.dataset.view === viewName);
    });
    document.querySelectorAll(".view").forEach((view) => {
      view.classList.toggle("active", view.id === `view-${viewName}`);
    });
    $("viewTitle").textContent = VIEW_TITLES[viewName] || viewName;
    if (viewName === "tools") loadTools();
    if (viewName === "audit") loadAudit();
    if (viewName === "settings") loadSettings();
  }

  async function sendMessage(text) {
    const cleaned = text.trim();
    if (!cleaned || state.running) return;
    try {
      state.running = true;
      setAgentState("Запуск…", "running");
      await api("/api/chat", {
        method: "POST",
        body: JSON.stringify({ message: cleaned }),
      });
      $("chatInput").value = "";
    } catch (err) {
      state.running = false;
      updateApprovalBadge();
      appendError(err.message);
    }
  }

  // Event bindings
  document.querySelectorAll(".nav-item").forEach((btn) => {
    btn.addEventListener("click", () => switchView(btn.dataset.view));
  });

  document.querySelectorAll(".prompt-chip").forEach((chip) => {
    chip.addEventListener("click", () => {
      $("chatInput").value = chip.dataset.prompt || "";
      sendMessage($("chatInput").value);
    });
  });

  $("chatForm").addEventListener("submit", (e) => {
    e.preventDefault();
    sendMessage($("chatInput").value);
  });

  $("chatInput").addEventListener("keydown", (e) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      sendMessage($("chatInput").value);
    }
  });

  $("stopBtn").addEventListener("click", async () => {
    try {
      await api("/api/stop", { method: "POST" });
      showToast("Сигнал остановки отправлен");
    } catch (err) {
      showToast(err.message);
    }
  });

  $("resetBtn").addEventListener("click", async () => {
    try {
      await api("/api/reset", { method: "POST" });
      showToast("Начат новый диалог");
    } catch (err) {
      showToast(err.message);
    }
  });

  $("refreshStatusBtn").addEventListener("click", () => {
    refreshStatus();
    showToast("Статус обновлён");
  });

  $("refreshAuditBtn").addEventListener("click", loadAudit);

  $("modelSelect").addEventListener("change", async (e) => {
    try {
      await api("/api/settings", {
        method: "PUT",
        body: JSON.stringify({ model: e.target.value }),
      });
      showToast(e.target.value ? `Модель: ${e.target.value}` : "Модель: автовыбор");
    } catch (err) {
      showToast(err.message);
    }
  });

  document.querySelectorAll("#safetyModes button").forEach((btn) => {
    btn.addEventListener("click", async () => {
      const mode = btn.dataset.mode;
      try {
        await api("/api/settings", {
          method: "PUT",
          body: JSON.stringify({ safety_mode: mode }),
        });
        renderSafetyMode(mode);
        showToast(`Режим: ${mode}`);
      } catch (err) {
        showToast(err.message);
      }
    });
  });

  $("settingsForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    try {
      await api("/api/settings", {
        method: "PUT",
        body: JSON.stringify({
          lm_studio_base_url: $("cfgBaseUrl").value.trim(),
          api_key: $("cfgApiKey").value.trim(),
          model: $("cfgModel").value.trim(),
          workspace_dir: $("cfgWorkspace").value.trim(),
          max_steps: Number($("cfgMaxSteps").value),
          temperature: Number($("cfgTemp").value),
          enable_safety_guards: $("cfgGuards").checked,
          restrict_writes_to_workspace: $("cfgRestrict").checked,
          system_prompt: $("cfgPrompt").value,
        }),
      });
      $("saveNote").textContent = "Сохранено";
      setTimeout(() => ($("saveNote").textContent = ""), 2500);
      refreshStatus();
    } catch (err) {
      showToast(err.message);
    }
  });

  // Boot
  refreshStatus();
  loadTools();
  connectEvents();
  setInterval(refreshStatus, 12000);
})();
