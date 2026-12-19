# Deploying BookYourShow (free tier)

| Piece | Where | Cost |
|---|---|---|
| Web (Next.js) | Vercel Hobby | free |
| API, Java mailer, RAG, Postgres, MongoDB, Redis, Kafka, Caddy | one Oracle Cloud **Always Free** VM (Ampere A1, 2 OCPU / 12 GB, arm64) | free |
| Container images | GitHub Container Registry (built by GitHub Actions on native amd64 + arm64 runners) | free (public repo) |
| Email | Brevo (300 emails/day) | free |
| HTTPS | Caddy + Let's Encrypt, automatic | free |
| Uptime alerts | UptimeRobot | free |

```
 browser ─► Vercel (web) ──HTTPS──► Caddy :443 on the VM ─► api ─┬─ postgres, mongodb, redis
                                                                 ├─ kafka ─► notification (Java) ─► Brevo SMTP
 GitHub push to main ─► CI ─► build images ─► GHCR ─► SSH: deploy.sh on the VM (pinned to the commit SHA)
```

What happens on each push to `main` (`.github/workflows/deploy.yml`):
1. The full CI runs: API tests against real Postgres, Mongo and Redis; web typecheck and build; Java tests with embedded Kafka; compose validation.
2. Images for `api`, `notification` and `rag` are built natively for amd64 and arm64, then merged into `:<sha>` and `:latest` tags.
3. The workflow SSHes into the VM. `deploy.sh` checks out that exact commit, pulls those exact images and runs `docker compose up -d --wait`. The API applies database migrations before it starts.
4. It smoke-tests `https://<API_DOMAIN>/api/v1/health/live` from outside.

The VM never builds anything, and no long-lived credentials are stored on it: the registry token is piped in for each deploy.

---

## One-time setup: the steps only you can do

### 1. Oracle Cloud VM (≈ 20 min)
1. Create an Oracle Cloud account (it asks for a card for identity checks; Always Free resources are never charged). Pick a home region close to India, for example **Mumbai** or **Hyderabad**.
2. **Compute → Instances → Create**:
   - Image: **Canonical Ubuntu 24.04** (not "Minimal"; the aarch64 build is used with an A1 shape).
   - Shape: **VM.Standard.A1.Flex** (Ampere tab), **2 OCPU / 12 GB**. Do not go higher: the free allowance was reportedly halved from 4 OCPU / 24 GB in June 2026, and oversized A1 instances are reported to be disabled when the trial ends.
   - Not `VM.Standard.E2.1.Micro` (the default): its 1 GB of memory cannot run this stack.
   - Add your SSH public key.
   - If A1 capacity is "out of host capacity", retry later or in another availability domain. That error is common.
3. **Networking → the VM's subnet → Security list → Add ingress rules**: TCP 80 and 443 (and UDP 443) from `0.0.0.0/0`.
4. SSH in and run the bootstrap. It installs Docker, opens the VM's own iptables, adds swap and automatic security updates, clones the app and installs the nightly backup:
   ```bash
   ssh ubuntu@<VM_IP>
   curl -fsSL https://raw.githubusercontent.com/DevGami/bookyourshow/main/infra/oracle-cloud/bootstrap.sh | bash
   exit   # log in again so the docker group applies
   ```

### 2. Secrets file on the VM
```bash
cd ~/bookyourshow
cp .env.prod.example .env.prod && chmod 600 .env.prod && nano .env.prod
```
- Generate every password and secret with `openssl rand -base64 32`.
- **No domain?** Use `API_DOMAIN=api.<ip-with-dashes>.sslip.io` (for example `api.141-148-1-2.sslip.io`). Caddy gets a real certificate for it.
- Set `ADMIN_EMAIL` and `ADMIN_PASSWORD` (12+ characters). The admin account is created on first start and never touched again.
- Razorpay stays in **test mode**: the API refuses `rzp_live_` keys.

### 3. Brevo (email)
1. Sign up at brevo.com and verify a sender address. Every email is sent from it (`SMTP_FROM_EMAIL`).
2. **SMTP & API → SMTP**: copy the login into `SMTP_USER` and generate an SMTP key for `SMTP_PASS`.

### 4. GitHub: secrets and variables for the deploy workflow
In **DevGami/bookyourshow → Settings → Secrets and variables → Actions**:

| Kind | Name | Value |
|---|---|---|
| secret | `VM_HOST` | the VM's public IP |
| secret | `VM_USER` | `ubuntu` |
| secret | `VM_SSH_KEY` | a **new** deploy key's private half (see below) |
| secret | `VM_KNOWN_HOSTS` | output of `ssh-keyscan <VM_IP>` (pins the host key) |
| variable | `API_URL` | `https://<API_DOMAIN>` (used by the smoke test) |

