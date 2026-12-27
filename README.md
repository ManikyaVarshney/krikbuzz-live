# Krikbuzz Live 🏏

**A real-time cricket match centre with live scoring, ball-by-ball updates, predictions, leaderboard, fan chat and Ask the Match.**

Krikbuzz Live is a mobile-first, full-stack cricket application developed for the India AI Open — Round 2 Full Stack Developer challenge.

It provides an always-live simulated cricket match, real-time score updates, user authentication, predictions, a leaderboard, fan chat and match-related question answering.

---

## 1. Features

### Live Cricket Centre
- Live cricket scoreboard.
- Ball-by-ball delivery feed.
- Runs, wickets, overs and run-rate tracking.
- Always-running demo match with ID `demo`.
- Automatic match and innings progression.

### Real-time Communication
- WebSocket-based live score updates.
- Delivery sequence numbers.
- Reconnection and missed-ball replay.
- Multiple connected clients receive live match events.

### User Authentication
- Fan registration and login.
- JWT-based authentication.
- Password hashing.
- Server-enforced fan and admin roles.

### Predictions and Leaderboard
- Predict runs scored in the next over.
- Prediction locking when an over begins.
- One prediction per user per over.
- Exact prediction: 10 points.
- Adjacent prediction: 3 points.
- Live leaderboard.

### Fan Chat
- Match-based fan discussion.
- WebSocket-based live updates.
- Rate limiting.
- Message moderation with a deterministic baseline and optional AI integration.

### Ask the Match
- Ask questions about stored match information.
- Score, wickets, run rate and batter statistics calculated from stored delivery data.
- Unsupported questions are refused rather than answered with invented statistics.

### Actual Cricket Data
- Optional CricAPI-compatible provider adapter.
- Displays provider match summaries when configured.
- Demo simulator remains separate and visibly identified as simulated.

---

## 2. Technology Stack

| Layer | Technology |
|---|---|
| Frontend | React |
| Build tool | Vite |
| Backend | Node.js |
| API | Express.js |
| Database | SQLite |
| Database driver | better-sqlite3 |
| Real-time communication | WebSocket (`ws`) |
| Authentication | JSON Web Token |
| Password hashing | bcryptjs |
| Styling | CSS |
| Optional AI | Gemini integration |
| Optional cricket data | CricAPI-compatible provider |

**Runtime note:** The backend uses Node.js because the SQLite native dependency `better-sqlite3` requires a compatible Node.js runtime in this project setup.

---

## 3. Project Structure

```text
krikbuzz-live/
│
├── client/
│   ├── public/
│   ├── src/
│   │   ├── App.jsx
│   │   ├── main.jsx
│   │   └── style.css
│   ├── index.html
│   ├── package.json
│   └── vite.config.js
│
├── server/
│   ├── src/
│   │   ├── ai.js
│   │   ├── db.js
│   │   ├── index.js
│   │   ├── live.js
│   │   └── provider.js
│   ├── schema.sql
│   └── package.json
│
├── docs/
│   ├── ARCHITECTURE.md
│   └── TESTING.md
│
├── .env.example
├── .gitignore
├── docker-compose.yml
├── package.json
├── bun.lock
└── README.md
```

---

## 4. Requirements

- Node.js 22.16.0 (tested runtime).
- npm.
- A modern web browser.

Optional integrations:

- Gemini API key.
- Licensed cricket data provider API key.

---
## Live Demo

- **Frontend:** https://krikbuzz-live-client-oq1x.onrender.com
- **Backend API:** https://krikbuzz-live-etws.onrender.com
- **API Health:** https://krikbuzz-live-etws.onrender.com/api/health
- **GitHub Repository:** https://github.com/ManikyaVarshney/krikbuzz-live

**Deployment note:** The demo is hosted on Render Free. Its SQLite database uses temporary filesystem storage, so data may be lost after service restarts, redeployments or filesystem resets. The free backend may also sleep during inactivity. This deployment is intended for evaluation and demonstration, not production use.
---

## 5. Installation and Local Setup

### Step 1 — Clone the repository

```cmd
git clone https://github.com/ManikyaVarshney/krikbuzz-live.git
cd krikbuzz-live
```

### Step 2 — Configure environment variables

```cmd
copy .env.example .env
```

Edit `.env` and configure:

- A strong, unique `JWT_SECRET`.
- Secure administrator credentials.
- Appropriate database configuration.
- Frontend origin.

Gemini and cricket provider keys are optional for the current local configuration.

Never publish `.env` or share its secrets.

### Step 3 — Install dependencies

From the project root:

```cmd
npm ci
```

### Step 4 — Start the backend

Open the first terminal:

```cmd
npm run start --workspace server
```

Backend:

```text
http://localhost:4000
```

### Step 5 — Start the frontend

Open a second terminal:

```cmd
npm run dev --workspace client
```

Frontend:

```text
http://localhost:5173
```

### Step 6 — Verify the API

```cmd
curl http://localhost:4000/api/health
```

Expected response:

```json
{
  "status": "ok"
}
```

---

## 6. Environment Variables

| Variable | Description |
|---|---|
| `PORT` | Backend server port |
| `CLIENT_ORIGIN` | Allowed frontend origin |
| `JWT_SECRET` | JWT signing secret |
| `ADMIN_EMAIL` | Administrator account email |
| `ADMIN_PASSWORD` | Administrator account password |
| `DATABASE_FILE` | SQLite database path |
| `SIMULATOR_INTERVAL_MS` | Demo delivery interval |
| `GEMINI_API_KEY` | Optional Gemini API key |
| `GEMINI_MODEL` | Optional Gemini model |
| `CRICKET_API_KEY` | Optional cricket provider API key |
| `CRICKET_API_BASE_URL` | Cricket provider endpoint |
| `CRICKET_POLL_INTERVAL_MS` | Provider polling interval |

Use `.env.example` as the configuration template.

Do not commit actual secrets, credentials or local database files.

---

## 7. API Contract

### Health
- `GET /api/health`

### Authentication
- `POST /api/auth/signup`
- `POST /api/auth/login`

Signup body:

```json
{
  "email": "fan@example.com",
  "password": "your-password",
  "name": "Cricket Fan"
}
```

Login body:

```json
{
  "email": "fan@example.com",
  "password": "your-password"
}
```

### Matches
- `GET /api/matches`
- `GET /api/matches/:id/balls?since=seq`
- `GET /api/matches/:id/score`
- `GET /api/matches/:id/leaderboard`
- `GET /api/matches/:id/chat`

### Predictions
- `POST /api/matches/:id/predictions`

Example:

```json
{
  "innings": 1,
  "over": 0,
  "bucket": "0-5"
}
```

Allowed buckets:

- `0-5`
- `6-10`
- `11+`

### Chat
- `POST /api/matches/:id/chat`

Example:

```json
{
  "text": "What a great delivery!"
}
```

Requires Bearer token authentication.

### Ask the Match
- `POST /api/matches/:id/ask`

Example:

```json
{
  "question": "Who is the top scorer?"
}
```

### Simulation
- `POST /api/matches/:id/simulate`

Requires administrator authentication.

### WebSocket

```text
/ws?matchId=demo&since=seq
```

Live delivery messages include:

- `type: "ball"`
- Increasing integer `seq` values.

---

## 8. Live Simulator and Reconnection

The demo match uses ID `demo`.

The simulator continuously generates deliveries at the configured interval. The default interval is 2500 milliseconds.

Each delivery is stored with a sequence number before it is broadcast.

The scoreboard uses legal-ball counts to calculate overs. Wides and no-balls are treated as non-legal deliveries.

### Reconnection flow

1. Client receives a live delivery.
2. Client remembers the last processed sequence number.
3. Network connection is interrupted.
4. Client reconnects with its last sequence number.
5. Server retrieves all later stored deliveries in ascending sequence order.
6. Missed deliveries are replayed.
7. Client continues receiving live events.

The current architecture uses a single backend process and SQLite.

---

## 9. Predictions and Scoring

Fans predict the run bucket for the next over.

Rules:

- One prediction per user per match, innings and over.
- Predictions are locked when the over begins.
- Predictions are evaluated after the over finishes.

Scoring:

| Prediction result | Points |
|---|---:|
| Exact bucket | 10 |
| Adjacent bucket | 3 |
| Two buckets away | 0 |

Database constraints help prevent duplicate predictions.

---

## 10. AI Implementation and Usage

The current implementation includes match-data-based question answering and optional AI integrations.

