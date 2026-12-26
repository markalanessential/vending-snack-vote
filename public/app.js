(() => {
  const STORAGE_TOKEN = "vending_13380_token";
  const STORAGE_ROLE = "vending_13380_role";
  const STORAGE_VOTES = "vending_13380_votes";

  let token = localStorage.getItem(STORAGE_TOKEN) || "";
  let role = localStorage.getItem(STORAGE_ROLE) || "staff";
  let myVotes = loadVotes();
  let state = { snacks: [], suggestions: [], filter: "all", selectedSlot: "A1", selectedType: "Item stuck" };
  let pinBuffer = "";

  function loadVotes() {
    try { return JSON.parse(localStorage.getItem(STORAGE_VOTES) || "{}"); } catch { return {}; }
  }
  function saveVotes() {
    localStorage.setItem(STORAGE_VOTES, JSON.stringify(myVotes));
  }

  // ================= CONFETTI BURST =================
  const canvas = document.getElementById("confetti-canvas");
  const ctx = canvas.getContext("2d");
  let particles = [];
  let animId = null;

  function resizeCanvas() {
    canvas.width = window.innerWidth;
    canvas.height = window.innerHeight;
  }
  window.addEventListener("resize", resizeCanvas);
  resizeCanvas();

  function burstConfetti(x, y, colors = ["#ff4d8d", "#22d3ee", "#fbbf24", "#34d399", "#a855f7"]) {
    for (let i = 0; i < 24; i++) {
      const angle = (Math.PI * 2 * i) / 24 + (Math.random() - 0.5) * 0.4;
      const speed = 3 + Math.random() * 6;
      particles.push({
        x, y,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed - 2.5,
        size: 5 + Math.random() * 5,
        color: colors[i % colors.length],
        rot: Math.random() * 360,
        vrot: (Math.random() - 0.5) * 14,
        life: 1
      });
    }
    if (!animId) tickConfetti();
  }

  function tickConfetti() {
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    particles = particles.filter(p => p.life > 0.02);
    for (const p of particles) {
      p.x += p.vx;
      p.y += p.vy;
      p.vy += 0.24;
      p.rot += p.vrot;
      p.life -= 0.024;
      ctx.save();
      ctx.globalAlpha = Math.max(0, p.life);
      ctx.translate(p.x, p.y);
      ctx.rotate((p.rot * Math.PI) / 180);
      ctx.fillStyle = p.color;
      ctx.fillRect(-p.size / 2, -p.size / 2, p.size, p.size * 0.65);
      ctx.restore();
    }
    if (particles.length > 0) animId = requestAnimationFrame(tickConfetti);
    else animId = null;
  }

  // ================= TOAST =================
  let toastTimer = null;
  function showToast(msg) {
    const el = document.getElementById("toast");
    el.textContent = msg;
    el.classList.add("show");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.remove("show"), 2400);
  }

  // ================= API HELPER =================
  async function api(path, opts = {}) {
    const headers = { "Content-Type": "application/json", ...(opts.headers || {}) };
    if (token) headers["x-vending-token"] = token;
    const res = await fetch(path, { ...opts, headers });
    const data = await res.json().catch(() => ({}));
    if (res.status === 401 && path !== "/api/verify-pin") {
      lockApp();
      throw new Error("Session expired — please enter PIN");
    }
    if (!res.ok) throw new Error(data.error || "Request failed");
    return data;
  }

  // ================= PIN PAD =================
  const pinDots = [...document.querySelectorAll("#pin-dots .pin-dot")];
  const pinDotsWrap = document.getElementById("pin-dots");
  const pinError = document.getElementById("pin-error");

  function renderPinDots() {
    pinDots.forEach((d, i) => d.classList.toggle("filled", i < pinBuffer.length));
  }

  async function submitPin() {
    pinError.textContent = "";
    try {
      const data = await api("/api/verify-pin", {
        method: "POST",
        body: JSON.stringify({ pin: pinBuffer })
      });
      token = data.token;
      role = data.role || "staff";
      localStorage.setItem(STORAGE_TOKEN, token);
      localStorage.setItem(STORAGE_ROLE, role);
      pinBuffer = "";
      renderPinDots();
      burstConfetti(window.innerWidth / 2, window.innerHeight / 2);
      await unlockApp();
    } catch (err) {
      pinError.textContent = err.message || "Incorrect PIN";
      pinDotsWrap.classList.remove("shake");
      void pinDotsWrap.offsetWidth;
      pinDotsWrap.classList.add("shake");
      pinBuffer = "";
      renderPinDots();
    }
  }

  function handleKey(k) {
    if (k === "clear") { pinBuffer = ""; pinError.textContent = ""; renderPinDots(); return; }
    if (k === "back") { pinBuffer = pinBuffer.slice(0, -1); renderPinDots(); return; }
    if (/^\d$/.test(k) && pinBuffer.length < 4) {
      pinBuffer += k;
      renderPinDots();
      if (pinBuffer.length === 4) submitPin();
    }
  }

  document.querySelectorAll(".keypad .key").forEach(btn => {
    btn.addEventListener("click", () => handleKey(btn.dataset.key));
  });

  window.addEventListener("keydown", (e) => {
    if (!document.getElementById("pin-screen").classList.contains("hidden")) {
      if (e.key >= "0" && e.key <= "9") handleKey(e.key);
      else if (e.key === "Backspace") handleKey("back");
      else if (e.key === "Escape") handleKey("clear");
    }
  });

  function lockApp() {
    token = "";
    role = "staff";
    localStorage.removeItem(STORAGE_TOKEN);
    localStorage.removeItem(STORAGE_ROLE);
    document.getElementById("app-shell").classList.add("hidden");
    document.getElementById("pin-screen").classList.remove("hidden");
    pinBuffer = "";
    renderPinDots();
  }

  async function unlockApp() {
    try {
      const data = await api("/api/bootstrap");
      state.snacks = data.snacks || [];
      state.suggestions = data.suggestions || [];
      role = data.role || role;
      document.getElementById("pin-screen").classList.add("hidden");
      document.getElementById("app-shell").classList.remove("hidden");
      document.getElementById("admin-nav-btn").classList.toggle("hidden", role !== "admin");
      renderSnacks();
      renderSuggestions();
      if (role === "admin") loadAdminOverview();
    } catch {
      lockApp();
    }
  }

  // ================= CUSTOM CRINKLED SNACK BAG SVG FOR UNMATCHED SUGGESTIONS =================
  function escHtml(s) {
    return String(s || "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  }

  function makeBagSvg(name, color) {
    const clean = escHtml(name).slice(0, 26);
    const words = clean.split(" ");
    const line1 = words.slice(0, 2).join(" ");
    const line2 = words.slice(2, 4).join(" ");
    const uid = "g" + Math.random().toString(36).slice(2, 7);
    return `
      <svg class="snack-cutout" viewBox="0 0 160 190" width="128" height="145" aria-label="${clean}">
        <defs>
          <linearGradient id="${uid}" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stop-color="${color}" />
            <stop offset="100%" stop-color="#1e1b4b" />
          </linearGradient>
          <linearGradient id="shine-${uid}" x1="0" y1="0" x2="1" y2="0">
            <stop offset="0%" stop-color="rgba(255,255,255,0.38)" />
            <stop offset="30%" stop-color="rgba(255,255,255,0.06)" />
            <stop offset="75%" stop-color="rgba(0,0,0,0.08)" />
            <stop offset="100%" stop-color="rgba(255,255,255,0.22)" />
          </linearGradient>
        </defs>
        <!-- Crimped top & bottom bag silhouette -->
        <path d="M24 14 L34 6 L44 14 L54 6 L64 14 L74 6 L84 14 L94 6 L104 14 L114 6 L124 14 L136 14 L142 30 Q148 95 140 160 L136 176 L124 184 L114 176 L104 184 L94 176 L84 184 L74 176 L64 184 L54 176 L44 184 L34 176 L24 176 L18 160 Q12 95 20 30 Z"
          fill="url(#${uid})" stroke="rgba(255,255,255,0.35)" stroke-width="2" />
        <path d="M22 26 Q80 34 138 26 L140 162 Q80 156 20 162 Z" fill="url(#shine-${uid})" />
        <rect x="28" y="52" width="104" height="78" rx="14" fill="rgba(15,16,36,0.52)" stroke="rgba(255,255,255,0.3)" stroke-width="1.5" />
        <text x="80" y="74" text-anchor="middle" fill="#fbbf24" font-family="Fredoka,sans-serif" font-size="11" font-weight="700">NEW IDEA</text>
        <text x="80" y="96" text-anchor="middle" fill="#ffffff" font-family="Fredoka,sans-serif" font-size="14" font-weight="700">${line1}</text>
        ${line2 ? `<text x="80" y="114" text-anchor="middle" fill="#e2e8f0" font-family="Fredoka,sans-serif" font-size="12" font-weight="600">${line2}</text>` : ""}
      </svg>
    `;
  }

  // ================= RENDER SNACKS =================
  function renderSnacks() {
    const grid = document.getElementById("snacks-grid");
    const totalVotes = state.snacks.reduce((sum, s) => sum + (s.upvotes || 0) + (s.downvotes || 0), 0);
    document.getElementById("total-votes-pill").textContent = `${totalVotes} vote${totalVotes === 1 ? "" : "s"}`;

    const ranked = [...state.snacks].sort((a, b) => (b.upvotes - b.downvotes) - (a.upvotes - a.downvotes));
    const topId = ranked[0] && (ranked[0].upvotes - ranked[0].downvotes) > 0 ? ranked[0].id : null;
    const hotIds = new Set(ranked.slice(1, 3).filter(s => (s.upvotes - s.downvotes) > 0).map(s => s.id));

    let list = [...state.snacks];
    if (state.filter === "top") {
      list.sort((a, b) => (b.upvotes - b.downvotes) - (a.upvotes - a.downvotes) || b.upvotes - a.upvotes);
    } else if (state.filter === "NEW") {
      list = list.filter(s => s.slot === "NEW");
    } else if (["A", "B", "C"].includes(state.filter)) {
      list = list.filter(s => s.slot.startsWith(state.filter));
    }

    grid.innerHTML = list.map(s => {
      const voted = myVotes["snack:" + s.id] || null;
      const price = "$" + (s.price_cents / 100).toFixed(s.price_cents % 100 === 0 ? 0 : 2);
      const badge = s.id === topId
        ? '<div class="crown-badge">👑 Crowd Favorite</div>'
        : hotIds.has(s.id)
          ? '<div class="crown-badge">🔥 Hot Pick</div>'
          : "";
      return `
        <article class="snack-card" data-snack-id="${s.id}">
          <div>
            <div class="card-top-row">
              <span class="slot-badge">${escHtml(s.slot)}</span>
              <span class="price-badge">${price}</span>
            </div>
            ${badge}
            <div class="cutout-stage">
              <div class="cutout-glow" style="background:${escHtml(s.accent_color)}"></div>
              <img class="snack-cutout" src="${escHtml(s.image_url)}" alt="${escHtml(s.name)}" loading="lazy" />
              <div class="shelf-line"></div>
            </div>
            <div class="snack-info">
              <div class="snack-name">${escHtml(s.name)}</div>
              <div class="snack-sub">${escHtml(s.subtitle)}</div>
            </div>
          </div>
          <div class="vote-row">
            <button class="vote-btn up ${voted === "up" ? "voted" : ""}" data-dir="up" aria-label="Like ${escHtml(s.name)}">
              <span>👍</span><span class="vote-num">${s.upvotes}</span>
            </button>
            <button class="vote-btn down ${voted === "down" ? "voted" : ""}" data-dir="down" aria-label="Dislike ${escHtml(s.name)}">
              <span>👎</span><span class="vote-num">${s.downvotes}</span>
            </button>
          </div>
        </article>
      `;
    }).join("");

    grid.querySelectorAll(".cutout-stage").forEach(stage => {
      stage.addEventListener("click", () => {
        const img = stage.querySelector(".snack-cutout");
        img.classList.remove("boing");
        void img.offsetWidth;
        img.classList.add("boing");
      });
    });

    grid.querySelectorAll(".vote-btn").forEach(btn => {
      btn.addEventListener("click", async (e) => {
        const card = btn.closest(".snack-card");
        const id = card.dataset.snackId;
        const dir = btn.dataset.dir;
        await handleVote("snack", id, dir, e);
      });
    });
  }

  // ================= RENDER SUGGESTIONS =================
  function renderSuggestions() {
    const grid = document.getElementById("suggestions-grid");
    document.getElementById("sug-count").textContent = `${state.suggestions.length} idea${state.suggestions.length === 1 ? "" : "s"}`;

    if (!state.suggestions.length) {
      grid.innerHTML = '<div class="empty-state">🍿 No snack requests yet! Be the first to recommend your favorite above.</div>';
      return;
    }

    const sorted = [...state.suggestions].sort((a, b) => (b.upvotes - b.downvotes) - (a.upvotes - a.downvotes));
    const topId = sorted[0] && (sorted[0].upvotes - sorted[0].downvotes) > 0 ? sorted[0].id : null;

    grid.innerHTML = sorted.map(s => {
      const voted = myVotes["sug:" + s.id] || null;
      const visual = s.image_url
        ? `<img class="snack-cutout" src="${escHtml(s.image_url)}" alt="${escHtml(s.name)}" loading="lazy" />`
        : makeBagSvg(s.name, s.accent_color || "#EC4899");
      const badge = s.id === topId ? '<div class="crown-badge">⭐ Top Craving</div>' : "";
      const meta = [s.note, s.suggested_by ? `— ${s.suggested_by}` : ""].filter(Boolean).join(" ");
      return `
        <article class="snack-card" data-sug-id="${s.id}">
          <div>
            <div class="card-top-row">
              <span class="slot-badge">IDEA</span>
              <span class="price-badge">Net ${(s.upvotes - s.downvotes) >= 0 ? "+" : ""}${s.upvotes - s.downvotes}</span>
            </div>
            ${badge}
            <div class="cutout-stage">
              <div class="cutout-glow" style="background:${escHtml(s.accent_color || "#EC4899")}"></div>
              ${visual}
              <div class="shelf-line"></div>
            </div>
            <div class="snack-info">
              <div class="snack-name">${escHtml(s.name)}</div>
              <div class="snack-sub">${escHtml(meta || "Staff request")}</div>
            </div>
          </div>
          <div class="vote-row">
            <button class="vote-btn up ${voted === "up" ? "voted" : ""}" data-dir="up">
              <span>👍</span><span class="vote-num">${s.upvotes}</span>
            </button>
            <button class="vote-btn down ${voted === "down" ? "voted" : ""}" data-dir="down">
              <span>👎</span><span class="vote-num">${s.downvotes}</span>
            </button>
          </div>
        </article>
      `;
    }).join("");

    grid.querySelectorAll(".vote-btn").forEach(btn => {
      btn.addEventListener("click", async (e) => {
        const card = btn.closest(".snack-card");
        const id = card.dataset.sugId;
        await handleVote("sug", id, btn.dataset.dir, e);
      });
    });
  }

  // ================= VOTE LOGIC =================
  async function handleVote(kind, id, dir, event) {
    const key = `${kind}:${id}`;
    const prev = myVotes[key] || null;
    let deltaUp = 0, deltaDown = 0;

    if (prev === dir) {
      delete myVotes[key];
      if (dir === "up") deltaUp = -1; else deltaDown = -1;
    } else {
      myVotes[key] = dir;
      if (dir === "up") { deltaUp = 1; if (prev === "down") deltaDown = -1; }
      else { deltaDown = 1; if (prev === "up") deltaUp = -1; }
    }
    saveVotes();

    const rect = event.currentTarget.getBoundingClientRect();
    if (dir === "up" && prev !== "up") {
      burstConfetti(rect.left + rect.width / 2, rect.top, ["#34d399", "#fbbf24", "#22d3ee", "#ff4d8d"]);
    }

    try {
      const endpoint = kind === "snack" ? `/api/snacks/${id}/vote` : `/api/suggestions/${id}/vote`;
      const data = await api(endpoint, { method: "POST", body: JSON.stringify({ deltaUp, deltaDown }) });
      if (kind === "snack") {
        const idx = state.snacks.findIndex(s => s.id === id);
        if (idx >= 0) state.snacks[idx] = data.snack;
        renderSnacks();
      } else {
        const idx = state.suggestions.findIndex(s => String(s.id) === String(id));
        if (idx >= 0) state.suggestions[idx] = data.suggestion;
        renderSuggestions();
      }
      showToast(dir === "up" && prev !== "up" ? "Vote counted! 🎉" : "Vote updated!");
    } catch (err) {
      showToast(err.message);
    }
  }

  // ================= FORMS & TABS =================
  document.querySelectorAll(".filter-chip").forEach(chip => {
    chip.addEventListener("click", () => {
      document.querySelectorAll(".filter-chip").forEach(c => c.classList.remove("active"));
      chip.classList.add("active");
      state.filter = chip.dataset.filter;
      renderSnacks();
    });
  });

  function switchTab(tabName) {
    document.querySelectorAll(".nav-btn").forEach(b => b.classList.toggle("active", b.dataset.tab === tabName));
    document.querySelectorAll(".tab-panel").forEach(p => p.classList.toggle("active", p.id === "tab-" + tabName));
    if (tabName === "admin" && role === "admin") loadAdminOverview();
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  document.querySelectorAll(".nav-btn").forEach(btn => {
    btn.addEventListener("click", () => switchTab(btn.dataset.tab));
  });

  document.getElementById("suggestion-form").addEventListener("submit", async (e) => {
    e.preventDefault();
    const fb = document.getElementById("sug-feedback");
    const nameEl = document.getElementById("sug-name");
    const noteEl = document.getElementById("sug-note");
    const byEl = document.getElementById("sug-by");
    fb.textContent = "";
    try {
      const data = await api("/api/suggestions", {
        method: "POST",
        body: JSON.stringify({ name: nameEl.value, note: noteEl.value, suggestedBy: byEl.value })
      });
      myVotes["sug:" + data.suggestion.id] = "up";
      saveVotes();
      state.suggestions.unshift(data.suggestion);
      renderSuggestions();
      nameEl.value = "";
      noteEl.value = "";
      fb.className = "form-feedback ok";
      fb.textContent = "Added to the board! Everyone can vote on it now.";
      burstConfetti(window.innerWidth / 2, 220);
      showToast("Snack suggestion added! 🚀");
    } catch (err) {
      fb.className = "form-feedback err";
      fb.textContent = err.message;
    }
  });

  function updateIssueMailto() {
    const subj = encodeURIComponent(`Vending Machine #13380 Issue — Slot ${state.selectedSlot} (${state.selectedType})`);
    const body = encodeURIComponent(`Machine Serial: 13380\nSlot: ${state.selectedSlot}\nIssue: ${state.selectedType}\nDetails: ${document.getElementById("issue-details").value}\nRefund Contact: ${document.getElementById("issue-contact").value}`);
    document.getElementById("issue-mailto").href = `mailto:markrienzo+vending@mail.grokbot.com?subject=${subj}&body=${body}`;
  }

  document.querySelectorAll("#slot-picker .select-chip").forEach(btn => {
    btn.addEventListener("click", () => {
      document.querySelectorAll("#slot-picker .select-chip").forEach(b => b.classList.remove("active"));
      btn.classList.add("active");
      state.selectedSlot = btn.dataset.slot;
      updateIssueMailto();
    });
  });

  document.querySelectorAll("#type-picker .select-chip").forEach(btn => {
    btn.addEventListener("click", () => {
      document.querySelectorAll("#type-picker .select-chip").forEach(b => b.classList.remove("active"));
      btn.classList.add("active");
      state.selectedType = btn.dataset.type;
      updateIssueMailto();
    });
  });

  document.getElementById("issue-details").addEventListener("input", updateIssueMailto);
  document.getElementById("issue-contact").addEventListener("input", updateIssueMailto);

  document.getElementById("issue-form").addEventListener("submit", async (e) => {
    e.preventDefault();
    const fb = document.getElementById("issue-feedback");
    const detailsEl = document.getElementById("issue-details");
    const contactEl = document.getElementById("issue-contact");
    fb.textContent = "";
    try {
      await api("/api/issues", {
        method: "POST",
        body: JSON.stringify({
          slot: state.selectedSlot,
          issueType: state.selectedType,
          details: detailsEl.value,
          contact: contactEl.value
        })
      });
      detailsEl.value = "";
      fb.className = "form-feedback ok";
      fb.textContent = "✅ Issue reported! We'll check it out ASAP.";
      showToast("Issue submitted!");
    } catch (err) {
      fb.className = "form-feedback err";
      fb.textContent = err.message;
    }
  });

  // ================= ADMIN OVERVIEW =================
  async function loadAdminOverview() {
    const container = document.getElementById("admin-content");
    container.innerHTML = '<div class="glass-card">Loading owner dashboard...</div>';
    try {
      const data = await api("/api/admin/overview");
      container.innerHTML = `
        <div class="glass-card admin-section">
          <h3>🛠️ Reported Issues (${data.issues.length})</h3>
          <div class="admin-list" style="margin-top:12px">
            ${data.issues.length ? data.issues.map(i => `
              <div class="admin-item">
                <div>
                  <strong>[${escHtml(i.slot)}] ${escHtml(i.issue_type)}</strong>
                  <span style="margin-left:6px;color:${i.status === "resolved" ? "#34d399" : "#fbbf24"}">(${escHtml(i.status)})</span>
                  <div style="font-size:13px;color:#cbd5e1;margin-top:3px">${escHtml(i.details)}</div>
                  ${i.contact ? `<div style="font-size:12px;color:#a5b4fc;margin-top:2px">Contact: ${escHtml(i.contact)}</div>` : ""}
                </div>
                <div style="display:flex;gap:6px">
                  <button class="admin-mini-btn" data-toggle-issue="${i.id}" data-next="${i.status === "resolved" ? "open" : "resolved"}">${i.status === "resolved" ? "Reopen" : "Resolve"}</button>
                  <button class="admin-mini-btn danger" data-del-issue="${i.id}">Delete</button>
                </div>
              </div>
            `).join("") : '<div style="color:#94a3b8;font-size:13.5px">No issues reported!</div>'}
          </div>
        </div>

        <div class="glass-card admin-section">
          <h3>🏆 Snack Vote Rankings</h3>
          <div class="admin-list" style="margin-top:12px">
            ${data.snacks.map((s, idx) => `
              <div class="admin-item">
                <div><strong>#${idx + 1} [${escHtml(s.slot)}] ${escHtml(s.name)}</strong></div>
                <div>👍 ${s.upvotes} &nbsp; 👎 ${s.downvotes} &nbsp; <strong>Net: ${s.upvotes - s.downvotes}</strong></div>
              </div>
            `).join("")}
          </div>
        </div>

        <div class="glass-card admin-section">
          <h3>💡 Top Staff Suggestions (${data.suggestions.length})</h3>
          <div class="admin-list" style="margin-top:12px">
            ${data.suggestions.length ? data.suggestions.map(s => `
              <div class="admin-item">
                <div><strong>${escHtml(s.name)}</strong> <span style="color:#94a3b8;font-size:12.5px">(${escHtml(s.note || "No note")})</span></div>
                <div style="display:flex;align-items:center;gap:8px">
                  <span>👍 ${s.upvotes} / 👎 ${s.downvotes}</span>
                  <button class="admin-mini-btn danger" data-del-sug="${s.id}">Delete</button>
                </div>
              </div>
            `).join("") : '<div style="color:#94a3b8;font-size:13.5px">No suggestions yet.</div>'}
          </div>
        </div>
      `;

      container.querySelectorAll("[data-toggle-issue]").forEach(b => {
        b.addEventListener("click", async () => {
          await api(`/api/admin/issues/${b.dataset.toggleIssue}`, { method: "PATCH", body: JSON.stringify({ status: b.dataset.next }) });
          loadAdminOverview();
        });
      });
      container.querySelectorAll("[data-del-issue]").forEach(b => {
        b.addEventListener("click", async () => {
          await api(`/api/admin/issues/${b.dataset.delIssue}`, { method: "DELETE" });
          loadAdminOverview();
        });
      });
      container.querySelectorAll("[data-del-sug]").forEach(b => {
        b.addEventListener("click", async () => {
          await api(`/api/admin/suggestions/${b.dataset.delSug}`, { method: "DELETE" });
          state.suggestions = state.suggestions.filter(x => String(x.id) !== String(b.dataset.delSug));
          renderSuggestions();
          loadAdminOverview();
        });
      });
    } catch (err) {
      container.innerHTML = `<div class="glass-card">${escHtml(err.message)}</div>`;
    }
  }

  document.getElementById("refresh-btn").addEventListener("click", () => { unlockApp(); showToast("Board refreshed!"); });
  document.getElementById("lock-btn").addEventListener("click", () => { lockApp(); showToast("Locked"); });
  document.getElementById("open-admin-btn").addEventListener("click", () => {
    if (role === "admin") switchTab("admin");
    else { lockApp(); showToast("Enter Admin PIN on the keypad"); }
  });
  document.getElementById("admin-refresh-btn").addEventListener("click", loadAdminOverview);

  // Auto-unlock if valid token saved
  if (token) unlockApp();
})();
