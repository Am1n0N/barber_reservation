/**
 * ╔══════════════════════════════════════════════════════╗
 * ║         BARBER CLUB — Serveur de Production          ║
 * ║  Express + SQLite + WhatsApp Bot + React static      ║
 * ╚══════════════════════════════════════════════════════╝
 *
 *  npm run build   → compile le React
 *  npm start       → démarre tout (API + bot + site)
 */

"use strict";

// Load .env — safe to call even if file doesn't exist
require("dotenv").config();

const { Client, LocalAuth } = require("whatsapp-web.js");
const qrcode = require("qrcode-terminal");
const express = require("express");
const path = require("path");
const Database = require("better-sqlite3");

// ─── CONFIG ───────────────────────────────────────────────────────────────────
const PORT = process.env.PORT || 3000;
const BARBER_NUMBER = process.env.BARBER_NUMBER || "21656107792";
const ADMIN_PASS = process.env.ADMIN_PASS || "mohamed26";
const DB_PATH = process.env.DB_PATH || path.join(__dirname, "barber.db");
const CLIENT_BUILD = path.join(__dirname, "client", "build");

const SERVICES = [
  { id: 1, name: "Coupe Classique", price: 15, duration: 30, icon: "✂️" },
  { id: 2, name: "Coupe + Barbe", price: 25, duration: 45, icon: "🪒" },
  { id: 3, name: "Barbe Only", price: 12, duration: 25, icon: "🧔" },
  { id: 4, name: "Coupe Enfant", price: 10, duration: 25, icon: "👦" },
  { id: 5, name: "Soin Premium", price: 35, duration: 60, icon: "💆" },
];

const ALL_SLOTS = [];
for (let h = 9; h < 19; h++)
  for (let m of [0, 30])
    ALL_SLOTS.push(`${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`);

const DAYS_FR = ["Dimanche", "Lundi", "Mardi", "Mercredi", "Jeudi", "Vendredi", "Samedi"];
const MONTHS_FR = ["jan", "fév", "mar", "avr", "mai", "jun", "jul", "aoû", "sep", "oct", "nov", "déc"];

// ─── SQLITE DATABASE ──────────────────────────────────────────────────────────
const db = new Database(DB_PATH);

// Enable WAL mode for better concurrent read performance
db.pragma("journal_mode = WAL");
db.pragma("foreign_keys = ON");

db.exec(`
  CREATE TABLE IF NOT EXISTS bookings (
    id          TEXT PRIMARY KEY,
    name        TEXT NOT NULL,
    phone       TEXT NOT NULL,
    service_id  INTEGER NOT NULL,
    service_name TEXT NOT NULL,
    service_price INTEGER NOT NULL,
    service_icon  TEXT NOT NULL,
    date        TEXT NOT NULL,
    slot        TEXT NOT NULL,
    type        TEXT NOT NULL DEFAULT 'online',   -- online | whatsapp | walkin
    status      TEXT NOT NULL DEFAULT 'confirmed', -- confirmed | done | cancelled
    created_at  TEXT NOT NULL DEFAULT (datetime('now'))
  );

  CREATE INDEX IF NOT EXISTS idx_bookings_date   ON bookings(date);
  CREATE INDEX IF NOT EXISTS idx_bookings_status ON bookings(status);
`);

