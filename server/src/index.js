
import "dotenv/config";
import express from "express";
import cors from "cors";
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import { createServer } from "node:http";
import { WebSocketServer, WebSocket } from "ws";
import { randomUUID } from "node:crypto";

import { db } from "./db.js";
import {
  answerMatchQuestion,
  moderateChat,
} from "./ai.js";
import {
  createBall,
  scoreFor,
  startSimulator,
} from "./live.js";
import { fetchActualMatches } from "./provider.js";

const app = express();
const server = createServer(app);

const PORT = Number(process.env.PORT || 4000);
const SECRET =
  process.env.JWT_SECRET || "local-dev-only-change-me";

if (SECRET === "local-dev-only-change-me") {
  console.warn(
    "WARNING: Set a strong JWT_SECRET in your .env before deployment."
  );
}

app.use(
  cors({
    origin: process.env.CLIENT_ORIGIN?.split(",") || true,
  })
);

app.use(express.json({ limit: "32kb" }));

// ============================================
// WEBSOCKET CONNECTIONS
// ============================================

const clients = new Map();

function broadcast(matchId, payload) {
  const set = clients.get(matchId);

  if (!set) return;

  const message = JSON.stringify(payload);

  for (const ws of set) {
    if (ws.readyState === WebSocket.OPEN) {
      ws.send(message);
    }
  }
}

const wss = new WebSocketServer({
  noServer: true,
});

server.on("upgrade", (req, socket, head) => {
  const url = new URL(req.url, "http://localhost");

  if (url.pathname !== "/ws") {
    socket.destroy();
    return;
  }

  wss.handleUpgrade(req, socket, head, (ws) => {
    wss.emit("connection", ws, req);
  });
});

wss.on("connection", (ws, req) => {
  const url = new URL(req.url, "http://localhost");

  const matchId =
    url.searchParams.get("matchId") || "demo";

  const since = Math.max(
    0,
    Number(url.searchParams.get("since") || 0)
  );

  const match = db
    .prepare("SELECT id FROM matches WHERE id = ?")
    .get(matchId);

  if (!match) {
    ws.close(1008, "Unknown match");
    return;
  }

  if (!clients.has(matchId)) {
    clients.set(matchId, new Set());
  }

  clients.get(matchId).add(ws);

  // Replay missed deliveries in sequence order.
  const missed = db
    .prepare(`
      SELECT *
      FROM balls
      WHERE match_id = ?
        AND seq > ?
      ORDER BY seq
    `)
    .all(matchId, since);

  for (const ball of missed) {
    if (ws.readyState !== WebSocket.OPEN) break;

    ws.send(
      JSON.stringify({
        type: "ball",
        ...ball,
        score: scoreFor(matchId),
      })
    );
  }

  ws.on("close", () => {
    clients.get(matchId)?.delete(ws);

    if (!clients.get(matchId)?.size) {
      clients.delete(matchId);
    }
  });

  ws.on("error", () => {
    clients.get(matchId)?.delete(ws);
  });
});

// ============================================
// AUTHENTICATION
// ============================================

const auth = (req, res, next) => {
  const token = (
    req.headers.authorization || ""
  ).replace(/^Bearer\s+/i, "");

  try {
    req.user = jwt.verify(token, SECRET);
    next();
  } catch {
    return res.status(401).json({
      error: "Authentication required",
    });
  }
};

const admin = (req, res, next) => {
  if (req.user?.role === "admin") {
    return next();
  }

  return res.status(403).json({
    error: "Admin role required",
  });
};

const signToken = (user) =>
  jwt.sign(
    {
      id: user.id,
      email: user.email,
      name: user.name,
      role: user.role,
    },
    SECRET,
    { expiresIn: "7d" }
  );

function publicUser(user) {
  return {
    id: user.id,
    email: user.email,
    name: user.name,
    role: user.role,
  };
}

// ============================================
// HEALTH
// ============================================

