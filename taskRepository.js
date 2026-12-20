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

async function list() {
  const result = await pool.query(
    "SELECT id, title, description, completed, created_at, updated_at FROM tasks ORDER BY id"
  );
  return result.rows;
}

async function get(id) {
  const result = await pool.query(
    "SELECT id, title, description, completed, created_at, updated_at FROM tasks WHERE id = $1",
    [id]
  );
  return result.rows[0] || null;
}

async function create(task) {
  const result = await pool.query(
    `INSERT INTO tasks (title, description, completed)
     VALUES ($1, $2, $3)
     RETURNING id, title, description, completed, created_at, updated_at`,
    [task.title, task.description, task.completed]
  );
  return result.rows[0];
}

async function update(id, task) {
  const result = await pool.query(
    `UPDATE tasks
     SET title = $1, description = $2, completed = $3, updated_at = NOW()
     WHERE id = $4
     RETURNING id, title, description, completed, created_at, updated_at`,
    [task.title, task.description, task.completed, id]
  );
  return result.rows[0] || null;
}

async function remove(id) {
  const result = await pool.query("DELETE FROM tasks WHERE id = $1", [id]);
  return result.rowCount > 0;
}

module.exports = { initialize, list, get, create, update, remove, close: () => pool.end() };