// Prepared statements (compiled once, fast every time)
const stmts = {
  insert: db.prepare(`
    INSERT INTO bookings
      (id, name, phone, service_id, service_name, service_price, service_icon,
       date, slot, type, status, created_at)
    VALUES
      (@id, @name, @phone, @service_id, @service_name, @service_price, @service_icon,
       @date, @slot, @type, @status, @created_at)
  `),

  all: db.prepare(`
    SELECT * FROM bookings ORDER BY date DESC, slot ASC
  `),

  byDate: db.prepare(`
    SELECT * FROM bookings WHERE date = ? ORDER BY slot ASC
  `),

  takenSlots: db.prepare(`
    SELECT slot FROM bookings
    WHERE date = ? AND status != 'cancelled'
  `),

  updateStatus: db.prepare(`
    UPDATE bookings SET status = ? WHERE id = ?
  `),

  findById: db.prepare(`
    SELECT * FROM bookings WHERE id = ?
  `),

  // ── Stats queries ──────────────────────────────────────────────────────────
  statsBySource: db.prepare(`
    SELECT type, status, COUNT(*) as count
    FROM bookings GROUP BY type, status
  `),

  statsByDay: db.prepare(`
    SELECT date, COUNT(*) as total,
      SUM(CASE WHEN status != 'cancelled' THEN service_price ELSE 0 END) as revenue,
      SUM(CASE WHEN status != 'cancelled' THEN 1 ELSE 0 END) as confirmed
    FROM bookings
    WHERE date >= date('now', '-29 days')
    GROUP BY date ORDER BY date ASC
  `),

  statsTopServices: db.prepare(`
    SELECT service_name, service_icon,
      COUNT(*) as total,
      SUM(CASE WHEN status != 'cancelled' THEN service_price ELSE 0 END) as revenue
    FROM bookings
    WHERE status != 'cancelled'
    GROUP BY service_name ORDER BY total DESC
  `),

  statsSummary: db.prepare(`
    SELECT
      COUNT(*)                                                      as total_all,
      SUM(CASE WHEN status = 'confirmed' THEN 1 ELSE 0 END)        as total_confirmed,
      SUM(CASE WHEN status = 'done'      THEN 1 ELSE 0 END)        as total_done,
      SUM(CASE WHEN status = 'cancelled' THEN 1 ELSE 0 END)        as total_cancelled,
      SUM(CASE WHEN status != 'cancelled' THEN service_price END)   as total_revenue,
      SUM(CASE WHEN type = 'online'    AND status != 'cancelled' THEN 1 ELSE 0 END) as src_online,
      SUM(CASE WHEN type = 'whatsapp'  AND status != 'cancelled' THEN 1 ELSE 0 END) as src_whatsapp,
      SUM(CASE WHEN type = 'walkin'    AND status != 'cancelled' THEN 1 ELSE 0 END) as src_walkin,
      SUM(CASE WHEN date = date('now') AND status != 'cancelled' THEN 1 ELSE 0 END) as today_count,
      SUM(CASE WHEN date = date('now') AND status != 'cancelled' THEN service_price END) as today_revenue
    FROM bookings
  `),
};

// Helpers to convert DB rows ↔ app objects
function rowToBooking(row) {
  if (!row) return null;
  return {
    id: row.id,
    name: row.name,
    phone: row.phone,
    service: {
      id: row.service_id,
      name: row.service_name,
      price: row.service_price,
      icon: row.service_icon,
    },
    date: row.date,
    slot: row.slot,
    type: row.type,
    status: row.status,
    at: row.created_at,
  };
}

function insertBooking(b) {
  const row = {
    id: b.id || Date.now().toString(),
    name: b.name,
    phone: b.phone || "-",
    service_id: b.service.id,
    service_name: b.service.name,
    service_price: b.service.price,
    service_icon: b.service.icon,
    date: b.date,
    slot: b.slot,
    type: b.type || "online",
    status: b.status || "confirmed",
    created_at: b.at || new Date().toISOString(),
  };
  stmts.insert.run(row);
  return rowToBooking({ ...row });
}

function getAllBookings() { return stmts.all.all().map(rowToBooking); }
function getBookingsByDate(d) { return stmts.byDate.all(d).map(rowToBooking); }
function getTakenSlots(date) { return stmts.takenSlots.all(date).map(r => r.slot); }

function updateBookingStatus(id, status) {
  stmts.updateStatus.run(status, id);
  return rowToBooking(stmts.findById.get(id));
}

function getStats() {
  const summary = stmts.statsSummary.get();
  const byDay = stmts.statsByDay.all();
  const topServices = stmts.statsTopServices.all();
  const bySource = stmts.statsBySource.all();
  return { summary, byDay, topServices, bySource };
}

// ─── WHATSAPP HELPERS ─────────────────────────────────────────────────────────
function toWAId(num) {
  const clean = num.replace(/[^0-9]/g, "");
  return `${clean}@c.us`;
}

function getNext7Days() {
  return Array.from({ length: 7 }, (_, i) => {
    const d = new Date(); d.setDate(d.getDate() + i);
    return d.toISOString().split("T")[0];
  });
}

function formatDateFR(dateStr) {
  const d = new Date(dateStr + "T00:00:00");
  return `${DAYS_FR[d.getDay()]} ${d.getDate()} ${MONTHS_FR[d.getMonth()]}`;
}

