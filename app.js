const express = require("express");
const path = require("node:path");
const crypto = require("node:crypto");
const { promisify } = require("node:util");
const taskRepository = require("./taskRepository");
const authRepository = require("./authRepository");

const scrypt = promisify(crypto.scrypt);
const PASSWORD_BYTES = 64;
const PASSWORD_SALT_BYTES = 16;
const PASSWORD_MIN_LENGTH = 12;
const PASSWORD_MAX_LENGTH = 128;
const SESSION_MAX_AGE = 7 * 24 * 60 * 60 * 1000;
const SESSION_COOKIE = "task.sid";
const authAttempts = new Map();

function normalizeEmail(value) {
  return typeof value === "string" ? value.trim().toLowerCase() : "";
}

function validEmail(email) {
  return email.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
}

async function hashPassword(password) {
  const salt = crypto.randomBytes(PASSWORD_SALT_BYTES);
  const hash = await scrypt(password, salt, PASSWORD_BYTES, { N: 16384, r: 8, p: 1, maxmem: 64 * 1024 * 1024 });
  return `scrypt$16384$${salt.toString("hex")}$${hash.toString("hex")}`;
}

async function verifyPassword(password, stored) {
  const [algorithm, cost, saltHex, hashHex] = stored.split("$");
  if (algorithm !== "scrypt" || cost !== "16384" || !/^[a-f0-9]{32}$/i.test(saltHex) || !/^[a-f0-9]{128}$/i.test(hashHex)) {
    return false;
  }
  const expected = Buffer.from(hashHex, "hex");
  const actual = await scrypt(password, Buffer.from(saltHex, "hex"), expected.length, { N: 16384, r: 8, p: 1, maxmem: 64 * 1024 * 1024 });
  return crypto.timingSafeEqual(actual, expected);
}

function validateCredentials(body) {
  if (!body || typeof body !== "object" || Array.isArray(body)) return "Request body must be a JSON object.";
  const email = normalizeEmail(body.email);
  if (!validEmail(email)) return "Enter a valid email address.";
  if (typeof body.password !== "string" || body.password.length < PASSWORD_MIN_LENGTH || body.password.length > PASSWORD_MAX_LENGTH) {
    return `Password must be between ${PASSWORD_MIN_LENGTH} and ${PASSWORD_MAX_LENGTH} characters.`;
  }
  return null;
}

function readCookie(req, cookieName) {
  const cookies = req.headers.cookie || "";
  for (const part of cookies.split(";")) {
    const separator = part.indexOf("=");
    if (separator < 0 || part.slice(0, separator).trim() !== cookieName) continue;
    try {
      return decodeURIComponent(part.slice(separator + 1).trim());
    } catch {
      return null;
    }
  }
  return null;
}

function sessionKey() {
  const configured = process.env.SESSION_SECRET;
  if (process.env.NODE_ENV === "production" && (!configured || Buffer.byteLength(configured) < 32)) {
    throw new Error("SESSION_SECRET must be set to at least 32 bytes in production.");
  }
  return crypto.createHash("sha256").update(configured || crypto.randomBytes(32)).digest();
}

const COOKIE_KEY = sessionKey();

function sealSession(sessionId) {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", COOKIE_KEY, iv);
  const encrypted = Buffer.concat([cipher.update(sessionId, "utf8"), cipher.final()]);
  return `${iv.toString("base64url")}.${cipher.getAuthTag().toString("base64url")}.${encrypted.toString("base64url")}`;
}

function openSession(value) {
  if (!value) return null;
  const [ivValue, tagValue, dataValue] = value.split(".");
  if (!ivValue || !tagValue || !dataValue) return null;
  try {
    const decipher = crypto.createDecipheriv("aes-256-gcm", COOKIE_KEY, Buffer.from(ivValue, "base64url"));
    decipher.setAuthTag(Buffer.from(tagValue, "base64url"));
    return Buffer.concat([decipher.update(Buffer.from(dataValue, "base64url")), decipher.final()]).toString("utf8");
  } catch {
    return null;
  }
}

function sessionCookie(value, maxAgeSeconds) {
  const parts = [`${SESSION_COOKIE}=${encodeURIComponent(value)}`, "Path=/", "HttpOnly", "SameSite=Lax"];
  if (process.env.NODE_ENV === "production") parts.push("Secure");
  parts.push(`Max-Age=${maxAgeSeconds}`);
  return parts.join("; ");
}

function limitAuthAttempts(req, res, next) {
  const now = Date.now();
  const key = req.ip || req.socket.remoteAddress || "unknown";
  const previous = authAttempts.get(key);
  if (!previous || now - previous.startedAt >= 15 * 60 * 1000) {
    authAttempts.set(key, { startedAt: now, count: 1 });
    return next();
  }
  if (previous.count >= 10) return res.status(429).json({ error: "Too many attempts. Wait 15 minutes and try again." });
  previous.count += 1;
  return next();
}

async function issueSession(req, res, userId, accounts = authRepository) {
  const id = crypto.randomBytes(32).toString("base64url");
  const expiresAt = new Date(Date.now() + SESSION_MAX_AGE);
  await accounts.createSession(id, userId, expiresAt);
  res.setHeader("Set-Cookie", sessionCookie(sealSession(id), Math.floor(SESSION_MAX_AGE / 1000)));
}

function validateTask(body, { partial = false } = {}) {
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return "Request body must be a JSON object.";
  }

  if (typeof body.title !== "string" || body.title.trim().length === 0) {
    return "Title is required and must be a non-empty string.";
  }
  if (body.title.trim().length > 200) {
    return "Title must be 200 characters or fewer.";
  }
  if (body.description !== undefined && body.description !== null && typeof body.description !== "string") {
    return "Description must be a string or null.";
  }
  if (body.completed !== undefined && typeof body.completed !== "boolean") {
    return "Completed must be a boolean.";
  }

  return null;
}