app.get("/api/health", (req, res) => {
  res.json({ status: "ok" });
});

// ============================================
// SIGNUP
// ============================================

app.post("/api/auth/signup", async (req, res) => {
  const { email, password, name } = req.body || {};

  const cleanEmail = String(email || "")
    .trim()
    .toLowerCase();

  const cleanName = String(name || "").trim();

  if (
    !cleanName ||
    cleanName.length > 60 ||
    !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail) ||
    String(password || "").length < 8 ||
    String(password || "").length > 128
  ) {
    return res.status(400).json({
      error:
        "Enter a valid name, email and password between 8 and 128 characters.",
    });
  }

  try {
    const passwordHash = await bcrypt.hash(
      password,
      12
    );

    const user = {
      id: randomUUID(),
      email: cleanEmail,
      name: cleanName,
      password_hash: passwordHash,
      role: "fan",
      created_at: new Date().toISOString(),
    };

    db.prepare(`
      INSERT INTO users (
        id,
        email,
        name,
        password_hash,
        role,
        created_at
      )
      VALUES (
        @id,
        @email,
        @name,
        @password_hash,
        @role,
        @created_at
      )
    `).run(user);

    return res.status(201).json({
      token: signToken(user),
      user: publicUser(user),
    });
  } catch (error) {
    if (
      error.code === "SQLITE_CONSTRAINT_UNIQUE"
    ) {
      return res.status(409).json({
        error: "Email is already registered.",
      });
    }

    console.error("Signup error:", error);

    return res.status(500).json({
      error: "Unable to create account.",
    });
  }
});

// ============================================
// LOGIN
// ============================================

app.post("/api/auth/login", async (req, res) => {
  const email = String(req.body?.email || "")
    .trim()
    .toLowerCase();

  const password = String(
    req.body?.password || ""
  );

  if (!email || !password) {
    return res.status(400).json({
      error: "Email and password are required.",
    });
  }

  try {
    const user = db
      .prepare("SELECT * FROM users WHERE email = ?")
      .get(email);

    if (
      !user ||
      !(await bcrypt.compare(
        password,
        user.password_hash
      ))
    ) {
      return res.status(401).json({
        error: "Invalid email or password.",
      });
    }

    return res.json({
      token: signToken(user),
      user: publicUser(user),
    });
  } catch (error) {
    console.error("Login error:", error);

    return res.status(500).json({
      error: "Unable to log in.",
    });
  }
});

// ============================================
// MATCH LIST
// ============================================

app.get("/api/matches", (req, res) => {
  const matches = db
    .prepare(`
      SELECT *
      FROM matches
      ORDER BY created_at DESC
    `)
    .all()
    .map((match) => ({
      ...match,
      score: scoreFor(match.id),
    }));

  res.json({ matches });
});

// ============================================
// ACTUAL CRICKET MATCHES
// ============================================

app.get("/api/live/actual", async (req, res) => {
  try {
    res.json(await fetchActualMatches());
  } catch (error) {
    console.error("Actual matches error:", error);

    res.status(502).json({
      matches: [],
      error: "Unable to fetch actual matches.",
    });
  }
});

// ============================================
// BALL FEED
// ============================================

app.get("/api/matches/:id/balls", (req, res) => {
  const since = Math.max(
    0,
    Number(req.query.since || 0)
  );

  const balls = db
    .prepare(`
      SELECT *
      FROM balls
      WHERE match_id = ?
        AND seq > ?
      ORDER BY seq
    `)
    .all(req.params.id, since);

  res.json({ balls });
});

// ============================================
// MATCH SCORE
// ============================================

app.get("/api/matches/:id/score", (req, res) => {
  const match = db
    .prepare("SELECT * FROM matches WHERE id = ?")
    .get(req.params.id);

  if (!match) {
    return res.status(404).json({
      error: "Match not found.",
    });
  }

  res.json({
    match,
    score: scoreFor(match.id),
  });
});

