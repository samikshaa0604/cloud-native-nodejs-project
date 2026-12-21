# Tests

## GitHub Actions CI

The workflow at `.github/workflows/ci.yml` runs on pushes and pull requests. It
installs dependencies with `npm ci`, runs the API route tests with `npm test`,
and builds the Docker image. These API tests use in-memory task and account
repositories, so they need no Neon credentials or database service. The latest
GitHub Actions CI run passed all six tests and the Docker image build.

The optional Render deployment job is disabled by default. It runs only for a
push to `main` after CI passes, when the repository variable
`RENDER_DEPLOY_ENABLED` is set to `true`. It also needs the
`RENDER_DEPLOY_HOOK_URL` repository secret. Until both are configured, the
existing public Render service is not redeployed by this workflow.

## API route tests

These tests use an in-memory repository and do not need PostgreSQL:

```powershell
npm.cmd test
```

## PostgreSQL integration test

The integration test uses a separate PostgreSQL 19 Compose service. It binds
only to `127.0.0.1:5433` and stores test data in temporary storage. It does not
connect to the Kubernetes database or the normal Compose database.

From the project root, start the test database and wait for it to become healthy:

```powershell
docker compose --profile integration up -d --wait integration-db
```

Run the real PostgreSQL API test:

```powershell
npm.cmd run test:integration
```

The test creates a task, reads it, updates it, lists it, checks invalid input,
and deletes the test task. It cleans up if a test step fails. The local `.env`
provides the test database name, username, and password and is not printed.

Remove the isolated test database container when finished:

```powershell
docker compose --profile integration rm --stop --force integration-db
```

This test service has no persistent volume. Removing the container discards its
temporary database files and leaves the app, Kubernetes namespace, and their
data unchanged.
