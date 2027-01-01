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

let staffMembers = [];
let playerStats = [];
let selectedPlayerId = null;
let selectedProfileRuns = [];
let selectedProfileRunsUserId = null;
let selectedProfileRunsLoading = false;
let selectedProfileRunsError = null;
let selectedProfileRunsRequest = 0;
let currentSanction = null;
let playerManagementProfiles = [];
let selectedLevelId = null;
let selectedLevelVictors = [];
let selectedLevelVictorsForId = null;
let selectedLevelVictorsLoading = false;
let selectedLevelVictorsError = null;
let selectedLevelVictorsRequest = 0;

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

let levels = starterLevels.slice();
let submissions = [];
let levelSubmissions = [];
let toastTimer;

const elements = {
  leaderboardBody: document.getElementById("leaderboard-body"),
  levelDetailContent: document.getElementById("level-detail-content"),
  search: document.getElementById("search-input"),
  filter: document.getElementById("category-filter"),
  levelCount: document.getElementById("stat-level-count"),
  pendingCount: document.getElementById("stat-pending-count"),
  navPendingCount: document.getElementById("nav-pending-count"),
  moderationPendingCount: document.getElementById("pending-count"),
  moderationList: document.getElementById("moderation-list"),
  submissionLevel: document.getElementById("submission-level"),
  submissionForm: document.getElementById("submission-form"),
  levelSubmissionForm: document.getElementById("level-submission-form"),
  myLevelSubmissions: document.getElementById("my-level-submissions"),
  levelModerationList: document.getElementById("level-moderation-list"),
  mySubmissions: document.getElementById("my-submissions"),
  addLevelDialog: document.getElementById("add-level-dialog"),
  addLevelForm: document.getElementById("add-level-form"),
  levelPosition: document.getElementById("level-position"),
  maxPosition: document.getElementById("max-position"),
  staffGrid: document.getElementById("staff-grid"),
  statsSearch: document.getElementById("stats-search"),
  statsList: document.getElementById("player-stats-list"),
  statsDetail: document.getElementById("player-stats-detail"),
  statsPlayerCount: document.getElementById("stats-player-count"),
  statsCompletionCount: document.getElementById("stats-completion-count"),
  addLevelButton: document.getElementById("add-level-button"),
  staffManagerList: document.getElementById("staff-manager-list"),
  staffManagerSearch: document.getElementById("staff-manager-search"),
  playerManagementList: document.getElementById("player-management-list"),
  playerManagementSearch: document.getElementById("player-management-search"),
  restrictionNotice: document.getElementById("account-restriction-notice"),
  toast: document.getElementById("toast"),
  mobileMenu: document.getElementById("mobile-menu"),
  mainNav: document.querySelector(".main-nav")
};

function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, function (character) {
    return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#039;" }[character];
  });
}

const PROFILE_AVATAR_EMOJIS = ["🎮", "👾", "⚡", "🔥", "💎", "🌙", "🐉", "🌸"];
const PROFILE_AVATAR_COLORS = ["#a78bfa", "#d7ff54", "#62d9f5", "#ff75ed", "#77e6b2", "#f5a65b"];

function getProfileAvatarEmoji(profile) {
  return PROFILE_AVATAR_EMOJIS.includes(profile && profile.avatar_emoji)
    ? profile.avatar_emoji
    : "🎮";
}

function getProfileAvatarColor(profile) {
  return PROFILE_AVATAR_COLORS.includes(profile && profile.avatar_color)
    ? profile.avatar_color
    : "#a78bfa";
}

function profileAvatarMarkup(profile, className) {
  return '<span class="' + className + '" style="--profile-accent:' +
    getProfileAvatarColor(profile) + '" aria-hidden="true">' +
    escapeHtml(getProfileAvatarEmoji(profile)) + '</span>';
}

function applyProfileAvatar(element, profile) {
  if (!element) return;
  element.textContent = getProfileAvatarEmoji(profile);
  element.style.setProperty("--profile-accent", getProfileAvatarColor(profile));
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
      const matchesSearch = [level.name, level.gd_id, level.creator, level.verifier].some(function (value) {
        return String(value || "").toLowerCase().includes(searchTerm);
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
    const selectedClass = level.id === selectedLevelId ? " is-selected" : "";
    const actions = canModerate()
      ? '<div class="level-actions">' +
        '<button class="level-action-button" type="button" data-move-level="' + escapeHtml(level.id) + '" data-move-direction="up" aria-label="Move ' + escapeHtml(level.name) + ' up" title="Move up"' + (level.position === 1 ? ' disabled' : '') + '>↑</button>' +
        '<button class="level-action-button" type="button" data-move-level="' + escapeHtml(level.id) + '" data-move-direction="down" aria-label="Move ' + escapeHtml(level.name) + ' down" title="Move down"' + (level.position === levels.length ? ' disabled' : '') + '>↓</button>' +
        '<button class="level-action-button delete" type="button" data-delete-level="' + escapeHtml(level.id) + '" aria-label="Delete ' + escapeHtml(level.name) + '" title="Delete level">×</button>' +
        '</div>'
      : '<span class="level-row-action-spacer" aria-hidden="true"></span>';

    return '<article class="level-row' + selectedClass + '">' +
      '<div class="rank-cell ' + rankClass + '">#' + level.position + '</div>' +
      '<button class="level-open-button" type="button" data-open-level="' + escapeHtml(level.id) + '" aria-pressed="' + (level.id === selectedLevelId ? "true" : "false") + '">' +
        '<span class="level-name-wrap"><span class="level-title">' + escapeHtml(level.name) + '</span>' +
        '<span class="level-subtitle">' + (level.gd_id ? 'GD ID ' + escapeHtml(level.gd_id) : 'LEVEL ID NOT SET') +
        ' <span class="level-row-creator">· ' + escapeHtml(level.creator || "Creator unknown") + '</span></span></span>' +
      '</button>' +
      '<span class="points">' + escapeHtml(level.points || 0) + '</span>' + actions + '</article>';
  }).join("");
}

function safeShowcaseEmbedUrl(value) {
  const safeUrl = safeHttpsUrl(value);
  if (!safeUrl) return null;

  let parsed;
  try {
    parsed = new URL(safeUrl);
  } catch (error) {
    return null;
  }

  const host = parsed.hostname.toLowerCase().replace(/^www\./, "");
  let videoId = null;

  if (host === "youtu.be") {
    videoId = parsed.pathname.split("/").filter(Boolean)[0] || null;
  } else if (host === "youtube.com" || host === "m.youtube.com" || host === "youtube-nocookie.com") {
    videoId = parsed.searchParams.get("v");
    if (!videoId) {
      const match = parsed.pathname.match(/^\/(?:embed|shorts)\/([a-zA-Z0-9_-]+)/);
      if (match) videoId = match[1];
    }
  }

  if (videoId && /^[a-zA-Z0-9_-]{6,20}$/.test(videoId)) {
    return "https://www.youtube-nocookie.com/embed/" + videoId;
  }

  if (host === "vimeo.com" || host === "player.vimeo.com") {
    const match = parsed.pathname.match(/\/(?:video\/)?([0-9]+)/);
    if (match) return "https://player.vimeo.com/video/" + match[1];
  }

  if (host === "medal.tv") {
    const match = parsed.pathname.match(/\/clips?\/([a-zA-Z0-9_-]+)/i);
    if (match) return "https://medal.tv/clip/" + match[1];
  }

  return null;
}
function getStoredShowcaseObjectPath(value) {
  const safeUrl = safeHttpsUrl(value);
  if (!safeUrl) return null;

  let parsed;
  try {
    parsed = new URL(safeUrl);
  } catch (error) {
    return null;
  }

  if (parsed.origin !== "https://kfxwjnnjgwvxjrcvhecq.supabase.co") return null;

  const prefix = "/storage/v1/object/public/level-showcases/";
  if (!parsed.pathname.startsWith(prefix)) return null;

  let objectPath;
  try {
    objectPath = decodeURIComponent(parsed.pathname.slice(prefix.length));
  } catch (error) {
    return null;
  }

  const uuid = "[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}";
  const pathPattern = new RegExp("^" + uuid + "/" + uuid + "\\.(?:mp4|webm|mkv)$", "i");
  return pathPattern.test(objectPath) ? objectPath : null;
}

function safeShowcaseVideoFileUrl(value) {
  return getStoredShowcaseObjectPath(value) ? safeHttpsUrl(value) : null;
}

async function removeStoredShowcaseFile(value) {
  const objectPath = getStoredShowcaseObjectPath(value);
  if (!objectPath || !supabaseClient) return;

  try {
    const result = await supabaseClient.storage.from("level-showcases").remove([objectPath]);
    if (result.error) console.warn("Could not remove the previous showcase file:", result.error);
  } catch (error) {
    console.warn("Could not remove the previous showcase file:", error);
  }
}