// ─── BOT MESSAGES ─────────────────────────────────────────────────────────────
const svcList = () => SERVICES.map((s, i) => `*${i + 1}.* ${s.icon} ${s.name} — ${s.price} TND (~${s.duration} min)`).join("\n");
const dateList = () => getNext7Days().map((d, i) => `*${i + 1}.* ${formatDateFR(d)}${i === 0 ? " _(aujourd'hui)_" : ""}`).join("\n");
const slotList = (date) => {
  const free = ALL_SLOTS.filter(s => !getTakenSlots(date).includes(s));
  return { free, msg: free.map((s, i) => `*${i + 1}.* ${s}`).join("\n") };
};

const msgWelcome = () =>
  `💈 *Bienvenue chez Barber Club !*\n📍 Tunis — Réservation rapide\n\nChoisissez votre service :\n\n${svcList()}\n\n_Tapez *annuler* à tout moment._`;

const msgDate = () => `📅 Choisissez une date :\n\n${dateList()}`;

const msgSlots = (date) => {
  const { free, msg } = slotList(date);
  if (!free.length) return null;
  return `⏰ Créneaux disponibles le *${formatDateFR(date)}* :\n\n${msg}`;
};

const msgConfirm = (s) =>
  `📋 *Récapitulatif :*\n\n` +
  `👤 ${s.name}\n✂️ ${s.service.icon} ${s.service.name}\n` +
  `📅 ${formatDateFR(s.date)} à ${s.slot}\n` +
  `💰 *${s.service.price} TND* _(espèces sur place)_\n\n` +
  `Confirmez ? Répondez *OUI* ou *NON*`;

const msgSuccess = (b) =>
  `✅ *Réservation confirmée !*\n\n` +
  `${b.service.icon} *${b.service.name}*\n` +
  `📅 ${formatDateFR(b.date)} à ${b.slot}\n` +
  `💰 ${b.service.price} TND\n\n` +
  `Merci *${b.name}* ! À bientôt 💈\n_#${b.id.slice(-6)}_`;

const msgBarber = (b) =>
  `🔔 *Nouvelle réservation !*\n\n` +
  `👤 ${b.name}  📞 ${b.phone}\n` +
  `${b.service.icon} ${b.service.name}\n` +
  `📅 ${formatDateFR(b.date)} à *${b.slot}*\n` +
  `💰 ${b.service.price} TND  |  Source: ${b.type}\n_#${b.id.slice(-6)}_`;

// ─── BOT STATE MACHINE ────────────────────────────────────────────────────────
const sessions = {}; // { [waId]: { step, service, date, slot, name } }

