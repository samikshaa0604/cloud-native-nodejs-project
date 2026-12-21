const assert = require("node:assert/strict");
const { after, before, test } = require("node:test");
const { createApp } = require("../app");

const tasks = new Map();
const users = new Map();
const sessions = new Map();
let nextId = 1;
let nextUserId = 1;
const repository = {
  async list() { return [...tasks.values()]; },
  async get(id) { return tasks.get(id) || null; },
  async create(task) {
    const now = new Date().toISOString();
    const saved = { id: nextId++, ...task, created_at: now, updated_at: now };
    tasks.set(saved.id, saved);
    return saved;
  },
  async update(id, task) {
    const current = tasks.get(id);
    if (!current) return null;
    const saved = { ...current, ...task, updated_at: new Date().toISOString() };
    tasks.set(id, saved);
    return saved;
  },
  async remove(id) { return tasks.delete(id); },
};
const accounts = {
  async create(email, passwordHash) {
    const user = { id: nextUserId++, email, password_hash: passwordHash };
    users.set(email, user);
    return user;
  },
  async findByEmail(email) { return users.get(email) || null; },
  async createSession(id, userId) { sessions.set(id, userId); },
  async findSession(id) {
    const userId = sessions.get(id);
    if (!userId) return null;
    const user = [...users.values()].find((candidate) => candidate.id === userId);
    return user ? { id: user.id, email: user.email } : null;
  },
  async removeSession(id) { sessions.delete(id); },
};

let server;
let baseUrl;
let authCookie;

function taskRequest(path, options = {}) {
  return fetch(`${baseUrl}${path}`, {
    ...options,
    headers: { ...options.headers, cookie: authCookie },
  });
}

before(async () => {
  server = createApp(repository, accounts).listen(0);
  await new Promise((resolve) => server.once("listening", resolve));
  baseUrl = `http://127.0.0.1:${server.address().port}`;

  const registration = await fetch(`${baseUrl}/api/auth/register`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ email: "api-test@example.com", password: "valid-test-password" }),
  });
  assert.equal(registration.status, 201);
  authCookie = registration.headers.get("set-cookie").split(";")[0];
});

after(async () => {
  await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
});

test("preserves the root and health endpoints", async () => {
  const root = await fetch(`${baseUrl}/`);
  assert.equal(root.status, 200);
  assert.deepEqual(await root.json(), { message: "Cloud-Native Node.js Application", status: "Running" });

  const health = await fetch(`${baseUrl}/health`);
  assert.equal(health.status, 200);
  assert.deepEqual(await health.json(), { status: "healthy" });
});

test("serves the task manager page and frontend assets at /app", async () => {
  const page = await fetch(`${baseUrl}/app`);
  assert.equal(page.status, 200);
  const pageHtml = await page.text();
  assert.match(pageHtml, /Task Manager/);
  assert.match(pageHtml, /data-filter="all"/);
  assert.match(pageHtml, /data-filter="active"/);
  assert.match(pageHtml, /data-filter="completed"/);

  const script = await fetch(`${baseUrl}/app/app.js`);
  assert.equal(script.status, 200);
  assert.match(await script.text(), /const taskEndpoint = "\/api\/tasks"/);
});

test("requires sign-in to access tasks", async () => {
  assert.equal((await fetch(`${baseUrl}/api/tasks`)).status, 401);
});

test("creates, lists, reads, updates, and deletes tasks", async () => {
  const createdResponse = await taskRequest("/api/tasks", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ title: "  Review API  ", description: "Milestone one" }),
  });
  assert.equal(createdResponse.status, 201);
  const created = await createdResponse.json();
  assert.equal(created.title, "Review API");
  assert.equal(created.completed, false);
  assert.equal(created.description, "Milestone one");

  const listResponse = await taskRequest("/api/tasks");
  assert.deepEqual(await listResponse.json(), [created]);

  const readResponse = await taskRequest(`/api/tasks/${created.id}`);
  assert.equal(readResponse.status, 200);
  assert.equal((await readResponse.json()).id, created.id);

  const updateResponse = await taskRequest(`/api/tasks/${created.id}`, {
    method: "PUT",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ title: "Reviewed", completed: true }),
  });
  assert.equal(updateResponse.status, 200);
  const updated = await updateResponse.json();
  assert.equal(updated.title, "Reviewed");
  assert.equal(updated.description, null);
  assert.equal(updated.completed, true);

  const deleteResponse = await taskRequest(`/api/tasks/${created.id}`, { method: "DELETE" });
  assert.equal(deleteResponse.status, 204);
  assert.equal((await taskRequest(`/api/tasks/${created.id}`)).status, 404);
});

test("rejects invalid input and malformed JSON", async () => {
  const invalidTask = await taskRequest("/api/tasks", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ title: "  ", completed: "yes" }),
  });
  assert.equal(invalidTask.status, 400);
  assert.equal(typeof (await invalidTask.json()).error, "string");

  const invalidId = await taskRequest("/api/tasks/0");
  assert.equal(invalidId.status, 400);

  const malformed = await taskRequest("/api/tasks", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: "{invalid",
  });
  assert.equal(malformed.status, 400);
});

test("returns 404 for tasks that do not exist", async () => {
  assert.equal((await taskRequest("/api/tasks/99999")).status, 404);
  assert.equal((await taskRequest("/api/tasks/99999", { method: "DELETE" })).status, 404);
});