function renderLevelDetails() {
  if (!elements.levelDetailContent) return;

  const level = levels.find(function (item) { return item.id === selectedLevelId; });
  if (!level) {
    elements.levelDetailContent.innerHTML = '<div class="level-detail-empty"><span class="level-detail-empty-icon">◇</span><b>Select a level</b><p>Choose an entry from the list to inspect its details, showcase and accepted victors.</p></div>';
    return;
  }

  if (selectedLevelVictorsForId !== level.id) {
    selectedLevelVictorsForId = level.id;
    selectedLevelVictors = [];
    selectedLevelVictorsError = null;
    selectedLevelVictorsLoading = Boolean(supabaseClient);
    if (supabaseClient) loadSelectedLevelVictors(level.id);
  }

  const rank = levels.findIndex(function (item) { return item.id === level.id; }) + 1;
  const showcaseUrl = safeHttpsUrl(level.showcase_url || "");
  const uploadedVideoUrl = showcaseUrl ? safeShowcaseVideoFileUrl(showcaseUrl) : null;
  const embedUrl = showcaseUrl ? safeShowcaseEmbedUrl(showcaseUrl) : null;
  let showcaseMarkup = '<div class="level-no-showcase"><span>▶</span><div><b>No showcase added yet</b><small>The list team can add a verification video or showcase link.</small></div></div>';

  if (uploadedVideoUrl) {
    const objectPath = getStoredShowcaseObjectPath(uploadedVideoUrl);
    const videoExtension = objectPath.toLowerCase().split(".").pop();
    const videoType = videoExtension === "webm" ? "video/webm" : (videoExtension === "mkv" ? "video/x-matroska" : "video/mp4");
    showcaseMarkup = '<div class="level-showcase-frame"><video controls playsinline preload="metadata">' +
      '<source src="' + escapeHtml(uploadedVideoUrl) + '" type="' + videoType + '">' +
      'Your browser does not support this video format.</video></div>' +
      '<a class="level-showcase-link" href="' + escapeHtml(uploadedVideoUrl) + '" target="_blank" rel="noopener noreferrer">Open uploaded video in new tab ↗</a>';
  } else if (showcaseUrl && embedUrl) {
    showcaseMarkup = '<div class="level-showcase-frame"><iframe src="' + escapeHtml(embedUrl) +
      '" title="' + escapeHtml(level.name) + ' verification video or showcase" loading="lazy" referrerpolicy="strict-origin-when-cross-origin" allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share" allowfullscreen></iframe></div>' +
      '<a class="level-showcase-link" href="' + escapeHtml(showcaseUrl) + '" target="_blank" rel="noopener noreferrer">Open showcase in new tab ↗</a>';
  } else if (showcaseUrl) {
    showcaseMarkup = '<a class="level-showcase-external" href="' + escapeHtml(showcaseUrl) +
      '" target="_blank" rel="noopener noreferrer">▶ Watch verification video / showcase ↗</a>';
  }

  const showcaseAction = canModerate()
    ? '<div class="level-detail-showcase-actions">' +
      '<button class="level-detail-edit-button" type="button" data-edit-level-showcase="' + escapeHtml(level.id) + '">' +
      (showcaseUrl ? 'Change link' : 'Add link') + '</button>' +
      '<button class="level-detail-edit-button" type="button" data-upload-level-showcase="' + escapeHtml(level.id) + '">' +
      (uploadedVideoUrl ? 'Replace video' : 'Upload video') + '</button>' +
      '<small class="level-showcase-upload-hint">MP4 / WebM / MKV · up to 50 MB</small></div>'
    : '';

  let victorsMarkup = "";
  if (selectedLevelVictorsLoading) {
    victorsMarkup = '<div class="level-victors-empty">Loading accepted victors…</div>';
  } else if (selectedLevelVictorsError) {
    victorsMarkup = '<div class="level-victors-empty">' + escapeHtml(selectedLevelVictorsError) + '</div>';
  } else if (selectedLevelVictors.length === 0) {
    victorsMarkup = '<div class="level-victors-empty">No accepted victors recorded yet.</div>';
  } else {
    victorsMarkup = selectedLevelVictors.map(function (victor) {
      const displayName = victor.display_name || victor.username || ("Player " + String(victor.user_id).slice(0, 8));
      const proofUrl = safeHttpsUrl(victor.video_url);
      const proofMarkup = proofUrl
        ? '<a href="' + escapeHtml(proofUrl) + '" target="_blank" rel="noopener noreferrer">Proof ↗</a>'
        : '';
      return '<article class="level-victor-row"><div><b>' + escapeHtml(displayName) + '</b>' +
        '<span>@' + escapeHtml(victor.username || "unknown") + ' · ' +
        escapeHtml(new Date(victor.created_at).toLocaleDateString()) + '</span></div>' + proofMarkup + '</article>';
    }).join("");
  }

  elements.levelDetailContent.innerHTML =
    '<div class="level-detail-topline"><span class="eyebrow"><span class="eyebrow-line"></span> LEVEL PROFILE</span><span class="level-detail-position">RANK #' + rank + '</span></div>' +
    '<h3 class="level-detail-title">' + escapeHtml(level.name) + '</h3>' +
    '<p class="level-detail-subtitle">EXTREME DEMON · THE TUNGLIST</p>' +
    '<div class="level-detail-metrics">' +
      '<div><span>LIST POSITION</span><b>#' + rank + '</b></div>' +
      '<div><span>LIST POINTS</span><b>' + escapeHtml(level.points || 0) + '</b></div>' +
      '<div><span>ACCEPTED VICTORS</span><b>' + selectedLevelVictors.length + (selectedLevelVictorsLoading ? '…' : '') + '</b></div>' +
    '</div>' +
    '<div class="level-detail-meta">' +
      '<div><span>GEOMETRY DASH ID</span><b>' + escapeHtml(level.gd_id || "Not set") + '</b>' +
        (level.gd_id ? '<button class="level-copy-id" type="button" data-copy-level-id="' + escapeHtml(level.gd_id) + '">Copy ID</button>' : '') + '</div>' +
      '<div><span>CREATOR(S)</span><b>' + escapeHtml(level.creator || "Not provided") + '</b></div>' +
      '<div><span>VERIFIER</span><b>' + escapeHtml(level.verifier || "Not provided") + '</b></div>' +
    '</div>' +
    '<section class="level-detail-section"><div class="level-detail-section-heading"><div><span class="eyebrow"><span class="eyebrow-line"></span> VIDEO</span><h4>Verification / showcase</h4></div>' + showcaseAction + '</div>' +
      showcaseMarkup + '</section>' +
    '<section class="level-detail-section level-victors-section"><div class="level-detail-section-heading"><div><span class="eyebrow"><span class="eyebrow-line"></span> COMPLETIONS</span><h4>Victors</h4></div><span class="level-victor-count">' + selectedLevelVictors.length + '</span></div>' +
      '<div class="level-victors-list">' + victorsMarkup + '</div></section>';
}

async function loadSelectedLevelVictors(levelId) {
  if (!supabaseClient) {
    selectedLevelVictorsLoading = false;
    return;
  }

  const requestId = ++selectedLevelVictorsRequest;
  selectedLevelVictorsLoading = true;
  const result = await supabaseClient
    .from("public_player_runs")
    .select("user_id, video_url, created_at")
    .eq("level_id", String(levelId))
    .eq("status", "accepted")
    .order("created_at", { ascending: false })
    .limit(100);

  if (requestId !== selectedLevelVictorsRequest || selectedLevelId !== levelId) return;
  if (result.error) {
    console.error("Could not load accepted victors for this level:", result.error);
    selectedLevelVictors = [];
    selectedLevelVictorsError = "Could not load victors right now.";
    selectedLevelVictorsLoading = false;
    renderLevelDetails();
    return;
  }

  const uniqueRuns = [];
  const seenUsers = new Set();
  (result.data || []).forEach(function (run) {
    if (!seenUsers.has(run.user_id)) {
      seenUsers.add(run.user_id);
      uniqueRuns.push(run);
    }
  });

  const userIds = uniqueRuns.map(function (run) { return run.user_id; });
  let profilesById = new Map();
  if (userIds.length) {
    const profilesResult = await supabaseClient
      .from("profiles")
      .select("id, username, display_name")
      .in("id", userIds);

    if (requestId !== selectedLevelVictorsRequest || selectedLevelId !== levelId) return;
    if (profilesResult.error) {
      console.error("Could not load victor profiles:", profilesResult.error);
    } else {
      profilesById = new Map((profilesResult.data || []).map(function (profile) {
        return [profile.id, profile];
      }));
    }
  }

  selectedLevelVictors = uniqueRuns.map(function (run) {
    const profile = profilesById.get(run.user_id) || {};
    return {
      user_id: run.user_id,
      username: profile.username || "",
      display_name: profile.display_name || "",
      video_url: run.video_url,
      created_at: run.created_at
    };
  });
  selectedLevelVictorsError = null;
  selectedLevelVictorsLoading = false;
  renderLevelDetails();
}

function invalidateSelectedLevelVictors() {
  selectedLevelVictorsForId = null;
  selectedLevelVictors = [];
  selectedLevelVictorsLoading = false;
  selectedLevelVictorsError = null;
  if (selectedLevelId) renderLevelDetails();
}

function selectLeaderboardLevel(levelId) {
  if (!levels.some(function (item) { return item.id === levelId; })) return;
  if (selectedLevelId !== levelId) {
    selectedLevelId = levelId;
    selectedLevelVictorsForId = null;
    selectedLevelVictors = [];
    selectedLevelVictorsLoading = false;
    selectedLevelVictorsError = null;
    selectedLevelVictorsRequest++;
  }
  renderLeaderboard();
  renderLevelDetails();
}

async function editLevelShowcase(levelId, button) {
  if (!supabaseClient || !currentUser || !canModerate()) {
    showToast("Only moderators and administrators can edit level showcases.");
    return;
  }

  const level = levels.find(function (item) { return item.id === levelId; });
  if (!level) return;
  const response = window.prompt(
    "Paste an HTTPS verification video or showcase URL. Leave blank to remove it:",
    level.showcase_url || ""
  );
  if (response === null) return;

  const rawUrl = response.trim();
  const showcaseUrl = rawUrl ? safeHttpsUrl(rawUrl) : null;
  if (rawUrl && !showcaseUrl) {
    showToast("Please enter a valid HTTPS video or showcase URL.");
    return;
  }

  const previousShowcaseUrl = level.showcase_url;

  if (button) button.disabled = true;
  try {
    const result = await supabaseClient.rpc("set_list_level_showcase", {
      p_level_id: levelId,
      p_showcase_url: showcaseUrl
    });
    if (result.error) throw result.error;

    level.showcase_url = showcaseUrl;
    if (previousShowcaseUrl && previousShowcaseUrl !== showcaseUrl) {
      await removeStoredShowcaseFile(previousShowcaseUrl);
    }
    renderLevelDetails();
    showToast(showcaseUrl ? "Level showcase updated." : "Level showcase removed.");
  } catch (error) {
    console.error("Could not update level showcase:", error);
    showToast(error.message || "Could not update this level's showcase.");
    if (button) button.disabled = false;
  }
}


function chooseLevelShowcaseFile(levelId, button) {
  if (!supabaseClient || !currentUser || !canModerate()) {
    showToast("Only moderators and administrators can upload level showcases.");
    return;
  }

  const picker = document.createElement("input");
  picker.type = "file";
  picker.accept = ".mp4,.webm,.mkv,video/mp4,video/webm,video/x-matroska,video/matroska";
  picker.style.position = "fixed";
  picker.style.left = "-9999px";
  picker.style.width = "1px";
  picker.style.height = "1px";
  picker.style.opacity = "0";
  picker.addEventListener("change", function () {
    const file = picker.files && picker.files[0];
    picker.remove();
    if (file) uploadLevelShowcase(levelId, file, button);
  });
  picker.addEventListener("cancel", function () { picker.remove(); });
  document.body.appendChild(picker);
  picker.click();
}

async function uploadLevelShowcase(levelId, file, button) {
  if (!supabaseClient || !currentUser || !canModerate()) {
    showToast("Only moderators and administrators can upload level showcases.");
    return;
  }

  const level = levels.find(function (item) { return item.id === levelId; });
  if (!level) return;

  const lowerName = String(file.name || "").toLowerCase();
  const extension = lowerName.endsWith(".mp4") ? "mp4" : (lowerName.endsWith(".webm") ? "webm" : (lowerName.endsWith(".mkv") ? "mkv" : ""));
  if (!extension) {
    showToast("Please choose an MP4, WebM or MKV video file.");
    return;
  }

  const mimeType = extension === "webm" ? "video/webm" : (extension === "mkv" ? "video/x-matroska" : "video/mp4");
  if (file.type && file.type !== mimeType && !(extension === "mkv" && file.type === "video/matroska") && file.type !== "application/octet-stream") {
    showToast("The selected file type does not match its extension.");
    return;
  }

  const maxBytes = 50 * 1024 * 1024;
  if (!file.size || file.size > maxBytes) {
    showToast("Showcase videos must be 50 MB or smaller.");
    return;
  }

  if (!window.tus || !window.tus.Upload) {
    showToast("The resumable upload library did not load. Refresh the page and try again.");
    return;
  }

  const config = window.TUNGLIST_SUPABASE_CONFIG || {};
  if (!config.anonKey) {
    showToast("The upload configuration is incomplete. Please contact the site administrator.");
    return;
  }

  const originalLabel = button ? button.textContent : "Upload video";
  if (button) {
    button.disabled = true;
    button.textContent = "Uploading 0%";
  }

  let objectPath = null;
  let uploaded = false;
  let saved = false;

  try {
    const sessionResult = await supabaseClient.auth.getSession();
    if (sessionResult.error) throw sessionResult.error;
    const session = sessionResult.data && sessionResult.data.session;
    if (!session) throw new Error("Your session expired. Please sign in again.");

    objectPath = levelId + "/" + window.crypto.randomUUID() + "." + extension;
    const previousShowcaseUrl = level.showcase_url;

    showToast("Uploading showcase video…");

    await new Promise(function (resolve, reject) {
      const upload = new window.tus.Upload(file, {
        endpoint: "https://kfxwjnnjgwvxjrcvhecq.storage.supabase.co/storage/v1/upload/resumable",
        retryDelays: [0, 3000, 5000, 10000, 20000],
        headers: {
          authorization: "Bearer " + session.access_token,
          apikey: config.anonKey
        },
        uploadDataDuringCreation: true,
        removeFingerprintOnSuccess: true,
        chunkSize: 6 * 1024 * 1024,
        fingerprint: function (uploadFile, options) {
          return Promise.resolve([
            "tunglist-showcase",
            levelId,
            uploadFile.name,
            uploadFile.type,
            uploadFile.size,
            uploadFile.lastModified,
            options.endpoint
          ].join("-"));
        },
        metadata: {
          bucketName: "level-showcases",
          objectName: objectPath,
          contentType: mimeType,
          cacheControl: "3600",
          metadata: JSON.stringify({ levelId: levelId })
        },
        onError: reject,
        onProgress: function (bytesUploaded, bytesTotal) {
          const percentage = bytesTotal ? Math.floor((bytesUploaded / bytesTotal) * 100) : 0;
          if (button) button.textContent = "Uploading " + percentage + "%";
        },
        onSuccess: resolve
      });

      upload.findPreviousUploads().then(function (previousUploads) {
        const uuid = "[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}";
        const resumablePathPattern = new RegExp("^" + uuid + "/" + uuid + "\\." + extension + "$", "i");
        const matchingPreviousUpload = previousUploads.find(function (previousUpload) {
          const metadata = previousUpload.metadata || {};
          return metadata.bucketName === "level-showcases" &&
            typeof metadata.objectName === "string" &&
            metadata.objectName.startsWith(levelId + "/") &&
            resumablePathPattern.test(metadata.objectName);
        });

        if (matchingPreviousUpload) {
          objectPath = matchingPreviousUpload.metadata.objectName;
          upload.resumeFromPreviousUpload(matchingPreviousUpload);
        }
        upload.start();
      }).catch(reject);
    });
    uploaded = true;

    const publicFile = supabaseClient.storage.from("level-showcases").getPublicUrl(objectPath);
    const publicUrl = publicFile.data && publicFile.data.publicUrl;
    if (!publicUrl) throw new Error("The video uploaded, but its public URL could not be created.");

    const saveResult = await supabaseClient.rpc("set_list_level_showcase", {
      p_level_id: levelId,
      p_showcase_url: publicUrl
    });
    if (saveResult.error) throw saveResult.error;
    saved = true;

    level.showcase_url = publicUrl;
    if (previousShowcaseUrl && previousShowcaseUrl !== publicUrl) {
      await removeStoredShowcaseFile(previousShowcaseUrl);
    }

    renderLevelDetails();
    showToast("Showcase video uploaded and saved.");
  } catch (error) {
    console.error("Could not upload level showcase:", error);
    if (uploaded && !saved && objectPath) {
      const cleanup = await supabaseClient.storage.from("level-showcases").remove([objectPath]);
      if (cleanup.error) console.warn("Could not clean up an incomplete showcase upload:", cleanup.error);
    }
    showToast(error.message || "Could not upload this showcase video.");
    if (button) {
      button.disabled = false;
      button.textContent = originalLabel;
    }
  }
}