async function handleMessage(client, msg) {
  if (msg.from === "status@broadcast" || msg.isGroupMsg) return;

  const from = msg.from;
  const body = msg.body.trim();
  const lower = body.toLowerCase();
  const sess = sessions[from] || { step: "idle" };

  // Global reset commands
  if (["annuler", "cancel", "stop", "menu", "retour"].includes(lower)) {
    sessions[from] = { step: "idle" };
    await client.sendMessage(from, "🔄 Session réinitialisée. Tapez pour recommencer.");
    return;
  }

  switch (sess.step) {

    case "idle":
      sessions[from] = { step: "service" };
      await client.sendMessage(from, msgWelcome());
      break;

    case "service": {
      const n = parseInt(body);
      if (!n || n < 1 || n > SERVICES.length) {
        await client.sendMessage(from, `❌ Entrez un chiffre entre 1 et ${SERVICES.length}.\n\n${svcList()}`);
        return;
      }
      sessions[from] = { ...sess, step: "date", service: SERVICES[n - 1] };
      await client.sendMessage(from, msgDate());
      break;
    }

    case "date": {
      const days = getNext7Days();
      const n = parseInt(body);
      if (!n || n < 1 || n > days.length) {
        await client.sendMessage(from, `❌ Entrez un chiffre entre 1 et ${days.length}.\n\n${dateList()}`);
        return;
      }
      const date = days[n - 1];
      const slotsMsg = msgSlots(date);
      if (!slotsMsg) {
        await client.sendMessage(from, `😕 Aucun créneau disponible le *${formatDateFR(date)}*.\n\nChoisissez une autre date :\n\n${dateList()}`);
        return;
      }
      sessions[from] = { ...sess, step: "slot", date };
      await client.sendMessage(from, slotsMsg);
      break;
    }

    case "slot": {
      const { free } = slotList(sess.date);
      const n = parseInt(body);
      if (!n || n < 1 || n > free.length) {
        await client.sendMessage(from, `❌ Entrez un chiffre entre 1 et ${free.length}.\n\n${msgSlots(sess.date)}`);
        return;
      }
      sessions[from] = { ...sess, step: "name", slot: free[n - 1] };
      await client.sendMessage(from,
        `👤 Créneau sélectionné : *${free[n - 1]}* le *${formatDateFR(sess.date)}*\n\nEntrez votre *nom complet* :`
      );
      break;
    }

    case "name":
      if (body.length < 2) {
        await client.sendMessage(from, "❌ Nom trop court. Entrez votre nom complet :");
        return;
      }
      sessions[from] = { ...sess, step: "confirm", name: body };
      await client.sendMessage(from, msgConfirm({ ...sess, name: body }));
      break;

    case "confirm": {
      if (["oui", "o", "yes", "1", "ok", "confirmer"].includes(lower)) {
        // Race condition check
        if (getTakenSlots(sess.date).includes(sess.slot)) {
          const { msg } = slotList(sess.date);
          await client.sendMessage(from, `⚠️ Ce créneau vient d'être pris !\n\nChoisissez un autre :\n\n${msg}`);
          sessions[from] = { ...sess, step: "slot" };
          return;
        }
        const phone = from.replace("@c.us", "");
        const booking = insertBooking({
          name: sess.name, phone,
          service: sess.service,
          date: sess.date, slot: sess.slot,
          type: "whatsapp",
        });
        sessions[from] = { step: "idle" };
        await client.sendMessage(from, msgSuccess(booking));
        try { await client.sendMessage(toWAId(BARBER_NUMBER), msgBarber(booking)); } catch { }
      } else if (["non", "n", "no", "2"].includes(lower)) {
        sessions[from] = { step: "idle" };
        await client.sendMessage(from, "❌ Réservation annulée. Tapez pour recommencer. 😊");
      } else {
        await client.sendMessage(from, `Répondez *OUI* ou *NON*.\n\n${msgConfirm(sess)}`);
      }
      break;
    }
  }
}

// ─── EXPRESS APP ──────────────────────────────────────────────────────────────
const app = express();
// Allow React dev server (port 3001) to call API in dev mode
app.use(require("cors")({
  origin: ["http://localhost:3001", "http://localhost:3000"],
  credentials: true,
}));
app.use(express.json());

// ── API routes ────────────────────────────────────────────────────────────────

// Auth check (simple — production should use JWT)
app.post("/api/auth", (req, res) => {
  if (req.body.password === ADMIN_PASS) res.json({ ok: true });
  else res.status(401).json({ ok: false, error: "Mot de passe incorrect" });
});

// GET all bookings
app.get("/api/bookings", (_req, res) => {
  res.json(getAllBookings());
});

// POST new booking (from React web form)
app.post("/api/bookings", (req, res) => {
  try {
    const booking = insertBooking({ ...req.body, type: req.body.type || "online" });
    // Notify barber via WhatsApp
    if (whatsappState.ready) {
      try { whatsappClient.sendMessage(toWAId(BARBER_NUMBER), msgBarber(booking)); } catch { }
    }
    res.json({ ok: true, booking });
  } catch (err) {
    console.error("Insert error:", err.message);
    res.status(500).json({ ok: false, error: err.message });
  }
});

// PATCH update booking status
app.patch("/api/bookings/:id", (req, res) => {
  try {
    const booking = updateBookingStatus(req.params.id, req.body.status);
    if (!booking) return res.status(404).json({ error: "Not found" });
    res.json({ ok: true, booking });
  } catch (err) {
    res.status(500).json({ ok: false, error: err.message });
  }
});

// GET taken slots for a date
app.get("/api/slots/:date", (req, res) => {
  res.json(getTakenSlots(req.params.date));
});

