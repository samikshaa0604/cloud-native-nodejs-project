# Project guide: how the stack works

This guide explains the task manager from the browser down to PostgreSQL, then
shows how the same app is run locally, in containers, in Kubernetes, and on the
public host.

## 1. What the project is

This is a small full-stack task manager built as a cloud-native learning
project. A user creates an account, signs in, and manages a private list of
tasks. The browser interface and REST API are served by one Node.js Express
application. PostgreSQL stores accounts, sessions, and tasks.

The app is public at <https://cloud-native-task-app.onrender.com>. Anyone can
open it and create an account; signed-in users only see and change tasks owned
by their account.

## 2. The architecture in one picture

```mermaid
flowchart TD
    Browser[Browser UI] -->|HTTP and JSON| Express[Node.js and Express]
    Express -->|SQL queries| Postgres[(PostgreSQL)]
    Compose[Docker Compose: local app and PostgreSQL] --> Express
    K8s[Docker Desktop Kubernetes: local app and PostgreSQL] --> Express
    Render[Render: public app host] --> Express
    Express --> Neon[(Neon: hosted PostgreSQL)]
    GitHub[GitHub Actions] -->|tests and Docker build| CI[CI checks]
    CI -. optional, disabled by default .-> Render
```

There are two different places the app can run:

- **On your computer:** direct Node.js, Docker Compose, or the local
  Docker Desktop Kubernetes cluster.
- **On the internet:** Render runs the Node.js app and Neon provides PostgreSQL.

Docker packages software into containers. Kubernetes manages containers in a
cluster. Neither one is currently hosting the public Render website.

## 3. How one request travels through the app

1. Express starts from `server.js`, reads `schema.sql`, and creates or updates
   the database tables.
2. Express listens on `PORT` (Render sets this) or port `3000` locally.
3. The browser loads `/app`, which serves `public/index.html`, CSS, and
   JavaScript.
4. The browser JavaScript calls `/api/auth/me` to check whether a session
   exists. Signing in or registering gives the browser an HTTP-only session
   cookie.
5. For a task request, Express opens the cookie, checks the session in
   PostgreSQL, and requires a signed-in user.
6. `taskRepository.js` runs a parameterized SQL query that includes the user's
   ID. This is how one user's task list stays separate from another user's.
7. Express returns JSON to the browser, which updates the list.

The `/` and `/health` endpoints are separate from account login. Render and
orchestrators use `/health` to check whether the app process is responsive.

## 4. Accounts, sessions, and task privacy

- Accounts are stored in `users`. Email addresses are normalized to lowercase
  and must be unique.
- Passwords are stored as scrypt hashes; plaintext passwords are not stored.
- Sessions are stored in `auth_sessions` with an expiry. The browser cookie is
  HTTP-only and uses `SameSite=Lax`; production cookies also use `Secure`.
- Task list, read, update, and delete queries all include both task ID and user
  ID. A caller cannot access another user's task just by guessing its ID.
- When the first account is registered, the repository assigns any old tasks
  without an owner to that account. New tasks are created with an owner ID.
- Email verification and password reset are not implemented. The current
  account attempt limit is in application memory and resets when the process
  restarts.

## 5. Database tables

`schema.sql` initializes three tables:

| Table | What it stores |
| --- | --- |
| `users` | Account ID, unique email, scrypt password hash, creation time |
| `tasks` | Title, optional description, completion state, owner ID, timestamps |
| `auth_sessions` | Random session ID, account ID, expiry, creation time |

Tasks and sessions reference `users` with `ON DELETE CASCADE`. Deleting a user
would delete their tasks and sessions. Task timestamps use PostgreSQL's
`TIMESTAMPTZ`; `updated_at` changes when a task is updated.

`taskRepository.js` contains SQL for tasks. `authRepository.js` contains SQL
for users and sessions. Both use the same PostgreSQL pool and use parameterized
queries rather than concatenating user input into SQL.

## 6. Important files