async function copyLevelId(levelId) {
  try {
    await navigator.clipboard.writeText(String(levelId));
    showToast("Geometry Dash level ID copied.");
  } catch (error) {
    console.error("Could not copy level ID:", error);
    showToast("Could not copy the ID. Select and copy it manually.");
  }
}

function renderStats() {
  const pending = submissions.filter(function (submission) { return submission.status === "pending"; }).length;
  elements.levelCount.textContent = levels.length;
  elements.pendingCount.textContent = pending;
  elements.navPendingCount.textContent = pending;
  elements.moderationPendingCount.textContent = pending;
  const pendingLabel = document.getElementById("stat-pending-label");
  if (pendingLabel) pendingLabel.textContent = "PENDING RUNS";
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
  if (!canModerate()) {
    elements.moderationList.innerHTML = '<div class="empty-state">Moderator access is required to review runs.</div>';
    return;
  }

  const pending = submissions.filter(function (submission) { return submission.status === "pending"; });
  const accepted = submissions.filter(function (submission) { return submission.status === "accepted"; });

  function renderReviewCard(submission, isAccepted) {
    const videoUrl = safeHttpsUrl(submission.video_url);
    const videoLink = videoUrl
      ? '<a class="video-link" href="' + escapeHtml(videoUrl) + '" target="_blank" rel="noopener noreferrer">Open video proof ↗</a>'
      : '<span class="review-meta">Video link is invalid.</span>';
    const player = Array.isArray(submission.player) ? submission.player[0] : submission.player;
    const playerName = player && (player.display_name || player.username)
      ? (player.display_name || player.username) + ' (@' + player.username + ')'
      : 'Player ' + String(submission.user_id).slice(0, 8);
    const label = isAccepted ? 'ACCEPTED RECORD' : 'PENDING REVIEW';
    const action = isAccepted
      ? '<button class="reject-button" data-review-action="rejected" data-review-current-status="accepted" data-submission-id="' + escapeHtml(submission.id) + '">↶ Revoke acceptance</button>'
      : '<button class="accept-button" data-review-action="accepted" data-review-current-status="pending" data-submission-id="' + escapeHtml(submission.id) + '">✓ Accept</button>' +
        '<button class="reject-button" data-review-action="rejected" data-review-current-status="pending" data-submission-id="' + escapeHtml(submission.id) + '">✕ Reject</button>';

    return '<article class="review-card"><div><h3>' + escapeHtml(playerName) + ' <span class="level-subtitle">' + label + '</span></h3>' +
      '<div class="review-meta">Level: <b>' + escapeHtml(submission.level_name) + '</b><br>Submitted: ' +
      escapeHtml(new Date(submission.created_at).toLocaleString()) + '</div>' +
      (submission.notes ? '<p class="review-notes">' + escapeHtml(submission.notes) + '</p>' : '') +
      videoLink + '</div><div class="review-actions">' + action +
      '<button class="reject-button" data-delete-submission="' + escapeHtml(submission.id) + '">Delete submission</button></div></article>';
  }

  const pendingMarkup = pending.length
    ? pending.map(function (item) { return renderReviewCard(item, false); }).join("")
    : '<div class="empty-state">No pending runs right now. You are all caught up ✳</div>';
  const acceptedMarkup = accepted.length
    ? accepted.map(function (item) { return renderReviewCard(item, true); }).join("")
    : '<div class="empty-state">No accepted runs are available to review.</div>';

  elements.moderationList.innerHTML =
    '<section class="moderation-group"><div class="moderation-group-heading"><h3>Pending submissions</h3><span>' + pending.length + '</span></div>' +
    pendingMarkup + '</section>' +
    '<section class="moderation-group accepted-review-group"><div class="moderation-group-heading"><h3>Accepted records</h3><span>' + accepted.length + '</span></div>' +
    '<p class="moderation-group-hint">Found a cheat or invalid record after approval? Revoke its acceptance here. Its public record and points will be removed.</p>' +
    acceptedMarkup + '</section>';
}

async function loadStaffManagerProfiles() {
  if (!elements.staffManagerList) return;
  if (!supabaseClient || !currentUser || !currentProfile || currentProfile.role !== "admin" || isCurrentUserBanned()) {
    elements.staffManagerList.innerHTML = "";
    return;
  }
  elements.staffManagerList.innerHTML = '<div class="staff-empty">Loading player accounts…</div>';
  const result = await supabaseClient
    .from("profiles")
    .select("id, username, display_name, role")
    .order("username", { ascending: true })
    .limit(250);
  if (result.error) {
    console.error("Could not load player accounts:", result.error);
    elements.staffManagerList.innerHTML = '<div class="staff-empty">Could not load accounts. Please refresh and try again.</div>';
    return;
  }
  renderStaffManager(result.data || []);
}

function renderStaffManager(profiles) {
  if (!elements.staffManagerList) return;
  const search = elements.staffManagerSearch ? elements.staffManagerSearch.value.trim().toLowerCase() : "";
  const filtered = profiles.filter(function (profile) {
    return [profile.username, profile.display_name, profile.role].some(function (value) {
      return String(value || "").toLowerCase().includes(search);
    });
  });
  if (!filtered.length) {
    elements.staffManagerList.innerHTML = '<div class="staff-empty">No matching player accounts found.</div>';
    return;
  }
  elements.staffManagerList.innerHTML = filtered.map(function (profile) {
    const name = profile.display_name || profile.username;
    const isSelf = profile.id === currentUser.id;
    return '<article class="staff-manager-row"><div class="staff-manager-person"><div class="staff-avatar">' +
      escapeHtml(name.charAt(0).toUpperCase()) + '</div><div><b>' + escapeHtml(name) + '</b><span>@' +
      escapeHtml(profile.username) + (isSelf ? ' · YOU' : '') + '</span></div></div>' +
      '<label class="staff-role-control"><span class="sr-only">Role for ' + escapeHtml(profile.username) + '</span>' +
      '<select class="text-input staff-role-select" data-staff-user="' + escapeHtml(profile.id) + '">' +
      ['player','helper','moderator','admin'].map(function (role) {
        return '<option value="' + role + '"' + (profile.role === role ? ' selected' : '') + '>' +
          role.charAt(0).toUpperCase() + role.slice(1) + '</option>';
      }).join("") + '</select></label></article>';
  }).join("");
}

async function changeStaffRole(userId, role, select) {
  if (!supabaseClient || !currentUser || !currentProfile || currentProfile.role !== "admin" || isCurrentUserBanned()) {
    showToast("Only active administrators can manage staff.");
    return;
  }
  if (!["player","helper","moderator","admin"].includes(role)) return;
  const previous = select.dataset.previousRole || select.value;
  select.disabled = true;
  try {
    const result = await supabaseClient.rpc("admin_set_profile_role", {
      target_user_id: userId,
      new_role: role
    });
    if (result.error) throw result.error;
    showToast("Account role updated to " + role + ".");
    await loadStaffProfiles();
    await loadStaffManagerProfiles();
    if (userId === currentUser.id) {
      const refreshed = await supabaseClient.from("profiles").select("id, username, display_name, role, avatar_emoji, avatar_color, name_locked").eq("id", currentUser.id).single();
      if (refreshed.error) throw refreshed.error;
      currentProfile = refreshed.data;
      renderAccountDetails();
      syncRoleVisibility();
    }
  } catch (error) {
    console.error("Staff role update failed:", error);
    showToast(error.message || "Could not update this account's role.");
    select.value = previous;
    select.disabled = false;
  }
}

async function loadPlayerManagementProfiles() {
  if (!elements.playerManagementList) return;
  if (!supabaseClient || !currentUser || !canModerate()) {
    playerManagementProfiles = [];
    elements.playerManagementList.innerHTML = "";
    return;
  }

  elements.playerManagementList.innerHTML = '<div class="staff-empty">Loading player accounts…</div>';
  const [profilesResult, sanctionsResult] = await Promise.all([
    supabaseClient.from("profiles")
      .select("id, username, display_name, role")
      .order("username", { ascending: true })
      .limit(250),
    supabaseClient.from("player_sanctions")
      .select("user_id, sanction_type, reason, expires_at, created_at")
  ]);

  if (profilesResult.error || sanctionsResult.error) {
    console.error("Could not load player management data:", profilesResult.error || sanctionsResult.error);
    elements.playerManagementList.innerHTML = '<div class="staff-empty">Could not load player management data. Refresh and try again.</div>';
    return;
  }

  const sanctionsByUser = new Map((sanctionsResult.data || []).map(function (item) {
    return [item.user_id, item];
  }));
  playerManagementProfiles = (profilesResult.data || []).map(function (profile) {
    return { ...profile, sanction: sanctionsByUser.get(profile.id) || null };
  });
  renderPlayerManagement();
}

