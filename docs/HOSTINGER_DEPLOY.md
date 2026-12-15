# Deploying HRMS on a Hostinger VPS

Target setup (all containers on one VPS, Caddy in front). Two published
stacks share one MySQL container and one NLP service:

| Public URL | Container | Database |
| --- | --- | --- |
| `https://hrms1.oxfordsuitesmakati.io` | frontend (prod) | — |
| `https://api-hrms1.oxfordsuitesmakati.io` | backend (prod) | `hotel_hr` |
| `https://testhrms1.oxfordsuitesmakati.io` | frontend-test | — |
| `https://testapi-hrms1.oxfordsuitesmakati.io` | backend-test | `hotel_hr_test` |
| `https://nlp-hrms1.oxfordsuitesmakati.io` | nlp (shared by both stacks) | — |

Caddy (`deploy/Caddyfile`) requests HTTPS certificates automatically once DNS
points at the VPS. Only ports 80/443 are exposed.

## 0. Before you start

- Hostinger **VPS KVM 2 or higher** (2 CPU / 8 GB RAM recommended), Ubuntu 24.04.
  A shared/Cloud plan cannot run the Node frontend or the Python NLP service.
- The old Dokploy server must stay up until the new site is verified, so you
  can dump its database if you need existing data (step 6).

## 1. Open firewall ports in hPanel

hPanel → VPS → Firewall: allow inbound **80** and **443** (SSH/22 is allowed
by default). Without this, Caddy cannot get certificates or serve traffic.

## 2. Point DNS at the VPS

In the DNS zone for `oxfordsuitesmakati.io` (Hostinger: Websites/Domains →
DNS Zone), set or replace these **A** records to the VPS public IP
(hPanel → VPS shows it). Use TTL 300 while testing.

| Name | Type | Value |
| --- | --- | --- |
| `hrms1` | A | `<VPS IP>` |
| `api-hrms1` | A | `<VPS IP>` |
| `testhrms1` | A | `<VPS IP>` |
| `testapi-hrms1` | A | `<VPS IP>` |
| `nlp-hrms1` | A | `<VPS IP>` |

Delete any conflicting A/AAAA records for these three names. Wait a few
minutes, then verify from your PC:

```bash
nslookup hrms1.oxfordsuitesmakati.io
```

It must answer with the VPS IP before you continue — Caddy issues
certificates only when the names resolve to this server.

## 3. Install Docker on the VPS

SSH in as root (hPanel → VPS → SSH access, or any SSH client):

```bash
curl -fsSL https://get.docker.com | sh
docker compose version
```

## 4. Get the code and configure secrets

```bash
git clone <your-repo-url> hrms
cd hrms
cp deploy/.env.example deploy/.env.production
```

Edit `deploy/.env.production` (the example file lists every variable):

- `DB_PASSWORD` — new strong random password (the database is created fresh).
- `APP_KEY` and `APP_KEY_TEST` — generate on your PC inside
  `backend-laravel/` with `php artisan key:generate --show` (run it twice
  for two different keys), then copy the printed values in.
- `MAIL_*`, `GEMINI_*`, `CHAT_*`, `JOB_*`, `ZOOM_*`, `TURNSTILE_SECRET_KEY` —
  copy the real values from your old `dokploy-backend.env` (keep that file on
  your PC only; never commit it).
- `VITE_TURNSTILE_SITE_KEY` — from your old `dokploy-frontend.env`.
- Leave `RUN_MIGRATIONS=true` for this first deploy.

## 5. Start everything

First build takes several minutes (composer, npm, spaCy model download):

```bash
docker compose --env-file deploy/.env.production up -d --build
docker compose ps
docker compose logs -f backend nlp frontend caddy
```

## 6. Database: import your XAMPP database

Production and test each get their own database in the same MySQL container
(`hotel_hr` and `hotel_hr_test`). Both start from your current local XAMPP
`hotel_hr` dump, so test data mirrors production but changes stay isolated.

1. On your PC, start MySQL in XAMPP and dump the database:

   ```bat
   C:\xampp1\mysql\bin\mysqldump.exe -uroot --single-transaction hotel_hr > hotel_hr.sql
   ```

2. Copy the dump to the VPS (`scp hotel_hr.sql root@<VPS IP>:/root/hrms/`).
   Never commit this file — it contains real user data.
3. Import it into **both** databases:

   ```bash
   docker compose exec -T mysql mysql -uroot -p'<DB_PASSWORD from .env.production>' hotel_hr < hotel_hr.sql
   docker compose exec -T mysql mysql -uroot -p'<DB_PASSWORD from .env.production>' hotel_hr_test < hotel_hr.sql
   ```

4. Because the dump already matches the current code, keep migrations off:
   set `RUN_MIGRATIONS=false` in `deploy/.env.production` right after the
   first start and recreate both backends
   (`docker compose up -d backend backend-test`) so restarts never
   auto-migrate. (For a brand-new empty server instead: leave
   `RUN_MIGRATIONS=true` for prod and run
   `docker compose exec backend php artisan db:seed --force`.)
5. Uploaded files (resumes, documents) are not in the database dump. Copy
   your local `backend-laravel/storage/app` uploads if needed:
   `docker compose cp backend-laravel/storage/app/. backend:/var/www/html/storage/app/`

## 7. Verify

```bash
curl -I https://hrms1.oxfordsuitesmakati.io
curl -I https://api-hrms1.oxfordsuitesmakati.io
curl -I https://testhrms1.oxfordsuitesmakati.io
curl -I https://testapi-hrms1.oxfordsuitesmakati.io
curl https://nlp-hrms1.oxfordsuitesmakati.io/health
```

Then open `https://hrms1.oxfordsuitesmakati.io` in a browser, log in, and
submit a test application to confirm NLP screening responds.

## Updating later

```bash
cd hrms && git pull
docker compose --env-file deploy/.env.production up -d --build
```

## Troubleshooting

| Symptom | Likely cause | Fix |
| --- | --- | --- |
| `502 Bad Gateway` | Container down or still building | `docker compose ps`, `docker compose logs <service>` |
| Certificate errors / site unreachable | DNS not pointing at VPS yet, or ports 80/443 blocked | Re-check step 2 (`nslookup`) and step 1 (firewall); watch `docker compose logs caddy` |
| Browser CORS errors | `CORS_ALLOWED_ORIGINS` / `VITE_API_BASE_URL` mismatch | Fix values in `deploy/.env.production`, rebuild: `docker compose up -d --build frontend backend` |
| Login fails with database error | Wrong `DB_PASSWORD` or migrations not run | `docker compose exec backend php artisan migrate --force` |
| NLP health check fails | spaCy model download or Tesseract issue | `docker compose logs nlp` |

## Backups

At minimum, schedule a nightly database dump on the VPS, for example:

```cron
30 2 * * * cd /root/hrms && docker compose exec -T mysql mysqldump -uroot -p'<DB_PASSWORD>' hotel_hr | gzip > /root/backups/hotel_hr-$(date +\%F).sql
```
