# Deploying Cal-Track on Hostinger Ubuntu VPS

This guide takes you from a fresh Ubuntu VPS to Cal-Track running on your own HTTPS subdomain (e.g., `caltrack.yourdomain.com`) with iPhone home-screen installation and Apple Watch / Apple Health syncing.

---

## 1. Point a Subdomain to Your VPS
In your domain DNS settings (Cloudflare, Hostinger DNS, Namecheap, etc.), add an **A record**:
- **Name / Host:** `caltrack` (so the URL is `https://caltrack.yourdomain.com`)
- **Points to:** Your Hostinger VPS IPv4 address

*(HTTPS is required by iOS Safari for camera barcode scanning, photo capture, and microphone dictation.)*

---

## 2. Install Docker on Ubuntu
SSH into your Hostinger VPS and run:

```bash
sudo apt update && sudo apt upgrade -y
curl -fsSL https://get.docker.com | sudo sh
sudo usermod -aG docker $USER
newgrp docker
```

Verify Docker Compose works:
```bash
docker compose version
```

---

## 3. Upload & Configure Cal-Track
Copy this project folder to `/opt/cal-track` on your VPS (via `git clone` or `scp`), then:

```bash
cd /opt/cal-track
cp .env.example .env
cp Caddyfile.example Caddyfile
```

1. Edit `.env`:
   - Set `SESSION_SECRET` to a random string (run `openssl rand -hex 32` to generate one).
   - Set `APP_URL=https://caltrack.yourdomain.com`.
   - Optionally paste your `OPENROUTER_API_KEY` (or you can enter it later inside the app under **Profile → OpenRouter AI Settings**).
2. Edit `Caddyfile`:
   - Replace `caltrack.yourdomain.com` with your actual subdomain.

---

## 4. Launch Cal-Track with Automatic HTTPS
```bash
docker compose --profile caddy up -d --build
```

Check it is healthy:
```bash
docker compose ps
```
Open `https://caltrack.yourdomain.com` on your iPhone!

*(Note: If you later install Coolify or Nginx Proxy Manager on the VPS to manage multiple apps visually, just run `docker compose up -d --build` without `--profile caddy` and point your proxy to port `3000`.)*

---

## 5. First-Time Group Setup
1. Open the app URL on your phone — since no accounts exist yet, you'll create the **Admin** account (Tim).
2. Complete the 3-step onboarding (you can pin **Huel Black** right away!).
3. Go to **Profile → Group Invites (Admin)** and create invite codes for **Christy**, **Rob**, and **Rob's wife**.
4. In **Profile → Household**, create a household (e.g., *Tim & Christy*) and share the `HOME-XXXXXX` code with Christy so you share recipes and a live grocery list.

---

## 6. Install as an iPhone App (PWA)
1. Open `https://caltrack.yourdomain.com` in **Safari** on iPhone.
2. Tap the **Share** button (square with arrow).
3. Tap **Add to Home Screen** → **Add**.
4. Launch **Cal-Track** from your home screen with its botanical leaf icon!

---

## 7. Connect Apple Watch & Apple Health
1. Open **Profile → Apple Health & Watch Sync** inside Cal-Track and copy your **Personal Webhook URL**.
2. **Recommended (Automatic Background Sync):** Install **Health Auto Export** on iPhone → create a REST API Automation → paste your Personal Webhook URL → enable `Active Energy`, `Basal Energy`, `Step Count`, `Apple Exercise Time`, `Weight`, and `Workouts`.
3. **Free Shortcut Option:** Create an iOS Personal Automation that reads Apple Health samples and sends JSON to your Webhook URL (and optionally calls `GET` on your Summary URL to write logged calories and water back to Apple Health).

---

## 8. Automatic Daily Backup (Recommended)
Add a daily cron job (`crontab -e`) to back up your SQLite database & photos:

```cron
0 3 * * * tar -czf /root/caltrack-backup-$(date +\%F).tar.gz -C /opt/cal-track data
```