function renderPlayerManagement() {
  if (!elements.playerManagementList) return;
  const search = elements.playerManagementSearch ? elements.playerManagementSearch.value.trim().toLowerCase() : "";
  const filtered = playerManagementProfiles.filter(function (profile) {
    return [profile.username, profile.display_name, profile.role].some(function (value) {
      return String(value || "").toLowerCase().includes(search);
    });
  });
  if (!filtered.length) {
    elements.playerManagementList.innerHTML = '<div class="staff-empty">No matching player accounts found.</div>';
    return;
  }

  elements.playerManagementList.innerHTML = filtered.map(function (profile) {
    const displayName = profile.display_name || profile.username;
    const sanction = profile.sanction;
    const timeoutActive = sanction && sanction.sanction_type === "timeout" &&
      sanction.expires_at && new Date(sanction.expires_at).getTime() > Date.now();
    const isBanned = sanction && sanction.sanction_type === "ban";
    let statusText = "GOOD STANDING";
    let statusClass = "is-clear";
    if (isBanned) {
      statusText = "BANNED";
      statusClass = "is-banned";
    } else if (timeoutActive) {
      statusText = "TIMED OUT · " + new Date(sanction.expires_at).toLocaleString();
      statusClass = "is-timed-out";
    } else if (sanction && sanction.sanction_type === "timeout") {
      statusText = "TIMEOUT EXPIRED";
    }

    const isSelf = profile.id === currentUser.id;
    const isAdminTarget = profile.role === "admin";
    const moderatorProtected = currentProfile.role !== "admin" && ["admin", "moderator"].includes(profile.role);
    const canSanctionTarget = !isSelf && !isAdminTarget && !moderatorProtected;
    const actionButtons = sanction && (isBanned || timeoutActive)
      ? '<button class="player-action-button lift" type="button" data-player-action="lift" data-player-id="' + escapeHtml(profile.id) + '"' + (!canSanctionTarget ? ' disabled' : '') + '>Lift restriction</button>'
      : '<button class="player-action-button timeout" type="button" data-player-action="timeout" data-player-id="' + escapeHtml(profile.id) + '"' + (!canSanctionTarget ? ' disabled' : '') + '>Timeout</button>' +
        '<button class="player-action-button ban" type="button" data-player-action="ban" data-player-id="' + escapeHtml(profile.id) + '"' + (!canSanctionTarget ? ' disabled' : '') + '>Ban</button>';
    const nameChangeDisabled = currentProfile.role !== "admin" && ["admin", "moderator"].includes(profile.role);
    return '<article class="player-management-row"><div class="player-management-person">' +
      profileAvatarMarkup(profile, "player-management-avatar") +
      '<div><b>' + escapeHtml(displayName) + '</b><span>@' + escapeHtml(profile.username) + ' · ' +
      escapeHtml(profile.role) + (isSelf ? ' · YOU' : '') + '</span><small class="player-sanction-state ' + statusClass + '">' +
      escapeHtml(statusText) + '</small></div></div><div class="player-management-actions">' +
      '<button class="player-action-button rename" type="button" data-player-action="rename" data-player-id="' + escapeHtml(profile.id) + '"' +
      (nameChangeDisabled ? ' disabled' : '') + '>Change display name</button>' +
      '<button class="player-action-button username" type="button" data-player-action="username" data-player-id="' + escapeHtml(profile.id) + '"' +
      (nameChangeDisabled ? ' disabled' : '') + '>Change username</button>' + actionButtons + '</div></article>';
  }).join("");
}

async function managePlayerAction(action, userId, button) {
  const profile = playerManagementProfiles.find(function (item) { return item.id === userId; });
  if (!profile || !canModerate()) return;
  const displayName = profile.display_name || profile.username;
  const body = { action: action, targetUserId: userId };

  if (action === "rename") {
    const newDisplayName = window.prompt("New public display name (up to 40 characters):", profile.display_name || "");
    if (newDisplayName === null) return;
    if (newDisplayName.trim().length > 40) {
      showToast("Display names can be up to 40 characters.");
      return;
    }
    body.username = profile.username;
    body.displayName = newDisplayName.trim();
  } else if (action === "username") {
    const username = window.prompt("New username (3–24 letters, numbers or underscores):", profile.username);
    if (username === null) return;
    const cleanUsername = username.trim().toLowerCase();
    if (!/^[a-z0-9_]{3,24}$/.test(cleanUsername)) {
      showToast("Username must be 3–24 characters: letters, numbers or underscores.");
      return;
    }
    body.username = cleanUsername;
    body.displayName = profile.display_name || "";
  } else if (action === "timeout") {
    const duration = window.prompt("Timeout length in hours (1–720):", "24");
    if (duration === null) return;
    const durationHours = Number(duration.trim());
    if (!Number.isInteger(durationHours) || durationHours < 1 || durationHours > 720) {
      showToast("Enter a timeout between 1 and 720 hours.");
      return;
    }
    const reason = window.prompt("Why is " + displayName + " being timed out?");
    if (reason === null || !reason.trim()) {
      showToast("A reason is required for a timeout.");
      return;
    }
    body.durationHours = durationHours;
    body.reason = reason.trim();
  } else if (action === "ban") {
    if (!window.confirm("Permanently ban @" + profile.username + " from The Tunglist?")) return;
    const reason = window.prompt("Why is " + displayName + " being banned?");
    if (reason === null || !reason.trim()) {
      showToast("A reason is required for a ban.");
      return;
    }
    body.reason = reason.trim();
  } else if (action === "lift") {
    if (!window.confirm("Lift the current restriction for @" + profile.username + "?")) return;
  } else {
    return;
  }

  if (button) button.disabled = true;
  try {
    if (action === "rename") {
      const result = await supabaseClient.rpc("admin_rename_profile", {
        p_target_user_id: userId,
        p_new_username: body.username,
        p_new_display_name: body.displayName
      });

      if (result.error) {
        console.error("Rename RPC failed:", result.error);
        if (result.error.code === "23505") throw new Error("That username is already taken.");
        const detail = [result.error.message, result.error.details, result.error.hint]
          .filter(Boolean)
          .join(" ");
        throw new Error((result.error.code ? "[" + result.error.code + "] " : "") +
          (detail || "The database rejected the rename."));
      }

      // Read the profile back so the UI only reports success after verifying
      // that the database stored the exact values requested.
      const verifyResult = await supabaseClient
        .from("profiles")
        .select("id, username, display_name, role")
        .eq("id", userId)
        .single();

      if (verifyResult.error) {
        console.error("Rename succeeded but profile verification failed:", verifyResult.error);
        throw new Error("The rename request was accepted, but the site could not verify the saved profile. Refresh the page to check it.");
      }

      const savedProfile = verifyResult.data;
      if (savedProfile.username !== body.username || savedProfile.display_name !== body.displayName) {
        console.error("Rename verification returned unexpected values:", savedProfile);
        throw new Error("The database did not save the requested username and display name.");
      }

      playerManagementProfiles = playerManagementProfiles.map(function (item) {
        return item.id === userId ? { ...item, ...savedProfile } : item;
      });
      renderPlayerManagement();
      showToast(action === "username"
        ? "Username updated to @" + savedProfile.username + "."
        : "Display name updated to " + (savedProfile.display_name || savedProfile.username) + ".");

      // These are secondary refreshes. They should not turn a successful rename
      // into an apparent failure if another page section has a temporary error.
      const refreshTasks = [loadPlayerStats(), loadStaffProfiles()];
      if (userId === currentUser.id) {
        refreshTasks.push((async function () {
          await loadCurrentProfile();
          renderAccountDetails();
          syncAccountHeader();
        })());
      }
      const refreshResults = await Promise.allSettled(refreshTasks);
      refreshResults.forEach(function (refreshResult) {
        if (refreshResult.status === "rejected") {
          console.warn("A page section could not refresh after the rename:", refreshResult.reason);
        }
      });
    } else {
      const result = await supabaseClient.functions.invoke("manage-player", { body: body });
      if (result.error) throw result.error;
      if (result.data && result.data.error) throw new Error(result.data.error);
      showToast((result.data && result.data.message) || "Player updated.");
      await loadPlayerManagementProfiles();
      await loadPlayerStats();
      await loadStaffProfiles();
    }
  } catch (error) {
    console.error("Player management action failed:", error);
    showToast(error.message || "Could not update this player.");
    if (button) button.disabled = false;
  }
}

function renderStaff() {
  if (staffMembers.length === 0) {
    elements.staffGrid.innerHTML = '<div class="staff-empty">No staff profiles have been added yet. Once the list administrators assign staff roles, team members will appear here.</div>';
    return;
  }

  elements.staffGrid.innerHTML = staffMembers.map(function (member) {
    const roleLabels = { admin: "Administrator", moderator: "List Moderator", helper: "Helper" };
    const roleLabel = roleLabels[member.role] || "Staff";
    const style = member.role === "admin" ? "admin" : (member.role === "helper" ? "helper" : "");
    const name = member.display_name || member.username;
    return '<article class="staff-card"><div class="staff-card-top">' + profileAvatarMarkup(member, "staff-avatar") +
      '<div><div class="staff-name">' + escapeHtml(name) + '</div><div class="staff-handle">@' + escapeHtml(member.username) +
      '</div></div></div><span class="role-badge ' + style + '">' + escapeHtml(roleLabel.toUpperCase()) + '</span></article>';
  }).join("");
}


async function loadPlayerStats() {
  if (!elements.statsList) return;
  if (!supabaseClient) {
    playerStats = [];
    renderPlayerStats("Connect to the Tunglist database to view player stats.");
    return;
  }

  const result = await supabaseClient
    .from("profiles")
    .select("id, username, display_name, role, total_points, completed_levels, avatar_emoji, avatar_color")
    .order("total_points", { ascending: false })
    .order("completed_levels", { ascending: false })
    .order("username", { ascending: true });

  if (result.error) {
    console.error("Could not load player statistics:", result.error);
    playerStats = [];
    renderPlayerStats("Could not load player stats. Please refresh the page.");
    return;
  }

  playerStats = result.data || [];
  if (!playerStats.some(function (player) { return player.id === selectedPlayerId; })) {
    const currentPlayer = playerStats.find(function (player) { return currentUser && player.id === currentUser.id; });
    selectedPlayerId = currentPlayer ? currentPlayer.id : (playerStats[0] ? playerStats[0].id : null);
  }
  renderPlayerStats();
}

function renderPlayerStats(message) {
  if (!elements.statsList || !elements.statsDetail) return;

  const search = elements.statsSearch ? elements.statsSearch.value.trim().toLowerCase() : "";
  const filtered = playerStats.map(function (player, index) {
    return { ...player, rank: index + 1 };
  }).filter(function (player) {
    return [player.username, player.display_name].some(function (value) {
      return String(value || "").toLowerCase().includes(search);
    });
  });

  if (elements.statsPlayerCount) elements.statsPlayerCount.textContent = String(playerStats.length);
  if (elements.statsCompletionCount) {
    elements.statsCompletionCount.textContent = String(playerStats.reduce(function (total, player) {
      return total + Number(player.completed_levels || 0);
    }, 0));
  }

  if (filtered.length === 0) {
    elements.statsList.innerHTML = '<div class="empty-state">' +
      escapeHtml(message || (playerStats.length ? "No players match your search." : "No player accounts are registered yet.")) +
      '</div>';
  } else {
    elements.statsList.innerHTML = filtered.map(function (player) {
      const name = player.display_name || player.username;
      const selected = player.id === selectedPlayerId ? " is-selected" : "";
      return '<button class="player-stat-row' + selected + '" type="button" data-player-stats-id="' + escapeHtml(player.id) + '">' +
        '<span class="player-stat-rank">#' + player.rank + '</span>' +
        profileAvatarMarkup(player, "player-stat-avatar") +
        '<span class="player-stat-person"><b>' + escapeHtml(name) + '</b><small>@' + escapeHtml(player.username) + '</small></span>' +
        '<span class="player-stat-score"><b>' + Number(player.total_points || 0).toLocaleString() + '</b><small>POINTS</small></span>' +
        '</button>';
    }).join("");
  }

  const selectedPlayer = playerStats.find(function (player) { return player.id === selectedPlayerId; });
  if (!selectedPlayer) {
    elements.statsDetail.innerHTML = '<div class="empty-state">Select a player to view their statistics.</div>';
    return;
  }

  const selectedName = selectedPlayer.display_name || selectedPlayer.username;
  if (selectedProfileRunsUserId !== selectedPlayer.id) {
    loadSelectedProfileRuns(selectedPlayer.id);
  }
  elements.statsDetail.innerHTML =
    '<div class="player-detail-top">' + profileAvatarMarkup(selectedPlayer, "player-detail-avatar") +
    '<div><h3>' + escapeHtml(selectedName) + '</h3><span>@' + escapeHtml(selectedPlayer.username) + '</span></div></div>' +
    '<div class="player-total-score"><strong>' + Number(selectedPlayer.total_points || 0).toLocaleString() + '</strong><span>LIST POINTS</span></div>' +
    '<div class="player-detail-metrics"><div><b>' + Number(selectedPlayer.completed_levels || 0).toLocaleString() + '</b><span>LEVELS BEATEN</span></div>' +
    '<div><b>#' + (playerStats.findIndex(function (player) { return player.id === selectedPlayer.id; }) + 1) + '</b><span>PLAYER RANK</span></div></div>' +
    '<p class="player-stats-caption">Points are awarded for accepted completions only. Each listed level counts once per player.</p>' +
    '<section class="player-profile-runs"><div class="profile-runs-heading"><div><h4>Public records</h4><p>Runs awaiting review and accepted completions.</p></div><span>PLAYER HISTORY</span></div>' +
    '<div class="profile-run-list">' + renderPublicProfileRuns() + '</div></section>';
}

