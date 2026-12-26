const express = require("express");
const compression = require("compression");
const crypto = require("crypto");
const path = require("path");
const { Pool } = require("pg");

const app = express();
const PORT = process.env.PORT || 3000;
const VENDING_PIN = String(process.env.VENDING_PIN || "1380").trim();
const ADMIN_PIN = String(process.env.ADMIN_PIN || "9380").trim();
const MACHINE_SERIAL = "13380";
const CONTROL_NUMBER = "S15943";
const CONTACT_EMAIL = "markrienzo+vending@mail.grokbot.com";

const TOKEN_SECRET = crypto
  .createHash("sha256")
  .update(`vending-secret:${VENDING_PIN}:${ADMIN_PIN}:${MACHINE_SERIAL}`)
  .digest("hex");

function signToken(role) {
  const payload = Buffer.from(JSON.stringify({ role, m: MACHINE_SERIAL })).toString("base64url");
  const sig = crypto.createHmac("sha256", TOKEN_SECRET).update(payload).digest("base64url");
  return `${payload}.${sig}`;
}

function verifyToken(token) {
  if (!token || typeof token !== "string" || !token.includes(".")) return null;
  const [payload, sig] = token.split(".");
  const expected = crypto.createHmac("sha256", TOKEN_SECRET).update(payload).digest("base64url");
  if (sig.length !== expected.length) return null;
  if (!crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(expected))) return null;
  try {
    return JSON.parse(Buffer.from(payload, "base64url").toString("utf8"));
  } catch {
    return null;
  }
}

