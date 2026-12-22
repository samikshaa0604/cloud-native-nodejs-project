# Cloud-Native Task Manager

A small task-management app built to practice a Node.js cloud-native stack. The
app has a browser UI, an Express REST API, PostgreSQL storage, and private task
lists for signed-in users.

## Current status

- The public app is running on Render and uses a Neon PostgreSQL database.
- Users can create an account, sign in, and manage only their own tasks.
- Local Docker Compose and Docker Desktop Kubernetes configurations are in
  `docker-compose.yml` and `k8s/`.
- GitHub Actions CI runs the API tests and builds a Docker image on pushes and
  pull requests. The latest CI run passed all six API tests and the image build.
- Automatic Render deployment is optional and disabled by default. The
  workflow's deploy job runs only after CI passes on `main`, and only when the
  GitHub Actions variable `RENDER_DEPLOY_ENABLED` is set to `true` and the
  `RENDER_DEPLOY_HOOK_URL` secret is configured. You can continue deploying
  manually without enabling it.

## Architecture

```mermaid
flowchart LR
    User[Browser] --> App[Express app]
    App --> DB[(PostgreSQL)]
    Local[Local development] --> Compose[Docker Compose]
    Local --> K8s[Docker Desktop Kubernetes]
    Compose --> App
    K8s --> App
    Render[Render] --> App
    App --> Neon[(Neon PostgreSQL)]
    GitHub[GitHub Actions] --> Tests[API tests]
    GitHub --> Image[Docker image build]
```

The same Express application can run directly with Node.js, in Docker Compose,
or in the local Kubernetes cluster. The public demo runs on Render and connects
to Neon. Docker and Kubernetes are development and learning environments; they
do not host the public Render app.

## Application routes

| Route | Purpose |
| --- | --- |
| `GET /` | Basic application status response |
| `GET /health` | Health check used by Render and container orchestration |
| `GET /app` | Task manager web interface |
| `POST /api/auth/register` | Create an account and session |
| `POST /api/auth/login` | Sign in |
| `POST /api/auth/logout` | Sign out |
| `GET /api/auth/me` | Check the current session |
| `GET /api/tasks` | List the signed-in user's tasks |
| `POST /api/tasks` | Create a task |
| `GET /api/tasks/:id` | Read one task owned by the signed-in user |
| `PUT /api/tasks/:id` | Update one task owned by the signed-in user |
| `DELETE /api/tasks/:id` | Delete one task owned by the signed-in user |

Task routes require a valid session. The browser session is stored in an
HTTP-only cookie, passwords are hashed, and database credentials are supplied
through environment variables.

## Run and test locally

Install dependencies and run the in-memory API tests:

```powershell
npm.cmd ci
npm.cmd test
```

To run the app and PostgreSQL together in Docker Compose, copy `.env.example` to
`.env`, set a local password and session secret, then run:

```powershell
docker compose up --build -d
```

Open `http://localhost:3000/app`. Stop the Compose services with
`docker compose down`. The named PostgreSQL volume remains unless explicitly
removed.

For PostgreSQL integration-test instructions, see [TESTING.md](TESTING.md).
For the local Kubernetes cluster, see [k8s/README.md](k8s/README.md).
For the hosted deployment and its limits, see [DEPLOYMENT.md](DEPLOYMENT.md).
For a detailed explanation of the full stack and how the pieces work together,
see [PROJECT_GUIDE.md](PROJECT_GUIDE.md). For a presentation-ready overview,
see the [project presentation PDF](output/pdf/cloud-native-task-manager-presentation-guide.pdf).

## Keep secrets out of Git

`.env` is ignored by Git. Keep local database passwords, the Render `DATABASE_URL`,
`SESSION_SECRET`, and any Render deploy-hook URL out of source files and commit
history. Use `.env.example` for non-secret configuration examples and GitHub
Actions secrets for CI/CD credentials.