async function loadSelectedProfileRuns(userId) {
  if (!supabaseClient) return;
  const requestNumber = ++selectedProfileRunsRequest;
  selectedProfileRunsUserId = userId;
  selectedProfileRuns = [];
  selectedProfileRunsLoading = true;
  selectedProfileRunsError = null;

  const result = await supabaseClient
    .from("public_player_runs")
    .select("user_id, level_name, video_url, status, created_at")
    .eq("user_id", userId)
    .in("status", ["pending", "accepted"])
    .order("created_at", { ascending: false })
    .limit(100);

  if (requestNumber !== selectedProfileRunsRequest || selectedProfileRunsUserId !== userId) return;

  selectedProfileRunsLoading = false;
  if (result.error) {
    console.error("Could not load public profile runs:", result.error);
    selectedProfileRuns = [];
    selectedProfileRunsError = "Could not load this player's public records.";
  } else {
    selectedProfileRuns = result.data || [];
    selectedProfileRunsError = null;
  }

  if (selectedPlayerId === userId) renderPlayerStats();
}

function renderPublicProfileRuns() {
  if (selectedProfileRunsLoading) {
    return '<div class="empty-state">Loading public records…</div>';
  }
  if (selectedProfileRunsError) {
    return '<div class="empty-state">' + escapeHtml(selectedProfileRunsError) + '</div>';
  }
  if (selectedProfileRuns.length === 0) {
    return '<div class="empty-state">No public runs yet. Pending submissions and accepted completions will appear here.</div>';
  }

  const labels = { pending: "Pending", accepted: "Accepted" };
  return selectedProfileRuns.map(function (run) {
    const proofUrl = safeHttpsUrl(run.video_url);
    const proof = proofUrl
      ? '<a class="video-link" href="' + escapeHtml(proofUrl) + '" target="_blank" rel="noopener noreferrer">View proof ↗</a>'
      : '';
    return '<article class="profile-run-row"><div class="profile-run-main"><b>' + escapeHtml(run.level_name) + '</b>' +
      '<span>' + escapeHtml(new Date(run.created_at).toLocaleDateString()) + '</span>' + proof + '</div>' +
      '<span class="run-status status-' + escapeHtml(run.status) + '">' + escapeHtml(labels[run.status] || run.status) + '</span></article>';
  }).join("");
}

function canModerate() {
  return Boolean(currentProfile && ["admin", "moderator"].includes(currentProfile.role) && !isCurrentUserBanned());
}

async function loadRunSubmissions() {
  if (!supabaseClient || !currentUser) {
    submissions = [];
    renderModeration();
    renderMySubmissions();
    renderStats();
    return;
  }

  const query = supabaseClient
    .from("run_submissions")
    .select("id, user_id, level_id, level_name, video_url, notes, status, review_note, reviewed_by, reviewed_at, created_at, player:profiles!run_submissions_user_id_fkey(username, display_name)")
    .order("created_at", { ascending: false });

  const result = await query;
  if (result.error) {
    console.error("Could not load run submissions:", result.error);
    showToast("Could not load run submissions. Check your database migration.");
    submissions = [];
  } else {
    submissions = result.data || [];
  }

  invalidateSelectedLevelVictors();
  renderModeration();
  renderMySubmissions();
  renderStats();
}

function renderMySubmissions() {
  if (!elements.mySubmissions) return;
  if (!currentUser) {
    elements.mySubmissions.innerHTML = '<div class="empty-state">Sign in to submit a run and track your submissions.</div>';
    return;
  }

  const mine = submissions.filter(function (item) { return item.user_id === currentUser.id; });
  if (mine.length === 0) {
    elements.mySubmissions.innerHTML = '<div class="empty-state">You have not submitted any runs yet.</div>';
    return;
  }

  const labels = { pending: "Pending review", accepted: "Accepted", rejected: "Rejected" };
  elements.mySubmissions.innerHTML = mine.map(function (item) {
    const videoUrl = safeHttpsUrl(item.video_url);
    const proof = videoUrl
      ? '<a class="video-link" href="' + escapeHtml(videoUrl) + '" target="_blank" rel="noopener noreferrer">Open proof ↗</a>'
      : "";
    const note = item.status === "rejected" && item.review_note
      ? '<p class="review-notes">Reason: ' + escapeHtml(item.review_note) + '</p>'
      : "";
    return '<article class="my-run-row"><div><b>' + escapeHtml(item.level_name) + '</b><span class="run-date">' +
      escapeHtml(new Date(item.created_at).toLocaleString()) + '</span>' + proof + note +
      '</div><div class="my-run-actions"><span class="run-status status-' + escapeHtml(item.status) + '">' +
      escapeHtml(labels[item.status] || item.status) + '</span><button class="reject-button" data-delete-submission="' +
      escapeHtml(item.id) + '">Delete</button></div></article>';
  }).join("");
}


async function loadLevelSubmissions() {
  if (!supabaseClient || !currentUser) {
    levelSubmissions = [];
    renderMyLevelSubmissions();
    renderLevelModeration();
    return;
  }
  const result = await supabaseClient.from("level_submissions")
    .select("id, user_id, gd_id, level_name, creator, verifier, verification_video_url, status, review_note, reviewed_by, reviewed_at, created_at, player:profiles!level_submissions_user_id_fkey(username, display_name)")
    .order("created_at", { ascending: false });
  if (result.error) {
    console.error("Could not load level suggestions:", result.error);
    levelSubmissions = [];
    showToast("Could not load level suggestions. Please refresh the page.");
  } else levelSubmissions = result.data || [];
  renderMyLevelSubmissions();
  renderLevelModeration();
}

function renderMyLevelSubmissions() {
  if (!elements.myLevelSubmissions) return;
  if (!currentUser) {
    elements.myLevelSubmissions.innerHTML = '<div class="empty-state">Sign in to suggest a level and track its review status.</div>';
    return;
  }
  const mine = levelSubmissions.filter(function (item) { return item.user_id === currentUser.id; });
  if (!mine.length) {
    elements.myLevelSubmissions.innerHTML = '<div class="empty-state">You have not suggested any levels yet.</div>';
    return;
  }
  const labels = { pending: "Pending review", accepted: "Accepted", rejected: "Rejected" };
  elements.myLevelSubmissions.innerHTML = mine.map(function (item) {
    const videoUrl = safeHttpsUrl(item.verification_video_url);
    const videoLink = videoUrl
      ? '<a class="video-link" href="' + escapeHtml(videoUrl) + '" target="_blank" rel="noopener noreferrer">Open verification video ↗</a>'
      : "";
    const note = item.status === "rejected" && item.review_note
      ? '<p class="review-notes">Reason: ' + escapeHtml(item.review_note) + '</p>' : "";
    return '<article class="my-run-row"><div><b>' + escapeHtml(item.level_name) + '</b>' +
      '<span class="run-date">GD ID ' + escapeHtml(item.gd_id) + ' · ' + escapeHtml(new Date(item.created_at).toLocaleString()) + '</span>' +
      '<span class="run-date">Creator: ' + escapeHtml(item.creator) + ' · Verifier: ' + escapeHtml(item.verifier) + '</span>' +
      videoLink + note + '</div><div class="my-run-actions"><span class="run-status status-' +
      escapeHtml(item.status) + '">' + escapeHtml(labels[item.status] || item.status) + '</span></div></article>';
  }).join("");
}

function renderLevelModeration() {
  if (!elements.levelModerationList) return;
  if (!canModerate()) {
    elements.levelModerationList.innerHTML = '<div class="empty-state">Moderator or administrator access is required to review level suggestions.</div>';
    return;
  }
  const pending = levelSubmissions.filter(function (item) { return item.status === "pending"; });
  const count = document.getElementById("level-submission-pending-count");
  if (count) count.textContent = String(pending.length);
  if (!pending.length) {
    elements.levelModerationList.innerHTML = '<div class="empty-state">No pending level suggestions. You are all caught up ✳</div>';
    return;
  }
  elements.levelModerationList.innerHTML = pending.map(function (item) {
    const url = safeHttpsUrl(item.verification_video_url);
    const videoLink = url
      ? '<a class="video-link" href="' + escapeHtml(url) + '" target="_blank" rel="noopener noreferrer">Open verification video ↗</a>'
      : '<span class="review-meta">Invalid verification video URL.</span>';
    const player = Array.isArray(item.player) ? item.player[0] : item.player;
    const playerName = player && (player.display_name || player.username)
      ? (player.display_name || player.username) + ' (@' + player.username + ')'
      : 'Player ' + String(item.user_id).slice(0, 8);
    const options = Array.from({ length: levels.length + 1 }, function (_, index) {
      const pos = index + 1;
      return '<option value="' + pos + '"' + (pos === levels.length + 1 ? ' selected' : '') +
        '>#' + pos + (pos === levels.length + 1 ? ' — Bottom' : '') + '</option>';
    }).join("");
    return '<article class="review-card level-submission-review-card" data-level-submission-card="' + escapeHtml(item.id) + '">' +
      '<div class="level-submission-review-details"><h3>' + escapeHtml(item.level_name) +
      ' <span class="level-subtitle">NEW LEVEL SUGGESTION</span></h3>' +
      '<div class="review-meta">Submitted by: <b>' + escapeHtml(playerName) + '</b><br>' +
      'Geometry Dash ID: <b>' + escapeHtml(item.gd_id) + '</b><br>Creator: <b>' + escapeHtml(item.creator) +
      '</b><br>Verifier: <b>' + escapeHtml(item.verifier) + '</b><br>Submitted: ' +
      escapeHtml(new Date(item.created_at).toLocaleString()) + '</div>' + videoLink + '</div>' +
      '<div class="level-review-actions"><label class="level-review-position-wrap"><span class="field-label">CHOOSE PLACEMENT</span>' +
      '<select class="text-input level-review-position" data-level-review-position="' + escapeHtml(item.id) + '">' + options + '</select></label>' +
      '<button class="accept-button" type="button" data-level-submission-action="accepted" data-level-submission-id="' + escapeHtml(item.id) + '">✓ Accept & place</button>' +
      '<button class="reject-button" type="button" data-level-submission-action="rejected" data-level-submission-id="' + escapeHtml(item.id) + '">✕ Reject</button></div></article>';
  }).join("");
}