const SEED_SNACKS = [
  { id: "a1-doritos-spicy-sweet-chili", slot: "A1", name: "Doritos Spicy Sweet Chili", subtitle: "Bold sweet-heat tortilla chips (1 oz)", price_cents: 100, image_url: "/snacks/doritos-spicy-sweet-chili.png?v=3", category: "chips", accent_color: "#7C3AED", sort_order: 1 },
  { id: "a2-fritos-honey-bbq", slot: "A2", name: "Fritos Flavor Twists Honey BBQ", subtitle: "Crunchy smoky-sweet corn twists (1 oz)", price_cents: 100, image_url: "/snacks/fritos-honey-bbq.png?v=3", category: "chips", accent_color: "#EA580C", sort_order: 2 },
  { id: "a3-lays-salt-vinegar", slot: "A3", name: "Lay's Salt & Vinegar", subtitle: "Tangy classic potato chips (1 oz)", price_cents: 100, image_url: "/snacks/lays-salt-vinegar.png?v=3", category: "chips", accent_color: "#0284C7", sort_order: 3 },
  { id: "b1-cheez-it-original", slot: "B1", name: "Cheez-It Original", subtitle: "100% real cheese baked crackers (1 oz)", price_cents: 100, image_url: "/snacks/cheez-it-original.png?v=3", category: "crackers", accent_color: "#DC2626", sort_order: 4 },
  { id: "b2-famous-amos-choc-chip", slot: "B2", name: "Famous Amos Chocolate Chip", subtitle: "Bite-size crunchy cookies (1 oz)", price_cents: 100, image_url: "/snacks/famous-amos-choc-chip.png?v=3", category: "cookies", accent_color: "#B45309", sort_order: 5 },
  { id: "b3-reeses-pieces", slot: "B3", name: "Reese's Pieces", subtitle: "Crunchy peanut butter candy (Theater Box)", price_cents: 200, image_url: "/snacks/reeses-pieces.png?v=3", category: "candy", accent_color: "#F97316", sort_order: 6 },
  { id: "b3-swedish-fish", slot: "B3", name: "Swedish Fish", subtitle: "Soft & chewy red berry candy (Theater Box)", price_cents: 200, image_url: "/snacks/swedish-fish.png?v=3", category: "candy", accent_color: "#E11D48", sort_order: 7 },
  { id: "c1-snickers", slot: "C1", name: "Snickers", subtitle: "Peanuts, caramel & nougat single bar", price_cents: 200, image_url: "/snacks/snickers.png?v=3", category: "chocolate", accent_color: "#92400E", sort_order: 8 },
  { id: "c2-3-musketeers", slot: "C2", name: "3 Musketeers", subtitle: "Fluffy whipped chocolate single bar", price_cents: 200, image_url: "/snacks/3-musketeers.png?v=3", category: "chocolate", accent_color: "#2563EB", sort_order: 9 },
  { id: "c3-twix", slot: "C3", name: "Twix", subtitle: "Caramel & crunchy cookie single bar", price_cents: 200, image_url: "/snacks/twix.png?v=3", category: "chocolate", accent_color: "#D97706", sort_order: 10 },
  { id: "c4-orbit-peppermint", slot: "C4", name: "Orbit Peppermint Gum", subtitle: "Sugar-free 14-piece pack", price_cents: 200, image_url: "/snacks/orbit-peppermint.png?v=3", category: "gum", accent_color: "#0EA5E9", sort_order: 11 },
  { id: "c5-sour-skittles", slot: "C5", name: "Sour Skittles", subtitle: "Tangy sour fruit chewables (1.8 oz)", price_cents: 200, image_url: "/snacks/sour-skittles.png?v=3", category: "candy", accent_color: "#65A30D", sort_order: 12 },
  { id: "c5-skittles-original", slot: "C5", name: "Original Skittles", subtitle: "Red single-serve pack (2.17 oz)", price_cents: 200, image_url: "/snacks/skittles-original.png?v=3", category: "candy", accent_color: "#DC2626", sort_order: 13 },
  { id: "c5-skittles-wild-berry", slot: "C5", name: "Wild Berry Skittles", subtitle: "Purple single-serve pack (2.17 oz)", price_cents: 200, image_url: "/snacks/skittles-wild-berry.png?v=3", category: "candy", accent_color: "#9333EA", sort_order: 14 },
  { id: "c6-mms-peanut-butter", slot: "C6", name: "M&M's Peanut Butter", subtitle: "Red single-serve pack (1.63 oz)", price_cents: 200, image_url: "/snacks/mms-peanut-butter.png?v=3", category: "chocolate", accent_color: "#EF4444", sort_order: 15 },
  { id: "c6-mms-milk-chocolate", slot: "C6", name: "M&M's Milk Chocolate", subtitle: "Brown single-serve pack (1.69 oz)", price_cents: 200, image_url: "/snacks/mms-milk-chocolate.png?v=3", category: "chocolate", accent_color: "#78350F", sort_order: 16 },
  { id: "c6-mms-peanut", slot: "C6", name: "M&M's Peanut", subtitle: "Yellow single-serve pack (1.74 oz)", price_cents: 200, image_url: "/snacks/mms-peanut.png?v=3", category: "chocolate", accent_color: "#EAB308", sort_order: 17 },
  { id: "new-skittles-gummies", slot: "NEW", name: "Skittles Gummies", subtitle: "Soft & fruity gummy candy pack", price_cents: 200, image_url: "/snacks/skittles-gummies.png?v=3", category: "candy", accent_color: "#EF4444", sort_order: 18 },
  { id: "new-popcorn", slot: "NEW", name: "Popcorn", subtitle: "Light & crunchy single-serve bag (1 oz)", price_cents: 100, image_url: "/snacks/popcorn.png?v=3", category: "chips", accent_color: "#84CC16", sort_order: 19 },
  { id: "new-strawberry-pop-tarts", slot: "NEW", name: "Strawberry Pop-Tarts", subtitle: "Frosted Strawberry 2-pastry vending pack", price_cents: 200, image_url: "/snacks/strawberry-pop-tarts.png?v=3", category: "cookies", accent_color: "#3B82F6", sort_order: 20 }
];

