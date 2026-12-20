const { Pool } = require("pg");
const fs = require("node:fs");
const path = require("node:path");

const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  host: process.env.PGHOST || "localhost",
  port: Number(process.env.PGPORT || 5432),
  database: process.env.PGDATABASE || "cloud_native_app",
  user: process.env.PGUSER,
  password: process.env.PGPASSWORD,
});

async function initialize() {
  const schema = fs.readFileSync(path.join(__dirname, "schema.sql"), "utf8");
  await pool.query(schema);
}

async function list(userId) {
  const result = await pool.query(
    "SELECT id, title, description, completed, created_at, updated_at FROM tasks WHERE user_id = $1 ORDER BY id",
    [userId]
  );
  return result.rows;
}

async function get(id, userId) {
  const result = await pool.query(
    "SELECT id, title, description, completed, created_at, updated_at FROM tasks WHERE id = $1 AND user_id = $2",
    [id, userId]
  );
  return result.rows[0] || null;
}

async function create(task, userId) {
  const result = await pool.query(
    `INSERT INTO tasks (title, description, completed, user_id)
     VALUES ($1, $2, $3, $4)
     RETURNING id, title, description, completed, created_at, updated_at`,
    [task.title, task.description, task.completed, userId]
  );
  return result.rows[0];
}

async function update(id, task, userId) {
  const result = await pool.query(
    `UPDATE tasks
     SET title = $1, description = $2, completed = $3, updated_at = NOW()
     WHERE id = $4 AND user_id = $5
     RETURNING id, title, description, completed, created_at, updated_at`,
    [task.title, task.description, task.completed, id, userId]
  );
  return result.rows[0] || null;
}

async function remove(id, userId) {
  const result = await pool.query("DELETE FROM tasks WHERE id = $1 AND user_id = $2", [id, userId]);
  return result.rowCount > 0;
}

module.exports = { initialize, list, get, create, update, remove, pool, close: () => pool.end() };