| File or folder | Purpose |
| --- | --- |
| `server.js` | Starts Express, initializes the schema, and listens on the configured port |
| `app.js` | Express routes, validation, login/session handling, and error responses |
| `taskRepository.js` | PostgreSQL queries for owner-scoped task operations |
| `authRepository.js` | PostgreSQL queries for accounts and sessions |
| `schema.sql` | Tables, constraints, and indexes |
| `public/` | Browser interface: HTML, CSS, and JavaScript |
| `test/api.test.js` | API tests using in-memory task and account repositories |
| `test/integration.test.js` | API/database test that uses PostgreSQL |
| `Dockerfile` | Builds a small Node.js image and runs as a non-root user |
| `docker-compose.yml` | Local Node.js and PostgreSQL services plus an isolated test database |
| `k8s/` | Namespace, app Deployment/Service, and PostgreSQL StatefulSet/Service |
| `render.yaml` | Render service configuration; database URL and session secret are entered separately |
| `.github/workflows/ci.yml` | GitHub Actions tests and Docker image build; optional CD job |
| `.env.example` | Safe template for local environment variables |
| `.env` | Local values only; ignored by Git and must not be committed |
| `.agents/skills/neon/` | Neon agent guidance included for project tooling |
| `.codex/config.toml` | Project-scoped Neon MCP endpoint; it does not contain an OAuth token |

## 7. Environment variables and secrets

The app accepts either `DATABASE_URL` or the PostgreSQL settings below. The
cloud host uses `DATABASE_URL`; Docker Compose supplies the `PG*` variables.

| Variable | Meaning |
| --- | --- |
| `DATABASE_URL` | Full PostgreSQL connection string, normally used on Render |
| `PGHOST` | Database host: `localhost` on Windows, `postgres` inside Compose/Kubernetes |
| `PGPORT` | PostgreSQL port, normally `5432` inside the network |
| `PGDATABASE` | Database name |
| `PGUSER` | Database login role |
| `PGPASSWORD` | Database password |
| `SESSION_SECRET` | Random key used to protect session cookies; at least 32 bytes in production |
| `PORT` | HTTP listen port; Render provides this, local default is `3000` |

Keep real values in the ignored local `.env`, Render's environment settings,
Kubernetes Secrets, or GitHub Actions Secrets. Never paste a live database URL,
password, or deploy-hook URL into source code, documentation, screenshots, or
chat. `.env.example` contains placeholders only.

To make a local session secret in PowerShell, run this in the project folder:

```powershell
node -e "console.log(require('crypto').randomBytes(48).toString('base64url'))"
```

Put the result in the local `.env` as `SESSION_SECRET=...`. The `.env` file in
this workspace currently needs that local value before Compose or the updated
Kubernetes app can run in production mode. Keep the generated value out of Git.

## 8. Run the app locally with Node.js

Direct Node.js execution needs PostgreSQL running on the host and local
connection variables in `.env`. From PowerShell in the project folder:

```powershell
npm.cmd ci
npm.cmd start
```

Then visit `http://localhost:3000/health` or `http://localhost:3000/app`.
`npm.cmd` avoids PowerShell's script execution policy for `npm.ps1`; it does not
change the system policy.

## 9. Run the app with Docker Compose

Docker Compose starts the app container and PostgreSQL 19 container on a
private bridge network. The app reaches the database using hostname `postgres`.
The app waits until PostgreSQL's health check succeeds. PostgreSQL data uses a
named volume, so `docker compose down` stops and removes containers while
keeping database files.

1. Copy `.env.example` to `.env` and replace the database-password and session
   secret placeholders with local random values.
2. In the project folder, run:

```powershell
docker compose up --build -d
docker compose ps
```

3. Open `http://localhost:3000/app`.
4. Stop the services with:

```powershell
docker compose down
```

Do not add `-v` to the stop command if you want to keep the local PostgreSQL
volume.

The `integration-db` service is separate. It is only started with the
`integration` profile, binds to host port `5433`, and stores its data in
temporary storage. See `TESTING.md` before using it.

## 10. Run in local Kubernetes

The Kubernetes manifests target the Kubernetes cluster inside Docker Desktop.
The app is a Deployment with a ClusterIP Service. PostgreSQL is a one-replica
StatefulSet with a 1 GiB PersistentVolumeClaim. Both services are inside the
`task-management` namespace and are not exposed publicly.

The Kubernetes Secret is created from the local `.env`; it must contain
`PGDATABASE`, `PGUSER`, `PGPASSWORD`, and `SESSION_SECRET`. Follow the full
commands in `k8s/README.md` to apply the namespace, secret, and manifests. Then
use:

```powershell
kubectl port-forward --namespace task-management service/task-api 3000:3000
```

With the forwarding process running, open `http://localhost:3000/app`. Stop
forwarding with Ctrl+C. A port-forward is only a temporary path from your
computer into the local cluster; it is not a public deployment.

Note: the application manifest now passes `SESSION_SECRET` from the Kubernetes
Secret. The local `.env` must have that key before recreating the Secret.

## 11. Public deployment on Render and Neon

Render runs the Node.js service on its free plan, and Neon hosts its PostgreSQL
database. Render's environment contains `DATABASE_URL` and `SESSION_SECRET`;
the values are intentionally absent from Git. The Render service checks
`/health`. Its public address is <https://cloud-native-task-app.onrender.com>.

On Render's free service, an idle app can sleep; the first request after sleep
may take longer. The site is publicly reachable, while task data remains
private per account. This is a learning demo, not a production service with
guaranteed uptime or full account recovery features.

## 12. GitHub Actions: CI and optional CD

The CI job runs on pushes and pull requests. It checks out the repository,
sets up Node.js 24, runs `npm ci`, runs `npm test`, and builds a Docker image.
The image is only built on the GitHub runner; it is not published to a registry
and it does not run the public app.

The latest observed CI run passed six API tests and the Docker image build.
The tests use in-memory repositories, so they do not need Neon or real database
credentials.

The workflow contains an optional Render deploy job. It is disabled unless the
GitHub repository variable `RENDER_DEPLOY_ENABLED` is exactly `true`. If you
want automatic deployment later, create a Render deploy hook, add its URL as
the GitHub Actions secret `RENDER_DEPLOY_HOOK_URL`, and set the variable to
`true`. Then only a push to `main` that passes CI can request a Render deploy.
Without those settings, CI can pass without redeploying Render.

## 13. API reference

| Method | Path | Access | Result |
| --- | --- | --- | --- |
| `GET` | `/` | Public | App status JSON |
| `GET` | `/health` | Public | Health JSON |
| `GET` | `/app` | Public | Task manager UI |
| `POST` | `/api/auth/register` | Public | Creates account and session |
| `POST` | `/api/auth/login` | Public | Starts session |
| `POST` | `/api/auth/logout` | Session | Ends current session |
| `GET` | `/api/auth/me` | Public | Returns current user or `null` |
| `GET` | `/api/tasks` | Session | Lists current user's tasks |
| `POST` | `/api/tasks` | Session | Creates a task |
| `GET` | `/api/tasks/:id` | Session | Reads an owned task |
| `PUT` | `/api/tasks/:id` | Session | Replaces task fields |
| `DELETE` | `/api/tasks/:id` | Session | Deletes an owned task |

Task JSON uses `title`, optional `description`, and optional `completed`. A
successful create returns `201`; invalid input returns `400`; missing owned
tasks return `404`; unauthenticated task requests return `401`.

## 14. Tests and what they prove

Run the API tests with:

```powershell
npm.cmd test
```

They cover the preserved root and health routes, frontend serving, sign-in
protection, task create/list/read/update/delete, input validation, and missing
tasks. Their in-memory repositories keep CI independent of any real database.

Run the real PostgreSQL integration test only when you want to test a database
connection. The isolated temporary database instructions are in `TESTING.md`.
Do not run it against the public Neon database.

## 15. Common terms

- **REST API:** HTTP routes that send and receive JSON data.
- **Container image:** A packaged app filesystem and startup command; this
  project builds it but does not push it to a registry.
- **Container:** A running instance of an image.
- **Volume:** Persistent storage used by local PostgreSQL in Compose or the
  Kubernetes StatefulSet.
- **Kubernetes Service:** A stable internal network address for a set of pods.
- **CI:** Automatic checks (tests and image build) when code is pushed or a
  pull request is opened.
- **CD:** Automatic deployment after checks; optional and disabled here until
  explicitly configured.
- **Render deploy hook:** A private URL that tells Render to start a deploy.
  Treat it like a credential.

## 16. Where the project stands

The learning project has the task API, private user accounts, PostgreSQL,
container and local Kubernetes setups, a public Render/Neon deployment, passing
CI, and this documentation. The optional CD hook is not enabled. Email
verification and password recovery are outside the current feature scope.