// ============================================
// ADMIN SIMULATION
// ============================================

app.post(
  "/api/matches/:id/simulate",
  auth,
  admin,
  async (req, res) => {
    try {
      const ball = await createBall(
        req.params.id,
        broadcast
      );

      if (!ball) {
        return res.status(404).json({
          error: "Match not found.",
        });
      }

      broadcast(req.params.id, ball);

      res.status(201).json(ball);
    } catch (error) {
      console.error("Simulation error:", error);

      res.status(500).json({
        error: "Unable to simulate delivery.",
      });
    }
  }
);

// ============================================
// M4: SUBMIT PREDICTION
// ============================================

app.post(
  "/api/matches/:id/predictions",
  auth,
  (req, res) => {
    const matchId = req.params.id;

    const { innings, over, bucket } =
      req.body || {};

    if (
      !Number.isInteger(innings) ||
      !Number.isInteger(over) ||
      innings < 1 ||
      over < 0 ||
      !["0-5", "6-10", "11+"].includes(bucket)
    ) {
      return res.status(400).json({
        error:
          "Valid innings, over and prediction bucket are required.",
      });
    }

    const match = db
      .prepare("SELECT * FROM matches WHERE id = ?")
      .get(matchId);

    if (!match) {
      return res.status(404).json({
        error: "Match not found.",
      });
    }

    if (match.status !== "live") {
      return res.status(409).json({
        error: "Predictions are currently closed.",
      });
    }

    if (match.innings !== innings) {
      return res.status(409).json({
        error:
          "Prediction innings does not match current innings.",
      });
    }

    const currentCycle =
      match.current_cycle || 1;

    const stats = db
      .prepare(`
        SELECT
          COALESCE(SUM(legal), 0) AS legal_balls,
          COALESCE(SUM(wicket), 0) AS wickets
        FROM balls
        WHERE match_id = ?
          AND match_cycle = ?
          AND innings = ?
      `)
      .get(matchId, currentCycle, innings);

    const legalBalls = stats.legal_balls;
    const wickets = stats.wickets;

    if (legalBalls >= 120 || wickets >= 10) {
      return res.status(409).json({
        error: "This innings has already finished.",
      });
    }

    // The next available over, using zero-based numbering.
    const completedOvers = Math.floor(
      legalBalls / 6
    );

    const ballsInCurrentOver = legalBalls % 6;

    const predictionOver =
      completedOvers +
      (ballsInCurrentOver === 0 ? 0 : 1);

    if (over !== predictionOver) {
      return res.status(409).json({
        error:
          "You can only predict the next available over.",
        predictionOver,
        displayedOver: predictionOver + 1,
      });
    }

    // Lock once the target over has started.
    const overStarted = db
      .prepare(`
        SELECT 1
        FROM balls
        WHERE match_id = ?
          AND match_cycle = ?
          AND innings = ?
          AND over_number = ?
        LIMIT 1
      `)
      .get(
        matchId,
        currentCycle,
        innings,
        predictionOver
      );

    if (overStarted) {
      return res.status(409).json({
        error:
          "Predictions for this over are locked.",
      });
    }

    try {
      const predictionId = randomUUID();

      db.prepare(`
        INSERT INTO predictions (
          id,
          match_id,
          match_cycle,
          user_id,
          innings,
          over_number,
          bucket,
          created_at
        )
        VALUES (?, ?, ?, ?, ?, ?, ?, ?)
      `).run(
        predictionId,
        matchId,
        currentCycle,
        req.user.id,
        innings,
        over,
        bucket,
        new Date().toISOString()
      );

      return res.status(201).json({
        ok: true,
        message: "Prediction submitted successfully.",
        prediction: {
          id: predictionId,
          matchId,
          matchCycle: currentCycle,
          innings,
          over,
          displayedOver: over + 1,
          bucket,
          status: "pending",
        },
      });
    } catch (error) {
      if (
        error.code === "SQLITE_CONSTRAINT_UNIQUE"
      ) {
        return res.status(409).json({
          error:
            "You have already predicted this over.",
        });
      }

      console.error("Prediction error:", error);

      return res.status(500).json({
        error: "Unable to save prediction.",
      });
    }
  }
);

