# Krikbuzz Live — Testing Guide

## 1. Purpose

This document describes the functional, API, real-time, security and deployment checks for Krikbuzz Live.

Tests must be executed against the running application. A test should only be marked **PASS** after its expected result has been observed.

## 2. Test Environment

| Component | Configuration |
|---|---|
| Frontend | React + Vite |
| Backend | Node.js + Express |
| Database | SQLite |
| Real-time communication | WebSocket |
| Authentication | JWT |
| Browser | Chrome or another modern browser |
| Local frontend | http://localhost:5173 |
| Local backend | http://localhost:4000 |

## 3. Start the Application

Open two CMD terminals.

### Terminal 1 — Backend

```cmd
cd /d "D:\Development\India AI\krikbuzz-live-local\krikbuzz-live"
npm run start --workspace server
```

Expected: Backend starts without a fatal error and reports its listening address.

### Terminal 2 — Frontend

```cmd
cd /d "D:\Development\India AI\krikbuzz-live-local\krikbuzz-live"
npm run dev --workspace client
```

Open:

```text
http://localhost:5173
```

## 4. Functional Test Cases

| ID | Test | Expected Result | Status |
|---|---|---|---|
| F01 | Open dashboard | Dashboard loads without a fatal frontend error | Pending |
| F02 | View demo match | Match information and score are displayed | Pending |
| F03 | View ball feed | Delivery information is displayed | Pending |
| F04 | Register a new fan | Valid registration creates an account | Pending |
| F05 | Login | Valid credentials authenticate successfully | Pending |
| F06 | Invalid login | Invalid credentials are rejected | Pending |
| F07 | Submit prediction | Valid prediction is saved | Pending |
| F08 | Duplicate prediction | Duplicate prediction is rejected | Pending |
| F09 | View leaderboard | Available ranking information is displayed | Pending |
| F10 | Send fan chat message | Valid message appears in the match chat | Pending |
| F11 | Ask the Match | Supported questions return answers based on available match data | Pending |
| F12 | Responsive layout | Main interface remains usable on mobile and desktop | Pending |

## 5. API Tests

Run these commands in CMD while the backend is running.

### Health check

```cmd
curl http://localhost:4000/api/health
```

Expected: Successful health response.

### Match list

```cmd
curl http://localhost:4000/api/matches
```

Expected: Match data is returned.

### Live actual data

```cmd
curl http://localhost:4000/api/live/actual
```

Expected: Live match data is returned if the endpoint is available.

Record the actual HTTP status and response for each endpoint. Do not mark a test as passed merely because the command executes.

## 6. Real-Time and WebSocket Tests

| ID | Test | Expected Result | Status |
|---|---|---|---|
| R01 | Connect to demo WebSocket | Client establishes a connection | Pending |
| R02 | Receive simulator event | New delivery event reaches connected clients | Pending |
| R03 | Sequence validation | Delivery sequence increases correctly | Pending |
| R04 | Disconnect and reconnect | Client reconnects successfully | Pending |
| R05 | Event replay | Missed stored events are replayed in sequence order | Pending |
| R06 | Duplicate handling | Already processed events are not applied twice | Pending |
| R07 | Multiple browser clients | Connected clients receive live updates | Pending |

## 7. Prediction Tests

- Submit a prediction before the relevant over starts.
- Attempt to submit a duplicate prediction.
- Attempt to submit a prediction after the over has started.
- Verify the prediction result after the over is completed.
- Check leaderboard points against the scoring rules.

Expected scoring:

| Prediction Result | Points |
|---|---:|
| Exact bucket | 10 |
| Adjacent bucket | 3 |
| Two buckets away | 0 |

All results must be verified against the backend response and stored data.

## 8. Security Tests

| ID | Test | Expected Result | Status |
|---|---|---|---|
| S01 | Access protected endpoint without token | Request is rejected where authentication is required | Pending |
| S02 | Login with invalid credentials | Authentication fails | Pending |
| S03 | Fan attempts admin operation | Request is rejected | Pending |
| S04 | Check password storage | Passwords are not stored as plain text | Pending |
| S05 | Check environment files | Actual `.env` is excluded from Git | Pending |
| S06 | Public signup role | User cannot assign themselves an admin role | Pending |
| S07 | Invalid request data | Backend validates or rejects invalid input | Pending |

## 9. AI and Fallback Tests

| ID | Test | Expected Result | Status |
|---|---|---|---|
| A01 | Ask a question supported by stored match data | Answer reflects available data | Pending |
| A02 | Ask an unsupported question | System avoids inventing unsupported statistics | Pending |
| A03 | Test commentary without Gemini configuration | Local fallback works where implemented | Pending |
| A04 | Test optional Gemini integration | Provider response is verified only when a valid key is configured | Not configured / Pending |
| A05 | Test chat moderation | Configured moderation path or local baseline behaves as expected | Pending |

**Important:** Gemini must not be described as active or verified unless a real API request has been tested successfully.

## 10. Production Readiness Checks

Before public deployment:

- [ ] Set a strong production JWT secret.
- [ ] Configure production environment variables.
- [ ] Keep `.env` and database files out of source control.
- [ ] Configure the frontend's production API and WebSocket URLs.
- [ ] Restrict CORS to the intended frontend origin.
- [ ] Use HTTPS and secure production configuration.
- [ ] Confirm persistent database storage.
- [ ] Confirm WebSocket connections work on the deployed backend.
- [ ] Verify signup, login, predictions, chat and match updates on the public URL.
- [ ] Verify logs do not expose secrets or passwords.

## 11. Test Execution Log

Record actual results here after running the tests.

| Date | Test Area | Result | Notes |
|---|---|---|---|
| Not recorded | Functional | Not recorded | Awaiting execution |
| Not recorded | API | Not recorded | Awaiting execution |
| Not recorded | WebSocket | Not recorded | Awaiting execution |
| Not recorded | Predictions | Not recorded | Awaiting execution |
| Not recorded | Security | Not recorded | Awaiting execution |
| Not recorded | AI | Not recorded | Awaiting execution |

## 12. Known Testing Limitations

- The demo match uses simulated cricket events.
- Official provider ball-by-ball integration requires additional verification.
- Gemini integration is optional and must be tested separately.
- Large-scale concurrent WebSocket performance has not been established.
- A 100,000-client load test must not be claimed unless it has actually been performed.

---

**Project:** Krikbuzz Live
**Challenge:** India AI Open — Round 2
**Category:** Full Stack Developer — Build