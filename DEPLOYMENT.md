# Public demo deployment

This project can be deployed as a public demo with a free Render web service
and a Neon PostgreSQL database. People can create an account, and each account
can only read and change its own tasks.

## Before deployment

- Keep the Render service on its Free plan. Do not upgrade it or add a paid
  database service.
- Create a separate Neon database for the public demo. Do not reuse the local
  or Kubernetes database.
- Use the Neon connection string as Render's `DATABASE_URL` secret. Do not put
  it in Git, `render.yaml`, or a screenshot. Neon connection strings commonly
  include `sslmode=require`; preserve that setting.
- Set Render's `SESSION_SECRET` to a randomly generated value with at least 32
  bytes. Keep it in Render's environment settings, not in Git or screenshots.
- Use a new database password. A password appeared in an earlier project
  screenshot, so do not reuse that password for the hosted database.

## Deploy

1. Push the reviewed project changes to the GitHub repository connected to
   Render. The Render service reads `render.yaml` from the repository root.
2. In Render, choose **New > Blueprint** and connect the repository.
3. Confirm the service plan is **Free**. Set `DATABASE_URL` and `SESSION_SECRET`
   in Render's secret fields.
4. Create the Blueprint and wait for the service health check at `/health` to
   pass. Open the generated `onrender.com` URL and add a test task.

## Free plan behavior

Render's free web service may sleep after inactivity, so its first request
after sleeping can take about a minute. Neon Free has usage limits and no
uptime guarantee. This setup is suitable for a public learning demo, not for
important or production data. Account passwords are hashed, and tasks are
scoped to their owner. Email verification and password recovery are not
implemented yet.

## Current public deployment

The public demo is available at <https://cloud-native-task-app.onrender.com>.
The Render service runs the Node.js app and uses Neon for PostgreSQL. It does
not run on the local Docker Compose or Kubernetes deployment. Render's free
service can sleep while inactive, so its first request after idling may be
delayed.

GitHub Actions checks tests and builds the Docker image. Render deployment
automation is optional and disabled by default. To enable it, create a Render
deploy hook, add its URL as the GitHub Actions repository secret
`RENDER_DEPLOY_HOOK_URL`, and set the repository variable
`RENDER_DEPLOY_ENABLED` to `true`. The workflow then triggers a deployment only
after CI passes on a push to `main`. Keep the hook URL secret; never add it to
this file or commit history.