const SUGGESTION_MATCHERS = [
  { keys: ["pop-tart", "poptart", "pop tart"], image: "/snacks/strawberry-pop-tarts.png?v=3", category: "cookies", color: "#3B82F6" },
  { keys: ["popcorn", "skinnypop", "smartfood"], image: "/snacks/popcorn.png?v=3", category: "chips", color: "#84CC16" },
  { keys: ["skittles gumm", "gummy skittle"], image: "/snacks/skittles-gummies.png?v=3", category: "candy", color: "#EF4444" },
  { keys: ["taki", "fuego"], image: "/snacks/takis-fuego.png?v=3", category: "chips", color: "#7E22CE" },
  { keys: ["cheeto", "flamin", "hot cheeto"], image: "/snacks/cheetos-flamin-hot.png?v=3", category: "chips", color: "#DC2626" },
  { keys: ["oreo"], image: "/snacks/oreo.png?v=3", category: "cookies", color: "#1D4ED8" },
  { keys: ["kit kat", "kitkat"], image: "/snacks/kit-kat.png?v=3", category: "chocolate", color: "#DC2626" },
  { keys: ["nacho", "dorito"], image: "/snacks/doritos-nacho.png?v=3", category: "chips", color: "#B91C1C" },
  { keys: ["goldfish"], image: "/snacks/goldfish.png?v=3", category: "crackers", color: "#EA580C" },
  { keys: ["skittle"], image: "/snacks/sour-skittles.png?v=3", category: "candy", color: "#65A30D" },
  { keys: ["snicker"], image: "/snacks/snickers.png?v=3", category: "chocolate", color: "#92400E" },
  { keys: ["twix"], image: "/snacks/twix.png?v=3", category: "chocolate", color: "#D97706" },
  { keys: ["peanut m&m", "m&m peanut", "yellow m&m"], image: "/snacks/mms-peanut.png?v=3", category: "chocolate", color: "#EAB308" },
  { keys: ["milk chocolate m&m", "brown m&m", "plain m&m"], image: "/snacks/mms-milk-chocolate.png?v=3", category: "chocolate", color: "#78350F" },
  { keys: ["m&m", "mms"], image: "/snacks/mms-peanut-butter.png?v=3", category: "chocolate", color: "#EF4444" },
  { keys: ["reese"], image: "/snacks/reeses-pieces.png?v=3", category: "candy", color: "#F97316" },
  { keys: ["cheez-it", "cheezit"], image: "/snacks/cheez-it-original.png?v=3", category: "crackers", color: "#DC2626" },
  { keys: ["lay", "potato chip"], image: "/snacks/lays-salt-vinegar.png?v=3", category: "chips", color: "#0284C7" },
  { keys: ["frito"], image: "/snacks/fritos-honey-bbq.png?v=3", category: "chips", color: "#EA580C" },
  { keys: ["swedish fish"], image: "/snacks/swedish-fish.png?v=3", category: "candy", color: "#E11D48" },
  { keys: ["orbit", "gum"], image: "/snacks/orbit-peppermint.png?v=3", category: "gum", color: "#0EA5E9" },
  { keys: ["musketeer"], image: "/snacks/3-musketeers.png?v=3", category: "chocolate", color: "#2563EB" },
  { keys: ["famous amos", "cookie"], image: "/snacks/famous-amos-choc-chip.png?v=3", category: "cookies", color: "#B45309" }
];

const ACCENT_PALETTE = ["#EC4899", "#8B5CF6", "#F59E0B", "#10B981", "#EF4444", "#06B6D4", "#F97316", "#6366F1"];

function matchSuggestionVisual(name) {
  const lower = String(name || "").toLowerCase();
  for (const m of SUGGESTION_MATCHERS) {
    if (m.keys.some(k => lower.includes(k))) {
      return { image_url: m.image, category: m.category, accent_color: m.color };
    }
  }
  let category = "snack";
  if (/chip|pretzel|popcorn|puff|crisp|trail|nut/.test(lower)) category = "chips";
  else if (/choco|bar|brownie|fudge|butterfinger|milky|hershey|crunch/.test(lower)) category = "chocolate";
  else if (/gummy|sour|candy|starburst|jolly|nerds|haribo|trolli|airhead/.test(lower)) category = "candy";
  else if (/cookie|wafer|cracker|granola|bar|muffin/.test(lower)) category = "cookies";
  else if (/gum|mint/.test(lower)) category = "gum";
  let hash = 0;
  for (let i = 0; i < lower.length; i++) hash = (hash * 31 + lower.charCodeAt(i)) >>> 0;
  return { image_url: null, category, accent_color: ACCENT_PALETTE[hash % ACCENT_PALETTE.length] };
}

// Database layer (Postgres when DATABASE_URL is set, in-memory fallback for local tests)
let pool = null;
const mem = {
  snacks: SEED_SNACKS.map(s => ({ ...s, upvotes: 0, downvotes: 0 })),
  suggestions: [],
  issues: [],
  nextSuggestionId: 1,
  nextIssueId: 1
};

