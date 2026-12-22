# Smart Cafe staging delivery

This pipeline does not deploy production. Existing Git Flow and two-reviewer
policy still apply. It runs only after this repository's CI succeeds on a
push to current main, and only after a repository admin enables it. A PR run
or an older green revision cannot publish or deploy. The staging server pulls
both images by immutable GHCR digests and does not rebuild source.

## One-time setup by the staging operator

1. Use a separate Linux amd64 staging host with Docker Engine, Compose v2,
   bash/curl/tar, and a dedicated deployment identity authorized for Docker.
   That Docker access is effectively privileged: do not reuse a production
   host/account or run untrusted workflows on it. Pre-create
   /opt/smart-cafe-staging owned by that identity. Do not share the production
   database, volumes or credentials. The database must be an isolated *_test
   schema. For a new stage the deployment can run the repository's explicit
   native Flyway provision operation before startup. It refuses nonempty
   schemas; no users or demo rows are seeded, and auto-baseline stays off.
2. Put a copy of staging.env.example at /opt/smart-cafe-staging/staging.env,
   mode 600. Set three distinct 64-character random hex values
   (one command per value: openssl rand -hex 32). Keep port 28191 or choose
   a free one. Do not commit this file. This stack publishes only the web
   port to 127.0.0.1, not MySQL or the Spring port. Configure the host's
   existing HTTPS proxy for this loopback port and enable WebSocket upgrades
   if the team wants a remotely accessible staging URL. Do not expose a
   test instance publicly without the team's access controls.
   Keep test OTP mail and menu image uploads disabled unless staging-only SMTP
   and Cloudinary configuration have been approved. Optional keys are listed
   in staging.env.example; do not use production or paid credentials. Without
   SMTP, registration/recovery OTP cannot be delivered; without Cloudinary,
   menu image upload is unavailable. Firebase cloud is not enabled by this
   workflow. This demo does not certify email delivery, file uploads to
   external providers, or shared feedback admission/rate limits: the backend
   counts the network peer and sees the proxy as one client. Do not trust
   arbitrary client-supplied forwarding headers or open public feedback via
   this proxy before a trusted forwarding policy is separately reviewed.
3. If the GHCR packages are private, grant staging a dedicated read-only
   registry credential and log in as the deploy identity on that host.
   In the GitHub staging environment configure variables STAGING_HOST and
   STAGING_USER; set secrets STAGING_SSH_KEY and STAGING_KNOWN_HOSTS. Obtain the
   SSH fingerprint from the operator out of band. Do not discover or trust
   a key during the deploy. GitHub evaluates the environment branch policy
   against the `workflow_run` execution ref, which is this repository's default
   branch, currently `develop`. Protect that branch, allow only it on the
   staging environment and require manual approval. Do not configure a
   main-only environment for this event: it would reject every staging job.
   The triggering CI still has to be a successful push to current `main`;
   the workflow separately checks the event, workflow path, repo, branch, SHA.
   See [GitHub event refs](https://docs.github.com/en/actions/reference/workflows-and-actions/events-that-trigger-workflows#workflow_run)
   and [environment branch rules](https://docs.github.com/en/actions/reference/workflows-and-actions/deployments-and-environments#deployment-branches-and-tags).
4. Before enabling delivery, agree with the stage operator on database setup.
   Only for this new isolated empty database, set staging environment variable
   STAGING_DB_BOOTSTRAP=true for the first run; the provision tool runs once,
   validates and writes its success marker. Turn the variable off after success.
   An already provisioned database needs no flag. On the repository, set
   STAGING_CD_ENABLED=true only after setup and approval.
   The first deployment needs a successful CI push run on current main.
   Verify the GitHub staging job prints DEPLOY_OK and the staging URL serves
   the site, /healthz and /api/v1/home/highlights. Keep the previous images
   and release folders on the server for rollback.

## What happens on a broken release

The previous release pointer is only changed after Compose startup plus all
smoke checks: Nginx-served app shell, proxied Spring/DB health, and public
highlights JSON. The replacement may cause brief downtime; this is not a
zero-downtime deploy. If startup/smoke fails, it attempts to restore the
previous pair and rechecks health; ROLLBACK_OK is still a failed GitHub job.
If it fails to restore, ROLLBACK_FAILED calls for manual incident recovery.
For a first deploy with no previous release, it stops frontend/backend and
keeps MySQL and its volume. The named `media` volume keeps filesystem-backed news
and feedback uploads under `/app/media` across backend replacement and app rollback.
Back up this volume together with the staging database. If a runner was killed, confirm no deploy is
still active before removing a stale .deploy-lock directory.

Once a release is running, a changed migration tree or Compose database
service definition stops deployment before switching images. Routine rollout
and rollback reconcile only the app containers; neither recreates MySQL.
Flyway migrations are not undone by container rollback.
The DBA must approve a migration rehearsal, backup/restore and compatibility
plan before deploying a changed schema. Do not bypass the check to force a
release. No new schema changes are introduced here.

## Local rehearsal

Use a new directory and free port 28191; do not target the existing demo or
its MySQL volume. Build backend and frontend as smartcafe-cd-back:dev and
smartcafe-cd-front:dev. Use a release folder with the same format as the
workflow (<40-char SHA>-<build number>-<attempt>), its compose.yml,
release.env (RELEASE_ID and the two image names), and migrations.sha256.
Run bash deploy.sh PATH RELEASE_ID --rehearsal --bootstrap-db (only for the empty database on the first run).
Each rehearsal root gets its own Compose project and database volume.
It does not use GHCR or SSH. The staging path never accepts local
test tags. To exercise rollback locally, use a deliberately unavailable
candidate image with the same migration fingerprint and verify a failed
deployment leaves the previous pointer and API working.

Run the isolated deployment-script regression with `bash deploy/staging/deploy.test.sh`.
It checks control flow with fake Docker and HTTP commands and does not contact staging.