function normalizedTask(body) {
  return {
    title: body.title.trim(),
    description: body.description === undefined ? null : body.description,
    completed: body.completed === undefined ? false : body.completed,
  };
}

function parseId(value) {
  if (!/^[1-9]\d*$/.test(value)) return null;
  const id = Number(value);
  return Number.isSafeInteger(id) ? id : null;
}

function createApp(repository = taskRepository, accounts = authRepository) {
  const app = express();
  app.set("trust proxy", 1);
  app.use(express.json({ limit: "100kb" }));
  app.use(async (req, res, next) => {
    const sessionId = openSession(readCookie(req, SESSION_COOKIE));
    if (!sessionId) return next();
    try {
      req.user = await accounts.findSession(sessionId);
      req.authSessionId = req.user ? sessionId : null;
      return next();
    } catch (error) {
      return next(error);
    }
  });

  app.get("/", (req, res) => {
    res.json({ message: "Cloud-Native Node.js Application", status: "Running" });
  });

  app.get("/health", (req, res) => {
    res.status(200).json({ status: "healthy" });
  });

  const publicDirectory = path.join(__dirname, "public");
  app.get("/app", (req, res) => {
    res.sendFile(path.join(publicDirectory, "index.html"));
  });
  app.use("/app", express.static(publicDirectory));

  app.get("/api/auth/me", async (req, res, next) => {
    if (!req.user) return res.json({ user: null });
    return res.json({ user: { id: req.user.id, email: req.user.email } });
  });

  app.post("/api/auth/register", limitAuthAttempts, async (req, res, next) => {
    const validationError = validateCredentials(req.body);
    if (validationError) return res.status(400).json({ error: validationError });
    try {
      const email = normalizeEmail(req.body.email);
      const passwordHash = await hashPassword(req.body.password);
      const user = await accounts.create(email, passwordHash);
      await issueSession(req, res, user.id, accounts);
      return res.status(201).json({ user: { id: user.id, email: user.email } });
    } catch (error) {
      if (error.code === "23505") return res.status(409).json({ error: "An account with that email already exists." });
      next(error);
    }
  });

  app.post("/api/auth/login", limitAuthAttempts, async (req, res, next) => {
    const validationError = validateCredentials(req.body);
    if (validationError) return res.status(400).json({ error: validationError });
    try {
      const user = await accounts.findByEmail(normalizeEmail(req.body.email));
      const valid = user && await verifyPassword(req.body.password, user.password_hash);
      if (!valid) return res.status(401).json({ error: "Email or password is incorrect." });
      await issueSession(req, res, user.id, accounts);
      return res.json({ user: { id: user.id, email: user.email } });
    } catch (error) {
      next(error);
    }
  });

  app.post("/api/auth/logout", async (req, res, next) => {
    try {
      if (req.authSessionId) await accounts.removeSession(req.authSessionId);
      res.setHeader("Set-Cookie", sessionCookie("", 0));
      return res.status(204).end();
    } catch (error) {
      next(error);
    }
  });

  async function requireUser(req, res, next) {
    if (!req.user) return res.status(401).json({ error: "Sign in to access your tasks." });
    next();
  }

  app.get("/api/tasks", requireUser, async (req, res, next) => {
    try {
      res.json(await repository.list(req.user.id));
    } catch (error) {
      next(error);
    }
  });

  app.post("/api/tasks", requireUser, async (req, res, next) => {
    const validationError = validateTask(req.body);
    if (validationError) return res.status(400).json({ error: validationError });
    try {
      res.status(201).json(await repository.create(normalizedTask(req.body), req.user.id));
    } catch (error) {
      next(error);
    }
  });

  app.get("/api/tasks/:id", requireUser, async (req, res, next) => {
    const id = parseId(req.params.id);
    if (!id) return res.status(400).json({ error: "Task ID must be a positive integer." });
    try {
      const task = await repository.get(id, req.user.id);
      return task ? res.json(task) : res.status(404).json({ error: "Task not found." });
    } catch (error) {
      next(error);
    }
  });

  app.put("/api/tasks/:id", requireUser, async (req, res, next) => {
    const id = parseId(req.params.id);
    if (!id) return res.status(400).json({ error: "Task ID must be a positive integer." });
    const validationError = validateTask(req.body);
    if (validationError) return res.status(400).json({ error: validationError });
    try {
      const task = await repository.update(id, normalizedTask(req.body), req.user.id);
      return task ? res.json(task) : res.status(404).json({ error: "Task not found." });
    } catch (error) {
      next(error);
    }
  });

  app.delete("/api/tasks/:id", requireUser, async (req, res, next) => {
    const id = parseId(req.params.id);
    if (!id) return res.status(400).json({ error: "Task ID must be a positive integer." });
    try {
      const deleted = await repository.remove(id, req.user.id);
      return deleted ? res.status(204).end() : res.status(404).json({ error: "Task not found." });
    } catch (error) {
      next(error);
    }
  });

  app.use((error, req, res, next) => {
    if (res.headersSent) return next(error);
    if (error instanceof SyntaxError && error.status === 400 && "body" in error) {
      return res.status(400).json({ error: "Request body contains invalid JSON." });
    }
    if (error.type === "entity.too.large") {
      return res.status(413).json({ error: "Request body must be 100kb or smaller." });
    }
    console.error("Request failed:", error.message);
    return res.status(500).json({ error: "An unexpected error occurred." });
  });

  return app;
}

module.exports = { createApp };
