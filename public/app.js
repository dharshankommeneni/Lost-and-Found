const state = {
  token: localStorage.getItem("findly-token"),
  user: null,
  items: [],
  matches: [],
  notifications: [],
  admin: null,
  page: "overview",
  reportType: "lost",
  reportImage: null,
  reportFilters: { search: "", type: "all", status: "all" },
  matchFilter: "all",
  searchTimer: null,
  mapPicker: null,
  mapMarker: null
};

const app = document.querySelector("#app");
const toastRegion = document.querySelector("#toast-region");
const icons = { overview: "⌂", reports: "▣", matches: "◇", notifications: "♧", admin: "▤" };
const itemIcons = { Electronics: "◉", Accessories: "◈", Keys: "⌘", Bags: "▱", Clothing: "⌑", Documents: "▤", Other: "✧" };
const statusNames = {
  open: "Open", match_found: "Match found", verification_pending: "Verification pending",
  verified: "Verified", approved: "Admin approved", handover_scheduled: "Handover scheduled",
  recovered: "Recovered", closed: "Closed", disputed: "Needs review"
};
const stages = [
  ["Match found", "Compare report details"],
  ["Verification", "Confirm a private detail"],
  ["Admin review", "Safe return approval"],
  ["Handover", "Arrange collection"],
  ["Recovered", "Case closed"]
];

