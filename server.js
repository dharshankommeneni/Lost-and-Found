const http = require("node:http");
const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");

const PORT = Number(process.env.PORT || 3000);
const HOST = process.env.HOST || "127.0.0.1";
const ROOT = __dirname;
const DATA_FILE = path.join(ROOT, "data.json");
const PUBLIC_DIR = path.join(ROOT, "public");
const SESSION_TTL = 1000 * 60 * 60 * 24;
const MAX_BODY_BYTES = 5 * 1024 * 1024;
const CATEGORIES = ["Electronics", "Accessories", "Keys", "Bags", "Clothing", "Documents", "Other"];
const STATUSES = ["open", "match_found", "verification_pending", "verified", "approved", "handover_scheduled", "recovered", "closed", "disputed"];
const sessions = new Map();

function hashPassword(password, salt) {
  return crypto.scryptSync(password, salt, 64).toString("hex");
}

function makeUser(id, name, email, role, password) {
  const salt = crypto.randomBytes(16).toString("hex");
  return { id, name, email, role, salt, passwordHash: hashPassword(password, salt), createdAt: new Date().toISOString() };
}

function seedData() {
  const admin = makeUser("user-admin", "Morgan Lee", "admin@findly.demo", "admin", "findly-admin");
  const user = makeUser("user-alex", "Alex Morgan", "alex@findly.demo", "user", "findly-demo");
  const other = makeUser("user-jamie", "Jamie Chen", "jamie@findly.demo", "user", "findly-demo");
  const now = Date.now();
  const iso = (daysAgo) => new Date(now - daysAgo * 86400000).toISOString();
  const items = [
    {
      id: "item-lost-01", type: "lost", ownerId: user.id, title: "Wireless headphones", category: "Electronics",
      brand: "Sony", color: "midnight blue", description: "Over-ear headphones in a soft zip case. I last remember using them after my afternoon lecture.",
      privateDetails: "small silver star sticker under the left ear cup", location: "North Library, second floor",
      lat: 37.4276, lng: -122.1697, occurredAt: iso(2), imageData: null, status: "verification_pending", createdAt: iso(2)
    },
    {
      id: "item-found-01", type: "found", ownerId: other.id, title: "Blue over-ear headphones", category: "Electronics",
      brand: "Sony", color: "blue", description: "A pair of blue over-ear headphones was turned in in a zip pouch near the library.",
      privateDetails: "a tiny silver star decal beneath the left ear cushion", location: "North Library entrance",
      lat: 37.4278, lng: -122.1695, occurredAt: iso(1), imageData: null, status: "match_found", createdAt: iso(1)
    },
    {
      id: "item-lost-02", type: "lost", ownerId: other.id, title: "Canvas tote bag", category: "Bags",
      brand: "Unknown", color: "cream", description: "Natural canvas tote with a book and a water bottle inside. May have been left after a workshop.",
      privateDetails: "green mountain illustration on the inner pocket", location: "Arts Building, studio 4",
      lat: 37.4284, lng: -122.1711, occurredAt: iso(4), imageData: null, status: "open", createdAt: iso(4)
    },
    {
      id: "item-found-02", type: "found", ownerId: user.id, title: "Set of keys", category: "Keys",
      brand: "Unknown", color: "silver and teal", description: "Three keys on a small ring, found beside the student center café.",
      privateDetails: "a small teal rubber tag with a white wave", location: "Student Center café",
      lat: 37.4269, lng: -122.1702, occurredAt: iso(1), imageData: null, status: "open", createdAt: iso(1)
    }
  ];
  return {
    users: [admin, user, other],
    items,
    claims: [
      { matchId: "item-lost-01__item-found-01", attempts: 0, status: "verification_pending", message: null, updatedAt: iso(0) }
    ],
    notifications: [
      { id: "note-01", userId: user.id, type: "match", title: "A promising match was found", message: "Your headphones may have been turned in near North Library.", itemId: "item-lost-01", read: false, createdAt: iso(0) },
      { id: "note-02", userId: other.id, type: "update", title: "Your report is live", message: "We’ll keep looking for your canvas tote.", itemId: "item-lost-02", read: false, createdAt: iso(1) }
    ],
    auditLog: [
      { id: "audit-01", actorId: "system", action: "Demo workspace initialized", createdAt: iso(2) },
      { id: "audit-02", actorId: "system", action: "A potential headphones match was detected", createdAt: iso(1) }
    ]
  };
}

