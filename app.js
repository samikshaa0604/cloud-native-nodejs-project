const express = require("express");
const path = require("node:path");
const taskRepository = require("./taskRepository");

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

function createApp(repository = taskRepository) {
  const app = express();
  app.use(express.json({ limit: "100kb" }));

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

  app.get("/api/tasks", async (req, res, next) => {
    try {
      res.json(await repository.list());
    } catch (error) {
      next(error);
    }
  });

  app.post("/api/tasks", async (req, res, next) => {
    const validationError = validateTask(req.body);
    if (validationError) return res.status(400).json({ error: validationError });
    try {
      res.status(201).json(await repository.create(normalizedTask(req.body)));
    } catch (error) {
      next(error);
    }
  });

  app.get("/api/tasks/:id", async (req, res, next) => {
    const id = parseId(req.params.id);
    if (!id) return res.status(400).json({ error: "Task ID must be a positive integer." });
    try {
      const task = await repository.get(id);
      return task ? res.json(task) : res.status(404).json({ error: "Task not found." });
    } catch (error) {
      next(error);
    }
  });

  app.put("/api/tasks/:id", async (req, res, next) => {
    const id = parseId(req.params.id);
    if (!id) return res.status(400).json({ error: "Task ID must be a positive integer." });
    const validationError = validateTask(req.body);
    if (validationError) return res.status(400).json({ error: validationError });
    try {
      const task = await repository.update(id, normalizedTask(req.body));
      return task ? res.json(task) : res.status(404).json({ error: "Task not found." });
    } catch (error) {
      next(error);
    }
  });

  app.delete("/api/tasks/:id", async (req, res, next) => {
    const id = parseId(req.params.id);
    if (!id) return res.status(400).json({ error: "Task ID must be a positive integer." });
    try {
      const deleted = await repository.remove(id);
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
