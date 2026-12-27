# Krikbuzz Live â€” Testing Guide

## 1. Purpose

This document records the functional, API, real-time, security, AI and deployment testing performed for Krikbuzz Live.

A test is marked PASS only when its expected result has been observed. PARTIAL means the feature works with documented limitations. NOT TESTED means no verified execution result is available.

## 2. Test Environment

| Component | Configuration |
|---|---|
| Frontend | React 18 + Vite 6 |
| Backend | Node.js 22 + Express |
| Database | SQLite |
| Real-time communication | WebSocket |
| Authentication | JWT |
| Frontend hosting | Render Static Site |
| Backend hosting | Render Web Service |
| Local frontend | http://localhost:5173 |
| Local test backend | http://localhost:4001 |
| Production frontend | https://krikbuzz-live-client-oq1x.onrender.com |
| Production backend | https://krikbuzz-live-etws.onrender.com |

## 3. Start the Local Application

Run commands from the project root.

### Terminal 1 â€” Backend

```cmd
cd /d "D:\Development\India AI\krikbuzz-live-github"
npm run start
```

For isolated local testing, environment variables can be configured before startup.

### Terminal 2 â€” Frontend

```cmd
cd /d "D:\Development\India AI\krikbuzz-live-github\client"
npm run dev
```

Open:

```text
http://localhost:5173
```

Note: The local test backend previously used port 4001 with a separate SQLite test database.

## 4. Functional Test Cases

| ID | Test | Status | Notes |
|---|---|---|---|
| F01 | Open dashboard | PASS | Main application interface verified |
| F02 | View demo match | PASS | Demo match data returned |
| F03 | View ball feed | PASS | Stored delivery events retrieved |
| F04 | Register a new fan | PASS | Signup returned HTTP 201 |
| F05 | Login | PASS | Login returned HTTP 200 |
| F06 | Invalid login | NOT TESTED | Requires a separate negative test |
| F07 | Submit prediction | PASS | Prediction returned HTTP 201 |
| F08 | Duplicate prediction | NOT TESTED | Requires separate verification |
| F09 | View leaderboard | PASS | Saved prediction appeared in leaderboard |
| F10 | Send fan chat message | PASS | Message saved and retrieved |
| F11 | Ask the Match | PARTIAL | Supported stored-data questions answered |
| F12 | Responsive layout | NOT TESTED | Requires separate device-size verification |

## 5. API Tests

The local backend was tested on port 4001.

| Endpoint | Observed Result | Status |
|---|---|---|
| GET /api/health | HTTP 200 | PASS |
| GET /api/matches | HTTP 200 | PASS |
| GET /api/matches/demo/score | HTTP 200 | PASS |
| GET /api/matches/demo/balls?since=0 | HTTP 200 | PASS |
| POST /api/auth/signup | HTTP 201 | PASS |
| POST /api/auth/login | HTTP 200 | PASS |
| POST /api/matches/demo/predictions | HTTP 201 | PASS |
| GET /api/matches/demo/predictions/mine | Saved prediction returned | PASS |
| GET /api/matches/demo/leaderboard | HTTP 200 | PASS |
| POST /api/matches/demo/chat | Message saved | PASS |
| GET /api/matches/demo/chat | Saved message retrieved | PASS |

Production health endpoint:

```text
https://krikbuzz-live-etws.onrender.com/api/health
```

Observed response:

```json
{"status":"ok"}
```

Production match endpoint also returned the demo match and innings data.

## 6. Real-Time and WebSocket Tests

| ID | Test | Status | Notes |
|---|---|---|---|
| R01 | Connect to demo WebSocket | PASS | Connection established |
| R02 | Receive simulator events | PASS | Ball events observed |
| R03 | Sequence validation | PASS | Sequence numbers observed |
| R04 | Reconnection | PASS | Reconnection established |
| R05 | Event replay | PASS | Event with sequence 201 replayed after requesting events since 200 |
| R06 | Duplicate handling | NOT TESTED | Requires separate client-side verification |
| R07 | Multiple browser clients | NOT TESTED | Requires separate multi-client test |

## 7. Prediction Tests

Verified:
- A valid prediction was submitted successfully.
- The API returned the saved prediction.
- The prediction included match cycle, innings, over and bucket information.
- The leaderboard reflected the submitted prediction.

Observed prediction response:
- Status: HTTP 201
- Prediction status: pending
- Bucket: 6-10
- Match cycle and innings information returned.

