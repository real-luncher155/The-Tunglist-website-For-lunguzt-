const STORAGE_KEYS = {
  levels: "tunglist_demo_levels_v1",
  submissions: "tunglist_demo_submissions_v1"
};

const starterLevels = [
  { id: "demo-01", name: "Oblivion Engine", creator: "Lunaris", verifier: "Nyx", points: 1000 },
  { id: "demo-02", name: "Crimson Veil", creator: "Kairo", verifier: "Kairo", points: 960 },
  { id: "demo-03", name: "Null Sector", creator: "Vanta", verifier: "Solace", points: 920 },
  { id: "demo-04", name: "Afterglow", creator: "Morrow", verifier: "Morrow", points: 880 },
  { id: "demo-05", name: "Dreadnought", creator: "Aster", verifier: "Nyx", points: 840 },
  { id: "demo-06", name: "Glass Cathedral", creator: "Lunaris", verifier: "Aster", points: 800 },
  { id: "demo-07", name: "Blackout Protocol", creator: "Kairo", verifier: "Vanta", points: 760 },
  { id: "demo-08", name: "Starless", creator: "Solace", verifier: "Solace", points: 720 }
];

const staffMembers = [
  { name: "Luncher155", handle: "@luncher155", role: "Administrator", initials: "L", style: "admin" },
  { name: "Nyx", handle: "@nyx", role: "List Moderator", initials: "N", style: "" },
  { name: "Aster", handle: "@aster", role: "List Moderator", initials: "A", style: "" },
  { name: "Solace", handle: "@solace", role: "Helper", initials: "S", style: "helper" },
  { name: "Vanta", handle: "@vanta", role: "Helper", initials: "V", style: "helper" }
];

function readStorage(key, fallback) {
  try {
    const saved = localStorage.getItem(key);
    return saved ? JSON.parse(saved) : fallback;
  } catch (error) {
    console.warn("Could not read local demo data:", error);
    return fallback;
  }
}

function writeStorage(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch (error) {
    console.error("Could not save local demo data:", error);
    showToast("Could not save changes in this browser.");
  }
}

let levels = readStorage(STORAGE_KEYS.levels, starterLevels);
let submissions = readStorage(STORAGE_KEYS.submissions, []);
let toastTimer;

const elements = {
  leaderboardBody: document.getElementById("leaderboard-body"),
  search: document.getElementById("search-input"),
  filter: document.getElementById("category-filter"),
  levelCount: document.getElementById("stat-level-count"),
  pendingCount: document.getElementById("stat-pending-count"),
  navPendingCount: document.getElementById("nav-pending-count"),
  moderationPendingCount: document.getElementById("pending-count"),
  moderationList: document.getElementById("moderation-list"),
  submissionLevel: document.getElementById("submission-level"),
  submissionForm: document.getElementById("submission-form"),
  addLevelDialog: document.getElementById("add-level-dialog"),
  addLevelForm: document.getElementById("add-level-form"),
  levelPosition: document.getElementById("level-position"),
  maxPosition: document.getElementById("max-position"),
  staffGrid: document.getElementById("staff-grid"),
  toast: document.getElementById("toast"),
  mobileMenu: document.getElementById("mobile-menu"),
  mainNav: document.querySelector(".main-nav")
};

function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, function (character) {
    return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#039;" }[character];
  });
}

function safeHttpsUrl(value) {
  try {
    const parsed = new URL(value);
    return parsed.protocol === "https:" ? parsed.href : null;
  } catch (error) {
    return null;
  }
}

function showToast(message) {
  elements.toast.textContent = message;
  elements.toast.classList.add("is-visible");
  window.clearTimeout(toastTimer);
  toastTimer = window.setTimeout(function () { elements.toast.classList.remove("is-visible"); }, 3000);
}

function showView(viewName) {
  document.querySelectorAll(".view-panel").forEach(function (panel) {
    panel.classList.toggle("is-active", panel.id === "view-" + viewName);
  });
  document.querySelectorAll("[data-view]").forEach(function (button) {
    if (button.classList.contains("nav-link")) button.classList.toggle("is-active", button.dataset.view === viewName);
  });
  elements.mainNav.classList.remove("is-open");
  elements.mobileMenu.setAttribute("aria-expanded", "false");
  window.scrollTo({ top: 0, behavior: "smooth" });
}

