# Krikbuzz Live — System Architecture

## 1. Overview

Krikbuzz Live is a real-time cricket match centre built with React, Node.js, Express, SQLite and WebSockets.

The system provides a continuously running demo match, persistent delivery storage, live scoreboard updates, fan predictions, leaderboard, chat and match-related question answering.

## 2. Architecture Diagram

```text
                 Fans / Web Browsers
                          |
                          v
                 React + Vite Client
                          |
                 HTTP / Bearer JWT
                          |
                          v
                 Node.js + Express
                          |
          +---------------+----------------+
          |               |                |
          v               v                v
      Auth API        Match API         Chat API
          |               |                |
          +---------------+----------------+
                          |
                          v
                     SQLite DB
             Users / Matches / Balls
             Predictions / Chat
                          |
             +------------+------------+
             |            |            |
             v            v            v
        Simulator    AI Service    WebSocket Hub
             |            |            |
             v            v            v
        Ball Events   Commentary    Connected Fans
                          |
                          v
                 Optional Gemini API
```

## 3. Technology Components

| Component | Responsibility |
|---|---|
| React | Mobile-first user interface |
| Vite | Frontend development and build |
| Node.js | Backend runtime |
| Express | HTTP API and middleware |
| SQLite | Persistent application data |
| better-sqlite3 | Database access |
| WebSocket (`ws`) | Live event delivery |
| JWT | Authentication |
| bcryptjs | Password hashing |
| AI module | Commentary, moderation and match Q&A |
| Simulator | Continuous demo match generation |

## 4. Database Design

The application stores the following primary entities:

### Users
Stores account information, password hashes and fan/admin roles.

### Matches
Stores match information, status, innings and current match-cycle information.

### Balls
Stores each delivery with match ID, sequence number, innings, over position, runs, wickets, extras and commentary.

### Predictions
Stores a fan's prediction for a match, innings and over, along with the prediction bucket and score.

### Chat
Stores match-related messages and their authors.

The database uses SQLite and WAL mode in the current single-process implementation.

## 5. Live Delivery Lifecycle

1. The simulator generates a delivery.
2. The backend calculates its match sequence and legal-ball position.
3. The application generates commentary using the configured AI path or fallback.
4. The delivery is stored in SQLite.
5. The WebSocket hub broadcasts the stored event.
6. Connected clients update their live scoreboard and ball feed.

The simulator is configured using `SIMULATOR_INTERVAL_MS`, with a default of 2500 milliseconds.

## 6. WebSocket Reconnection

Every stored delivery has a monotonically increasing sequence number within its match.

A client remembers its last processed sequence number.

When the connection is interrupted:

1. The client reconnects to `/ws`.
2. It sends its match ID and last processed sequence.
3. The server retrieves all later stored deliveries.
4. The server sends them in ascending sequence order.
5. Live broadcasts continue after replay.

Example:

```text
Last received sequence: 105

Missed deliveries:
106
107
108
109

Reconnected live stream:
110
111
112
```

The client tracks sequence numbers to avoid processing duplicates.

## 7. Prediction Lifecycle

1. A fan selects a run bucket before an over begins.
2. The backend validates the match, innings and over.
3. Duplicate predictions are rejected.
4. Predictions lock once the over starts.
5. After the over completes, the application calculates the actual runs.
6. The prediction is scored.

Scoring:

| Result | Points |
|---|---:|
| Exact bucket | 10 |
| Adjacent bucket | 3 |
| Two buckets away | 0 |

## 8. AI and Data Grounding

The AI module supports delivery commentary, chat moderation and match-related question answering.

### Commentary
Commentary generation receives delivery information. Optional Gemini integration can generate text, with a local fallback.

### Ask the Match
The application derives supported statistics from stored delivery data. It avoids using an LLM to invent scores or player statistics and refuses unsupported questions.

### Chat Moderation
A deterministic moderation baseline is available, with optional Gemini moderation.

Gemini must be configured and tested separately before claiming provider-backed functionality is active.

## 9. Security

- Passwords are hashed before storage.
- Authentication uses JWT bearer tokens.
- Fan and admin roles are checked on the server.
- Administrator-only simulation is protected.
- Environment secrets are kept outside source control.
- Public signup must not allow users to assign themselves admin privileges.

Production deployments should use a high-entropy JWT secret, HTTPS, restricted CORS origins, input validation, logging and monitoring.

## 10. Deployment Architecture

The recommended deployment separates the frontend and backend.

```text
             Public Internet
                    |
                    v
             Frontend Hosting
              React / Vite
                    |
                 HTTPS
                    |
                    v
             Backend Hosting
             Node.js / Express
                    |
               WebSocket
                    |
                    v
              Persistent DB
                  SQLite
```

The backend requires a persistent runtime because it runs the match simulator and WebSocket server continuously.

The database must be stored on persistent storage. A serverless deployment with an ephemeral filesystem is not appropriate for the current SQLite setup.

## 11. Scaling Strategy

The current application is designed as a single-process demo using SQLite.

At larger scale, potential bottlenecks include:

- WebSocket connection memory.
- Outbound network bandwidth.
- Event-loop pressure.
- Database write throughput.
- Broadcast CPU usage.

A future distributed architecture could use:

- PostgreSQL for persistent match storage and sequence allocation.
- Redis Pub/Sub or Redis Streams for event distribution.
- Multiple WebSocket gateways.
- Backpressure and slow-client handling.
- Connection limits and load shedding.
- CDN delivery for static frontend assets.

The current project does not claim to have completed a 100,000-client load test.

## 12. Current Limitations

- The demo simulator is simulated cricket data, not an official live match feed.
- Official provider integration currently displays match summaries; ball-by-ball normalization requires additional provider integration.
- Gemini functionality is optional and must be verified with an API key.
- The current WebSocket deployment is single-process.
- Large-scale concurrency requires dedicated load testing and distributed infrastructure.

---

**Project:** Krikbuzz Live
**Challenge:** India AI Open — Round 2
**Category:** Full Stack Developer — Build