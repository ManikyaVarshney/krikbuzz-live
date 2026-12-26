
import { randomUUID } from "node:crypto";
import { db } from "./db.js";
import { commentaryFor } from "./ai.js";

const battingTeams = {
  India: [
    "Rohit Sharma",
    "Virat Kohli",
    "Shubman Gill",
    "Suryakumar Yadav",
    "KL Rahul",
    "Hardik Pandya",
    "Ravindra Jadeja",
    "Rishabh Pant",
    "Axar Patel",
    "Jasprit Bumrah",
    "Mohammed Siraj"
  ],
  Australia: [
    "Travis Head",
    "David Warner",
    "Steve Smith",
    "Marnus Labuschagne",
    "Glenn Maxwell",
    "Mitchell Marsh",
    "Alex Carey",
    "Pat Cummins",
    "Mitchell Starc",
    "Josh Hazlewood",
    "Adam Zampa"
  ]
};

const bowlingTeams = {
  India: [
    "Jasprit Bumrah",
    "Mohammed Siraj",
    "Ravindra Jadeja",
    "Hardik Pandya",
    "Axar Patel"
  ],
  Australia: [
    "Pat Cummins",
    "Mitchell Starc",
    "Josh Hazlewood",
    "Adam Zampa",
    "Glenn Maxwell"
  ]
};

const pick = array => array[Math.floor(Math.random() * array.length)];

const outcome = () => {
  const n = Math.random();

  if (n < 0.04) return { runs: 0, extras: 0, wicket: 1, legal: 1 };
  if (n < 0.18) return { runs: 0, extras: 0, wicket: 0, legal: 1 };
  if (n < 0.48) return { runs: 1, extras: 0, wicket: 0, legal: 1 };
  if (n < 0.63) return { runs: 2, extras: 0, wicket: 0, legal: 1 };
  if (n < 0.68) return { runs: 3, extras: 0, wicket: 0, legal: 1 };
  if (n < 0.85) return { runs: 4, extras: 0, wicket: 0, legal: 1 };
  if (n < 0.92) return { runs: 6, extras: 0, wicket: 0, legal: 1 };

  return { runs: 0, extras: 1, wicket: 0, legal: 0 };
};

function inningsScore(matchId, cycle, innings) {
  const rows = db.prepare(`
    SELECT * FROM balls
    WHERE match_id = ? AND match_cycle = ? AND innings = ?
    ORDER BY seq
  `).all(matchId, cycle, innings);

  const total = rows.reduce((score, ball) => ({
    runs: score.runs + ball.total_runs,
    wickets: score.wickets + ball.wicket,
    legal: score.legal + ball.legal
  }), { runs: 0, wickets: 0, legal: 0 });

  const batters = {};

  rows.forEach(ball => {
    if (!batters[ball.batter]) {
      batters[ball.batter] = {
        name: ball.batter,
        runs: 0,
        balls: 0
      };
    }

    batters[ball.batter].runs += ball.runs;
    batters[ball.batter].balls += ball.legal;
  });

  return {
    ...total,
    overs: `${Math.floor(total.legal / 6)}.${total.legal % 6}`,
    runRate: total.legal
      ? Number((total.runs / (total.legal / 6)).toFixed(2))
      : 0,
    batters: Object.values(batters).sort((a, b) => b.runs - a.runs)
  };
}

export function scoreFor(matchId) {
  const match = db.prepare(
    "SELECT * FROM matches WHERE id = ?"
  ).get(matchId);

  if (!match) {
    return {
      runs: 0,
      wickets: 0,
      legal: 0,
      overs: "0.0",
      runRate: 0,
      batters: []
    };
  }

  const cycle = match.current_cycle || 1;
  const innings = match.innings || 1;

  const first = inningsScore(matchId, cycle, 1);
  const second = inningsScore(matchId, cycle, 2);
  const current = innings === 1 ? first : second;

  const target = innings === 2 ? first.runs + 1 : null;
  const runsRequired = target === null
    ? null
    : Math.max(0, target - second.runs);

  return {
    ...current,
    innings,
    currentCycle: cycle,
    status: match.status,
    target,
    runsRequired,
    ballsRemaining: Math.max(0, 120 - current.legal),
    innings1: first,
    innings2: second
  };
}