function renderLeaderboard() {
  const searchTerm = elements.search.value.trim().toLowerCase();
  const filter = elements.filter.value;
  const visibleLevels = levels
    .map(function (level, index) { return { ...level, position: index + 1 }; })
    .filter(function (level) {
      const matchesSearch = [level.name, level.creator, level.verifier].some(function (value) {
        return String(value).toLowerCase().includes(searchTerm);
      });
      const matchesFilter = filter === "all" || (filter === "top10" && level.position <= 10) || (filter === "top25" && level.position <= 25);
      return matchesSearch && matchesFilter;
    });

  if (visibleLevels.length === 0) {
    elements.leaderboardBody.innerHTML = '<div class="empty-state">No levels found. Try a different search.</div>';
    return;
  }

  elements.leaderboardBody.innerHTML = visibleLevels.map(function (level) {
    const rankClass = level.position <= 3 ? "rank-" + level.position : "rank-other";
    return '<article class="level-row">' +
      '<div class="rank-cell ' + rankClass + '">#' + level.position + '</div>' +
      '<div class="level-name-wrap"><span class="level-title">' + escapeHtml(level.name) + '</span><span class="level-subtitle">EXTREME DEMON</span></div>' +
      '<span class="table-person creator">' + escapeHtml(level.creator) + '</span>' +
      '<span class="table-person verifier">' + escapeHtml(level.verifier) + '</span>' +
      '<span class="points">' + escapeHtml(level.points || 0) + '</span></article>';
  }).join("");
}

function renderStats() {
  const pending = submissions.filter(function (submission) { return submission.status === "pending"; }).length;
  elements.levelCount.textContent = levels.length;
  elements.pendingCount.textContent = pending;
  elements.navPendingCount.textContent = pending;
  elements.moderationPendingCount.textContent = pending;
}

function renderSubmissionOptions() {
  const selected = elements.submissionLevel.value;
  if (levels.length === 0) {
    elements.submissionLevel.innerHTML = '<option value="">No levels are listed yet</option>';
    elements.submissionLevel.disabled = true;
    return;
  }
  elements.submissionLevel.disabled = false;
  elements.submissionLevel.innerHTML = '<option value="">Choose a level...</option>' + levels.map(function (level, index) {
    return '<option value="' + escapeHtml(level.id) + '">#' + (index + 1) + ' — ' + escapeHtml(level.name) + '</option>';
  }).join("");
  if (levels.some(function (level) { return level.id === selected; })) elements.submissionLevel.value = selected;
}

function renderModeration() {
  const pending = submissions.filter(function (submission) { return submission.status === "pending"; });
  if (pending.length === 0) {
    elements.moderationList.innerHTML = '<div class="empty-state">No pending submissions right now. You are all caught up ✳</div>';
    return;
  }
  elements.moderationList.innerHTML = pending.map(function (submission) {
    const level = levels.find(function (item) { return item.id === submission.levelId; });
    const levelName = level ? level.name : "Removed level";
    const videoUrl = safeHttpsUrl(submission.videoUrl);
    const videoLink = videoUrl
      ? '<a class="video-link" href="' + escapeHtml(videoUrl) + '" target="_blank" rel="noopener noreferrer">Open video proof ↗</a>'
      : '<span class="review-meta">Video link is invalid.</span>';
    return '<article class="review-card"><div><h3>' + escapeHtml(submission.playerName) + ' <span class="level-subtitle">SUBMITTED A RUN</span></h3>' +
      '<div class="review-meta">Level: <b>' + escapeHtml(levelName) + '</b><br>Submitted: ' + escapeHtml(new Date(submission.createdAt).toLocaleString()) + '</div>' +
      (submission.notes ? '<p class="review-notes">' + escapeHtml(submission.notes) + '</p>' : '') + videoLink + '</div>' +
      '<div class="review-actions"><button class="accept-button" data-review-action="accepted" data-submission-id="' + escapeHtml(submission.id) + '">✓ Accept</button>' +
      '<button class="reject-button" data-review-action="rejected" data-submission-id="' + escapeHtml(submission.id) + '">✕ Reject</button></div></article>';
  }).join("");
}

function renderStaff() {
  elements.staffGrid.innerHTML = staffMembers.map(function (member) {
    return '<article class="staff-card"><div class="staff-card-top"><div class="staff-avatar">' + escapeHtml(member.initials) +
      '</div><div><div class="staff-name">' + escapeHtml(member.name) + '</div><div class="staff-handle">' + escapeHtml(member.handle) +
      '</div></div></div><span class="role-badge ' + escapeHtml(member.style) + '">' + escapeHtml(member.role.toUpperCase()) + '</span></article>';
  }).join("");
}

function refreshUI() {
  renderLeaderboard();
  renderSubmissionOptions();
  renderModeration();
  renderStats();
  renderStaff();
}

