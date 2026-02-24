// server.js
// Minimal server for the overlay + WebSocket events.
// Optional: TikTok LIVE via 'tiktok-live-connector' (if installed).
//
// Run:
//   npm i express ws
//   (optional) npm i tiktok-live-connector
//   node server.js
//
// Overlay URL:
//   http://localhost:3000/overlay.html

const path = require("path");
const express = require("express");
const http = require("http");
const WebSocket = require("ws");

const PORT = process.env.PORT || 3000;
const PUBLIC_DIR = path.join(__dirname, "public");

const app = express();
app.use(express.static(PUBLIC_DIR));

const server = http.createServer(app);
const wss = new WebSocket.Server({ server });

function broadcast(obj) {
  const msg = JSON.stringify(obj);
  for (const client of wss.clients) {
    if (client.readyState === WebSocket.OPEN) client.send(msg);
  }
}

wss.on("connection", (ws) => {
  ws.send(JSON.stringify({ type: "hello", ts: Date.now() }));
});

// Simple HTTP endpoint for testing (POST/GET):
//   http://localhost:3000/grow?amount=10
//   http://localhost:3000/like?likes=250
app.get("/grow", (req, res) => {
  const amount = Math.max(0, parseInt(req.query.amount || "0", 10) || 0);
  broadcast({ type: "grow", amount });
  res.json({ ok: true, amount });
});

app.get("/like", (req, res) => {
  const likes = Math.max(0, parseInt(req.query.likes || "0", 10) || 0);
  // Map likes -> growth however you want. Here: 1 apple per 50 likes (NO cap).
  const amount = Math.floor(likes / 50);
  if (amount > 0) broadcast({ type: "grow", amount, likes });
  res.json({ ok: true, likes, amount });
});

// ==========================
// TikTok LIVE (optional)
// ==========================
const USERNAME = process.env.TIKTOK_USER; // set env var, e.g. TIKTOK_USER=nickname
let lastLog = 0;

function logThrottled(...args) {
  const now = Date.now();
  if (now - lastLog > 8000) {
    lastLog = now;
    console.log(...args);
  }
}

async function tryStartTikTok() {
  if (!USERNAME) {
    console.log("TikTok not enabled (set env var TIKTOK_USER=your_nickname).");
    return;
  }

  let Connector;
  try {
    Connector = require("tiktok-live-connector").WebcastPushConnection;
  } catch (e) {
    console.log("TikTok connector not installed. Run: npm i tiktok-live-connector");
    return;
  }

  const tiktok = new Connector(USERNAME);

  tiktok.on("connected", (state) => {
    console.log("[TT] connected to room", state.roomId);
  });

  tiktok.on("disconnected", () => {
    logThrottled("[TT] disconnected, will retry...");
  });

  // LIKE EVENT -> growth mapping (NO limit)
  tiktok.on("like", (data) => {
    // data.likeCount can be bursty; convert to apples with a small scale
    const likeCount = Number(data.likeCount || 0);
    const amount = Math.max(0, Math.floor(likeCount / 20)); // 1 apple per 20 likes
    if (amount > 0) broadcast({ type: "grow", amount, likeCount, src: "tiktok" });
  });

  // Gift event example (bigger growth)
  tiktok.on("gift", (data) => {
    const diamonds = Number(data.diamondCount || 0);
    const repeat = Number(data.repeatCount || 1);
    const amount = Math.max(0, diamonds * repeat);
    if (amount > 0) broadcast({ type: "grow", amount, src: "tiktok_gift" });
  });

  async function connectLoop() {
    while (true) {
      try {
        await tiktok.connect();
        return; // connected; events will stream
      } catch (err) {
        logThrottled("[TT] connect error:", err?.message || err);
        await new Promise((r) => setTimeout(r, 4000));
      }
    }
  }

  connectLoop();
}

server.listen(PORT, () => {
  console.log(`Overlay: http://localhost:${PORT}/overlay.html`);
  tryStartTikTok();
});