function saveData(next = data) {
  const temporary = `${DATA_FILE}.${process.pid}.tmp`;
  fs.writeFileSync(temporary, JSON.stringify(next, null, 2), { mode: 0o600 });
  fs.renameSync(temporary, DATA_FILE);
}

function loadData() {
  try {
    const parsed = JSON.parse(fs.readFileSync(DATA_FILE, "utf8"));
    if (parsed && Array.isArray(parsed.users) && Array.isArray(parsed.items)) {
      if (!Array.isArray(parsed.claims)) parsed.claims = [];
      if (!Array.isArray(parsed.notifications)) parsed.notifications = [];
      if (!Array.isArray(parsed.auditLog)) parsed.auditLog = [];
      return parsed;
    }
    throw new Error("The local data file does not have the expected structure.");
  } catch (error) {
    if (error.code === "ENOENT") {
      const initial = seedData();
      saveData(initial);
      return initial;
    }
    console.error("Could not load the local data file:", error.message);
    throw error;
  }
}

let data = loadData();

function addAudit(actorId, action) {
  data.auditLog.unshift({ id: crypto.randomUUID(), actorId, action, createdAt: new Date().toISOString() });
  data.auditLog = data.auditLog.slice(0, 500);
}

function notify(userId, type, title, message, itemId) {
  data.notifications.unshift({ id: crypto.randomUUID(), userId, type, title, message, itemId, read: false, createdAt: new Date().toISOString() });
}

function sanitizeUser(user) {
  return { id: user.id, name: user.name, email: user.email, role: user.role };
}

function publicItem(item, viewerId, isAdmin = false) {
  const own = item.ownerId === viewerId;
  const result = {
    id: item.id, type: item.type, ownerId: item.ownerId, title: item.title, category: item.category,
    brand: item.brand, color: item.color, description: item.description, location: item.location,
    lat: item.lat, lng: item.lng, occurredAt: item.occurredAt, status: item.status,
    createdAt: item.createdAt, imageData: own || isAdmin ? item.imageData : null,
    ownerName: data.users.find((user) => user.id === item.ownerId)?.name || "Community member"
  };
  if (own || isAdmin) result.privateDetails = item.privateDetails;
  return result;
}

function tokenize(value) {
  return String(value || "").toLowerCase().match(/[a-z0-9]+/g)?.filter((word) => word.length > 2) || [];
}

function textSimilarity(left, right) {
  const a = new Set(tokenize(left));
  const b = new Set(tokenize(right));
  if (!a.size || !b.size) return 0;
  let overlap = 0;
  for (const word of a) if (b.has(word)) overlap++;
  return overlap / (a.size + b.size - overlap);
}

function haversineKm(a, b) {
  if (!Number.isFinite(a.lat) || !Number.isFinite(a.lng) || !Number.isFinite(b.lat) || !Number.isFinite(b.lng)) return null;
  const rad = Math.PI / 180;
  const dLat = (b.lat - a.lat) * rad;
  const dLng = (b.lng - a.lng) * rad;
  const x = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(dLng / 2) ** 2;
  return 6371 * 2 * Math.atan2(Math.sqrt(x), Math.sqrt(1 - x));
}

function scorePair(lost, found) {
  const reasons = [];
  let score = 0;
  const category = lost.category === found.category ? 1 : 0;
  score += category * 24;
  if (category) reasons.push("Same category");
  const title = textSimilarity(lost.title, found.title);
  score += title * 20;
  if (title >= 0.25) reasons.push("Similar item description");
  const description = textSimilarity(`${lost.description} ${lost.brand} ${lost.color}`, `${found.description} ${found.brand} ${found.color}`);
  score += description * 18;
  if (description >= 0.15) reasons.push("Description details overlap");
  const color = textSimilarity(lost.color, found.color);
  score += color * 10;
  if (color > 0) reasons.push("Color is similar");
  const brand = lost.brand && found.brand && lost.brand.toLowerCase() !== "unknown" && found.brand.toLowerCase() !== "unknown"
    ? (lost.brand.toLowerCase() === found.brand.toLowerCase() ? 1 : 0) : 0;
  score += brand * 8;
  if (brand) reasons.push("Brand matches");
  const distance = haversineKm(lost, found);
  if (distance !== null) {
    score += Math.max(0, 1 - distance / 4) * 10;
    if (distance < 1) reasons.push("Found nearby");
  } else {
    const locationSimilarity = textSimilarity(lost.location, found.location);
    score += locationSimilarity * 10;
    if (locationSimilarity > 0) reasons.push("Location names overlap");
  }
  const elapsedDays = Math.abs(new Date(lost.occurredAt) - new Date(found.occurredAt)) / 86400000;
  score += (Number.isFinite(elapsedDays) ? Math.max(0, 1 - elapsedDays / 30) : 0) * 10;
  if (elapsedDays < 3) reasons.push("Dates are close");
  return { score: Math.min(99, Math.round(score)), reasons: reasons.slice(0, 4), distanceKm: distance === null ? null : Math.round(distance * 10) / 10 };
}