async function initDb() {
  if (!process.env.DATABASE_URL) {
    console.log("Running in in-memory mode (no DATABASE_URL set)");
    return;
  }
  pool = new Pool({
    connectionString: process.env.DATABASE_URL,
    ssl: process.env.DATABASE_URL.includes("localhost") ? false : { rejectUnauthorized: false }
  });
  await pool.query(`
    CREATE TABLE IF NOT EXISTS snacks (
      id TEXT PRIMARY KEY,
      slot TEXT NOT NULL,
      name TEXT NOT NULL,
      subtitle TEXT DEFAULT '',
      price_cents INTEGER NOT NULL,
      image_url TEXT NOT NULL,
      category TEXT NOT NULL,
      accent_color TEXT NOT NULL,
      upvotes INTEGER NOT NULL DEFAULT 0,
      downvotes INTEGER NOT NULL DEFAULT 0,
      sort_order INTEGER NOT NULL DEFAULT 0
    );
    CREATE TABLE IF NOT EXISTS suggestions (
      id SERIAL PRIMARY KEY,
      name TEXT NOT NULL,
      note TEXT DEFAULT '',
      suggested_by TEXT DEFAULT '',
      image_url TEXT,
      category TEXT NOT NULL DEFAULT 'snack',
      accent_color TEXT NOT NULL DEFAULT '#EC4899',
      upvotes INTEGER NOT NULL DEFAULT 1,
      downvotes INTEGER NOT NULL DEFAULT 0,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
    CREATE TABLE IF NOT EXISTS issues (
      id SERIAL PRIMARY KEY,
      slot TEXT NOT NULL,
      issue_type TEXT NOT NULL,
      details TEXT NOT NULL,
      contact TEXT DEFAULT '',
      status TEXT NOT NULL DEFAULT 'open',
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
  `);
  for (const s of SEED_SNACKS) {
    await pool.query(
      `INSERT INTO snacks (id, slot, name, subtitle, price_cents, image_url, category, accent_color, sort_order)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)
       ON CONFLICT (id) DO UPDATE SET
         slot = EXCLUDED.slot,
         name = EXCLUDED.name,
         subtitle = EXCLUDED.subtitle,
         price_cents = EXCLUDED.price_cents,
         image_url = EXCLUDED.image_url,
         category = EXCLUDED.category,
         accent_color = EXCLUDED.accent_color,
         sort_order = EXCLUDED.sort_order`,
      [s.id, s.slot, s.name, s.subtitle, s.price_cents, s.image_url, s.category, s.accent_color, s.sort_order]
    );
  }
  console.log("PostgreSQL initialized & seeded with", SEED_SNACKS.length, "snacks");
}

app.use(compression());
app.use(express.json({ limit: "100kb" }));
app.use(express.static(path.join(__dirname, "public"), { maxAge: "1d" }));

app.get("/healthz", async (_req, res) => {
  try {
    if (pool) await pool.query("SELECT 1");
    res.json({ status: "ok", machine: MACHINE_SERIAL, db: pool ? "postgres" : "memory" });
  } catch (err) {
    res.status(500).json({ status: "error", message: err.message });
  }
});

app.post("/api/verify-pin", (req, res) => {
  const pin = String(req.body?.pin || "").trim();
  if (pin === ADMIN_PIN) {
    return res.json({ ok: true, role: "admin", token: signToken("admin"), machine: MACHINE_SERIAL });
  }
  if (pin === VENDING_PIN) {
    return res.json({ ok: true, role: "staff", token: signToken("staff"), machine: MACHINE_SERIAL });
  }
  return res.status(401).json({ ok: false, error: "Incorrect 4-digit PIN. Check the sticker on the vending machine!" });
});

function requireAuth(req, res, next) {
  const token = req.headers["x-vending-token"];
  const decoded = verifyToken(token);
  if (!decoded) {
    return res.status(401).json({ error: "PIN required" });
  }
  req.auth = decoded;
  next();
}

function requireAdmin(req, res, next) {
  const token = req.headers["x-vending-token"];
  const decoded = verifyToken(token);
  if (!decoded || decoded.role !== "admin") {
    return res.status(403).json({ error: "Admin PIN required" });
  }
  req.auth = decoded;
  next();
}

