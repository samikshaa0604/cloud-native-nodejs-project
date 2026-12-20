const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { test } = require("node:test");

function loadProjectEnv() {
  const envPath = path.join(__dirname, "..", ".env");
  if (!fs.existsSync(envPath)) {
    throw new Error("Create a local .env from .env.example before running integration tests.");
  }

  for (const line of fs.readFileSync(envPath, "utf8").split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const separator = trimmed.indexOf("=");
    if (separator < 1) continue;

    const key = trimmed.slice(0, separator).trim();
    let value = trimmed.slice(separator + 1).trim();
    if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) {
      value = value.slice(1, -1);
    }
    if (process.env[key] === undefined) process.env[key] = value;
  }
}

loadProjectEnv();

const database = process.env.PGTESTDATABASE || "cloud_native_app_test";
const user = process.env.PGUSER;
const password = process.env.PGPASSWORD;
const port = process.env.PGTESTPORT || "5433";
if (!user || !password) {
  throw new Error("PGUSER and PGPASSWORD must be set in .env for integration tests.");
}

process.env.DATABASE_URL = `postgresql://${encodeURIComponent(user)}:${encodeURIComponent(password)}@127.0.0.1:${encodeURIComponent(port)}/${encodeURIComponent(database)}`;

const { createApp } = require("../app");
const taskRepository = require("../taskRepository");

function listen(server) {
  return new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", () => {
      server.removeListener("error", reject);
      resolve(`http://127.0.0.1:${server.address().port}`);
    });
  });
}

function close(server) {
  return new Promise((resolve, reject) => {
    server.close((error) => error ? reject(error) : resolve());
  });
}

async function initializeDatabase() {
  let lastError;
  for (let attempt = 0; attempt < 30; attempt += 1) {
    try {
      await taskRepository.initialize();
      return;
    } catch (error) {
      lastError = error;
      await new Promise((resolve) => setTimeout(resolve, 1000));
    }
  }
  throw lastError;
}

test("Task API performs CRUD against the isolated PostgreSQL integration database", async () => {
  let server;
  let taskId;
  try {
    await initializeDatabase();
    server = createApp(taskRepository).listen(0, "127.0.0.1");
    await new Promise((resolve) => server.once("listening", resolve));
    const baseUrl = `http://127.0.0.1:${server.address().port}`;
    const title = `Integration test ${Date.now()}`;

    const createdResponse = await fetch(`${baseUrl}/api/tasks`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ title, description: "PostgreSQL integration", completed: false }),
    });
    assert.equal(createdResponse.status, 201);
    const created = await createdResponse.json();
    taskId = created.id;
    assert.equal(created.title, title);
    assert.equal(created.completed, false);

    const readResponse = await fetch(`${baseUrl}/api/tasks/${taskId}`);
    assert.equal(readResponse.status, 200);
    assert.equal((await readResponse.json()).description, "PostgreSQL integration");

    const updatedResponse = await fetch(`${baseUrl}/api/tasks/${taskId}`, {
      method: "PUT",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ title: `${title} updated`, description: "Verified in PostgreSQL", completed: true }),
    });
    assert.equal(updatedResponse.status, 200);
    const updated = await updatedResponse.json();
    assert.equal(updated.completed, true);
    assert.equal(updated.description, "Verified in PostgreSQL");

    const listResponse = await fetch(`${baseUrl}/api/tasks`);
    assert.equal(listResponse.status, 200);
    assert.ok((await listResponse.json()).some((task) => String(task.id) === String(taskId)));

    const invalidResponse = await fetch(`${baseUrl}/api/tasks`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ title: " " }),
    });
    assert.equal(invalidResponse.status, 400);

    const deletedResponse = await fetch(`${baseUrl}/api/tasks/${taskId}`, { method: "DELETE" });
    assert.equal(deletedResponse.status, 204);
    taskId = null;
    assert.equal((await fetch(`${baseUrl}/api/tasks/${created.id}`)).status, 404);
  } finally {
    if (taskId !== null && taskId !== undefined) {
      await taskRepository.remove(taskId).catch(() => {});
    }
    if (server?.listening) await close(server);
    await taskRepository.close();
  }
});