function getMatches(viewerId, isAdmin = false) {
  const pairs = [];
  const lostItems = data.items.filter((item) => item.type === "lost");
  const foundItems = data.items.filter((item) => item.type === "found");
  for (const lost of lostItems) {
    for (const found of foundItems) {
      if (lost.ownerId !== viewerId && found.ownerId !== viewerId && !isAdmin) continue;
      const { score, reasons, distanceKm } = scorePair(lost, found);
      if (score < 28) continue;
      const id = `${lost.id}__${found.id}`;
      const claim = data.claims.find((entry) => entry.matchId === id);
      const status = claim?.status || "match_found";
      pairs.push({
        id, score, reasons, distanceKm, status,
        lost: publicItem(lost, viewerId, isAdmin),
        found: publicItem(found, viewerId, isAdmin),
        isClaimant: lost.ownerId === viewerId,
        isFinder: found.ownerId === viewerId,
        claimAttempts: claim?.attempts || 0,
        verificationMessage: claim?.message || null,
        createdAt: claim?.updatedAt || lost.createdAt
      });
    }
  }
  return pairs.sort((a, b) => b.score - a.score);
}

function sendJson(res, status, payload) {
  const body = JSON.stringify(payload);
  res.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Content-Length": Buffer.byteLength(body),
    "Cache-Control": "no-store",
    "X-Content-Type-Options": "nosniff"
  });
  res.end(body);
}

function parseBody(req) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on("data", (chunk) => {
      size += chunk.length;
      if (size > MAX_BODY_BYTES) {
        reject(Object.assign(new Error("Request body exceeds the 5 MB limit."), { status: 413 }));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on("end", () => {
      if (!chunks.length) return resolve({});
      try { resolve(JSON.parse(Buffer.concat(chunks).toString("utf8"))); }
      catch { reject(Object.assign(new Error("Request body must be valid JSON."), { status: 400 })); }
    });
    req.on("error", reject);
  });
}

function requireAuth(req, res) {
  const token = (req.headers.authorization || "").replace(/^Bearer\s+/i, "");
  const session = sessions.get(token);
  if (!session || session.expiresAt < Date.now()) {
    if (token) sessions.delete(token);
    sendJson(res, 401, { error: "Please sign in to continue." });
    return null;
  }
  const user = data.users.find((entry) => entry.id === session.userId);
  if (!user) {
    sessions.delete(token);
    sendJson(res, 401, { error: "This account is no longer available." });
    return null;
  }
  return { user, token };
}

function requireAdmin(res, user) {
  if (user.role === "admin") return true;
  sendJson(res, 403, { error: "Administrator access is required for this action." });
  return false;
}

