# Local Kubernetes deployment

These manifests target the local Docker Desktop Kubernetes cluster. They use the
app image built by Docker Compose and a PostgreSQL 19 StatefulSet with a 1 GiB
persistent volume claim.

## Deploy

From the project root, create the namespace and a Kubernetes Secret from the
local `.env` file. The `.env` file is ignored by Git and must not be committed.
It must contain `PGDATABASE`, `PGUSER`, `PGPASSWORD`, and a random
`SESSION_SECRET` at least 32 bytes long. The secret supplies both database
credentials and the session-signing key to the app container.

```powershell
kubectl apply -f k8s/namespace.yaml
kubectl create secret generic task-db-credentials --namespace task-management --from-env-file=.env --dry-run=client -o yaml | kubectl apply -f -
kubectl apply -k k8s
```

Wait for the database and app to become ready:

```powershell
kubectl rollout status statefulset/postgres --namespace task-management
kubectl rollout status deployment/task-api --namespace task-management
kubectl get pods,services,persistentvolumeclaims --namespace task-management
```

Forward the API service to localhost:

```powershell
kubectl port-forward --namespace task-management service/task-api 3000:3000
```

With port forwarding running, browse to `http://localhost:3000/health` and
`http://localhost:3000/app`. Task API routes require a signed-in session; use
the app to create an account and call them. Press Ctrl+C in the port-forward
terminal to stop forwarding.

The PostgreSQL data is stored in a PersistentVolumeClaim. Deleting the app pod
does not delete the database data. Deleting the `task-management` namespace
removes the namespace resources and its claim.