To create a deploy-only key:
```bash
ssh-keygen -t ed25519 -f bys_deploy -N "" -C "github-actions-deploy"
ssh-copy-id -i bys_deploy.pub ubuntu@<VM_IP>    # then paste bys_deploy (private) into VM_SSH_KEY
```
Until `VM_HOST` exists, the workflow still builds and publishes the images and skips the rollout with a warning.

**First deploy:** push to `main`, or open **Actions → deploy → Run workflow**. Startup is fully automatic:
- migrations run;
- the theatres and the admin are created;
- the first TMDB sync runs (20 movies);
- 7 days of showtimes are generated.

The catalogue then refreshes **every hour** from TMDB's *What's Popular → In Theaters (India)* list.

### 5. Vercel (web)
1. **Add New → Project →** import `DevGami/bookyourshow`, then set **Root Directory** to `apps/web`.
2. Set these environment variables, then deploy:
   - `NEXT_PUBLIC_API_URL` = `https://<API_DOMAIN>/api/v1`
   - `NEXT_PUBLIC_RAZORPAY_KEY_ID` = the same `rzp_test_…` key
   - `NEXT_PUBLIC_RECAPTCHA_SITE_KEY` (optional)
3. Put the Vercel URL in `.env.prod` as `FRONTEND_URL` (CORS and email links), then redeploy the API.

`apps/web/vercel.json` skips Vercel builds for pushes that don't touch the web app.

### 6. Integrations that need the public URLs
- **Razorpay (test mode) → Webhooks:**
  - URL: `https://<API_DOMAIN>/api/v1/payments/webhook`
  - Events: `payment.captured`, `order.paid`, `payment.failed`
  - Put the webhook secret in `RAZORPAY_WEBHOOK_SECRET`.
- **Google sign-in (optional):** add `https://<API_DOMAIN>/api/v1/auth/google/callback` as an authorised redirect URI.
- **UptimeRobot:** add an HTTP(S) monitor on `https://<API_DOMAIN>/api/v1/health/live` every 5 minutes, and a keyword monitor on `/api/v1/health` for `"failed":0` to catch stuck events.

---

## Operating it

| Task | Command (on the VM, in `~/bookyourshow`) |
|---|---|
| Status | `docker compose -f docker-compose.prod.yml --env-file .env.prod ps` |
| Logs | `docker compose -f docker-compose.prod.yml --env-file .env.prod logs -f api notification` |
| Deploy by hand | `bash infra/oracle-cloud/deploy.sh < /dev/null` |
| Roll back | `DEPLOY_SHA=<older sha> bash infra/oracle-cloud/deploy.sh < /dev/null` (`~/deployments.log` lists previous ones) |
| Health | `curl https://<API_DOMAIN>/api/v1/health` (databases, Kafka, outbox backlog) |
| Backup now | `infra/oracle-cloud/backup.sh` (nightly at 03:15; 7 days kept in `~/backups`) |
| Restore | `infra/oracle-cloud/restore.sh ~/backups/postgres-….dump ~/backups/mongo-….archive.gz` |
| Copy backups off the VM | `scp ubuntu@<VM_IP>:backups/*.dump .`, or upload to a private Oracle Object Storage bucket (20 GB free) |

Notes:
- **Private images:** GHCR packages start private. The deploy passes a short-lived token, so that works as is. To pull by hand, either make the three `bys-*` packages public (Package settings → Change visibility) or `docker login ghcr.io` with a read-only token first.
- **Backups stay off GitHub on purpose:** the repository is public, and the dumps contain user emails and password hashes.
- **Without Kafka** (for example, a smaller VM), drop the `kafka` and `notification` services. With `KAFKA_BROKERS` unreachable, the API's outbox delivers the emails directly (see [EVENTS.md](EVENTS.md)).
- **Memory:** about 4 GB in use with the RAG service, about 1.5 GB without it. The 12 GB A1 VM has room for both.

## What was verified locally (2026-12-11)
The production compose file was run end to end on Docker Desktop with locally built images (`API_DOMAIN=localhost`; Caddy issued a local certificate):
- **Fresh databases:** migrations applied, 5 theatres and the admin created, first TMDB sync brought in 20 movies, 595 showtimes generated.
- **HTTPS through Caddy:** `/health` reports every dependency connected and an empty outbox.
- **Sign-up over HTTPS:** the welcome email went API → outbox → Kafka → Java → SMTP, and the OTP code email went direct from the API. Both used the configured sender, and the user's name was HTML-escaped.
- **Chatbot streaming (SSE):** passes through Caddy without buffering; the first tokens arrive in about 3 s.
- **Kafka data:** survives a container recreate.
- **Workflows:** pass `actionlint`. The VM scripts pass `shellcheck`.

Not verifiable from here: the real Oracle VM, GHCR, Vercel, Brevo and Let's Encrypt. These need your accounts (steps 1–6).