function validImage(imageData) {
  return !imageData || (typeof imageData === "string"
    && /^data:image\/(?:jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(imageData)
    && Buffer.byteLength(imageData, "utf8") < 3_000_000);
}

function updateMatchItems(matchId, status) {
  const [lostId, foundId] = matchId.split("__");
  for (const item of data.items) if (item.id === lostId || item.id === foundId) item.status = status;
}

async function handleApi(req, res, url) {
  const pathname = url.pathname;
  if (req.method === "GET" && pathname === "/api/health") return sendJson(res, 200, { ok: true, service: "findly" });
  if (req.method === "POST" && pathname === "/api/auth/login") {
    const body = await parseBody(req);
    const email = String(body.email || "").trim().toLowerCase();
    const password = String(body.password || "");
    const user = data.users.find((entry) => entry.email.toLowerCase() === email);
    const passwordMatches = user && crypto.timingSafeEqual(
      Buffer.from(hashPassword(password, user.salt), "hex"),
      Buffer.from(user.passwordHash, "hex")
    );
    if (!passwordMatches) return sendJson(res, 401, { error: "That email and password combination didn’t match." });
    const token = crypto.randomBytes(32).toString("hex");
    sessions.set(token, { userId: user.id, expiresAt: Date.now() + SESSION_TTL });
    return sendJson(res, 200, { token, user: sanitizeUser(user) });
  }

  const auth = requireAuth(req, res);
  if (!auth) return;
  const { user, token } = auth;

  if (req.method === "POST" && pathname === "/api/auth/logout") {
    sessions.delete(token);
    return sendJson(res, 200, { ok: true });
  }

  if (req.method === "GET" && pathname === "/api/bootstrap") {
    const isAdmin = user.role === "admin";
    const items = data.items
      .filter((item) => isAdmin || item.ownerId === user.id || item.type === "found")
      .map((item) => publicItem(item, user.id, isAdmin));
    const response = {
      user: sanitizeUser(user),
      items,
      matches: getMatches(user.id, isAdmin),
      notifications: data.notifications.filter((note) => note.userId === user.id)
    };
    if (isAdmin) {
      response.admin = {
        users: data.users.map(sanitizeUser),
        auditLog: data.auditLog.slice(0, 40),
        counts: {
          lost: data.items.filter((item) => item.type === "lost").length,
          found: data.items.filter((item) => item.type === "found").length,
          matches: getMatches(user.id, true).length,
          verified: getMatches(user.id, true).filter((match) => ["verified", "approved", "handover_scheduled", "recovered"].includes(match.status)).length,
          recovered: data.items.filter((item) => item.type === "lost" && item.status === "recovered").length,
          pending: data.items.filter((item) => ["match_found", "verification_pending", "disputed"].includes(item.status)).length
        }
      };
    }
    return sendJson(res, 200, response);
  }

  if (req.method === "POST" && pathname === "/api/items") {
    const body = await parseBody(req);
    const type = body.type === "found" ? "found" : body.type === "lost" ? "lost" : null;
    const title = String(body.title || "").trim().slice(0, 100);
    const category = String(body.category || "");
    const location = String(body.location || "").trim().slice(0, 160);
    const description = String(body.description || "").trim().slice(0, 1000);
    if (!type || !title || !CATEGORIES.includes(category) || !location || !description || !Number.isFinite(Date.parse(body.occurredAt))) {
      return sendJson(res, 400, { error: "Please complete the item name, category, description, date, and location." });
    }
    const occurredAt = new Date(body.occurredAt).toISOString();
    const lat = body.lat === null || body.lat === "" ? null : Number(body.lat);
    const lng = body.lng === null || body.lng === "" ? null : Number(body.lng);
    const privateDetails = String(body.privateDetails || "").trim().slice(0, 500);
    if (type === "lost" && !privateDetails) return sendJson(res, 400, { error: "Add at least one private identifying detail for ownership verification." });
    if (!validImage(body.imageData)) return sendJson(res, 400, { error: "Use a JPG, PNG, or WebP image smaller than 2 MB." });
    if ((lat !== null && (!Number.isFinite(lat) || Math.abs(lat) > 90)) || (lng !== null && (!Number.isFinite(lng) || Math.abs(lng) > 180))) {
      return sendJson(res, 400, { error: "Map coordinates are out of range." });
    }
    const item = {
      id: crypto.randomUUID(), type, ownerId: user.id, title, category,
      brand: String(body.brand || "Unknown").trim().slice(0, 80) || "Unknown",
      color: String(body.color || "Unknown").trim().slice(0, 80) || "Unknown",
      description, privateDetails, location, lat, lng, occurredAt,
      imageData: body.imageData || null, status: "open", createdAt: new Date().toISOString()
    };
    data.items.unshift(item);
    addAudit(user.id, `${type === "lost" ? "Lost" : "Found"} item report submitted: ${title}`);
    const otherType = type === "lost" ? "found" : "lost";
    for (const counterpart of data.items.filter((entry) => entry.type === otherType)) {
      const lost = type === "lost" ? item : counterpart;
      const found = type === "found" ? item : counterpart;
      const match = scorePair(lost, found);
      if (match.score >= 45) {
        lost.status = "match_found";
        found.status = "match_found";
        notify(lost.ownerId, "match", "A promising match was found", `Your ${lost.title.toLowerCase()} may match an item reported near ${found.location}.`, lost.id);
        addAudit("system", `Potential match (${match.score}%) detected for ${lost.title}`);
      }
    }
    saveData();
    return sendJson(res, 201, { item: publicItem(item, user.id) });
  }

  const verifyRoute = pathname.match(/^\/api\/matches\/([^/]+)\/verify$/);
  if (req.method === "POST" && verifyRoute) {
    const matchId = decodeURIComponent(verifyRoute[1]);
    const match = getMatches(user.id).find((entry) => entry.id === matchId);
    if (!match || !match.isClaimant) return sendJson(res, 404, { error: "That match is not available for verification." });
    if (["verified", "approved", "handover_scheduled", "recovered"].includes(match.status)) {
      return sendJson(res, 409, { error: "This match has already moved past verification." });
    }
    if (match.status === "disputed") return sendJson(res, 409, { error: "This claim has been escalated to an administrator for review." });
    const body = await parseBody(req);
    const answer = String(body.answer || "").trim();
    if (answer.length < 2) return sendJson(res, 400, { error: "Please add an answer before submitting." });
    const expected = tokenize(match.lost.privateDetails);
    const actual = new Set(tokenize(answer));
    const overlap = expected.filter((word) => actual.has(word)).length;
    const confidence = expected.length ? overlap / expected.length : 0;
    const exactPrivatePhrase = match.lost.privateDetails.toLowerCase().split(/\s+/)
      .some((phrase) => phrase.length >= 5 && answer.toLowerCase().includes(phrase));
    const pass = confidence >= 0.34 || exactPrivatePhrase;
    const existing = data.claims.find((claim) => claim.matchId === matchId);
    const claim = existing || { matchId, attempts: 0 };
    claim.attempts++;
    claim.updatedAt = new Date().toISOString();
    claim.status = pass ? "verified" : claim.attempts >= 3 ? "disputed" : "verification_pending";
    claim.message = pass
      ? "Your identifying detail matched. An administrator will review and arrange a safe handover."
      : claim.attempts >= 3
        ? "We couldn’t verify this claim automatically. It has been sent to an administrator for review."
        : "That detail didn’t match closely enough. Try another identifying detail from your original report.";
    if (!existing) data.claims.push(claim);
    updateMatchItems(matchId, claim.status);
    notify(match.found.ownerId, "verification", pass ? "Ownership verified for an item you found" : "A claim needs review", `A claimant submitted an ownership check for ${match.found.title}.`, match.found.id);
    if (pass) notify(user.id, "update", "Your identifying detail matched", "Your claim is awaiting administrator approval before a handover is arranged.", match.lost.id);
    addAudit(user.id, `Ownership check submitted for match ${matchId}: ${claim.status}`);
    saveData();
    return sendJson(res, 200, { status: claim.status, message: claim.message });
  }

  const matchAction = pathname.match(/^\/api\/matches\/([^/]+)\/(review|approve|schedule|recover|dispute)$/);
  if (req.method === "POST" && matchAction) {
    if (!requireAdmin(res, user)) return;
    const matchId = decodeURIComponent(matchAction[1]);
    const match = getMatches(user.id, true).find((entry) => entry.id === matchId);
    if (!match) return sendJson(res, 404, { error: "Match not found." });
    const action = matchAction[2];
    if (action === "review" && !["verification_pending", "disputed"].includes(match.status)) return sendJson(res, 409, { error: "Only an unresolved claim can receive a manual verification review." });
    if (action === "approve" && match.status !== "verified") return sendJson(res, 409, { error: "Only verified claims can be approved." });
    if (action === "schedule" && match.status !== "approved") return sendJson(res, 409, { error: "Approve the verified claim before scheduling a handover." });
    if (action === "recover" && match.status !== "handover_scheduled") return sendJson(res, 409, { error: "Schedule a handover before marking the item recovered." });
    const nextStatus = { review: "verified", approve: "approved", schedule: "handover_scheduled", recover: "recovered", dispute: "disputed" }[action];
    updateMatchItems(matchId, nextStatus);
    const message = {
      review: "An administrator reviewed and verified this ownership claim.",
      approve: "Ownership verified and administrator-approved.",
      schedule: "Handover scheduled. Coordinate collection with the finder.",
      recover: "Item handover confirmed and recovery completed.",
      dispute: "Match escalated for administrator review."
    }[action];
    const claim = data.claims.find((entry) => entry.matchId === matchId);
    if (claim) { claim.status = nextStatus; claim.updatedAt = new Date().toISOString(); claim.message = message; }
    for (const id of [match.lost.ownerId, match.found.ownerId]) {
      notify(id, "update", "Recovery status updated", message, id === match.lost.ownerId ? match.lost.id : match.found.id);
    }
    addAudit(user.id, `${action[0].toUpperCase()}${action.slice(1)} match ${matchId}`);
    saveData();
    return sendJson(res, 200, { status: nextStatus, message });
  }

  const itemStatus = pathname.match(/^\/api\/items\/([^/]+)\/status$/);
  if (req.method === "POST" && itemStatus) {
    if (!requireAdmin(res, user)) return;
    const id = decodeURIComponent(itemStatus[1]);
    const item = data.items.find((entry) => entry.id === id);
    if (!item) return sendJson(res, 404, { error: "Report not found." });
    const body = await parseBody(req);
    if (!STATUSES.includes(body.status)) return sendJson(res, 400, { error: "That report status is not supported." });
    item.status = body.status;
    addAudit(user.id, `Report ${item.id} marked ${item.status}`);
    notify(item.ownerId, "update", "Your report was updated", `An administrator changed your report status to ${item.status.replaceAll("_", " ")}.`, item.id);
    saveData();
    return sendJson(res, 200, { item: publicItem(item, user.id, true) });
  }

  const readNotification = pathname.match(/^\/api\/notifications\/([^/]+)\/read$/);
  if (req.method === "POST" && readNotification) {
    const note = data.notifications.find((entry) => entry.id === decodeURIComponent(readNotification[1]) && entry.userId === user.id);
    if (!note) return sendJson(res, 404, { error: "Notification not found." });
    note.read = true;
    saveData();
    return sendJson(res, 200, { ok: true });
  }

  return sendJson(res, 404, { error: "API route not found." });
}

const MIME_TYPES = {
  ".html": "text/html; charset=utf-8", ".css": "text/css; charset=utf-8", ".js": "text/javascript; charset=utf-8",
  ".svg": "image/svg+xml", ".ico": "image/x-icon", ".png": "image/png", ".jpg": "image/jpeg", ".webp": "image/webp"
};

function serveStatic(req, res, url) {
  let pathname;
  try { pathname = decodeURIComponent(url.pathname); }
  catch { return sendJson(res, 400, { error: "Invalid URL." }); }
  const requested = pathname === "/" ? "/index.html" : pathname;
  const file = path.resolve(PUBLIC_DIR, `.${requested}`);
  if (!file.startsWith(`${PUBLIC_DIR}${path.sep}`)) return sendJson(res, 403, { error: "Forbidden." });
  fs.readFile(file, (error, content) => {
    if (error) {
      if (error.code === "ENOENT") return sendJson(res, 404, { error: "Page not found." });
      console.error("Static file read failed:", error);
      return sendJson(res, 500, { error: "Unable to load this page." });
    }
    res.writeHead(200, {
      "Content-Type": MIME_TYPES[path.extname(file)] || "application/octet-stream",
      "X-Content-Type-Options": "nosniff",
      "Referrer-Policy": "strict-origin-when-cross-origin"
    });
    res.end(content);
  });
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://${req.headers.host || "localhost"}`);
  if (url.pathname.startsWith("/api/")) {
    try { await handleApi(req, res, url); }
    catch (error) {
      if (!res.headersSent) sendJson(res, error.status || 500, { error: error.status ? error.message : "The request could not be completed." });
      if (!error.status) console.error("API request failed:", error);
    }
    return;
  }
  if (req.method !== "GET" && req.method !== "HEAD") {
    res.writeHead(405, { Allow: "GET, HEAD" });
    return res.end();
  }
  serveStatic(req, res, url);
});

server.listen(PORT, HOST, () => {
  console.log(`Findly is ready at http://${HOST}:${PORT}`);
  console.log("Demo accounts: alex@findly.demo / findly-demo  •  admin@findly.demo / findly-admin");
});