function scorePredictions(matchId, cycle, innings, overNumber) {
  const runs = db.prepare(`
    SELECT COALESCE(SUM(total_runs), 0) AS n
    FROM balls
    WHERE match_id = ? AND match_cycle = ?
      AND innings = ? AND over_number = ?
  `).get(matchId, cycle, innings, overNumber).n;

  const actual = runs <= 5 ? "0-5" : runs <= 10 ? "6-10" : "11+";

  const rows = db.prepare(`
    SELECT * FROM predictions
    WHERE match_id = ? AND match_cycle = ?
      AND innings = ? AND over_number = ? AND scored = 0
  `).all(matchId, cycle, innings, overNumber);

  const rank = { "0-5": 0, "6-10": 1, "11+": 2 };

  const update = db.prepare(
    "UPDATE predictions SET points = ?, scored = 1 WHERE id = ?"
  );

  rows.forEach(prediction => {
    const difference = Math.abs(
      rank[prediction.bucket] - rank[actual]
    );

    update.run(
      difference === 0 ? 10 : difference === 1 ? 3 : 0,
      prediction.id
    );
  });
}

function finishCurrentOver(matchId, cycle, innings) {
  const lastBall = db.prepare(`
    SELECT over_number
    FROM balls
    WHERE match_id = ?
      AND match_cycle = ?
      AND innings = ?
    ORDER BY seq DESC
    LIMIT 1
  `).get(matchId, cycle, innings);

  if (lastBall) {
    scorePredictions(
      matchId,
      cycle,
      innings,
      lastBall.over_number
    );
  }
}

function inningsComplete(score) {
  return score.legal >= 120 || score.wickets >= 10;
}

function makeCommentary(ball) {
  if (ball.wicket) return `${ball.batter}: A wicket falls.`;
  if (ball.total_runs === 6) return `${ball.batter}: That is a six!`;
  if (ball.total_runs === 4) return `${ball.batter}: A boundary for four!`;
  if (ball.total_runs === 0) return `${ball.batter}: A dot ball.`;

  return `${ball.batter}: ${ball.total_runs} run(s) from the delivery.`;
}

export async function createBall(matchId, broadcast = () => { }) {
  const match = db.prepare(
    "SELECT * FROM matches WHERE id = ?"
  ).get(matchId);

  if (!match || match.status !== "live") return null;

  const cycle = match.current_cycle || 1;
  const innings = match.innings || 1;

  const score = inningsScore(matchId, cycle, innings);

  if (inningsComplete(score)) return null;

  const last = db.prepare(`
    SELECT seq FROM balls
    WHERE match_id = ?
    ORDER BY seq DESC LIMIT 1
  `).get(matchId);

  const seq = (last?.seq || 0) + 1;
  const over_number = Math.floor(score.legal / 6);
  const ball_number = (score.legal % 6) + 1;

  const battingTeam = innings === 1 ? match.team_a : match.team_b;
  const bowlingTeam = innings === 1 ? match.team_b : match.team_a;

  const result = outcome();

  const ball = {
    id: randomUUID(),
    match_id: matchId,
    match_cycle: cycle,
    seq,
    innings,
    over_number,
    ball_number,
    batter: pick(battingTeams[battingTeam] || battingTeams.India),
    bowler: pick(bowlingTeams[bowlingTeam] || bowlingTeams.Australia),
    ...result,
    total_runs: result.runs + result.extras,
    created_at: new Date().toISOString()
  };

  ball.commentary = makeCommentary(ball);

  db.prepare(`
    INSERT INTO balls (
      id, match_id, seq, innings, over_number, ball_number,
      batter, bowler, runs, extras, total_runs, wicket, legal,
      commentary, created_at, match_cycle
    )
    VALUES (
      @id, @match_id, @seq, @innings, @over_number, @ball_number,
      @batter, @bowler, @runs, @extras, @total_runs, @wicket, @legal,
      @commentary, @created_at, @match_cycle
    )
  `).run(ball);

  // Score the previous over when the next over begins.
  // A wide or no-ball can be the first delivery of a new over.
  if (ball.ball_number === 1 && ball.over_number > 0) {
    scorePredictions(
      matchId,
      cycle,
      innings,
      ball.over_number - 1
    );
  }


  const event = {
    ...ball,
    type: "ball",
    score: scoreFor(matchId)
  };

  // AI commentary runs in the background; it never delays the ball.
  commentaryFor(ball)
    .then(commentary => {
      if (!commentary || commentary === ball.commentary) return;

      db.prepare(
        "UPDATE balls SET commentary = ? WHERE match_id = ? AND seq = ?"
      ).run(commentary, matchId, seq);

      broadcast(matchId, {
        type: "commentary_update",
        seq,
        commentary
      });
    })
    .catch(error => console.error("Commentary error:", error));

  return event;
}