async function reviewLevelSuggestion(id, decision, button) {
  if (!supabaseClient || !currentUser || !canModerate()) {
    showToast("Only moderators and administrators can review level suggestions.");
    return;
  }
  const suggestion = levelSubmissions.find(function (item) { return item.id === id && item.status === "pending"; });
  if (!suggestion) return;
  const card = button.closest("[data-level-submission-card]");
  let position = null, note = "";
  if (decision === "accepted") {
    const select = card && card.querySelector("[data-level-review-position]");
    position = select ? Number(select.value) : NaN;
    if (!Number.isInteger(position) || position < 1 || position > levels.length + 1) {
      showToast("Choose a valid leaderboard placement before accepting.");
      return;
    }
  } else if (decision === "rejected") {
    const reason = window.prompt("Why is this level suggestion being rejected? (Optional)");
    if (reason === null) return;
    note = reason.trim();
  } else return;
  if (card) card.querySelectorAll("button, select").forEach(function (control) { control.disabled = true; });
  try {
    const result = await supabaseClient.rpc("review_level_submission", {
      p_submission_id: id, p_decision: decision, p_position: position, p_review_note: note || null
    });
    if (result.error) throw result.error;
    if (decision === "accepted") {
      await loadLevels();
      await loadPlayerStats();
    }
    await loadLevelSubmissions();
    showToast(decision === "accepted"
      ? 'Added "' + suggestion.level_name + '" to the Tunglist at #' + position + '.'
      : 'Rejected the level suggestion for "' + suggestion.level_name + '".');
  } catch (error) {
    console.error("Could not review level suggestion:", error);
    showToast(error.message || "Could not review this level suggestion.");
    if (card && card.isConnected) card.querySelectorAll("button, select").forEach(function (control) { control.disabled = false; });
  }
}

function renderModeration() {
  if (!canModerate()) {
    elements.moderationList.innerHTML = '<div class="empty-state">Moderator access is required to view the review queue.</div>';
    return;
  }

  const pending = submissions.filter(function (item) { return item.status === "pending"; });
  if (pending.length === 0) {
    elements.moderationList.innerHTML = '<div class="empty-state">No pending submissions right now. You are all caught up ✳</div>';
    return;
  }

  elements.moderationList.innerHTML = pending.map(function (item) {
    const proofUrl = safeHttpsUrl(item.video_url);
    const proof = proofUrl
      ? '<a class="video-link" href="' + escapeHtml(proofUrl) + '" target="_blank" rel="noopener noreferrer">Open video proof ↗</a>'
      : '<span class="review-meta">Invalid proof URL.</span>';
    return '<article class="review-card"><div><h3>' + escapeHtml(item.level_name) +
      ' <span class="level-subtitle">RUN SUBMISSION</span></h3>' +
      '<div class="review-meta">Player ID: ' + escapeHtml(item.user_id) +
      '<br>Submitted: ' + escapeHtml(new Date(item.created_at).toLocaleString()) + '</div>' +
      (item.notes ? '<p class="review-notes">' + escapeHtml(item.notes) + '</p>' : '') + proof + '</div>' +
      '<div class="review-actions"><button class="accept-button" data-review-action="accepted" data-submission-id="' +
      escapeHtml(item.id) + '">✓ Accept</button><button class="reject-button" data-review-action="rejected" data-submission-id="' +
      escapeHtml(item.id) + '">✕ Reject</button></div></article>';
  }).join("");
}

function refreshUI() {
  renderLeaderboard();
  renderLevelDetails();
  renderSubmissionOptions();
  renderModeration();
  renderMySubmissions();
  renderMyLevelSubmissions();
  renderLevelModeration();
  renderStats();
  renderStaff();
}

async function loadLevels() {
  if (!supabaseClient) {
    levels = starterLevels.slice();
    if (!levels.some(function (item) { return item.id === selectedLevelId; })) {
      selectedLevelId = levels.length ? levels[0].id : null;
      selectedLevelVictorsForId = null;
    }
    refreshUI();
    return;
  }

  const result = await supabaseClient
    .from("list_levels")
    .select("id, gd_id, name, creator, verifier, position, points, showcase_url")
    .order("position", { ascending: true });

  if (result.error) {
    console.error("Could not load the shared leaderboard:", result.error);
    showToast("Could not load the shared leaderboard. Please refresh.");
    return;
  }

  levels = result.data || [];
  if (!levels.some(function (item) { return item.id === selectedLevelId; })) {
    selectedLevelId = levels.length ? levels[0].id : null;
    selectedLevelVictorsForId = null;
    selectedLevelVictorsRequest++;
  }
  refreshUI();
}

function openAddLevelDialog() {
  elements.levelPosition.max = String(levels.length + 1);
  elements.levelPosition.value = String(levels.length + 1);
  elements.maxPosition.textContent = String(levels.length + 1);
  elements.addLevelDialog.showModal();
}

async function insertLevel(formData) {
  if (!supabaseClient || !currentUser || !canModerate()) {
    showToast("Only moderators and administrators can add levels.");
    return false;
  }

  const position = Number(formData.get("position"));
  const name = String(formData.get("levelName") || "").trim();
  const gdId = String(formData.get("gdId") || "").trim();
  const creator = String(formData.get("creator") || "").trim();
  const verifier = String(formData.get("verifier") || "").trim();

  if (!name || !gdId || !creator || !verifier) {
    showToast("Please fill in the level ID, name, creator and verifier.");
    return false;
  }
  if (!/^[0-9]{1,20}$/.test(gdId)) {
    showToast("Geometry Dash level ID must contain digits only (up to 20 digits).");
    return false;
  }
  if (!Number.isInteger(position) || position < 1 || position > levels.length + 1) {
    showToast("Choose a position between 1 and " + (levels.length + 1) + ".");
    return false;
  }

  const result = await supabaseClient.rpc("add_list_level", {
    p_level_name: name,
    p_creator: creator,
    p_verifier: verifier,
    p_position: position,
    p_gd_id: gdId
  });

  if (result.error) {
    console.error("Could not add level:", result.error);
    showToast(result.error.message || "Could not add the level.");
    return false;
  }

  await loadLevels();
  return true;
}

async function deleteLevel(levelId) {
  if (!supabaseClient || !currentUser || !canModerate()) {
    showToast("Only moderators and administrators can delete levels.");
    return;
  }
  const level = levels.find(function (item) { return item.id === levelId; });
  if (!level) return;
  if (!window.confirm('Delete "' + level.name + '" from the leaderboard? This cannot be undone.')) return;

  try {
    const result = await supabaseClient.rpc("delete_list_level", { p_level_id: levelId });
    if (result.error) throw result.error;
    await loadLevels();
    await loadPlayerStats();
    showToast('"' + level.name + '" was deleted. Lower ranks moved up and player points were updated.');
  } catch (error) {
    console.error("Could not delete level:", error);
    showToast(error.message || "Could not delete this level.");
  }
}

