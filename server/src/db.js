
import Database from "better-sqlite3";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const file = process.env.DATABASE_FILE || "./data/krikbuzz.sqlite";
const absolute = path.resolve(here, "..", file);

fs.mkdirSync(path.dirname(absolute), { recursive: true });

export const db = new Database(absolute);

db.pragma("journal_mode = WAL");
db.pragma("foreign_keys = ON");

// ============================================
// 1. CREATE ORIGINAL DATABASE TABLES
// ============================================

db.exec(`
CREATE TABLE IF NOT EXISTS users (
 id TEXT PRIMARY KEY,
 email TEXT UNIQUE NOT NULL,
 name TEXT NOT NULL,
 password_hash TEXT NOT NULL,
 role TEXT NOT NULL DEFAULT 'fan',
 created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS matches (
 id TEXT PRIMARY KEY,
 title TEXT NOT NULL,
 team_a TEXT NOT NULL,
 team_b TEXT NOT NULL,
 status TEXT NOT NULL DEFAULT 'live',
 source TEXT NOT NULL DEFAULT 'simulator',
 innings INTEGER NOT NULL DEFAULT 1,
 created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS balls (
 id TEXT PRIMARY KEY,
 match_id TEXT NOT NULL REFERENCES matches(id),
 seq INTEGER NOT NULL,
 innings INTEGER NOT NULL,
 over_number INTEGER NOT NULL,
 ball_number INTEGER NOT NULL,
 batter TEXT NOT NULL,
 bowler TEXT NOT NULL,
 runs INTEGER NOT NULL,
 extras INTEGER NOT NULL DEFAULT 0,
 total_runs INTEGER NOT NULL,
 wicket INTEGER NOT NULL DEFAULT 0,
 legal INTEGER NOT NULL DEFAULT 1,
 commentary TEXT,
 created_at TEXT NOT NULL,
 UNIQUE(match_id, seq)
);

CREATE TABLE IF NOT EXISTS predictions (
 id TEXT PRIMARY KEY,
 match_id TEXT NOT NULL REFERENCES matches(id),
 user_id TEXT NOT NULL REFERENCES users(id),
 innings INTEGER NOT NULL,
 over_number INTEGER NOT NULL,
 bucket TEXT NOT NULL,
 points INTEGER NOT NULL DEFAULT 0,
 scored INTEGER NOT NULL DEFAULT 0,
 created_at TEXT NOT NULL,
 UNIQUE(match_id,user_id,innings,over_number)
);

CREATE TABLE IF NOT EXISTS chat (
 id TEXT PRIMARY KEY,
 match_id TEXT NOT NULL REFERENCES matches(id),
 user_id TEXT NOT NULL REFERENCES users(id),
 text TEXT NOT NULL,
 created_at TEXT NOT NULL
);
`);

// ============================================
// 2. SAFE COLUMN MIGRATIONS
// ============================================

function addColumnIfMissing(table, column, definition) {
  const columns = db.pragma(`table_info(${table})`);
  const exists = columns.some((item) => item.name === column);

  if (!exists) {
    db.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${definition}`);
    console.log(`Database migration: added ${table}.${column}`);
  }
}

addColumnIfMissing(
  "matches",
  "current_cycle",
  "INTEGER NOT NULL DEFAULT 1"
);

addColumnIfMissing(
  "balls",
  "match_cycle",
  "INTEGER NOT NULL DEFAULT 1"
);

addColumnIfMissing(
  "predictions",
  "match_cycle",
  "INTEGER NOT NULL DEFAULT 1"
);

// ============================================
// 3. M4: CYCLE-AWARE PREDICTION MIGRATION
// ============================================

// Required uniqueness:
// One prediction per user, per over, per innings, per cycle.

const desiredUniqueColumns = [
  "match_id",
  "match_cycle",
  "user_id",
  "innings",
  "over_number",
];

const uniqueIndexes = db
  .pragma("index_list(predictions)")
  .filter((index) => index.unique);

const hasCycleAwareUnique = uniqueIndexes.some((index) => {
  const safeIndexName = index.name.replace(/"/g, '""');

  const columns = db
    .pragma(`index_info("${safeIndexName}")`)
    .map((column) => column.name);

  return (
    columns.length === desiredUniqueColumns.length &&
    columns.every(
      (column, position) =>
        column === desiredUniqueColumns[position]
    )
  );
});

if (!hasCycleAwareUnique) {
  console.log("M4 migration: updating prediction uniqueness...");

  db.transaction(() => {
    db.exec(`
      CREATE TABLE predictions_new (
        id TEXT PRIMARY KEY,
        match_id TEXT NOT NULL REFERENCES matches(id),
        match_cycle INTEGER NOT NULL DEFAULT 1,
        user_id TEXT NOT NULL REFERENCES users(id),
        innings INTEGER NOT NULL,
        over_number INTEGER NOT NULL,
        bucket TEXT NOT NULL,
        points INTEGER NOT NULL DEFAULT 0,
        scored INTEGER NOT NULL DEFAULT 0,
        created_at TEXT NOT NULL,
        UNIQUE(
          match_id,
          match_cycle,
          user_id,
          innings,
          over_number
        )
      );

      INSERT INTO predictions_new (
        id,
        match_id,
        match_cycle,
        user_id,
        innings,
        over_number,
        bucket,
        points,
        scored,
        created_at
      )
      SELECT
        id,
        match_id,
        match_cycle,
        user_id,
        innings,
        over_number,
        bucket,
        points,
        scored,
        created_at
      FROM predictions;

      DROP TABLE predictions;

      ALTER TABLE predictions_new RENAME TO predictions;
    `);
  })();

  console.log(
    "M4 migration: cycle-aware prediction uniqueness enabled."
  );
}

// ============================================
// 4. DATABASE INDEXES
// ============================================

db.exec(`
CREATE INDEX IF NOT EXISTS idx_balls_match_seq
ON balls(match_id, seq);

CREATE INDEX IF NOT EXISTS idx_balls_match_cycle
ON balls(match_id, match_cycle, innings);

CREATE INDEX IF NOT EXISTS idx_predictions_match_cycle
ON predictions(match_id, match_cycle, innings);

CREATE INDEX IF NOT EXISTS idx_chat_match_created
ON chat(match_id, created_at);
`);

// ============================================
// 5. CREATE DEMO MATCH
// ============================================

const now = new Date().toISOString();

db.prepare(`
INSERT OR IGNORE INTO matches
(id, title, team_a, team_b, status, source, innings, created_at)
VALUES (?, ?, ?, ?, ?, ?, ?, ?)
`).run(
  "demo",
  "India AI Open · Demo Match",
  "India",
  "Australia",
  "live",
  "simulator",
  1,
  now
);

console.log("Krikbuzz database ready.");