function esc(value) {
  return String(value ?? "").replace(/[&<>"']/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[char]);
}

function initials(name) {
  return String(name || "").split(/\s+/).map((part) => part[0] || "").join("").slice(0, 2).toUpperCase();
}

function dateLabel(date, options = { month: "short", day: "numeric" }) {
  if (!date) return "Date not set";
  return new Intl.DateTimeFormat("en", options).format(new Date(date));
}

function ago(date) {
  const minutes = Math.max(1, Math.floor((Date.now() - new Date(date).getTime()) / 60000));
  if (minutes < 60) return `${minutes}m ago`;
  if (minutes < 1440) return `${Math.floor(minutes / 60)}h ago`;
  if (minutes < 43200) return `${Math.floor(minutes / 1440)}d ago`;
  return dateLabel(date);
}

function toast(message, error = false) {
  const element = document.createElement("div");
  element.className = `toast${error ? " error" : ""}`;
  element.innerHTML = `<span class="toast-icon">${error ? "!" : "✓"}</span><span>${esc(message)}</span>`;
  toastRegion.append(element);
  setTimeout(() => element.remove(), 3800);
}

async function api(url, options = {}) {
  const headers = {
    ...(options.body ? { "Content-Type": "application/json" } : {}),
    ...(state.token ? { Authorization: `Bearer ${state.token}` } : {}),
    ...options.headers
  };
  let response;
  try { response = await fetch(url, { ...options, headers }); }
  catch { throw new Error("Can’t reach Findly right now. Check that the server is running."); }
  const result = await response.json().catch(() => ({}));
  if (response.status === 401 && url !== "/api/auth/login") {
    state.token = null;
    localStorage.removeItem("findly-token");
    state.user = null;
    renderLogin();
  }
  if (!response.ok) throw new Error(result.error || "Something went wrong. Please try again.");
  return result;
}

async function refreshData() {
  const result = await api("/api/bootstrap");
  state.user = result.user;
  state.items = result.items;
  state.matches = result.matches;
  state.notifications = result.notifications;
  state.admin = result.admin || null;
  renderApp();
}

function renderLogin(errorMessage = "") {
  app.innerHTML = `
    <main class="login-screen">
      <section class="login-brand-panel">
        <a class="brand" href="#" aria-label="Findly home"><div class="brand-mark">f<span>.</span></div><div>findly<div class="brand-caption">Lost & found, thoughtfully.</div></div></a>
        <div class="login-pitch">
          <div class="eyebrow">Good things find their way home</div>
          <h1>Lost something?<br>Let’s find it.</h1>
          <p>Findly brings your community together to reunite people with the things they care about — safely, simply, and with a little help from AI.</p>
        </div>
        <div class="login-benefits"><span>Private by design</span><span>Smart matching</span><span>Real people, real returns</span></div>
      </section>
      <section class="login-form-panel">
        <form class="login-form" id="login-form">
          <h2>Welcome back</h2><p>Sign in to your Findly community and pick up where you left off.</p>
          <div class="login-error${errorMessage ? " show" : ""}" id="login-error">${esc(errorMessage)}</div>
          <div class="field"><label for="login-email">Email address</label><input id="login-email" type="email" autocomplete="username" value="alex@findly.demo" required></div>
          <div class="field"><label for="login-password">Password</label><input id="login-password" type="password" autocomplete="current-password" value="findly-demo" required></div>
          <button class="primary-button" type="submit">Sign in <span>→</span></button>
          <div class="demo-accounts"><strong>Try the demo</strong>
            <div class="demo-account-row"><span>Community member</span><span>findly-demo</span></div>
            <div class="demo-account-row"><span>Administrator</span><span>findly-admin</span></div>
          </div>
          <button class="switch-account" type="button" id="switch-account">Continue as administrator</button>
        </form>
      </section>
    </main>`;
  document.querySelector("#login-form").addEventListener("submit", login);
  document.querySelector("#switch-account").addEventListener("click", () => {
    const adminSelected = document.querySelector("#login-email").value === "admin@findly.demo";
    document.querySelector("#login-email").value = adminSelected ? "alex@findly.demo" : "admin@findly.demo";
    document.querySelector("#login-password").value = adminSelected ? "findly-demo" : "findly-admin";
    document.querySelector("#switch-account").textContent = adminSelected ? "Continue as administrator" : "Continue as community member";
  });
}

async function login(event) {
  event.preventDefault();
  const button = event.currentTarget.querySelector("button[type=submit]");
  const error = document.querySelector("#login-error");
  button.disabled = true;
  button.textContent = "Signing in…";
  error.classList.remove("show");
  try {
    const result = await api("/api/auth/login", {
      method: "POST",
      body: JSON.stringify({ email: document.querySelector("#login-email").value, password: document.querySelector("#login-password").value })
    });
    state.token = result.token;
    localStorage.setItem("findly-token", state.token);
    state.page = "overview";
    await refreshData();
  } catch (exception) {
    error.textContent = exception.message;
    error.classList.add("show");
    button.disabled = false;
    button.innerHTML = "Sign in <span>→</span>";
  }
}

function navButton(page, label, icon, count = null) {
  return `<button class="nav-item${state.page === page ? " active" : ""}" data-page="${page}">
    <span class="nav-icon">${icon}</span><span>${label}</span>${count ? `<span class="nav-count">${count}</span>` : ""}</button>`;
}

function renderApp() {
  if (!state.user) return renderLogin();
  const isAdmin = state.user.role === "admin";
  const unread = state.notifications.filter((note) => !note.read).length;
  const lostCount = state.items.filter((item) => item.ownerId === state.user.id && item.type === "lost").length;
  app.innerHTML = `
    <div class="app-shell">
      <aside class="sidebar">
        <a class="brand" href="#" data-page="overview"><div class="brand-mark">f<span>.</span></div><div>findly<div class="brand-caption">Lost & found, thoughtfully.</div></div></a>
        <div class="nav-caption">Workspace</div>
        <nav class="nav-list" aria-label="Main navigation">
          ${navButton("overview", "Overview", icons.overview)}
          ${navButton("reports", "My reports", icons.reports, lostCount || null)}
          ${navButton("matches", "Potential matches", icons.matches, state.matches.length || null)}
          ${navButton("notifications", "Notifications", icons.notifications, unread || null)}
          ${isAdmin ? navButton("admin", "Admin dashboard", icons.admin) : ""}
        </nav>
        <div class="sidebar-bottom">
          <div class="help-card"><div class="help-orb"></div><div class="help-icon">✳</div><strong>Here to help</strong><p>Our community makes better things happen. Every report helps.</p></div>
          <button class="profile-button" id="profile-menu"><span class="avatar">${esc(initials(state.user.name))}</span><span class="profile-copy"><strong>${esc(state.user.name)}</strong><span>${isAdmin ? "Administrator" : "Community member"}</span></span><span class="profile-caret">⌄</span></button>
        </div>
      </aside>
      <main class="main-panel">
        <header class="topbar"><a class="mobile-brand" href="#" data-page="overview"><span class="brand-mark">f<span>.</span></span>findly</a>
          <div class="breadcrumb">Workspace <span> / </span> <b>${esc(pageTitle())}</b></div>
          <div class="topbar-actions"><span class="role-chip">${isAdmin ? "✦ Admin view" : "✦ Community"}</span>
            <button class="icon-button" id="notification-shortcut" aria-label="Open notifications">♧${unread ? '<span class="notification-dot"></span>' : ""}</button>
            <span class="avatar">${esc(initials(state.user.name))}</span>
          </div>
        </header>
        <section class="page-content" id="page-content">${pageMarkup()}</section>
      </main>
    </div>`;
  document.querySelectorAll("[data-page]").forEach((button) => button.addEventListener("click", (event) => {
    event.preventDefault();
    state.page = button.dataset.page;
    renderApp();
  }));
  document.querySelector("#profile-menu").addEventListener("click", logout);
  document.querySelector("#notification-shortcut").addEventListener("click", () => { state.page = "notifications"; renderApp(); });
  bindPageEvents();
}

function pageTitle() {
  return { overview: "Overview", reports: "My reports", matches: "Potential matches", notifications: "Notifications", admin: "Admin dashboard" }[state.page] || "Overview";
}

function pageMarkup() {
  if (state.page === "reports") return reportsPage();
  if (state.page === "matches") return matchesPage();
  if (state.page === "notifications") return notificationsPage();
  if (state.page === "admin" && state.user.role === "admin") return adminPage();
  return overviewPage();
}

function heading(kicker, title, description, button = true) {
  return `<div class="page-heading"><div><div class="eyebrow">${esc(kicker)}</div><h1>${esc(title)}</h1><p>${esc(description)}</p></div>${button ? '<button class="primary-button" data-action="new-report">＋ &nbsp; New report</button>' : ""}</div>`;
}

function overviewPage() {
  if (state.user.role === "admin") return adminOverviewPage();
  const myLost = state.items.filter((item) => item.ownerId === state.user.id && item.type === "lost");
  const matches = state.matches.filter((match) => match.isClaimant);
  const recovered = myLost.filter((item) => item.status === "recovered").length;
  const latestMatches = matches.slice(0, 3);
  const latestActivity = state.notifications.slice(0, 4);
  return `
    ${heading("Your community, connected", `Good morning, ${state.user.name.split(" ")[0]}.`, "A little bit of hope goes a long way. Here’s what’s happening with your items.")}
    <section class="hero-card">
      <div class="hero-copy"><div class="hero-kicker">✦ &nbsp; A smarter way to search</div><h2>Lost something?<br>We’re on it.</h2><p>Tell us what you’re looking for. Our community and intelligent matching will help it find its way back.</p>
        <div class="hero-actions"><button class="primary-button" data-action="new-report">Report something lost <span>→</span></button><button class="secondary-button" data-action="new-found">I found something</button></div>
      </div>
      <div class="hero-art" aria-hidden="true"><div class="orbit one"></div><div class="orbit two"></div><div class="art-item main">⌕</div><div class="art-item small a">✦</div><div class="art-item small b">◈</div><span class="spark s1">✳</span><span class="spark s2">✧</span></div>
    </section>
    <div class="stats-grid">
      ${statCard("Your lost reports", myLost.length, "Across your community", "▣", "")}
      ${statCard("Potential matches", matches.length, matches.length ? "New leads to explore" : "We’re keeping watch", "◇", "teal")}
      ${statCard("In progress", myLost.filter((item) => ["verification_pending", "verified", "approved", "handover_scheduled"].includes(item.status)).length, "Moving toward a safe return", "↗", "orange")}
      ${statCard("Items recovered", recovered, recovered ? "A little joy, returned" : "Your next story could be here", "♡", "purple")}
    </div>
    <div class="content-grid">
      <section class="panel"><div class="panel-heading"><div><h3>Matches worth a look</h3><p>Our latest leads, ranked by shared details</p></div><button class="text-button" data-page="matches">See all →</button></div>
        ${latestMatches.length ? latestMatches.map(matchRow).join("") : '<div class="empty-state"><div class="empty-icon">⌕</div><b>We’re keeping an eye out</b>When there’s a likely match, you’ll see it here.</div>'}
      </section>
      <section class="panel"><div class="panel-heading"><div><h3>Recent activity</h3><p>A little update from Findly</p></div><button class="text-button" data-page="notifications">See all</button></div>
        ${latestActivity.length ? `<div class="activity-list">${latestActivity.map(activityRow).join("")}</div>` : '<div class="empty-state">Your updates will show up here.</div>'}
        <div class="safety-note"><span class="safety-icon">◈</span><div><strong>Your details stay yours</strong><p>Private item details are only used to verify ownership — never shown to other members.</p></div></div>
      </section>
    </div>`;
}

function statCard(label, value, foot, icon, tone) {
  return `<div class="stat-card"><div class="stat-top"><span class="stat-label">${esc(label)}</span><span class="stat-icon ${tone}">${icon}</span></div><div class="stat-number">${value}</div><div class="stat-foot"><span class="${value ? "positive" : ""}">${value ? "✦ " : ""}</span>${esc(foot)}</div></div>`;
}

function activityRow(note) {
  const type = note.type === "match" ? "◇" : note.type === "verification" ? "✓" : "↗";
  const tone = note.type === "match" ? "" : note.type === "verification" ? "teal" : "orange";
  return `<div class="activity-row"><span class="activity-icon ${tone}">${type}</span><div class="activity-copy"><strong>${esc(note.title)}</strong><span>${esc(ago(note.createdAt))}</span></div></div>`;
}

function matchRow(match) {
  const item = match.isClaimant ? match.found : match.lost;
  const status = statusNames[match.status] || "Match found";
  return `<div class="match-card"><div class="match-thumb${item.category === "Keys" || item.category === "Bags" ? " teal" : ""}">${item.imageData ? `<img src="${item.imageData}" alt="">` : itemIcons[item.category] || "✧"}</div>
    <div class="match-info"><strong>${esc(item.title)}</strong><p>${esc(item.location)} · ${dateLabel(item.occurredAt)}</p><div class="match-meta"><span class="status-pill ${match.status}">${esc(status)}</span><span>${match.distanceKm === null ? "Community location" : `${match.distanceKm} km away`}</span></div></div>
    <div class="match-percent"><strong>${match.score}%</strong><span>match</span><button class="text-button" data-match="${esc(match.id)}">Details</button></div></div>`;
}

function reportsPage() {
  const owned = state.items.filter((item) => item.ownerId === state.user.id);
  return `${heading("Keep track of what matters", "My reports", "Every report is a little more hope in your community.")}
    <div class="filter-bar">
      <label class="search-box"><span>⌕</span><input id="report-search" type="search" placeholder="Search reports…" value="${esc(state.reportFilters.search)}"></label>
      <select class="filter-select" id="report-type"><option value="all">All reports</option><option value="lost" ${state.reportFilters.type === "lost" ? "selected" : ""}>Lost items</option><option value="found" ${state.reportFilters.type === "found" ? "selected" : ""}>Found items</option></select>
      <select class="filter-select" id="report-status"><option value="all">All statuses</option>${Object.entries(statusNames).map(([key, name]) => `<option value="${key}" ${state.reportFilters.status === key ? "selected" : ""}>${esc(name)}</option>`).join("")}</select>
    </div><div class="report-list" id="report-list">${reportCards(owned)}</div>`;
}

function reportCards(items) {
  const filtered = items.filter((item) => {
    const query = state.reportFilters.search.toLowerCase();
    return (!query || `${item.title} ${item.description} ${item.location}`.toLowerCase().includes(query))
      && (state.reportFilters.type === "all" || item.type === state.reportFilters.type)
      && (state.reportFilters.status === "all" || item.status === state.reportFilters.status);
  });
  if (!filtered.length) return `<div class="empty-state"><div class="empty-icon">▣</div><b>${items.length ? "No reports match those filters" : "Nothing reported just yet"}</b>${items.length ? "Try another search or clear a filter." : "Your next report will start a new search."}${items.length ? "" : '<br><br><button class="primary-button" data-action="new-report">＋ &nbsp; Create your first report</button>'}</div>`;
  return filtered.map((item) => `<article class="report-card"><div class="report-art">${item.imageData ? `<img src="${item.imageData}" alt="${esc(item.title)}">` : itemIcons[item.category] || "✧"}</div>
    <div class="report-copy"><strong>${esc(item.title)}</strong><p>${esc(item.description)}</p><div class="report-subline"><span>⌖ ${esc(item.location)}</span><span>◷ ${dateLabel(item.occurredAt)}</span></div></div>
    <div class="report-side"><span class="tag ${item.type}">${item.type === "lost" ? "Lost" : "Found"}</span><span class="status-pill ${item.status}">${esc(statusNames[item.status] || item.status)}</span></div></article>`).join("");
}

function matchesPage() {
  const matches = state.matches.filter((match) => state.matchFilter === "all" || match.status === state.matchFilter);
  return `${heading("Closer than you think", "Potential matches", "The most promising leads, thoughtfully ranked by the details you shared.", false)}
    <div class="workflow">${workflowMarkup(matches[0]?.status || "match_found")}</div>
    <div class="panel"><div class="panel-heading"><div><h3>Your match list</h3><p>Match confidence considers descriptions, category, colour, dates, and distance.</p></div>
      <select class="filter-select" id="match-filter"><option value="all">All matches</option>${Object.entries(statusNames).filter(([key]) => key !== "open" && key !== "closed").map(([key, value]) => `<option value="${key}" ${state.matchFilter === key ? "selected" : ""}>${esc(value)}</option>`).join("")}</select></div>
      ${matches.length ? matches.map(matchRow).join("") : '<div class="empty-state"><div class="empty-icon">◇</div><b>No matches in this view yet</b>When the details line up, we’ll let you know.</div>'}
    </div>
    <div class="safety-note" style="margin-top:14px"><span class="safety-icon">◈</span><div><strong>Verification comes first</strong><p>We never share private item details. If a match looks promising, only the original reporter can confirm their identifying detail.</p></div></div>`;
}

function workflowMarkup(status) {
  const index = { match_found: 0, verification_pending: 1, verified: 2, approved: 2, handover_scheduled: 3, recovered: 4, disputed: 1 }[status] ?? 0;
  return stages.map(([title, detail], i) => `<div class="workflow-step${i < index ? " done" : ""}${i === index ? " current" : ""}"><span class="workflow-number">${i < index ? "✓" : String(i + 1).padStart(2, "0")}</span><strong>${title}</strong><p>${detail}</p></div>`).join("");
}

function notificationsPage() {
  return `${heading("You’re all caught up", "Notifications", "The little things that make finding your way easier.", false)}
    <section class="panel"><div class="panel-heading"><div><h3>Your updates</h3><p>Match alerts, verification requests, and recovery progress.</p></div>
      ${state.notifications.some((note) => !note.read) ? '<button class="text-button" data-action="mark-all-read">Mark all read</button>' : ""}</div>
      <div class="notification-list">${state.notifications.length ? state.notifications.map((note) => `<div class="notification-row${note.read ? "" : " unread"}"><span class="activity-icon ${note.type === "match" ? "" : "teal"}">${note.type === "match" ? "◇" : note.type === "verification" ? "✓" : "↗"}</span>
        <div class="notification-copy"><strong>${esc(note.title)}</strong><p>${esc(note.message)}</p><span>${esc(ago(note.createdAt))}</span></div>${note.read ? "" : `<button class="text-button" data-read="${esc(note.id)}">Mark read</button>`}</div>`).join("") : '<div class="empty-state">New updates will find their way here.</div>'}</div>
    </section>`;
}

function adminOverviewPage() {
  const c = state.admin?.counts || {};
  const allMatches = state.matches.slice(0, 4);
  return `${heading("Community operations", `Good morning, ${state.user.name.split(" ")[0]}.`, "Here’s the pulse of your lost & found community.")}
    <div class="stats-grid">
      ${statCard("Lost reports", c.lost || 0, "Across the community", "▣", "")}
      ${statCard("Found items", c.found || 0, "Waiting to find their owners", "◈", "teal")}
      ${statCard("Potential matches", c.matches || 0, "Ranked by shared details", "◇", "orange")}
      ${statCard("Recovered", c.recovered || 0, "Stories with a happy ending", "♡", "purple")}
    </div>
    <div class="admin-grid"><section class="panel"><div class="panel-heading"><div><h3>Cases to review</h3><p>Potential matches and reports moving through recovery.</p></div><button class="text-button" data-page="admin">Open admin view →</button></div>
      ${allMatches.length ? allMatches.map((match) => `<div class="match-card"><div class="match-thumb">${itemIcons[match.found.category] || "✧"}</div><div class="match-info"><strong>${esc(match.lost.title)} ↔ ${esc(match.found.title)}</strong><p>${esc(match.lost.location)} · ${match.score}% match</p><div class="match-meta"><span class="status-pill ${match.status}">${esc(statusNames[match.status] || match.status)}</span></div></div><button class="text-button" data-match="${esc(match.id)}">Review</button></div>`).join("") : '<div class="empty-state">No matches need attention yet.</div>'}</section>
      <section class="panel"><div class="panel-heading"><div><h3>Community members</h3><p>People making things find their way home.</p></div></div><div class="activity-list">${(state.admin?.users || []).map((user) => `<div class="activity-row"><span class="avatar">${esc(initials(user.name))}</span><div class="activity-copy"><strong>${esc(user.name)}</strong><span>${esc(user.role)} · ${esc(user.email)}</span></div></div>`).join("")}</div></section></div>`;
}

function adminPage() {
  const c = state.admin?.counts || {};
  const allItems = [...state.items].sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
  const needsReview = state.matches.filter((match) => ["verified", "approved", "verification_pending", "disputed", "handover_scheduled"].includes(match.status));
  return `${heading("Administrator workspace", "Community overview", "Thoughtful oversight for a safer, smoother return.", false)}
    <div class="stats-grid">
      ${statCard("Lost reports", c.lost || 0, "Active and closed", "▣", "")}
      ${statCard("Found items", c.found || 0, "Carefully reported", "◈", "teal")}
      ${statCard("Claims in progress", c.pending || 0, "Require a human eye", "⌕", "orange")}
      ${statCard("Ownership confirmed", c.verified || 0, "Verification completed", "✓", "purple")}
    </div>
    <div class="admin-grid">
      <section class="panel"><div class="panel-heading"><div><h3>Recovery queue</h3><p>Review ownership, approve safe returns, and coordinate handovers.</p></div><span class="tag">${needsReview.length} to review</span></div>
        ${needsReview.length ? `<div class="table-wrap"><table><thead><tr><th>Match</th><th>Confidence</th><th>Status</th><th>Actions</th></tr></thead><tbody>${needsReview.map(adminMatchRow).join("")}</tbody></table></div>` : '<div class="empty-state">Your recovery queue is clear. Nice work.</div>'}
      </section>
      <section class="panel"><div class="panel-heading"><div><h3>Recent activity</h3><p>A transparent record of important actions.</p></div></div>
        ${(state.admin?.auditLog || []).slice(0, 9).map((entry) => `<div class="audit-row"><span class="audit-dot"></span><div class="audit-text">${esc(entry.action)}<span>${esc(ago(entry.createdAt))} · ${esc((state.admin.users.find((person) => person.id === entry.actorId) || {}).name || "Findly system")}</span></div></div>`).join("")}
      </section>
    </div>
    <section class="panel" style="margin-top:16px"><div class="panel-heading"><div><h3>All reports</h3><p>People, places, and belongings — in one thoughtful place.</p></div></div>
      <div class="table-wrap"><table><thead><tr><th>Item</th><th>Reporter</th><th>Type</th><th>Location</th><th>Status</th></tr></thead><tbody>${allItems.map((item) => `<tr><td>${esc(item.title)}<br><span style="color:#a1acb8;font-weight:400">${esc(item.category)} · ${dateLabel(item.createdAt)}</span></td><td>${esc(item.ownerName)}</td><td><span class="tag ${item.type}">${item.type}</span></td><td>${esc(item.location)}</td><td><select class="filter-select item-status" data-item="${esc(item.id)}" style="min-width:115px;height:29px;font-size:9px">${Object.entries(statusNames).map(([key, name]) => `<option value="${key}" ${item.status === key ? "selected" : ""}>${esc(name)}</option>`).join("")}</select></td></tr>`).join("")}</tbody></table></div>
    </section>`;
}

function adminMatchRow(match) {
  let actions = `<button class="secondary-button" data-match="${esc(match.id)}">Details</button>`;
  if (match.status === "verified") actions += `<button class="primary-button" data-match-action="approve" data-id="${esc(match.id)}">Approve</button>`;
  if (match.status === "approved") actions += `<button class="primary-button" data-match-action="schedule" data-id="${esc(match.id)}">Schedule</button>`;
  if (match.status === "handover_scheduled") actions += `<button class="primary-button" data-match-action="recover" data-id="${esc(match.id)}">Complete</button>`;
  if (match.status === "verification_pending" || match.status === "disputed") {
    actions += `<button class="primary-button" data-match-action="review" data-id="${esc(match.id)}">Verify</button>`;
    if (match.status !== "disputed") actions += `<button class="danger-button" data-match-action="dispute" data-id="${esc(match.id)}">Escalate</button>`;
  }
  return `<tr><td>${esc(match.lost.title)}<br><span style="color:#9ba7b5;font-weight:400">${esc(match.found.title)}</span></td><td>${match.score}%</td><td><span class="status-pill ${match.status}">${esc(statusNames[match.status] || match.status)}</span></td><td><div class="table-actions">${actions}</div></td></tr>`;
}

function bindPageEvents() {
  document.querySelectorAll("[data-action=new-report]").forEach((button) => button.addEventListener("click", () => openReport("lost")));
  document.querySelectorAll("[data-action=new-found]").forEach((button) => button.addEventListener("click", () => openReport("found")));
  document.querySelectorAll("[data-match]").forEach((button) => button.addEventListener("click", () => openMatch(button.dataset.match)));
  document.querySelectorAll("[data-match-action]").forEach((button) => button.addEventListener("click", () => runMatchAction(button.dataset.id, button.dataset.matchAction)));
  const search = document.querySelector("#report-search");
  if (search) search.addEventListener("input", () => {
    state.reportFilters.search = search.value;
    clearTimeout(state.searchTimer);
    state.searchTimer = setTimeout(() => {
      const list = document.querySelector("#report-list");
      if (list) {
        list.innerHTML = reportCards(state.items.filter((item) => item.ownerId === state.user.id));
        list.querySelectorAll("[data-action=new-report]").forEach((button) => button.addEventListener("click", () => openReport("lost")));
      }
    }, 100);
  });
  document.querySelector("#report-type")?.addEventListener("change", (event) => { state.reportFilters.type = event.target.value; renderApp(); });
  document.querySelector("#report-status")?.addEventListener("change", (event) => { state.reportFilters.status = event.target.value; renderApp(); });
  document.querySelector("#match-filter")?.addEventListener("change", (event) => { state.matchFilter = event.target.value; renderApp(); });
  document.querySelectorAll("[data-read]").forEach((button) => button.addEventListener("click", () => markRead(button.dataset.read)));
  document.querySelector("[data-action=mark-all-read]")?.addEventListener("click", markAllRead);
  document.querySelectorAll(".item-status").forEach((select) => select.addEventListener("change", () => updateItemStatus(select.dataset.item, select.value)));
}

function openReport(type) {
  state.reportType = type;
  state.reportImage = null;
  const now = new Date();
  const today = new Date(now.getTime() - now.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
  document.body.insertAdjacentHTML("beforeend", `
    <div class="modal-backdrop" id="report-modal" role="presentation"><section class="modal" role="dialog" aria-modal="true" aria-labelledby="report-title">
      <div class="modal-head"><div><h2 id="report-title">Tell us what happened</h2><p>We’ll help the right details find the right people.</p></div><button class="close-button" data-close aria-label="Close">×</button></div>
      <div class="modal-body">
        <div class="type-toggle"><button type="button" class="${type === "lost" ? "active" : ""}" data-type="lost">I lost something</button><button type="button" class="${type === "found" ? "active" : ""}" data-type="found">I found something</button></div>
        <form id="report-form"><div class="form-grid">
          <div class="field"><label for="item-title">What is it called?</label><input id="item-title" name="title" maxlength="100" placeholder="e.g. Blue headphones" required></div>
          <div class="field"><label for="item-category">Category</label><select id="item-category" name="category" required><option value="">Choose one</option>${["Electronics", "Accessories", "Keys", "Bags", "Clothing", "Documents", "Other"].map((item) => `<option>${item}</option>`).join("")}</select></div>
          <div class="field"><label for="item-brand">Brand <span class="optional">(optional)</span></label><input id="item-brand" name="brand" placeholder="e.g. Sony"></div>
          <div class="field"><label for="item-color">Color <span class="optional">(optional)</span></label><input id="item-color" name="color" placeholder="e.g. Midnight blue"></div>
          <div class="field full"><label for="item-description">Description</label><textarea id="item-description" name="description" maxlength="1000" placeholder="Share the visible details that could help someone recognize it." required></textarea></div>
          <div class="field"><label for="item-date">${type === "lost" ? "When did you last have it?" : "When did you find it?"}</label><input id="item-date" name="occurredAt" type="datetime-local" value="${today}" required></div>
          <div class="field"><label for="item-location">${type === "lost" ? "Where did you last see it?" : "Where did you find it?"}</label><input id="item-location" name="location" maxlength="160" placeholder="Building, room, or nearby landmark" required></div>
          <div class="field full"><label for="item-private">${type === "lost" ? "Private identifying detail" : "Hidden identifying detail"}</label><input id="item-private" name="privateDetails" maxlength="500" placeholder="A detail only the rightful owner would know" ${type === "lost" ? "required" : ""}><span class="field-help">${type === "lost" ? "Only you and our verification process can see this. Never include a detail visible in your photo." : "Optional — keep one identifying detail private so we can help verify a claim."}</span></div>
          <div class="field full"><label>Photo <span class="optional">(optional, JPG/PNG/WebP under 2 MB)</span></label><div class="image-picker"><img id="image-preview" class="image-preview" style="display:none" alt="Selected item preview"><button class="image-pick-button" type="button" id="pick-image">Choose photo</button><span id="image-name">A clear photo makes matching easier.</span><input type="file" id="item-image" accept="image/jpeg,image/png,image/webp"></div></div>
          <div class="field"><label for="item-lat">Map latitude <span class="optional">(optional)</span></label><input id="item-lat" name="lat" type="number" step="any" min="-90" max="90" placeholder="37.4276"></div>
          <div class="field"><label for="item-lng">Map longitude <span class="optional">(optional)</span></label><input id="item-lng" name="lng" type="number" step="any" min="-180" max="180" placeholder="-122.1697"><span class="field-help"><button class="text-button" type="button" id="use-location">Use my current location</button></span></div>
          <div class="field full"><label>Pin the approximate spot <span class="optional">(optional)</span></label><div id="report-map" class="location-map" role="application" aria-label="Select an approximate item location on the map"></div><span class="field-help">Click the map to add approximate coordinates. Map tiles © OpenStreetMap contributors.</span></div>
        </div>
        <div class="form-note private"><span>◈</span><span>We never reveal private identifying details to other members. Matching weighs category, description, color, time, and location.</span></div>
        <div class="form-error" id="report-error"></div>
        <div class="form-actions"><button class="secondary-button" type="button" data-close>Cancel</button><button class="primary-button" type="submit">Submit report <span>→</span></button></div>
        </form>
      </div>
    </section></div>`);
  const modal = document.querySelector("#report-modal");
  modal.querySelectorAll("[data-close]").forEach((button) => button.addEventListener("click", closeModal));
  modal.querySelector("[data-type=lost]").addEventListener("click", () => { closeModal(); openReport("lost"); });
  modal.querySelector("[data-type=found]").addEventListener("click", () => { closeModal(); openReport("found"); });
  modal.querySelector("#pick-image").addEventListener("click", () => modal.querySelector("#item-image").click());
  modal.querySelector("#item-image").addEventListener("change", previewImage);
  modal.querySelector("#use-location").addEventListener("click", useCurrentLocation);
  modal.querySelector("#report-form").addEventListener("submit", submitReport);
  modal.addEventListener("click", (event) => { if (event.target === modal) closeModal(); });
  initializeMapPicker();
  modal.querySelector("#item-title").focus();
}

function closeModal() {
  state.mapPicker?.remove();
  state.mapPicker = null;
  state.mapMarker = null;
  document.querySelector(".modal-backdrop")?.remove();
}

function initializeMapPicker() {
  const container = document.querySelector("#report-map");
  if (!container) return;
  if (!window.L) {
    container.innerHTML = '<div class="map-fallback">Map tiles are unavailable right now. You can still add a place name, use your current location, or enter coordinates below.</div>';
    return;
  }
  const map = window.L.map(container, { scrollWheelZoom: false }).setView([20, 0], 2);
  state.mapPicker = map;
  window.L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
    maxZoom: 19,
    attribution: "&copy; OpenStreetMap contributors"
  }).addTo(map);
  map.on("click", (event) => {
    const { lat, lng } = event.latlng;
    document.querySelector("#item-lat").value = lat.toFixed(5);
    document.querySelector("#item-lng").value = lng.toFixed(5);
    if (state.mapMarker) state.mapMarker.setLatLng(event.latlng);
    else state.mapMarker = window.L.marker(event.latlng).addTo(map);
  });
  const updateMarker = () => {
    const lat = Number(document.querySelector("#item-lat").value);
    const lng = Number(document.querySelector("#item-lng").value);
    if (!Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180) return;
    const point = [lat, lng];
    if (state.mapMarker) state.mapMarker.setLatLng(point);
    else state.mapMarker = window.L.marker(point).addTo(map);
    map.setView(point, 14);
  };
  document.querySelector("#item-lat").addEventListener("change", updateMarker);
  document.querySelector("#item-lng").addEventListener("change", updateMarker);
}

function previewImage(event) {
  const file = event.target.files[0];
  if (!file) return;
  if (!["image/jpeg", "image/png", "image/webp"].includes(file.type) || file.size > 2 * 1024 * 1024) {
    toast("Choose a JPG, PNG, or WebP photo under 2 MB.", true);
    event.target.value = "";
    return;
  }
  const reader = new FileReader();
  reader.onload = () => {
    state.reportImage = reader.result;
    const preview = document.querySelector("#image-preview");
    preview.src = reader.result;
    preview.style.display = "block";
    document.querySelector("#image-name").textContent = file.name;
  };
  reader.onerror = () => toast("We couldn’t read that photo. Please try another.", true);
  reader.readAsDataURL(file);
}

function useCurrentLocation() {
  if (!navigator.geolocation) return toast("Location isn’t available in this browser.", true);
  const button = document.querySelector("#use-location");
  button.disabled = true;
  button.textContent = "Finding you…";
  navigator.geolocation.getCurrentPosition((position) => {
    document.querySelector("#item-lat").value = position.coords.latitude.toFixed(5);
    document.querySelector("#item-lng").value = position.coords.longitude.toFixed(5);
    if (state.mapPicker && window.L) {
      const point = [position.coords.latitude, position.coords.longitude];
      state.mapPicker.setView(point, 15);
      if (state.mapMarker) state.mapMarker.setLatLng(point);
      else state.mapMarker = window.L.marker(point).addTo(state.mapPicker);
    }
    button.disabled = false;
    button.textContent = "Location added ✓";
    toast("Your approximate location has been added.");
  }, () => {
    button.disabled = false;
    button.textContent = "Use my current location";
    toast("We couldn’t access your location. You can enter it manually.", true);
  }, { enableHighAccuracy: false, timeout: 8000 });
}

async function submitReport(event) {
  event.preventDefault();
  const form = event.currentTarget;
  const button = form.querySelector('button[type="submit"]');
  const error = document.querySelector("#report-error");
  const fields = new FormData(form);
  button.disabled = true;
  button.textContent = "Submitting…";
  error.classList.remove("show");
  const body = Object.fromEntries(fields.entries());
  body.type = state.reportType;
  body.lat = body.lat ? Number(body.lat) : null;
  body.lng = body.lng ? Number(body.lng) : null;
  body.imageData = state.reportImage;
  try {
    await api("/api/items", { method: "POST", body: JSON.stringify(body) });
    closeModal();
    await refreshData();
    state.page = "reports";
    renderApp();
    toast("Your report is live. We’ll keep a thoughtful eye out.");
  } catch (exception) {
    error.textContent = exception.message;
    error.classList.add("show");
    button.disabled = false;
    button.innerHTML = "Submit report <span>→</span>";
  }
}

function openMatch(matchId) {
  const match = state.matches.find((entry) => entry.id === matchId);
  if (!match) return;
  const claimant = match.isClaimant;
  const canVerify = claimant && !["verified", "approved", "handover_scheduled", "recovered", "disputed"].includes(match.status);
  const reasons = match.reasons.length ? match.reasons : ["Category and description are similar"];
  document.body.insertAdjacentHTML("beforeend", `
    <div class="modal-backdrop" id="match-modal"><section class="modal" role="dialog" aria-modal="true" aria-labelledby="match-title">
      <div class="modal-head"><div><h2 id="match-title">${match.score}% match confidence</h2><p>We found some thoughtful connections between these reports.</p></div><button class="close-button" data-close aria-label="Close">×</button></div>
      <div class="modal-body">
        <div class="confidence-row"><div class="confidence-bar"><span style="width:${match.score}%"></span></div><strong>${match.score}%</strong></div>
        <div class="reason-list">${reasons.map((reason) => `<span>✓ ${esc(reason)}</span>`).join("")}</div>
        <div class="match-detail-grid">
          <div class="match-detail"><small>${claimant ? "Your lost report" : "Lost item"}</small><strong>${esc(match.lost.title)}</strong><p>${esc(match.lost.category)} · ${esc(match.lost.color || "Color not given")}<br>${esc(match.lost.location)} · ${dateLabel(match.lost.occurredAt)}</p></div>
          <div class="match-detail"><small>${match.isFinder ? "Your found report" : "Found item"}</small><strong>${esc(match.found.title)}</strong><p>${esc(match.found.category)} · ${esc(match.found.color || "Color not given")}<br>${esc(match.found.location)} · ${dateLabel(match.found.occurredAt)}</p></div>
        </div>
        ${match.distanceKm !== null ? `<div class="field-help" style="margin-bottom:13px">⌖ &nbsp; The reports are approximately ${match.distanceKm} km apart.</div>` : ""}
        <span class="status-pill ${match.status}">${esc(statusNames[match.status] || match.status)}</span>
        ${match.verificationMessage ? `<div class="form-note ${["verified", "approved", "handover_scheduled", "recovered"].includes(match.status) ? "private" : ""}" style="margin-top:12px"><span>✦</span><span>${esc(match.verificationMessage)}</span></div>` : ""}
        ${canVerify ? `<div class="verify-question" style="margin-top:14px"><h3>Let’s make sure it’s yours</h3><p>${esc(verificationQuestion(match.lost.category))} Only the original lost-item reporter and the Findly team can see your answer.</p><form id="verify-form"><div class="field"><label for="verify-answer">Your private detail</label><input id="verify-answer" name="answer" placeholder="Enter a detail from your original report" required minlength="2"></div><div id="verify-error" class="form-error"></div><div class="form-actions"><button type="submit" class="primary-button">Submit for verification →</button></div></form></div>` : ""}
        <div class="form-actions"><button class="secondary-button" data-close>Close</button></div>
      </div></section></div>`);
  const modal = document.querySelector("#match-modal");
  modal.querySelectorAll("[data-close]").forEach((button) => button.addEventListener("click", closeModal));
  modal.addEventListener("click", (event) => { if (event.target === modal) closeModal(); });
  modal.querySelector("#verify-form")?.addEventListener("submit", (event) => submitVerification(event, matchId));
}

function verificationQuestion(category) {
  const questions = {
    Electronics: "What small feature, mark, or accessory did you record about your device?",
    Accessories: "What distinctive feature or mark did you note about your accessory?",
    Keys: "What detail did you record about the key ring or attached tag?",
    Bags: "What detail did you note about the inside, pocket, or contents of your bag?",
    Clothing: "What small feature, label, or mark did you record about the clothing?",
    Documents: "What private detail did you record about the document or its holder?",
    Other: "What distinctive detail did you note about your item?"
  };
  return questions[category] || questions.Other;
}

async function submitVerification(event, matchId) {
  event.preventDefault();
  const button = event.currentTarget.querySelector("button[type=submit]");
  const error = document.querySelector("#verify-error");
  button.disabled = true;
  button.textContent = "Checking privately…";
  try {
    const result = await api(`/api/matches/${encodeURIComponent(matchId)}/verify`, { method: "POST", body: JSON.stringify({ answer: document.querySelector("#verify-answer").value }) });
    closeModal();
    await refreshData();
    state.page = "matches";
    renderApp();
    toast(result.message);
  } catch (exception) {
    error.textContent = exception.message;
    error.classList.add("show");
    button.disabled = false;
    button.textContent = "Submit for verification →";
  }
}

async function runMatchAction(matchId, action) {
  const prompts = { review: "Manually verify this claim after reviewing the identifying details?", approve: "Approve this verified ownership claim?", schedule: "Schedule a handover with the finder?", recover: "Confirm the item has been safely returned?", dispute: "Escalate this match for a human review?" };
  if (!window.confirm(prompts[action] || "Continue with this action?")) return;
  try {
    const result = await api(`/api/matches/${encodeURIComponent(matchId)}/${action}`, { method: "POST", body: "{}" });
    await refreshData();
    state.page = "admin";
    renderApp();
    toast(result.message);
  } catch (exception) { toast(exception.message, true); }
}

async function updateItemStatus(itemId, status) {
  try {
    await api(`/api/items/${encodeURIComponent(itemId)}/status`, { method: "POST", body: JSON.stringify({ status }) });
    await refreshData();
    state.page = "admin";
    renderApp();
    toast("Report status updated.");
  } catch (exception) { toast(exception.message, true); }
}

async function markRead(id) {
  try {
    await api(`/api/notifications/${encodeURIComponent(id)}/read`, { method: "POST", body: "{}" });
    state.notifications = state.notifications.map((note) => note.id === id ? { ...note, read: true } : note);
    renderApp();
  } catch (exception) { toast(exception.message, true); }
}

async function markAllRead() {
  try {
    for (const note of state.notifications.filter((entry) => !entry.read)) {
      await api(`/api/notifications/${encodeURIComponent(note.id)}/read`, { method: "POST", body: "{}" });
    }
    await refreshData();
    state.page = "notifications";
    renderApp();
  } catch (exception) { toast(exception.message, true); }
}

async function logout() {
  if (!window.confirm("Sign out of Findly?")) return;
  try { await api("/api/auth/logout", { method: "POST", body: "{}" }); } catch { /* Expired sessions are already signed out. */ }
  state.token = null;
  state.user = null;
  localStorage.removeItem("findly-token");
  renderLogin();
}

if (state.token) {
  refreshData().catch(() => {
    state.token = null;
    localStorage.removeItem("findly-token");
    renderLogin();
  });
} else {
  renderLogin();
}