function openAddLevelDialog() {
  elements.levelPosition.max = String(levels.length + 1);
  elements.levelPosition.value = String(levels.length + 1);
  elements.maxPosition.textContent = String(levels.length + 1);
  elements.addLevelDialog.showModal();
}

function insertLevel(formData) {
  const position = Number(formData.get("position"));
  const name = String(formData.get("levelName") || "").trim();
  const creator = String(formData.get("creator") || "").trim();
  const verifier = String(formData.get("verifier") || "").trim();
  if (!name || !creator || !verifier) {
    showToast("Please fill in all level details.");
    return false;
  }
  if (!Number.isInteger(position) || position < 1 || position > levels.length + 1) {
    showToast("Choose a position between 1 and " + (levels.length + 1) + ".");
    return false;
  }

  const newLevel = {
    id: "level-" + Date.now(),
    name: name,
    creator: creator,
    verifier: verifier,
    points: Math.max(0, 1000 - (position - 1) * 40)
  };

  // The array order is the ranking. Inserting at index position - 1
  // automatically shifts every level below it down by one.
  levels.splice(position - 1, 0, newLevel);
  writeStorage(STORAGE_KEYS.levels, levels);
  refreshUI();
  return true;
}

function reviewSubmission(submissionId, status) {
  const submission = submissions.find(function (item) { return item.id === submissionId; });
  if (!submission || submission.status !== "pending") return;
  let reviewNote = "";
  if (status === "rejected") {
    const reason = window.prompt("Why is this run being rejected? (Optional)");
    if (reason === null) return;
    reviewNote = reason.trim();
  }
  submission.status = status;
  submission.reviewNote = reviewNote;
  submission.reviewedAt = new Date().toISOString();
  submission.reviewedBy = "Demo Moderator";
  writeStorage(STORAGE_KEYS.submissions, submissions);
  refreshUI();
  showToast(status === "accepted" ? "Run accepted in this browser demo." : "Run rejected in this browser demo.");
}

document.querySelectorAll("[data-view]").forEach(function (button) {
  button.addEventListener("click", function (event) {
    event.preventDefault();
    showView(button.dataset.view);
  });
});
elements.search.addEventListener("input", renderLeaderboard);
elements.filter.addEventListener("change", renderLeaderboard);
document.getElementById("add-level-button").addEventListener("click", openAddLevelDialog);
document.getElementById("close-dialog").addEventListener("click", function () { elements.addLevelDialog.close(); });
document.getElementById("cancel-add-level").addEventListener("click", function () { elements.addLevelDialog.close(); });

elements.addLevelForm.addEventListener("submit", function (event) {
  event.preventDefault();
  const formData = new FormData(elements.addLevelForm);
  if (!insertLevel(formData)) return;
  elements.addLevelForm.reset();
  elements.addLevelDialog.close();
  showToast("Level inserted. All lower ranks have shifted down.");
});

elements.submissionForm.addEventListener("submit", function (event) {
  event.preventDefault();
  const formData = new FormData(elements.submissionForm);
  const playerName = String(formData.get("playerName") || "").trim();
  const levelId = String(formData.get("levelId") || "");
  const videoUrl = safeHttpsUrl(String(formData.get("videoUrl") || "").trim());
  const notes = String(formData.get("notes") || "").trim();
  if (!playerName || !levels.some(function (level) { return level.id === levelId; })) {
    showToast("Please enter your name and choose a listed level.");
    return;
  }
  if (!videoUrl) {
    showToast("Please provide a valid HTTPS video link.");
    return;
  }
  submissions.unshift({
    id: "submission-" + Date.now(), playerName: playerName, levelId: levelId,
    videoUrl: videoUrl, notes: notes, status: "pending", createdAt: new Date().toISOString()
  });
  writeStorage(STORAGE_KEYS.submissions, submissions);
  elements.submissionForm.reset();
  refreshUI();
  showToast("Run submitted to the local demo moderation queue.");
});

elements.moderationList.addEventListener("click", function (event) {
  const button = event.target.closest("[data-review-action]");
  if (!button) return;
  reviewSubmission(button.dataset.submissionId, button.dataset.reviewAction);
});

elements.mobileMenu.addEventListener("click", function () {
  const isOpen = elements.mainNav.classList.toggle("is-open");
  elements.mobileMenu.setAttribute("aria-expanded", String(isOpen));
});
elements.addLevelDialog.addEventListener("click", function (event) {
  if (event.target === elements.addLevelDialog) elements.addLevelDialog.close();
});
refreshUI();