// ============================================
// M4: CURRENT USER PREDICTIONS
// ============================================

app.get(
  "/api/matches/:id/predictions/mine",
  auth,
  (req, res) => {
    const matchId = req.params.id;

    const match = db
      .prepare(`
        SELECT id, current_cycle
        FROM matches
        WHERE id = ?
      `)
      .get(matchId);

    if (!match) {
      return res.status(404).json({
        error: "Match not found.",
      });
    }

    const predictions = db
      .prepare(`
        SELECT
          id,
          match_cycle,
          innings,
          over_number,
          bucket,
          points,
          scored,
          created_at
        FROM predictions
        WHERE match_id = ?
          AND user_id = ?
          AND match_cycle = ?
        ORDER BY innings DESC, over_number DESC
      `)
      .all(
        matchId,
        req.user.id,
        match.current_cycle || 1
      )
      .map((prediction) => ({
        ...prediction,
        displayedOver: prediction.over_number + 1,
        status:
          prediction.scored === 0
            ? "pending"
            : prediction.points > 0
              ? "won"
              : "lost",
      }));

    res.json({
      matchId,
      matchCycle: match.current_cycle || 1,
      predictions,
    });
  }
);

// ============================================
// M4: LIVE LEADERBOARD
// ============================================

app.get(
  "/api/matches/:id/leaderboard",
  (req, res) => {
    const matchId = req.params.id;

    const match = db
      .prepare(`
        SELECT id, current_cycle
        FROM matches
        WHERE id = ?
      `)
      .get(matchId);

    if (!match) {
      return res.status(404).json({
        error: "Match not found.",
      });
    }

    const currentCycle =
      match.current_cycle || 1;

    const leaderboard = db
      .prepare(`
        SELECT
          u.id AS user_id,
          u.name,
          COALESCE(SUM(p.points), 0) AS points,
          COUNT(p.id) AS total_predictions,
          COALESCE(SUM(p.scored), 0) AS scored_predictions
        FROM users u
        LEFT JOIN predictions p
          ON p.user_id = u.id
          AND p.match_id = ?
          AND p.match_cycle = ?
        GROUP BY u.id, u.name
        ORDER BY
          points DESC,
          scored_predictions DESC,
          total_predictions DESC,
          u.name ASC
        LIMIT 100
      `)
      .all(matchId, currentCycle);

    const rankedLeaderboard =
      leaderboard.map((player, index) => ({
        rank: index + 1,
        ...player,
      }));

    res.json({
      matchId,
      matchCycle: currentCycle,
      leaderboard: rankedLeaderboard,
    });
  }
);

// ============================================
// M5: CHAT RATE LIMIT
// ============================================

const rate = new Map();

app.post(
  "/api/matches/:id/chat",
  auth,
  async (req, res) => {
    const matchId = req.params.id;

    const match = db
      .prepare("SELECT id FROM matches WHERE id = ?")
      .get(matchId);

    if (!match) {
      return res.status(404).json({
        error: "Match not found.",
      });
    }

    const text = String(
      req.body?.text || ""
    ).trim();

    if (!text || text.length > 500) {
      return res.status(400).json({
        error: "Message must be 1–500 characters.",
      });
    }

    const now = Date.now();

    const list = (
      rate.get(req.user.id) || []
    ).filter((time) => now - time < 10000);

    if (list.length >= 5) {
      return res.status(429).json({
        error:
          "Rate limit: maximum 5 messages per 10 seconds.",
      });
    }

    rate.set(req.user.id, [...list, now]);

    try {
      const moderation = await moderateChat(text);

      if (!moderation.allowed) {
        return res.status(422).json({
          error: moderation.reason,
        });
      }

      const message = {
        id: randomUUID(),
        match_id: matchId,
        user_id: req.user.id,
        name: req.user.name,
        text,
        created_at: new Date().toISOString(),
      };

      db.prepare(`
        INSERT INTO chat (
          id,
          match_id,
          user_id,
          text,
          created_at
        )
        VALUES (?, ?, ?, ?, ?)
      `).run(
        message.id,
        message.match_id,
        message.user_id,
        message.text,
        message.created_at
      );

      broadcast(matchId, {
        type: "chat",
        message,
      });

      return res.status(201).json({
        message,
      });
    } catch (error) {
      console.error("Chat error:", error);

      return res.status(500).json({
        error: "Unable to send chat message.",
      });
    }
  }
);

