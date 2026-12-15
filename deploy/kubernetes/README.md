# Smart Cafe: Kubernetes local

This is a manual, disposable **local demo**, not a deployment target for staging or production.
It does not change Smart Cafe logic, Flyway migrations, CI/CD triggers, or the existing Compose staging workflow.

```text
Browser / smoke -> localhost port-forward -> frontend (React + Nginx)
                                             | /api/*, /healthz
                                             v
                                        Spring Boot service -> MySQL StatefulSet + PVC
                                                              ^
                                      one-time Flyway bootstrap Job
```

All three Services are internal ClusterIP Services. No public Ingress, NodePort, external database,
or GitHub secrets are needed. Nginx resolves the backend through the Kubernetes Service instead
of using Docker Compose DNS. The bootstrap runs the repository's verified database tool on
`smart_cafe_kind_test`, never on a shared database, and is not rerun on regular app startup.
The local runner creates random credentials only once and does not write them into source files.

## Start on Windows

Prerequisites: Docker Desktop running Linux containers, [kind](https://kind.sigs.k8s.io/docs/user/quick-start/),
a [compatible kubectl](https://kubernetes.io/releases/version-skew-policy/#kubectl), and PowerShell.
Reserve enough memory for the kind node, both applications, and MySQL; any other Docker apps also consume that memory.
Use the frontend and backend Dockerfiles proposed in [PR #43](https://github.com/DTU-TEAM-2/smart-cafe-management/pull/43).
Build from that checkout (or from the revision which includes it), or supply existing images built from those files.
No image publish to a registry is required.

```powershell
# In a checkout with the PR #43 Dockerfiles:
docker build -t smartcafe-local-fe:demo ./frontend
docker build -t smartcafe-local-be:demo ./backend

# In the checkout with this Kubernetes demo:
$k = Join-Path $env:TEMP 'smart-cafe-kind.kubeconfig'
kind create cluster --name smart-cafe-local --image kindest/node:v1.34.3 --kubeconfig $k --wait 120s
./deploy/kubernetes/local.ps1 -Kubeconfig $k -FrontendImage smartcafe-local-fe:demo -BackendImage smartcafe-local-be:demo -VerifyRollback
```

Use an unused port (`-Port`, default 28290); the script opens it only on loopback while testing.
The script verifies that the kubeconfig points to this dedicated Docker node before writing anything.
If Kubernetes waits on MySQL, check the default StorageClass and Docker memory. If bootstrap fails,
inspect its Job logs and fix the problem; do not bypass validation or rerun it on a populated database.
The runner fingerprints the Flyway files embedded in the backend image and blocks a different
migration set before it applies any cluster workloads. Start a fresh demo cluster to try new
migrations. This runbook does not upgrade or roll back a database schema.

## Open and inspect the local demo

```powershell
kubectl --kubeconfig $k --context kind-smart-cafe-local -n smart-cafe-local port-forward --address 127.0.0.1 svc/frontend 28290:8080
```

Open `http://127.0.0.1:28290/`. Press Ctrl+C to stop the port-forward only.
The runner checks `/`, `/healthz`, `/api/v1/home/highlights`, and `/api/v1/customer/menu/items`.
With `-VerifyRollback`, it deliberately deploys an unavailable local frontend image, waits for
Kubernetes to reject the rollout, checks that the old pod still serves those four URLs, explicitly
runs `rollout undo`, checks them again, and verifies that the MySQL pod and volume claim did not change.
Kubernetes does not automatically undo a failed rollout; the failure exercise does that explicitly.

```powershell
# When finished: deletes only the named demo cluster AND its test data.
kind delete cluster --name smart-cafe-local --kubeconfig $k
```

This setup has one local node, one MySQL replica, and no production exposure, backup/restore,
high availability, or remote rollout automation. Do not point it at customer data.