app.get("/api/bootstrap", requireAuth, async (req, res) => {
  try {
    const snacks = pool
      ? (await pool.query("SELECT * FROM snacks ORDER BY sort_order ASC")).rows
      : [...mem.snacks].sort((a, b) => a.sort_order - b.sort_order);
    const suggestions = pool
      ? (await pool.query("SELECT * FROM suggestions ORDER BY (upvotes - downvotes) DESC, created_at DESC")).rows
      : [...mem.suggestions].sort((a, b) => (b.upvotes - b.downvotes) - (a.upvotes - a.downvotes));
    res.json({
      machine: { serial: MACHINE_SERIAL, control: CONTROL_NUMBER, email: CONTACT_EMAIL },
      role: req.auth.role,
      snacks,
      suggestions
    });
  } catch (err) {
    res.status(500).json({ error: "Failed to load snacks" });
  }
});

app.post("/api/snacks/:id/vote", requireAuth, async (req, res) => {
  const { id } = req.params;
  const deltaUp = Math.max(-1, Math.min(1, parseInt(req.body?.deltaUp, 10) || 0));
  const deltaDown = Math.max(-1, Math.min(1, parseInt(req.body?.deltaDown, 10) || 0));
  if (deltaUp === 0 && deltaDown === 0) return res.status(400).json({ error: "No vote change" });
  try {
    if (pool) {
      const r = await pool.query(
        `UPDATE snacks
         SET upvotes = GREATEST(0, upvotes + $1),
             downvotes = GREATEST(0, downvotes + $2)
         WHERE id = $3
         RETURNING *`,
        [deltaUp, deltaDown, id]
      );
      if (!r.rows.length) return res.status(404).json({ error: "Snack not found" });
      return res.json({ snack: r.rows[0] });
    }
    const item = mem.snacks.find(s => s.id === id);
    if (!item) return res.status(404).json({ error: "Snack not found" });
    item.upvotes = Math.max(0, item.upvotes + deltaUp);
    item.downvotes = Math.max(0, item.downvotes + deltaDown);
    return res.json({ snack: item });
  } catch (err) {
    res.status(500).json({ error: "Vote failed" });
  }
});

app.post("/api/suggestions", requireAuth, async (req, res) => {
  const name = String(req.body?.name || "").trim().slice(0, 60);
  const note = String(req.body?.note || "").trim().slice(0, 160);
  const suggestedBy = String(req.body?.suggestedBy || "").trim().slice(0, 40);
  if (name.length < 2) return res.status(400).json({ error: "Please enter a snack name" });
  const visual = matchSuggestionVisual(name);
  try {
    if (pool) {
      const r = await pool.query(
        `INSERT INTO suggestions (name, note, suggested_by, image_url, category, accent_color, upvotes, downvotes)
         VALUES ($1,$2,$3,$4,$5,$6,1,0)
         RETURNING *`,
        [name, note, suggestedBy, visual.image_url, visual.category, visual.accent_color]
      );
      return res.status(201).json({ suggestion: r.rows[0] });
    }
    const item = {
      id: mem.nextSuggestionId++,
      name,
      note,
      suggested_by: suggestedBy,
      image_url: visual.image_url,
      category: visual.category,
      accent_color: visual.accent_color,
      upvotes: 1,
      downvotes: 0,
      created_at: new Date().toISOString()
    };
    mem.suggestions.unshift(item);
    return res.status(201).json({ suggestion: item });
  } catch (err) {
    res.status(500).json({ error: "Could not save suggestion" });
  }
});

app.post("/api/suggestions/:id/vote", requireAuth, async (req, res) => {
  const id = parseInt(req.params.id, 10);
  const deltaUp = Math.max(-1, Math.min(1, parseInt(req.body?.deltaUp, 10) || 0));
  const deltaDown = Math.max(-1, Math.min(1, parseInt(req.body?.deltaDown, 10) || 0));
  if (!Number.isInteger(id)) return res.status(400).json({ error: "Invalid ID" });
  try {
    if (pool) {
      const r = await pool.query(
        `UPDATE suggestions
         SET upvotes = GREATEST(0, upvotes + $1),
             downvotes = GREATEST(0, downvotes + $2)
         WHERE id = $3
         RETURNING *`,
        [deltaUp, deltaDown, id]
      );
      if (!r.rows.length) return res.status(404).json({ error: "Suggestion not found" });
      return res.json({ suggestion: r.rows[0] });
    }
    const item = mem.suggestions.find(s => s.id === id);
    if (!item) return res.status(404).json({ error: "Suggestion not found" });
    item.upvotes = Math.max(0, item.upvotes + deltaUp);
    item.downvotes = Math.max(0, item.downvotes + deltaDown);
    return res.json({ suggestion: item });
  } catch (err) {
    res.status(500).json({ error: "Vote failed" });
  }
});