// ============================================
// CHAT HISTORY
// ============================================

app.get(
  "/api/matches/:id/chat",
  (req, res) => {
    const messages = db
      .prepare(`
        SELECT
          c.id,
          c.text,
          c.created_at,
          u.name
        FROM chat c
        JOIN users u ON u.id = c.user_id
        WHERE c.match_id = ?
        ORDER BY c.created_at DESC
        LIMIT 50
      `)
      .all(req.params.id)
      .reverse();

    res.json({ messages });
  }
);

// ============================================
// M6: GEMINI MATCH ASSISTANT
// ============================================

app.post(
  "/api/matches/:id/ask",
  async (req, res) => {
    const question = String(
      req.body?.question || ""
    ).trim();

    if (!question || question.length > 500) {
      return res.status(400).json({
        error:
          "Question must be between 1 and 500 characters.",
      });
    }

    const match = db
      .prepare("SELECT * FROM matches WHERE id = ?")
      .get(req.params.id);

    if (!match) {
      return res.status(404).json({
        error: "Match not found.",
      });
    }

    const currentCycle =
      match.current_cycle || 1;

    const currentInnings =
      match.innings || 1;

    const balls = db
      .prepare(`
        SELECT *
        FROM balls
        WHERE match_id = ?
          AND match_cycle = ?
          AND innings = ?
        ORDER BY seq
      `)
      .all(
        req.params.id,
        currentCycle,
        currentInnings
      );

    try {
      const result = await answerMatchQuestion(
        question,
        match,
        balls
      );

      return res.json({
        answer: result.answer,
        provider: result.provider,
      });
    } catch (error) {
      console.error("Ask error:", error);

      return res.status(500).json({
        error: "Unable to answer this question.",
      });
    }
  }
);

// ============================================
// CREATE ADMIN ACCOUNT IF CONFIGURED
// ============================================

const adminEmail = process.env.ADMIN_EMAIL;
const adminPassword = process.env.ADMIN_PASSWORD;

if (adminEmail && adminPassword) {
  const normalizedEmail = adminEmail
    .trim()
    .toLowerCase();

  const exists = db
    .prepare("SELECT id FROM users WHERE email = ?")
    .get(normalizedEmail);

  if (!exists) {
    bcrypt
      .hash(adminPassword, 12)
      .then((hash) => {
        db.prepare(`
          INSERT INTO users (
            id,
            email,
            name,
            password_hash,
            role,
            created_at
          )
          VALUES (?, ?, ?, ?, ?, ?)
        `).run(
          randomUUID(),
          normalizedEmail,
          "Krikbuzz Admin",
          hash,
          "admin",
          new Date().toISOString()
        );

        console.log("Krikbuzz admin account created.");
      })
      .catch((error) => {
        console.error(
          "Admin creation error:",
          error
        );
      });
  }
}

// ============================================
// START SERVER
// ============================================

server.listen(PORT, () => {
  console.log(
    `Krikbuzz API + WS listening on http://localhost:${PORT}`
  );
});

startSimulator(broadcast);
