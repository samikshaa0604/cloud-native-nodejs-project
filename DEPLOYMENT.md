# Public demo deployment

This project can be deployed as a public demo with a free Render web service
and a Neon PostgreSQL database. Anyone with the app URL can use the shared task
list, including creating, editing, and deleting tasks.

## Before deployment

- Keep the Render service on its Free plan. Do not upgrade it or add a paid
  database service.
- Create a separate Neon database for the public demo. Do not reuse the local
  or Kubernetes database.
- Use the Neon connection string as Render's `DATABASE_URL` secret. Do not put
  it in Git, `render.yaml`, or a screenshot. Neon connection strings commonly
  include `sslmode=require`; preserve that setting.
- Use a new database password. A password appeared in an earlier project
  screenshot, so do not reuse that password for the hosted database.

## Deploy

1. Push the reviewed project changes to the GitHub repository connected to
   Render. The Render service reads `render.yaml` from the repository root.
2. In Render, choose **New > Blueprint** and connect the repository.
3. Confirm the service plan is **Free**. When asked for `DATABASE_URL`, paste
   the Neon connection string into Render's secret field.
4. Create the Blueprint and wait for the service health check at `/health` to
   pass. Open the generated `onrender.com` URL and add a test task.

## Free plan behavior

Render's free web service may sleep after inactivity, so its first request
after sleeping can take about a minute. Neon Free has usage limits and no
uptime guarantee. This setup is suitable for a public learning demo, not for
important or production data. The task list is shared and has no login or
per-user privacy.