// GET WhatsApp connection status
app.get("/api/status", (_req, res) => {
  res.json({
    whatsapp: whatsappState.ready,
    state: whatsappState.state,
    authenticated: whatsappState.authenticated,
    ready: whatsappState.ready,
    lastDisconnectReason: whatsappState.lastDisconnectReason,
    lastError: whatsappState.lastError,
    updatedAt: whatsappState.updatedAt,
  });
});

// GET advanced stats
app.get("/api/stats", (_req, res) => {
  res.json(getStats());
});

// ── Serve React build (production) ───────────────────────────────────────────
const fs = require("fs");
if (fs.existsSync(CLIENT_BUILD)) {
  app.use(express.static(CLIENT_BUILD));
  // All non-API routes → React app
  app.get(/^(?!\/api).*/, (_req, res) => {
    res.sendFile(path.join(CLIENT_BUILD, "index.html"));
  });
  console.log(`📦 Serving React build from ${CLIENT_BUILD}`);
} else {
  app.get("/", (_req, res) =>
    res.send("⚠️ React build not found. Run <code>npm run build</code> first.")
  );
  console.warn("⚠️  React build not found — run 'npm run build' first.");
}

// ─── WHATSAPP CLIENT ──────────────────────────────────────────────────────────
let whatsappClient = null;
const whatsappState = {
  state: "starting",
  authenticated: false,
  ready: false,
  lastDisconnectReason: null,
  lastError: null,
  updatedAt: new Date().toISOString(),
};

function setWhatsAppState(patch) {
  Object.assign(whatsappState, patch, { updatedAt: new Date().toISOString() });
}

function initWhatsApp() {
  whatsappClient = new Client({
    authStrategy: new LocalAuth({ dataPath: path.join(__dirname, ".wwebjs_auth") }),
    puppeteer: {
      headless: true,
      args: ["--no-sandbox", "--disable-setuid-sandbox", "--disable-dev-shm-usage"],
    },
  });

  whatsappClient.on("qr", (qr) => {
    setWhatsAppState({
      state: "qr",
      authenticated: false,
      ready: false,
      lastError: null,
    });
    console.log("\n╔══════════════════════════════════════════╗");
    console.log("║  📱 Scannez ce QR avec WhatsApp Business ║");
    console.log("╚══════════════════════════════════════════╝\n");
    qrcode.generate(qr, { small: true });
    console.log("\n⏳ En attente du scan...\n");
  });

  whatsappClient.on("authenticated", () => {
    setWhatsAppState({
      state: "authenticated",
      authenticated: true,
      ready: false,
      lastError: null,
      lastDisconnectReason: null,
    });
    console.log("🔑 WhatsApp authentifié.");
  });

  whatsappClient.on("ready", () => {
    setWhatsAppState({
      state: "ready",
      authenticated: true,
      ready: true,
      lastError: null,
      lastDisconnectReason: null,
    });
    console.log("✅ WhatsApp connecté — bot actif !\n");
  });

  whatsappClient.on("auth_failure", (message) => {
    setWhatsAppState({
      state: "auth_failure",
      authenticated: false,
      ready: false,
      lastError: String(message || "Authentication failed"),
    });
    console.log(`❌ Échec authentification WhatsApp: ${message}`);
  });

  whatsappClient.on("disconnected", (reason) => {
    setWhatsAppState({
      state: "disconnected",
      authenticated: false,
      ready: false,
      lastDisconnectReason: String(reason || "unknown"),
    });
    console.log(`❌ WhatsApp déconnecté (${reason}) — reconnexion dans 10s...`);
    setTimeout(initWhatsApp, 10_000);
  });

  whatsappClient.on("message", (msg) => handleMessage(whatsappClient, msg));
  whatsappClient.initialize();
}

// ─── START ────────────────────────────────────────────────────────────────────
app.listen(PORT, () => {
  console.log(`
╔══════════════════════════════════════════════╗
║          💈  BARBER CLUB  — Serveur          ║
╠══════════════════════════════════════════════╣
║  🌐  Site web  → http://localhost:${PORT}        ║
║  🗄️  Base SQLite → ${path.basename(DB_PATH)}                    ║
║  📞  Barbier  → +${BARBER_NUMBER}             ║
╚══════════════════════════════════════════════╝
`);
  initWhatsApp();
});

// Graceful shutdown — close DB properly
process.on("SIGINT", () => { db.close(); process.exit(0); });
process.on("SIGTERM", () => { db.close(); process.exit(0); });
