const taskRepository = require("./taskRepository");

async function findByEmail(email) {
  const result = await taskRepository.pool.query(
    "SELECT id, email, password_hash FROM users WHERE email = $1",
    [email]
  );
  return result.rows[0] || null;
}

async function findById(id) {
  const result = await taskRepository.pool.query(
    "SELECT id, email, created_at FROM users WHERE id = $1",
    [id]
  );
  return result.rows[0] || null;
}

async function create(email, passwordHash) {
  const client = await taskRepository.pool.connect();
  try {
    await client.query("BEGIN");
    await client.query("SELECT pg_advisory_xact_lock(hashtext('claim-unowned-tasks'))");
    const result = await client.query(
      "INSERT INTO users (email, password_hash) VALUES ($1, $2) RETURNING id, email, created_at",
      [email, passwordHash]
    );
    const user = result.rows[0];
    const count = await client.query("SELECT COUNT(*)::integer AS total FROM users");
    if (count.rows[0].total === 1) {
      await client.query("UPDATE tasks SET user_id = $1 WHERE user_id IS NULL", [user.id]);
    }
    await client.query("COMMIT");
    return user;
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}

async function createSession(id, userId, expiresAt) {
  await taskRepository.pool.query("DELETE FROM auth_sessions WHERE expires_at <= NOW()");
  await taskRepository.pool.query(
    "INSERT INTO auth_sessions (id, user_id, expires_at) VALUES ($1, $2, $3)",
    [id, userId, expiresAt]
  );
}

async function findSession(id) {
  const result = await taskRepository.pool.query(
    `SELECT users.id, users.email, auth_sessions.id AS session_id
     FROM auth_sessions JOIN users ON users.id = auth_sessions.user_id
     WHERE auth_sessions.id = $1 AND auth_sessions.expires_at > NOW()`,
    [id]
  );
  return result.rows[0] || null;
}

async function removeSession(id) {
  await taskRepository.pool.query("DELETE FROM auth_sessions WHERE id = $1", [id]);
}

module.exports = { findByEmail, findById, create, createSession, findSession, removeSession };