### Commentary
- Commentary generation is based on delivery information.
- Optional Gemini integration is available in the AI module.
- A deterministic local fallback is provided.

### Ask the Match
- Match statistics are calculated from stored delivery records.
- Score, wickets, run rate and batter runs are derived in application code.
- Unsupported questions are refused.
- The deterministic implementation does not require a Gemini API key.

### Chat Moderation
- A deterministic moderation baseline is implemented.
- Optional Gemini moderation is available when configured.
- The fallback and provider behaviour should be considered separately when evaluating production moderation reliability.

**Gemini status:** Gemini API configuration is optional and is not required to run the basic demo. Actual Gemini-powered behaviour must be verified with a valid API key before it is described as active in a deployment.

---

## 11. Cricket Data Provider

The optional provider adapter uses a configurable CricAPI-compatible endpoint.

When configured, the application can retrieve and display provider match summaries.

The demo simulator is independent of this provider.

The current adapter does not normalize official provider ball-by-ball events into the demo delivery database. Official live ball-by-ball integration requires a suitable licensed provider endpoint and event normalization.

The simulated match is labelled as simulated to distinguish it from official match data.

---

## 12. Testing and Verification

The following checks are recommended before production deployment.

| Test | Expected behaviour |
|---|---|
| Health endpoint | HTTP 200 and status `ok` |
| Signup/login | JWT and user response |
| Fan/admin roles | Server-enforced permissions |
| Delivery storage | Unique increasing sequence |
| Overs | Legal deliveries only |
| WebSocket | Live updates to connected clients |
| Reconnection | Ordered replay of missed deliveries |
| Predictions | Duplicate and late submissions rejected |
| Prediction scoring | 10 / 3 / 0 points |
| Chat rate limiting | Sixth message in 10 seconds returns HTTP 429 |
| Chat moderation | Blocked content returns HTTP 422 |
| Ask the Match | Answers grounded in stored data |
| Mobile interface | Responsive layout and usable controls |

See `docs/TESTING.md` for the detailed test checklist.

Only mark a test as passed after actually running it.

---

## 13. Security

- Use a strong, unique JWT signing secret.
- Configure secure administrator credentials.
- Keep `.env` private.
- Never commit API keys, passwords or database files.
- Keep administrator permissions enforced by the backend.
- Use HTTPS in production.
- Restrict allowed frontend origins.
- Validate user input and authentication on protected endpoints.
- Monitor errors, failed requests and unusual activity.

---

## 14. Deployment Considerations

The application has separate frontend and backend components.

Suggested deployment architecture:

- Frontend: Vercel or another static frontend host.
- Backend: A persistent Node.js hosting service.
- Database: Persistent storage for SQLite, or a production database such as PostgreSQL.
- WebSocket: A hosting platform that supports persistent WebSocket connections.

The backend must remain running for the simulator and WebSocket hub to operate.

A serverless frontend deployment alone is not sufficient for the always-running simulator.

Before production use, verify database persistence, process restarts, WebSocket reconnection, environment variables and public API access.

---

## 15. Scaling Considerations

The current demo uses one Node.js backend process and SQLite.

At large scale, possible bottlenecks include:

- WebSocket connection memory.
- Network bandwidth.
- Event-loop pressure.
- Broadcast CPU usage.
- Database write throughput.

A future multi-instance architecture could use:

- PostgreSQL for persistent match data and sequence allocation.
- Redis Pub/Sub or Redis Streams for event distribution.
- Multiple WebSocket gateways.
- Backpressure and slow-client handling.
- Connection limits and load shedding.
- CDN delivery for static assets.

The current implementation does not claim to have completed a 100,000-client load test.

---

## 16. Current Project Status

Krikbuzz Live currently provides a working local application with:

- React-based cricket dashboard.
- Node.js and Express API.
- SQLite-backed persistence.
- Demo match simulator.
- WebSocket live updates.
- Authentication.
- Predictions and leaderboard.
- Fan chat.
- Ask the Match.

Further verification is required for production security, large-scale concurrency, public deployment and optional external AI/provider integrations.

---

## 17. Project Information

**Project:** Krikbuzz Live
**Challenge:** India AI Open — Round 2
**Category:** Full Stack Developer — Build
**Repository:** https://github.com/ManikyaVarshney/krikbuzz-live

---

Built as a real-time cricket experience for fans. 🏏