app.post("/api/issues", requireAuth, async (req, res) => {
  const slot = String(req.body?.slot || "General").trim().slice(0, 20);
  const issueType = String(req.body?.issueType || "Other").trim().slice(0, 50);
  const details = String(req.body?.details || "").trim().slice(0, 500);
  const contact = String(req.body?.contact || "").trim().slice(0, 120);
  if (details.length < 3) return res.status(400).json({ error: "Please briefly describe what happened" });
  try {
    if (pool) {
      const r = await pool.query(
        `INSERT INTO issues (slot, issue_type, details, contact) VALUES ($1,$2,$3,$4) RETURNING *`,
        [slot, issueType, details, contact]
      );
      return res.status(201).json({ issue: r.rows[0] });
    }
    const item = {
      id: mem.nextIssueId++,
      slot,
      issue_type: issueType,
      details,
      contact,
      status: "open",
      created_at: new Date().toISOString()
    };
    mem.issues.unshift(item);
    return res.status(201).json({ issue: item });
  } catch (err) {
    res.status(500).json({ error: "Could not submit issue" });
  }
});

// Admin endpoints for Mark
app.get("/api/admin/overview", requireAdmin, async (_req, res) => {
  try {
    const snacks = pool
      ? (await pool.query("SELECT * FROM snacks ORDER BY (upvotes - downvotes) DESC, upvotes DESC")).rows
      : [...mem.snacks].sort((a, b) => (b.upvotes - b.downvotes) - (a.upvotes - a.downvotes));
    const suggestions = pool
      ? (await pool.query("SELECT * FROM suggestions ORDER BY (upvotes - downvotes) DESC, created_at DESC")).rows
      : [...mem.suggestions].sort((a, b) => (b.upvotes - b.downvotes) - (a.upvotes - a.downvotes));
    const issues = pool
      ? (await pool.query("SELECT * FROM issues ORDER BY created_at DESC")).rows
      : [...mem.issues];
    res.json({ snacks, suggestions, issues });
  } catch (err) {
    res.status(500).json({ error: "Failed to load admin overview" });
  }
});

app.patch("/api/admin/issues/:id", requireAdmin, async (req, res) => {
  const id = parseInt(req.params.id, 10);
  const status = req.body?.status === "resolved" ? "resolved" : "open";
  try {
    if (pool) {
      const r = await pool.query("UPDATE issues SET status = $1 WHERE id = $2 RETURNING *", [status, id]);
      if (!r.rows.length) return res.status(404).json({ error: "Not found" });
      return res.json({ issue: r.rows[0] });
    }
    const item = mem.issues.find(i => i.id === id);
    if (!item) return res.status(404).json({ error: "Not found" });
    item.status = status;
    return res.json({ issue: item });
  } catch (err) {
    res.status(500).json({ error: "Update failed" });
  }
});

app.delete("/api/admin/suggestions/:id", requireAdmin, async (req, res) => {
  const id = parseInt(req.params.id, 10);
  try {
    if (pool) await pool.query("DELETE FROM suggestions WHERE id = $1", [id]);
    else mem.suggestions = mem.suggestions.filter(s => s.id !== id);
    res.json({ ok: true });
  } catch (err) {
    res.status(500).json({ error: "Delete failed" });
  }
});

app.delete("/api/admin/issues/:id", requireAdmin, async (req, res) => {
  const id = parseInt(req.params.id, 10);
  try {
    if (pool) await pool.query("DELETE FROM issues WHERE id = $1", [id]);
    else mem.issues = mem.issues.filter(i => i.id !== id);
    res.json({ ok: true });
  } catch (err) {
    res.status(500).json({ error: "Delete failed" });
  }
});

app.get("*", (_req, res) => {
  res.sendFile(path.join(__dirname, "public", "index.html"));
});

initDb()
  .then(() => {
    app.listen(PORT, "0.0.0.0", () => {
      console.log(`Vending Snack Site listening on port ${PORT}`);
    });
  })
  .catch((err) => {
    console.error("Startup DB error:", err);
    process.exit(1);
  });