function getResult(match) {
  const cycle = match.current_cycle || 1;
  const first = inningsScore(match.id, cycle, 1);
  const second = inningsScore(match.id, cycle, 2);
  const target = first.runs + 1;

  if (second.runs >= target) {
    return `${match.team_b} won by ${10 - second.wickets} wickets.`;
  }

  if (second.runs === first.runs) {
    return "The match is tied.";
  }

  return `${match.team_a} won by ${first.runs - second.runs} runs.`;
}

export function startSimulator(broadcast) {
  const interval = Math.max(
    1000,
    Number(process.env.SIMULATOR_INTERVAL_MS || 2500)
  );

  let transitionAt = 0;
  let running = false;

  const tick = async () => {
    if (running) return;
    running = true;

    try {
      const match = db.prepare(
        "SELECT * FROM matches WHERE id = 'demo'"
      ).get();

      if (!match) return;

      const cycle = match.current_cycle || 1;
      const innings = match.innings || 1;
      const now = Date.now();

      if (match.status === "innings_break") {
        if (now >= transitionAt) {
          db.prepare(`
            UPDATE matches
            SET innings = 2, status = 'live'
            WHERE id = 'demo'
          `).run();

          transitionAt = 0;

          broadcast("demo", {
            type: "innings_start",
            innings: 2,
            cycle,
            target: inningsScore("demo", cycle, 1).runs + 1
          });
        }

        return;
      }

      if (match.status === "completed") {
        if (now >= transitionAt) {
          db.prepare(`
            UPDATE matches
            SET current_cycle = current_cycle + 1,
                innings = 1,
                status = 'live'
            WHERE id = 'demo'
          `).run();

          transitionAt = 0;

          broadcast("demo", {
            type: "new_cycle",
            cycle: cycle + 1,
            innings: 1
          });
        }

        return;
      }

      const score = inningsScore("demo", cycle, innings);

      // Check whether the chasing team has reached its target.
      const firstInningsScore = inningsScore("demo", cycle, 1);
      const chaseComplete =
        innings === 2 && score.runs >= firstInningsScore.runs + 1;

      if (inningsComplete(score) || chaseComplete) {
        finishCurrentOver("demo", cycle, innings);

        if (innings === 1) {
          db.prepare(`
            UPDATE matches SET status = 'innings_break'
            WHERE id = 'demo'
          `).run();

          transitionAt = now + 5000;

          broadcast("demo", {
            type: "innings_break",
            innings: 1,
            score
          });
        } else {
          const result = getResult(match);

          db.prepare(`
            UPDATE matches SET status = 'completed'
            WHERE id = 'demo'
          `).run();

          transitionAt = now + 8000;

          broadcast("demo", {
            type: "match_result",
            result,
            score
          });
        }

        return;
      }

      const ball = await createBall("demo", broadcast);

      if (ball) {
        broadcast("demo", ball);
      }
    } catch (error) {
      console.error("Simulator error:", error);
    } finally {
      running = false;
    }
  };

  setInterval(tick, interval);
}