async function moveLevel(levelId, direction, button) {
  if (!supabaseClient || !currentUser || !canModerate()) {
    showToast("Only moderators and administrators can reorder levels.");
    return;
  }

  const currentIndex = levels.findIndex(function (item) { return item.id === levelId; });
  if (currentIndex === -1) return;
  const level = levels[currentIndex];
  const targetPosition = currentIndex + 1 + (direction === "up" ? -1 : 1);
  if (targetPosition < 1 || targetPosition > levels.length) return;

  const row = button.closest(".level-row");
  if (row) row.querySelectorAll("button").forEach(function (item) { item.disabled = true; });

  try {
    const result = await supabaseClient.rpc("move_list_level", {
      p_level_id: levelId,
      p_position: targetPosition
    });
    if (result.error) throw result.error;

    await loadLevels();
    await loadPlayerStats();
    showToast('Moved "' + level.name + '" to #' + targetPosition + '. Player points were recalculated.');
  } catch (error) {
    console.error("Could not move leaderboard level:", error);
    showToast(error.message || "Could not reorder this level.");
    if (row && row.isConnected) {
      row.querySelectorAll("button").forEach(function (item) { item.disabled = false; });
    }
  }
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
if (elements.statsSearch) elements.statsSearch.addEventListener("input", function () { renderPlayerStats(); });
if (elements.statsList) elements.statsList.addEventListener("click", function (event) {
  const button = event.target.closest("[data-player-stats-id]");
  if (!button) return;
  selectedPlayerId = button.dataset.playerStatsId;
  renderPlayerStats();
});
document.getElementById("add-level-button").addEventListener("click", openAddLevelDialog);
elements.leaderboardBody.addEventListener("click", function (event) {
  const openButton = event.target.closest("[data-open-level]");
  if (openButton) {
    selectLeaderboardLevel(openButton.dataset.openLevel);
    return;
  }
  const moveButton = event.target.closest("[data-move-level]");
  if (moveButton) {
    moveLevel(moveButton.dataset.moveLevel, moveButton.dataset.moveDirection, moveButton);
    return;
  }
  const deleteButton = event.target.closest("[data-delete-level]");
  if (deleteButton) deleteLevel(deleteButton.dataset.deleteLevel);
});
if (elements.levelDetailContent) {
  elements.levelDetailContent.addEventListener("click", function (event) {
    const editButton = event.target.closest("[data-edit-level-showcase]");
    if (editButton) {
      editLevelShowcase(editButton.dataset.editLevelShowcase, editButton);
      return;
    }
    const uploadButton = event.target.closest("[data-upload-level-showcase]");
    if (uploadButton) {
      chooseLevelShowcaseFile(uploadButton.dataset.uploadLevelShowcase, uploadButton);
      return;
    }
    const copyButton = event.target.closest("[data-copy-level-id]");
    if (copyButton) copyLevelId(copyButton.dataset.copyLevelId);
  });
}
document.getElementById("close-dialog").addEventListener("click", function () { elements.addLevelDialog.close(); });
document.getElementById("cancel-add-level").addEventListener("click", function () { elements.addLevelDialog.close(); });

elements.addLevelForm.addEventListener("submit", async function (event) {
  event.preventDefault();
  const formData = new FormData(elements.addLevelForm);
  const submitButton = elements.addLevelForm.querySelector('button[type="submit"]');
  submitButton.disabled = true;
  const inserted = await insertLevel(formData);
  submitButton.disabled = false;
  if (!inserted) return;
  elements.addLevelForm.reset();
  elements.addLevelDialog.close();
  showToast("Level added to the shared leaderboard. Lower ranks moved down.");
});

elements.submissionForm.addEventListener("submit", async function (event) {
  event.preventDefault();
  if (!supabaseClient || !currentUser || !currentProfile) {
    showToast("Please sign in before submitting a run.");
    openAuthDialog();
    return;
  }
  if (isCurrentUserBanned()) {
    showToast("Your account is banned from The Tunglist.");
    return;
  }
  if (isCurrentUserTimedOut()) {
    showToast("Your timeout is active. You cannot submit runs yet.");
    return;
  }

  const formData = new FormData(elements.submissionForm);
  const levelId = String(formData.get("levelId") || "");
  const level = levels.find(function (item) { return item.id === levelId; });
  const videoUrl = safeHttpsUrl(String(formData.get("videoUrl") || "").trim());
  const notes = String(formData.get("notes") || "").trim();

  if (!level) {
    showToast("Please choose a listed level.");
    return;
  }
  if (!videoUrl) {
    showToast("Please provide a valid HTTPS video link.");
    return;
  }

  const submitButton = elements.submissionForm.querySelector('button[type="submit"]');
  submitButton.disabled = true;
  try {
    const result = await supabaseClient.from("run_submissions").insert({
      level_id: String(level.id),
      level_name: level.name,
      video_url: videoUrl,
      notes: notes || null
    });
    if (result.error) throw result.error;
    elements.submissionForm.reset();
    await loadRunSubmissions();
    if (selectedPlayerId === currentUser.id) {
      await loadSelectedProfileRuns(currentUser.id);
    }
    showToast("Your run was submitted and is waiting for moderator review.");
  } catch (error) {
    console.error("Run submission failed:", error);
    showToast(error.message || "Could not submit your run. Please try again.");
  } finally {
    submitButton.disabled = false;
  }
});

elements.levelSubmissionForm.addEventListener("focusin", function (event) {
  const input = event.target.closest("[data-autofill-guard]");
  if (input && elements.levelSubmissionForm.contains(input)) {
    input.readOnly = false;
  }
});

elements.levelSubmissionForm.addEventListener("submit", async function (event) {
  event.preventDefault();
  if (!supabaseClient || !currentUser || !currentProfile) {
    showToast("Please sign in before suggesting a level.");
    openAuthDialog();
    return;
  }
  if (isCurrentUserBanned()) { showToast("Your account is banned from The Tunglist."); return; }
  if (isCurrentUserTimedOut()) { showToast("Your timeout is active. You cannot submit level suggestions yet."); return; }

  const data = new FormData(elements.levelSubmissionForm);
  const gdId = String(data.get("tunglist_level_id") || "").trim();
  const levelName = String(data.get("tunglist_level_name") || "").trim();
  const creator = String(data.get("creator") || "").trim();
  const verifier = String(data.get("verifier") || "").trim();
  const videoUrl = safeHttpsUrl(String(data.get("verificationVideoUrl") || "").trim());
  if (!/^[0-9]{1,20}$/.test(gdId)) { showToast("Geometry Dash level ID must contain 1 to 20 digits."); return; }
  if (!levelName || levelName.length > 80 || !creator || creator.length > 50 || !verifier || verifier.length > 50) {
    showToast("Please complete the level name, creator and verifier within their length limits.");
    return;
  }
  if (!videoUrl || videoUrl.length > 500) { showToast("Please provide a valid HTTPS verification video link (up to 500 characters)."); return; }
  if (levels.some(function (level) { return String(level.gd_id || "") === gdId; })) {
    showToast("That Geometry Dash level is already on the Tunglist.");
    return;
  }
  const button = elements.levelSubmissionForm.querySelector('button[type="submit"]');
  button.disabled = true;
  try {
    const result = await supabaseClient.from("level_submissions").insert({
      gd_id: gdId, level_name: levelName, creator: creator, verifier: verifier, verification_video_url: videoUrl
    });
    if (result.error) throw result.error;
    elements.levelSubmissionForm.reset();
    await loadLevelSubmissions();
    showToast("Your level suggestion was submitted for moderator review.");
  } catch (error) {
    console.error("Level suggestion failed:", error);
    showToast(error && error.code === "23505"
      ? "A suggestion with that Geometry Dash ID is already waiting for review."
      : (error.message || "Could not submit the level suggestion. Please try again."));
  } finally {
    button.disabled = isCurrentUserBanned() || isCurrentUserTimedOut();
  }
});

async function deleteRunSubmission(button) {
  const submissionId = button.dataset.deleteSubmission;
  if (!submissionId || !currentUser || (!canModerate() && !submissions.some(function (item) { return item.id === submissionId && item.user_id === currentUser.id; }))) return;
  if (!window.confirm("Permanently delete this run submission? This cannot be undone.")) return;
  button.disabled = true;
  try {
    const result = await supabaseClient.rpc("delete_run_submission", { p_submission_id: submissionId });
    if (result.error) throw result.error;
    await loadRunSubmissions();
    await loadPlayerStats();
    if (selectedPlayerId) await loadSelectedProfileRuns(selectedPlayerId);
    showToast("Submission deleted.");
  } catch (error) {
    console.error("Could not delete submission:", error);
    showToast(error.message || "Could not delete this submission.");
    button.disabled = false;
  }
}

elements.levelModerationList.addEventListener("click", function (event) {
  const button = event.target.closest("[data-level-submission-action]");
  if (!button) return;
  reviewLevelSuggestion(button.dataset.levelSubmissionId, button.dataset.levelSubmissionAction, button);
});

elements.mySubmissions.addEventListener("click", function (event) {
  const button = event.target.closest("[data-delete-submission]");
  if (button) deleteRunSubmission(button);
});

elements.moderationList.addEventListener("click", async function (event) {
  const deleteButton = event.target.closest("[data-delete-submission]");
  if (deleteButton) {
    if (canModerate()) deleteRunSubmission(deleteButton);
    return;
  }
  const button = event.target.closest("[data-review-action]");
  if (!button || !canModerate()) return;
  const status = button.dataset.reviewAction;
  const submissionId = button.dataset.submissionId;
  const currentStatus = button.dataset.reviewCurrentStatus || "pending";
  let reviewNote = null;
  if (status === "rejected") {
    reviewNote = window.prompt("Why is this run being rejected? A reason is required.") || "";
    if (!reviewNote.trim()) {
      showToast("A rejection reason is required.");
      return;
    }
  }
  button.disabled = true;
  try {
    const result = await supabaseClient
      .from("run_submissions")
      .update({ status: status, review_note: reviewNote })
      .eq("id", submissionId)
      .eq("status", currentStatus)
      .select("id")
      .maybeSingle();
    if (result.error) throw result.error;
    if (!result.data) throw new Error("This run was already changed or you do not have permission.");
    await loadRunSubmissions();
    await loadPlayerStats();
    if (selectedPlayerId) {
      await loadSelectedProfileRuns(selectedPlayerId);
    }
    showToast(status === "accepted" ? "Run accepted." : "Run rejected.");
  } catch (error) {
    console.error("Review action failed:", error);
    showToast(error.message || "Could not save the moderation decision.");
    button.disabled = false;
  }
});

elements.mobileMenu.addEventListener("click", function () {
  const isOpen = elements.mainNav.classList.toggle("is-open");
  elements.mobileMenu.setAttribute("aria-expanded", String(isOpen));
});
elements.addLevelDialog.addEventListener("click", function (event) {
  if (event.target === elements.addLevelDialog) elements.addLevelDialog.close();
});

// Supabase authentication. The browser only receives the project's public
// publishable/anon key; never put a service_role or secret key in this file.
let supabaseClient = null;
let currentUser = null;
let currentProfile = null;
let authMode = "signin";

const authElements = {
  accountButton: document.getElementById("account-button"),
  authDialog: document.getElementById("auth-dialog"),
  authForm: document.getElementById("auth-form"),
  authTitle: document.getElementById("auth-title"),
  authMessage: document.getElementById("auth-message"),
  authSubmit: document.getElementById("auth-submit"),
  setupNotice: document.getElementById("auth-setup-notice"),
  usernameWrap: document.getElementById("auth-username-wrap"),
  usernameInput: document.getElementById("auth-username"),
  emailInput: document.getElementById("auth-email"),
  passwordInput: document.getElementById("auth-password"),
  accountHeading: document.getElementById("account-display-heading"),
  accountUsername: document.getElementById("account-username-heading"),
  accountAvatar: document.getElementById("account-avatar"),
  accountRole: document.getElementById("account-role-badge"),
  accountEmail: document.getElementById("account-email"),
  profileForm: document.getElementById("account-profile-form"),
  profileUsername: document.getElementById("profile-username"),
  profileDisplayName: document.getElementById("profile-display-name"),
  profileAvatarEmoji: document.getElementById("profile-avatar-emoji"),
  profileAvatarColor: document.getElementById("profile-avatar-color")
};

function hasSupabaseConfig() {
  const config = window.TUNGLIST_SUPABASE_CONFIG || {};
  return Boolean(config.url && config.anonKey &&
    !String(config.url).includes("YOUR-PROJECT") &&
    !String(config.anonKey).includes("YOUR-PUBLISHABLE"));
}

function roleLabel(role) {
  return ({ admin: "Administrator", moderator: "Moderator", helper: "Helper", player: "Player" })[role] || "Player";
}

function canModerate() {
  return Boolean(currentProfile && ["admin", "moderator"].includes(currentProfile.role) && !isCurrentUserBanned());
}

function syncRoleVisibility() {
  document.querySelectorAll("[data-staff-only]").forEach(function (element) {
    element.hidden = !supabaseClient || !currentUser || !canModerate() || isCurrentUserBanned();
  });
  document.querySelectorAll("[data-admin-only]").forEach(function (element) {
    element.hidden = !supabaseClient || !currentUser || !currentProfile ||
      currentProfile.role !== "admin" || isCurrentUserBanned();
  });
  if (elements.addLevelButton) {
    elements.addLevelButton.hidden = !supabaseClient || !currentUser || !canModerate() || isCurrentUserBanned();
  }
  updateAccountRestrictionNotice();
  if (elements.leaderboardBody) renderLeaderboard();
}

function syncAccountHeader() {
  if (!supabaseClient) {
    authElements.accountButton.textContent = "Sign in";
    authElements.accountButton.title = "Connect Supabase to enable accounts";
  } else if (currentUser) {
    const username = currentProfile && currentProfile.username
      ? currentProfile.username
      : (currentUser.user_metadata && currentUser.user_metadata.username) || "Account";
    authElements.accountButton.textContent = "@" + username;
    authElements.accountButton.title = "Open your account";
  } else {
    authElements.accountButton.textContent = "Sign in";
    authElements.accountButton.title = "Sign in to your Tunglist account";
  }
  syncRoleVisibility();
}

async function loadCurrentProfile() {
  if (!supabaseClient || !currentUser) {
    currentProfile = null;
    return;
  }

  const result = await supabaseClient
    .from("profiles")
    .select("id, username, display_name, role, avatar_emoji, avatar_color, name_locked")
    .eq("id", currentUser.id)
    .maybeSingle();

  if (result.error) {
    console.error("Could not load profile:", result.error);
    currentProfile = {
      id: currentUser.id,
      username: (currentUser.user_metadata && currentUser.user_metadata.username) || "player",
      display_name: (currentUser.user_metadata && currentUser.user_metadata.display_name) || "",
      role: "player",
      avatar_emoji: "🎮",
      avatar_color: "#a78bfa",
      name_locked: false
    };
    return;
  }

  currentProfile = result.data || {
    id: currentUser.id,
    username: (currentUser.user_metadata && currentUser.user_metadata.username) || "player",
    display_name: "",
    role: "player",
    avatar_emoji: "🎮",
    avatar_color: "#a78bfa"
  };
}

async function loadStaffProfiles() {
  if (!supabaseClient) {
    staffMembers = [];
    renderStaff();
    return;
  }

  const result = await supabaseClient
    .from("profiles")
    .select("id, username, display_name, role, avatar_emoji, avatar_color")
    .in("role", ["admin", "moderator", "helper"])
    .order("role", { ascending: true })
    .order("username", { ascending: true });

  if (result.error) {
    console.error("Could not load staff profiles:", result.error);
    staffMembers = [];
  } else {
    staffMembers = result.data || [];
  }
  renderStaff();
}

function renderAccountDetails() {
  if (!currentUser || !currentProfile) return;
  const username = currentProfile.username || "player";
  const displayName = currentProfile.display_name || "";
  const visibleName = displayName || username;
  authElements.accountHeading.textContent = visibleName;
  authElements.accountUsername.textContent = "@" + username;
  applyProfileAvatar(authElements.accountAvatar, currentProfile);
  authElements.accountRole.textContent = roleLabel(currentProfile.role).toUpperCase();
  authElements.accountRole.className = "role-badge " +
    (currentProfile.role === "admin" ? "admin" : (currentProfile.role === "helper" ? "helper" : ""));
  authElements.accountEmail.textContent = currentUser.email || "Email unavailable";
  authElements.profileUsername.value = username;
  authElements.profileDisplayName.value = displayName;
  authElements.profileAvatarEmoji.value = getProfileAvatarEmoji(currentProfile);
  authElements.profileAvatarColor.value = getProfileAvatarColor(currentProfile);
  authElements.profileUsername.disabled = Boolean(currentProfile.name_locked);
  authElements.profileDisplayName.disabled = Boolean(currentProfile.name_locked);
  const nameLockNotice = document.getElementById("profile-name-lock-notice");
  if (nameLockNotice) nameLockNotice.hidden = !currentProfile.name_locked;
}

function isCurrentUserBanned() {
  return Boolean(currentSanction && currentSanction.sanction_type === "ban");
}

function isCurrentUserTimedOut() {
  return Boolean(currentSanction && currentSanction.sanction_type === "timeout" &&
    currentSanction.expires_at && new Date(currentSanction.expires_at).getTime() > Date.now());
}

async function loadCurrentSanction() {
  currentSanction = null;
  if (!supabaseClient || !currentUser) {
    updateAccountRestrictionNotice();
    return;
  }
  const result = await supabaseClient
    .from("player_sanctions")
    .select("sanction_type, reason, expires_at")
    .eq("user_id", currentUser.id)
    .maybeSingle();
  if (result.error) {
    console.error("Could not load account restriction:", result.error);
  } else if (result.data) {
    const sanction = result.data;
    const activeTimeout = sanction.sanction_type === "timeout" &&
      sanction.expires_at && new Date(sanction.expires_at).getTime() > Date.now();
    currentSanction = sanction.sanction_type === "ban" || activeTimeout ? sanction : null;
  }
  updateAccountRestrictionNotice();
}

function updateAccountRestrictionNotice() {
  const notice = elements.restrictionNotice;
  if (notice) {
    if (isCurrentUserBanned()) {
      notice.hidden = false;
      notice.className = "account-restriction-notice is-ban";
      notice.textContent = "Your Tunglist account is banned. You can still view public pages, but account actions and staff tools are blocked. Reason: " +
        (currentSanction.reason || "No reason supplied.");
    } else if (isCurrentUserTimedOut()) {
      notice.hidden = false;
      notice.className = "account-restriction-notice is-timeout";
      notice.textContent = "Your account is timed out from submitting runs until " +
        new Date(currentSanction.expires_at).toLocaleString() + ". Reason: " +
        (currentSanction.reason || "No reason supplied.");
    } else {
      notice.hidden = true;
      notice.textContent = "";
      notice.className = "account-restriction-notice";
    }
  }
  if (elements.submissionForm) {
    const submitButton = elements.submissionForm.querySelector('button[type="submit"]');
    if (submitButton) submitButton.disabled = isCurrentUserBanned() || isCurrentUserTimedOut();
  }
  if (elements.levelSubmissionForm) {
    const submitButton = elements.levelSubmissionForm.querySelector('button[type="submit"]');
    if (submitButton) submitButton.disabled = isCurrentUserBanned() || isCurrentUserTimedOut();
  }
}

async function syncAccountState(user) {
  currentUser = user;
  levelSubmissions = [];
  currentProfile = null;
  currentSanction = null;
  if (currentUser) {
    await loadCurrentProfile();
    await loadCurrentSanction();
  } else {
    updateAccountRestrictionNotice();
  }
  syncAccountHeader();
  if (currentUser) renderAccountDetails();
  const submitAccountName = document.getElementById("submission-account-name");
  if (submitAccountName) submitAccountName.textContent = currentProfile ? "@" + currentProfile.username : "Sign in to submit a run";
  const levelSubmitAccountName = document.getElementById("level-submission-account-name");
  if (levelSubmitAccountName) levelSubmitAccountName.textContent = currentProfile ? "@" + currentProfile.username : "Sign in to suggest a level";
  syncRoleVisibility();
  await loadLevels();
  await loadStaffProfiles();
  await loadStaffManagerProfiles();
  await loadPlayerManagementProfiles();
  await loadRunSubmissions();
  await loadLevelSubmissions();
  await loadPlayerStats();
}

function setAuthMessage(message, type) {
  authElements.authMessage.textContent = message || "";
  authElements.authMessage.className = "auth-message" + (type ? " is-" + type : "");
}

function setAuthMode(mode) {
  authMode = mode;
  const signingUp = mode === "signup";
  authElements.authTitle.innerHTML = signingUp
    ? 'Create your account<span class="heading-dot">.</span>'
    : 'Welcome back<span class="heading-dot">.</span>';
  authElements.usernameWrap.hidden = !signingUp;
  authElements.usernameInput.required = signingUp;
  authElements.passwordInput.autocomplete = signingUp ? "new-password" : "current-password";
  authElements.authSubmit.innerHTML = signingUp ? 'Create account <span>↗</span>' : 'Sign in <span>↗</span>';
  document.querySelectorAll("[data-auth-mode]").forEach(function (button) {
    button.classList.toggle("is-active", button.dataset.authMode === mode);
  });
  setAuthMessage("", "");
}

function openAuthDialog() {
  setAuthMode("signin");
  if (!supabaseClient) {
    authElements.setupNotice.hidden = false;
    authElements.authSubmit.disabled = true;
    authElements.emailInput.disabled = true;
    authElements.passwordInput.disabled = true;
    authElements.usernameInput.disabled = true;
  } else {
    authElements.setupNotice.hidden = true;
    authElements.authSubmit.disabled = false;
    authElements.emailInput.disabled = false;
    authElements.passwordInput.disabled = false;
    authElements.usernameInput.disabled = false;
  }
  authElements.authDialog.showModal();
}

async function initializeAuth() {
  const config = window.TUNGLIST_SUPABASE_CONFIG || {};
  if (!hasSupabaseConfig() || !window.supabase || !window.supabase.createClient) {
    console.info("Supabase account system is waiting for supabase-config.js.");
    syncAccountHeader();
    await loadLevels();
    await loadStaffProfiles();
    await loadRunSubmissions();
    await loadPlayerStats();
    return;
  }

  try {
    supabaseClient = window.supabase.createClient(config.url, config.anonKey);
    supabaseClient.auth.onAuthStateChange(function (_event, session) {
      const sessionUser = session ? session.user : null;
      // Supabase advises keeping database work out of this callback.
      window.setTimeout(function () { syncAccountState(sessionUser); }, 0);
    });

    const result = await supabaseClient.auth.getSession();
    if (result.error) throw result.error;
    await syncAccountState(result.data.session ? result.data.session.user : null);
  } catch (error) {
    console.error("Supabase initialization failed:", error);
    supabaseClient = null;
    syncAccountHeader();
    setAuthMessage("Could not connect to Supabase. Check the project URL and public key.", "error");
  }
}

authElements.accountButton.addEventListener("click", function () {
  if (currentUser) {
    showView("account");
  } else {
    openAuthDialog();
  }
});

document.getElementById("close-auth-dialog").addEventListener("click", function () {
  authElements.authDialog.close();
});

document.querySelectorAll("[data-auth-mode]").forEach(function (button) {
  button.addEventListener("click", function () {
    setAuthMode(button.dataset.authMode);
  });
});

authElements.authForm.addEventListener("submit", async function (event) {
  event.preventDefault();
  if (!supabaseClient) {
    setAuthMessage("Supabase is not configured. Follow the setup steps in README.md first.", "error");
    return;
  }

  const email = authElements.emailInput.value.trim();
  const password = authElements.passwordInput.value;
  authElements.authSubmit.disabled = true;
  setAuthMessage(authMode === "signup" ? "Creating your account..." : "Signing you in...", "");

  try {
    if (authMode === "signup") {
      const username = authElements.usernameInput.value.trim().toLowerCase();
      if (!/^[a-z0-9_]{3,24}$/.test(username)) {
        throw new Error("Username must be 3–24 characters and use only letters, numbers or underscores.");
      }
      if (password.length < 8) throw new Error("Your password must be at least 8 characters.");

      // Send email confirmation links back to the currently hosted site.
      // This is important for GitHub Pages, where the project lives in a subfolder.
      const emailRedirectTo = new URL("./", window.location.href).toString();

      const result = await supabaseClient.auth.signUp({
        email: email,
        password: password,
        options: {
          emailRedirectTo: emailRedirectTo,
          data: { username: username, display_name: username }
        }
      });
      if (result.error) throw result.error;

      if (result.data.session) {
        authElements.authDialog.close();
        authElements.authForm.reset();
        await syncAccountState(result.data.user);
        showView("account");
        showToast("Welcome to The Tunglist, @" + username + "!");
      } else {
        setAuthMessage("Account created. Check your email for a verification link before signing in.", "success");
      }
    } else {
      const result = await supabaseClient.auth.signInWithPassword({ email: email, password: password });
      if (result.error) throw result.error;
      authElements.authDialog.close();
      authElements.authForm.reset();
      await syncAccountState(result.data.user);
      showView("account");
      showToast("Welcome back!");
    }
  } catch (error) {
    setAuthMessage(error.message || "Authentication failed. Please try again.", "error");
  } finally {
    authElements.authSubmit.disabled = false;
  }
});

authElements.profileForm.addEventListener("submit", async function (event) {
  event.preventDefault();
  if (!supabaseClient || !currentUser) return;

  const username = authElements.profileUsername.value.trim().toLowerCase();
  const displayName = authElements.profileDisplayName.value.trim();
  if (currentProfile && currentProfile.name_locked &&
      (username !== currentProfile.username || displayName !== currentProfile.display_name)) {
    showToast("Your public name was assigned by staff and cannot be changed here.");
    return;
  }
  if (!/^[a-z0-9_]{3,24}$/.test(username)) {
    showToast("Username must be 3–24 characters: letters, numbers or underscores.");
    return;
  }

  const result = await supabaseClient
    .from("profiles")
    .update({
      username: username,
      display_name: displayName,
      avatar_emoji: authElements.profileAvatarEmoji.value,
      avatar_color: authElements.profileAvatarColor.value
    })
    .eq("id", currentUser.id);

  if (result.error) {
    showToast(result.error.message || "Could not save your profile.");
    return;
  }

  await syncAccountState(currentUser);
  showToast("Profile updated.");
});

function previewProfileAvatar() {
  applyProfileAvatar(authElements.accountAvatar, {
    avatar_emoji: authElements.profileAvatarEmoji.value,
    avatar_color: authElements.profileAvatarColor.value
  });
}

authElements.profileAvatarEmoji.addEventListener("change", previewProfileAvatar);
authElements.profileAvatarColor.addEventListener("change", previewProfileAvatar);

document.getElementById("sign-out-button").addEventListener("click", async function () {
  if (!supabaseClient) return;
  const result = await supabaseClient.auth.signOut();
  if (result.error) {
    showToast(result.error.message || "Could not sign out.");
    return;
  }
  await syncAccountState(null);
  showView("leaderboard");
  showToast("You have been signed out.");
});

refreshUI();
initializeAuth();

if (elements.staffManagerSearch) {
  elements.staffManagerSearch.addEventListener("input", function () {
    loadStaffManagerProfiles();
  });
}
if (elements.staffManagerList) {
  elements.staffManagerList.addEventListener("focusin", function (event) {
    const select = event.target.closest("[data-staff-user]");
    if (select) select.dataset.previousRole = select.value;
  });
  elements.staffManagerList.addEventListener("change", function (event) {
    const select = event.target.closest("[data-staff-user]");
    if (!select) return;
    changeStaffRole(select.dataset.staffUser, select.value, select);
  });
}

if (elements.playerManagementSearch) {
  elements.playerManagementSearch.addEventListener("input", renderPlayerManagement);
}
if (elements.playerManagementList) {
  elements.playerManagementList.addEventListener("click", function (event) {
    const button = event.target.closest("[data-player-action]");
    if (!button) return;
    managePlayerAction(button.dataset.playerAction, button.dataset.playerId, button);
  });
}
