
import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  Activity, Radio, MessageCircle, Brain, Trophy, Send, Zap,
  ChevronRight, ShieldCheck, Eye, EyeOff, Sun, Moon, RefreshCw
} from "lucide-react";

const API_ORIGIN = (import.meta.env.VITE_API_URL || "").replace(/\/+$/, "");
const API = `${API_ORIGIN}/api`;

const WS = import.meta.env.VITE_WS_URL ||
  `${location.protocol === "https:" ? "wss" : "ws"}://${location.host}/ws`;

async function request(path, opts = {}) {
  const token = localStorage.getItem("kb_token");
  const res = await fetch(API + path, {
    ...opts,
    headers: {
      "content-type": "application/json",
      ...(token ? { authorization: "Bearer " + token } : {}),
      ...(opts.headers || {})
    }
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || "Request failed");
  return data;
}

function getLegalBalls(overs = "0.0") {
  const [whole, part] = String(overs).split(".");
  return Number(whole || 0) * 6 + Number(part || 0);
}

function bucketFor(runs) {
  if (runs <= 5) return "0-5";
  if (runs <= 10) return "6-10";
  return "11+";
}

export default function App() {
  const [match, setMatch] = useState(null);
  const [score, setScore] = useState({
    runs: 0, wickets: 0, overs: "0.0",
    runRate: 0, batters: []
  });

  const [balls, setBalls] = useState([]);
  const [online, setOnline] = useState(false);
  const [tab, setTab] = useState("commentary");

  const [user, setUser] = useState(() => {
    try {
      return JSON.parse(localStorage.getItem("kb_user"));
    } catch {
      return null;
    }
  });

  const [authOpen, setAuthOpen] = useState(false);
  const [authMode, setAuthMode] = useState("login");
  const [showPassword, setShowPassword] = useState(false);
  const [authBusy, setAuthBusy] = useState(false);
  const [authForm, setAuthForm] = useState({
    name: "", email: "", password: ""
  });

  const [chat, setChat] = useState([]);
  const [chatText, setChatText] = useState("");
  const [question, setQuestion] = useState("What is the current score?");
  const [answer, setAnswer] = useState("");
  const [aiProvider, setAiProvider] = useState("");
  const [aiBusy, setAiBusy] = useState(false);

  const [prediction, setPrediction] = useState("0-5");
  const [myPredictions, setMyPredictions] = useState([]);
  const [leaderboard, setLeaderboard] = useState([]);

  const [actualMatches, setActualMatches] = useState([]);
  const [providerNote, setProviderNote] = useState("");

  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const [theme, setTheme] = useState(() =>
    localStorage.getItem("kb_theme") || "dark"
  );

  const lastSeq = useRef(0);
  const socket = useRef(null);
  const reconnectTimer = useRef(null);

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    localStorage.setItem("kb_theme", theme);
  }, [theme]);

  const legalBalls = getLegalBalls(score.overs);
  const completedOvers = Math.floor(legalBalls / 6);
  const ballsInCurrentOver = legalBalls % 6;

  const predictionOver = completedOvers +
    (ballsInCurrentOver === 0 ? 0 : 1);

  const displayedOver = predictionOver + 1;
  const currentInnings = score.innings || match?.innings || 1;

  const battingTeam = currentInnings === 1
    ? match?.team_a || "India"
    : match?.team_b || "Australia";

  const bowlingTeam = currentInnings === 1
    ? match?.team_b || "Australia"
    : match?.team_a || "India";

  const recent = useMemo(
    () => [...balls].reverse(),
    [balls]
  );

  // ============================================
  // LOAD MATCH DATA
  // ============================================

  async function loadPredictions() {
    if (!user) {
      setMyPredictions([]);
      return;
    }

    try {
      const data = await request(
        "/matches/demo/predictions/mine"
      );
      setMyPredictions(data.predictions || []);
    } catch (e) {
      if (e.message !== "Authentication required") {
        console.warn("Prediction history:", e.message);
      }
    }
  }

  async function loadLeaderboard() {
    try {
      const data = await request("/matches/demo/leaderboard");
      setLeaderboard(data.leaderboard || []);
    } catch (e) {
      console.warn("Leaderboard:", e.message);
    }
  }

  async function load() {
    try {
      const m = await request("/matches");
      const chosen = m.matches.find(x => x.id === "demo");

      setMatch(chosen);
      if (chosen?.score) setScore(chosen.score);

      const b = await request("/matches/demo/balls?since=0");
      setBalls(b.balls.slice(-80));
      lastSeq.current = b.balls.at(-1)?.seq || 0;

      const c = await request("/matches/demo/chat");
      setChat(c.messages || []);

      await loadLeaderboard();
      await loadPredictions();

      const live = await request("/live/actual");
      setActualMatches(live.matches || []);
      setProviderNote(live.message || live.error || "");
    } catch (e) {
      setError(e.message);
    }
  }

  useEffect(() => {
    load();
  }, []);

  useEffect(() => {
    loadPredictions();
  }, [user]);

  // ============================================
  // WEBSOCKET AND RECONNECT
  // ============================================

  useEffect(() => {
    if (!match) return;

    let active = true;

    const connect = () => {
      if (!active) return;

      const ws = new WebSocket(
        `${WS}?matchId=demo&since=${lastSeq.current}`
      );

      socket.current = ws;

      ws.onopen = () => setOnline(true);

      ws.onclose = () => {
        setOnline(false);

        if (active) {
          reconnectTimer.current = setTimeout(connect, 1500);
        }
      };

      ws.onerror = () => ws.close();

      ws.onmessage = event => {
        try {
          const msg = JSON.parse(event.data);

          if (msg.type === "ball") {
            if (msg.seq <= lastSeq.current) return;

            lastSeq.current = msg.seq;

            setBalls(prev => [...prev, msg].slice(-80));

            if (msg.score) setScore(msg.score);

            loadLeaderboard();
            loadPredictions();
          }

          if (msg.type === "commentary_update") {
            setBalls(prev =>
              prev.map(b =>
                b.seq === msg.seq
                  ? { ...b, commentary: msg.commentary }
                  : b
              )
            );
          }

          if (msg.type === "chat") {
            setChat(prev =>
              [...prev, msg.message].slice(-50)
            );
          }

          if (
            ["innings_break", "innings_start",
             "match_result", "new_cycle"].includes(msg.type)
          ) {
            request("/matches/demo/score")
              .then(data => {
                setMatch(data.match);
                setScore(data.score);
              })
              .then(load)
              .catch(e => setError(e.message));

            if (msg.type === "match_result") {
              setNotice(msg.result || "Match completed.");
            }
          }
        } catch (e) {
          console.error("WebSocket message error:", e);
        }
      };
    };

    connect();

    return () => {
      active = false;
      clearTimeout(reconnectTimer.current);
      socket.current?.close();
    };
  }, [!!match]);

  // ============================================
  // AUTHENTICATION
  // ============================================

  async function authenticate(e) {
    e.preventDefault();

    if (authBusy) return;

    setAuthBusy(true);
    setError("");

    try {
      const data = await request(
        "/auth/" + authMode,
        {
          method: "POST",
          body: JSON.stringify(authForm)
        }
      );

      localStorage.setItem("kb_token", data.token);
      localStorage.setItem("kb_user", JSON.stringify(data.user));

      setUser(data.user);
      setAuthOpen(false);
      setAuthForm({ name: "", email: "", password: "" });
      setShowPassword(false);

      setNotice(
        authMode === "login"
          ? "Welcome back!"
          : "Your fan account has been created."
      );
    } catch (e) {
      setError(e.message);
    } finally {
      setAuthBusy(false);
    }
  }

  function logout() {
    localStorage.removeItem("kb_token");
    localStorage.removeItem("kb_user");
    setUser(null);
    setMyPredictions([]);
    setNotice("You have signed out.");
  }

  // ============================================
  // CHAT
  // ============================================

  async function sendChat(e) {
    e.preventDefault();

    if (!chatText.trim()) return;

    if (!user) {
      setAuthOpen(true);
      return;
    }

    setBusy(true);

    try {
      await request("/matches/demo/chat", {
        method: "POST",
        body: JSON.stringify({ text: chatText })
      });

      setChatText("");
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }

  // ============================================
  // AI MATCH ASSISTANT
  // ============================================

  async function ask(e) {
    e.preventDefault();

    if (!question.trim()) return;

    setAiBusy(true);
    setAnswer("");
    setAiProvider("");

    try {
      const data = await request("/matches/demo/ask", {
        method: "POST",
        body: JSON.stringify({ question })
      });

      setAnswer(data.answer);
      setAiProvider(data.provider || "fallback");
    } catch (e) {
      setError(e.message);
    } finally {
      setAiBusy(false);
    }
  }

  // ============================================
  // PREDICTION
  // ============================================

  async function predict() {
    if (!user) {
      setAuthOpen(true);
      return;
    }

    setBusy(true);

    try {
      const data = await request(
        "/matches/demo/predictions",
        {
          method: "POST",
          body: JSON.stringify({
            innings: currentInnings,
            over: predictionOver,
            bucket: prediction
          })
        }
      );

      setNotice(
        `Prediction locked for ${battingTeam}, over ${displayedOver}: ${prediction}.`
      );

      await loadPredictions();
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }

  // ============================================
  // OVER-WISE SCORECARD
  // ============================================

  const overSummary = useMemo(() => {
    const groups = new Map();

    for (const ball of balls) {
      if (Number(ball.innings) !== currentInnings) continue;

      const key = Number(ball.over_number || 0);

      if (!groups.has(key)) {
        groups.set(key, {
          over: key,
          runs: 0,
          wickets: 0,
          deliveries: [],
          legalBalls: 0
        });
      }

      const item = groups.get(key);

      item.runs += Number(ball.total_runs || 0);
      item.wickets += Number(ball.wicket || 0);
      item.legalBalls += Number(ball.legal || 0);

      item.deliveries.push(
        ball.wicket
          ? "W"
          : Number(ball.total_runs) === 0
            ? "•"
            : String(ball.total_runs)
      );
    }

    return [...groups.values()].sort(
      (a, b) => a.over - b.over
    );
  }, [balls, currentInnings]);

  // ============================================
  // PREDICTION RESULT DISPLAY
  // ============================================

  function predictionLabel(item) {
    if (item.status === "pending") return "PENDING";
    if (item.points > 0) return "WON";
    return "LOST";
  }

  function predictionClass(item) {
    if (item.status === "pending") return "pending";
    return item.points > 0 ? "won" : "lost";
  }

  return (
    <div className="app">
      <header className="topbar">
        <div className="brand">
          <div className="brandmark">
            <Activity size={21} />
          </div>
          <div>
            <b>KRIKBUZZ <span>LIVE</span></b>
            <small>THE GAME NEVER STOPS</small>
          </div>
        </div>

        <div className="topright">
          <div className={"livepill " + (online ? "" : "offline")}>
            <i />
            {online ? "LIVE CONNECTION" : "RECONNECTING"}
          </div>

          <button
            className="theme-toggle"
            onClick={() =>
              setTheme(theme === "dark" ? "light" : "dark")
            }
            title="Switch theme"
            aria-label="Switch day or night mode"
          >
            {theme === "dark" ? <Sun size={17} /> : <Moon size={17} />}
          </button>

          {user ? (
            <button className="userchip" onClick={logout}>
              {user.name} · Sign out
            </button>
          ) : (
            <button
              className="signin"
              onClick={() => setAuthOpen(true)}
            >
              Sign in
            </button>
          )}
        </div>
      </header>

      <main>
        <div className="eyebrow">
          <span>INDIA AI OPEN</span>
          <span className="dot" />
          ALWAYS-ON DEMO MATCH
          <span className="source">SIMULATED DATA</span>
        </div>

        <section className="hero">
          <div className="matchmeta">
            <span className="livebadge"><i /> LIVE</span>
            <span>
              DEMO MATCH · INNINGS {currentInnings}
            </span>
            <span className="matchid">MATCH ID: DEMO</span>
          </div>

          <div className="teams">
            <div className="team">
              <div className="flag india">IND</div>
              <div>
                <h2>{match?.team_a || "India"}</h2>
                <small>HOME</small>
              </div>
            </div>

            <div className="scoreblock">
              <div className="score">
                {score.runs}
                <span>/{score.wickets}</span>
              </div>
              <div className="overs">({score.overs} Overs)</div>
              <small className="targetline">
                {score.target
                  ? `Target ${score.target} · Need ${score.runsRequired ?? 0}`
                  : "First innings"}
              </small>
            </div>

            <div className="team right">
              <div>
                <h2>{match?.team_b || "Australia"}</h2>
                <small>AWAY</small>
              </div>
              <div className="flag aus">AUS</div>
            </div>
          </div>

          <div className="matchfoot">
            <span><b>CRR</b> {score.runRate ?? 0}</span>
            <span><b>STATUS</b> {match?.status || "Loading"}</span>
            <span>
              <b>LAST BALL</b>{" "}
              {balls.at(-1)?.total_runs ?? "—"} run(s)
            </span>
          </div>
        </section>

        <section className="statgrid">
          <div className="stat">
            <small>RUN RATE</small>
            <strong>{score.runRate ?? 0}</strong>
            <span>Runs per over</span>
          </div>

          <div className="stat">
            <small>LEGAL BALLS</small>
            <strong>{legalBalls}</strong>
            <span>Deliveries counted</span>
          </div>

          <div className="stat">
            <small>BOUNDARIES</small>
            <strong>
              {balls.filter(
                b => b.runs === 4 || b.runs === 6
              ).length}
            </strong>
            <span>Loaded feed</span>
          </div>

          <div className="stat">
            <small>LIVE FANS</small>
            <strong>{online ? "01" : "—"}</strong>
            <span>This browser connection</span>
          </div>
        </section>

        <div className="contentgrid">
          <section className="panel mainpanel">
            <div className="panelhead">
              <div>
                <span className="kicker">MATCH CENTRE</span>
                <h3>Live action</h3>
              </div>
              <span className="updated">
                <span className="pulse" /> UPDATING LIVE
              </span>
            </div>

            <div className="tabs">
              <button
                className={tab === "commentary" ? "active" : ""}
                onClick={() => setTab("commentary")}
              >
                <Radio size={15} /> Commentary
              </button>

              <button
                className={tab === "scorecard" ? "active" : ""}
                onClick={() => setTab("scorecard")}
              >
                <Activity size={15} /> Scorecard
              </button>

              <button
                className={tab === "overs" ? "active" : ""}
                onClick={() => setTab("overs")}
              >
                <Zap size={15} /> Overs
              </button>

              <button
                className={tab === "chat" ? "active" : ""}
                onClick={() => setTab("chat")}
              >
                <MessageCircle size={15} /> Fan chat
              </button>
            </div>

            {tab === "commentary" && (
              <div className="feed">
                {recent.map(b => (
                  <div className="ballrow" key={b.id || b.seq}>
                    <div className="ballnum">
                      {Number(b.over_number) + 1}.{b.ball_number}
                    </div>

                    <div className="ballcontent">
                      <b>
                        {b.batter}
                        <span> · {b.bowler}</span>
                      </b>
                      <p>{b.commentary || "Delivery recorded."}</p>
                    </div>

                    <div className={
                      "runpill " +
                      (b.wicket
                        ? "wicket"
                        : b.total_runs === 4 || b.total_runs === 6
                          ? "boundary"
                          : "")
                    }>
                      {b.wicket
                        ? "W"
                        : b.total_runs === 0
                          ? "•"
                          : b.total_runs}
                    </div>
                  </div>
                ))}

                {!balls.length && (
                  <div className="empty">
                    Waiting for the first delivery…
                  </div>
                )}
              </div>
            )}

            {tab === "scorecard" && (
              <div className="scoretable">
                <div className="tabletitle">
                  BATTING · {battingTeam.toUpperCase()} · INNINGS {currentInnings}
                </div>

                <div className="tablehead">
                  <span>BATTER</span>
                  <span>RUNS</span>
                  <span>BALLS</span>
                </div>

                {score.batters?.map(p => (
                  <div className="tablerow" key={p.name}>
                    <b>{p.name}</b>
                    <strong>{p.runs}</strong>
                    <span>{p.balls}</span>
                  </div>
                ))}

                {!score.batters?.length && (
                  <div className="empty">
                    No batting data available yet.
                  </div>
                )}
              </div>
            )}

            {tab === "overs" && (
              <div className="overs-panel">
                <div className="tabletitle">
                  OVER-BY-OVER · {battingTeam.toUpperCase()}
                </div>

                {overSummary.length ? (
                  overSummary.map(item => (
                    <div className="over-card" key={item.over}>
                      <div className="over-card-head">
                        <b>Over {item.over + 1}</b>
                        <strong>
                          {item.runs} runs · {item.wickets} wickets
                        </strong>
                      </div>

                      <div className="over-balls">
                        {item.deliveries.map((delivery, i) => (
                          <span
                            key={i}
                            className={
                              delivery === "W"
                                ? "delivery wicket"
                                : delivery === "4" || delivery === "6"
                                  ? "delivery boundary"
                                  : "delivery"
                            }
                          >
                            {delivery}
                          </span>
                        ))}
                      </div>
                    </div>
                  ))
                ) : (
                  <div className="empty">
                    Waiting for over data…
                  </div>
                )}

                <small className="score-note">
                  Over summary is based on deliveries currently loaded in the live feed.
                </small>
              </div>
            )}

            {tab === "chat" && (
              <div className="chatpanel">
                <div className="chatlist">
                  {chat.map(m => (
                    <div className="chatmsg" key={m.id}>
                      <b>{m.name}</b>
                      <p>{m.text}</p>
                    </div>
                  ))}

                  {!chat.length && (
                    <div className="empty">
                      Be the first fan to start the conversation.
                    </div>
                  )}
                </div>

                <form onSubmit={sendChat} className="chatinput">
                  <input
                    aria-label="Write a fan message"
                    value={chatText}
                    onChange={e => setChatText(e.target.value)}
                    placeholder={
                      user
                        ? "Share your match reaction…"
                        : "Sign in to join the chat"
                    }
                  />
                  <button disabled={busy} aria-label="Send message">
                    <Send size={17} />
                  </button>
                </form>

                <small>
                  Community guidelines apply · 5 messages per 10 seconds
                </small>
              </div>
            )}
          </section>

          <aside className="sidecol">
            <section className="panel prediction">
              <div className="sidehead">
                <div className="sideicon"><Zap size={17} /></div>
                <div>
                  <span className="kicker">PLAY ALONG</span>
                  <h3>Over predictor</h3>
                </div>
              </div>

              <p>
                How many runs will {battingTeam} score in over{" "}
                <b>{displayedOver}</b>?
              </p>

              <div className="buckets">
                {["0-5", "6-10", "11+"].map(v => (
                  <button
                    key={v}
                    className={prediction === v ? "selected" : ""}
                    onClick={() => setPrediction(v)}
                  >
                    {v}
                  </button>
                ))}
              </div>

              <button
                className="primary"
                onClick={predict}
                disabled={busy}
              >
                {busy ? "Submitting…" : "Lock prediction"}
                <ChevronRight size={16} />
              </button>

              <small>
                10 pts exact · 3 pts adjacent · Locks at over start
              </small>
            </section>

            <section className="panel prediction-history">
              <div className="sidehead">
                <div className="sideicon gold">
                  <Trophy size={17} />
                </div>
                <div>
                  <span className="kicker">YOUR PERFORMANCE</span>
                  <h3>My predictions</h3>
                </div>
              </div>

              {!user ? (
                <div className="empty small">
                  Sign in to view your prediction results.
                </div>
              ) : myPredictions.length ? (
                myPredictions.slice(0, 8).map(item => (
                  <div className="prediction-row" key={item.id}>
                    <div>
                      <b>Innings {item.innings} · Over {item.displayedOver}</b>
                      <small>
                        Pick: {item.bucket}
                        {item.status !== "pending"
                          ? ` · ${item.points} points`
                          : ""}
                      </small>
                    </div>

                    <span className={
                      "prediction-status " + predictionClass(item)
                    }>
                      {predictionLabel(item)}
                    </span>
                  </div>
                ))
              ) : (
                <div className="empty small">
                  Your predictions will appear here.
                </div>
              )}

              <button
                className="subtle-button"
                onClick={loadPredictions}
              >
                <RefreshCw size={14} /> Refresh results
              </button>
            </section>

            <section className="panel ask">
              <div className="sidehead">
                <div className="sideicon purple">
                  <Brain size={17} />
                </div>
                <div>
                  <span className="kicker">AI MATCH ASSISTANT</span>
                  <h3>Ask the match</h3>
                </div>
              </div>

              <form onSubmit={ask}>
                <input
                  value={question}
                  onChange={e => setQuestion(e.target.value)}
                  aria-label="Ask a question about this match"
                  placeholder="Ask about the match…"
                />

                <button className="askbtn" disabled={aiBusy}>
                  {aiBusy ? "…" : <Send size={15} />}
                </button>
              </form>

              {answer && (
                <div className="answer">
                  {answer}
                  <small className="ai-provider">
                    {aiProvider === "gemini"
                      ? "Powered by Gemini"
                      : "Grounded fallback assistant"}
                  </small>
                </div>
              )}

              <small>
                Answers are grounded in stored match data.
              </small>
            </section>

            <section className="panel leaderboard">
              <div className="sidehead">
                <div className="sideicon gold">
                  <Trophy size={17} />
                </div>
                <div>
                  <span className="kicker">FAN RANKINGS</span>
                  <h3>Leaderboard</h3>
                </div>
              </div>

              {leaderboard.length ? (
                leaderboard.slice(0, 5).map((p, i) => (
                  <div className="rankrow" key={p.user_id || p.id}>
                    <span className="rank">
                      {String(p.rank || i + 1).padStart(2, "0")}
                    </span>
                    <b>{p.name}</b>
                    <strong>
                      {p.points} <small>PTS</small>
                    </strong>
                  </div>
                ))
              ) : (
                <div className="empty small">
                  Predictions will appear here.
                </div>
              )}
            </section>

            <section className="panel actual">
              <div className="sidehead">
                <div className="sideicon"><Radio size={17} /></div>
                <div>
                  <span className="kicker">OFFICIAL FEED</span>
                  <h3>Live cricket</h3>
                </div>
              </div>

              {actualMatches.length ? (
                actualMatches.slice(0, 4).map(m => (
                  <div className="actualrow" key={m.id}>
                    <b>{m.name}</b>
                    <span>{m.status}</span>
                    {m.score?.slice?.(0, 2).map((s, i) => (
                      <small key={i}>
                        {s.inning || s.team}: {s.r}/{s.w} ({s.o})
                      </small>
                    ))}
                  </div>
                ))
              ) : (
                <div className="actualnote">
                  {providerNote ||
                    "Configure a licensed cricket API key to load actual matches."}
                </div>
              )}
            </section>
          </aside>
        </div>

        {error && (
          <div className="toast error" role="alert">
            {error}
            <button onClick={() => setError("")}>×</button>
          </div>
        )}

        {notice && (
          <div className="toast success" role="status">
            {notice}
            <button onClick={() => setNotice("")}>×</button>
          </div>
        )}

        <footer>
          <div className="brand mini">
            <div className="brandmark"><Activity size={16} /></div>
            <b>KRIKBUZZ <span>LIVE</span></b>
          </div>

          <span>
            Built for India AI Open · Demo data is simulated, not official live scores.
          </span>

          <span><ShieldCheck size={14} /> Secure match experience</span>
        </footer>
      </main>

      {authOpen && (
        <div
          className="modalback"
          onClick={() => !authBusy && setAuthOpen(false)}
        >
          <form
            className="modal"
            onSubmit={authenticate}
            onClick={e => e.stopPropagation()}
          >
            <button
              type="button"
              className="close"
              onClick={() => setAuthOpen(false)}
              disabled={authBusy}
            >
              ×
            </button>

            <span className="kicker">JOIN THE CROWD</span>

            <h2>
              {authMode === "login"
                ? "Welcome back"
                : "Create your fan account"}
            </h2>

            {authMode === "signup" && (
              <input
                placeholder="Your name"
                autoComplete="name"
                required
                maxLength={60}
                value={authForm.name}
                onChange={e =>
                  setAuthForm({ ...authForm, name: e.target.value })
                }
              />
            )}

            <input
              type="email"
              placeholder="Email address"
              autoComplete="email"
              required
              value={authForm.email}
              onChange={e =>
                setAuthForm({ ...authForm, email: e.target.value })
              }
            />

            <div className="password-field">
              <input
                type={showPassword ? "text" : "password"}
                placeholder="Password (8+ characters)"
                autoComplete={
                  authMode === "login"
                    ? "current-password"
                    : "new-password"
                }
                minLength={8}
                maxLength={128}
                required
                value={authForm.password}
                onChange={e =>
                  setAuthForm({
                    ...authForm,
                    password: e.target.value
                  })
                }
              />

              <button
                type="button"
                className="password-toggle"
                onClick={() => setShowPassword(v => !v)}
                aria-label={
                  showPassword ? "Hide password" : "Show password"
                }
              >
                {showPassword
                  ? <EyeOff size={18} />
                  : <Eye size={18} />}
              </button>
            </div>

            <button
              className="primary"
              type="submit"
              disabled={authBusy}
            >
              {authBusy
                ? "Please wait…"
                : authMode === "login"
                  ? "Sign in"
                  : "Create account"}
            </button>

            <p className="auth-switch">
              {authMode === "login"
                ? "New here? "
                : "Already registered? "}

              <button
                type="button"
                onClick={() => {
                  setAuthMode(
                    authMode === "login" ? "signup" : "login"
                  );
                  setShowPassword(false);
                  setError("");
                }}
              >
                {authMode === "login"
                  ? "Create an account"
                  : "Sign in"}
              </button>
            </p>

            <small className="auth-note">
              Passwords are securely hashed by the server.
            </small>
          </form>
        </div>
      )}
    </div>
  );
}