Additional cases requiring separate verification:
- Duplicate prediction rejection.
- Submission after the target over starts.
- Final scoring after the over completes.
- Exact and adjacent bucket scoring.

Scoring rules documented by the application:

| Prediction Result | Points |
|---|---:|
| Exact bucket | 10 |
| Adjacent bucket | 3 |
| Two buckets away | 0 |

## 8. Security Tests

| ID | Test | Status | Notes |
|---|---|---|---|
| S01 | Access protected endpoint without token | NOT TESTED | Requires separate test |
| S02 | Login with invalid credentials | NOT TESTED | Requires separate test |
| S03 | Fan attempts admin operation | NOT TESTED | Requires separate test |
| S04 | Check password storage | NOT TESTED | Requires database inspection |
| S05 | Check environment files | PASS | `.env` and database files are ignored by Git |
| S06 | Public signup role protection | NOT TESTED | Requires separate verification |
| S07 | Invalid request data | NOT TESTED | Requires separate negative tests |

Repository checks performed:
- `git status` reported a clean working tree.
- `git ls-files .env server/data client/dist` returned no tracked files.
- `git check-ignore` confirmed `.env`, SQLite data and frontend build output are ignored.
- `git diff --check` completed without errors.

These checks do not constitute a full security audit.

## 9. AI and Fallback Tests

| ID | Test | Status | Notes |
|---|---|---|---|
| A01 | Ask supported stored-data question | PASS | Top scorer, run rate and innings questions answered |
| A02 | Ask unsupported question | PARTIAL | Unsupported calculations are limited |
| A03 | Test without Gemini configuration | PASS | Local deterministic fallback returned answers |
| A04 | Test Gemini integration | NOT CONFIGURED | No successful Gemini API request verified |
| A05 | Test chat moderation | NOT TESTED | Requires dedicated moderation tests |

Important:
The current Ask the Match fallback uses available match data. It should not be described as a fully integrated generative AI service. Gemini remains optional and was not configured during this testing cycle.

## 10. Production Deployment

| Component | Result | Status |
|---|---|---|
| Backend deployment | Render Web Service | PASS |
| Frontend deployment | Render Static Site | PASS |
| Backend health endpoint | HTTP 200 | PASS |
| Production match endpoint | Match data returned | PASS |
| Frontend production build | Vite build successful | PASS |
| Node.js runtime | 22.16.0 | PASS |
| Dependency installation | npm ci successful | PASS |
| WebSocket production verification | Requires separate test | NOT TESTED |
| Persistent SQLite disk | Not available on Render Free | LIMITATION |

### Render Free storage limitation

The backend currently uses SQLite on the service's local filesystem.

Render Free does not support persistent disks. Database contents may be lost after a filesystem reset, redeployment or other service lifecycle event.

The current deployment is intended as a demonstration environment, not a production system requiring durable user data.

## 11. Build and Code Checks

| Check | Result | Status |
|---|---|---|
| Frontend production build | 1,577 modules transformed successfully | PASS |
| Backend JavaScript syntax | All five source files checked | PASS |
| Dependency installation | npm ci successful | PASS |
| Git whitespace validation | git diff --check successful | PASS |
| Git repository status | Clean working tree | PASS |
| Git secret/database exclusion | Verified | PASS |

## 12. Known Testing Limitations

- The demo match uses simulated cricket events.
- Official provider ball-by-ball integration has not been verified in production.
- Gemini integration is optional and not configured.
- The Ask the Match fallback supports a limited set of stored-data questions.
- Persistent SQLite storage is unavailable on the selected Render Free plan.
- Large-scale concurrent WebSocket performance has not been established.
- No 100,000-client load test has been performed.
- Full penetration testing and comprehensive automated test coverage have not been established.

## 13. Test Execution Summary

Testing was performed during the local development and deployment process on 27 December 2026.

| Test Area | Summary |
|---|---|
| Backend startup | Passed |
| API and database operations | Core checks passed |
| Authentication | Signup and login passed |
| Predictions | Submission and retrieval passed |
| Leaderboard | Passed |
| Fan chat | Submission and history passed |
| Ask the Match | Partial, with documented limitations |
| WebSocket | Connection and replay passed locally |
| Frontend build | Passed |
| Production deployment | Frontend and backend deployed |
| Security | Repository hygiene checks passed; full audit not performed |
| Load testing | Not performed |

---

**Project:** Krikbuzz Live
**Challenge:** India AI Open â€” Round 2
**Category:** Full Stack Developer â€” Build
