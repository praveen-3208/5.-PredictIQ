# PredictIQ Deployment Guide (Render + Vercel)

This guide covers deploying **PredictIQ** with the **FastAPI + Scikit-learn + SQLite** backend on **Render** and the **React + Vite** frontend on **Vercel**.

---

## 1. Pre-Deployment Checklist

- Ensure all changes are committed to your Git repository (GitHub/GitLab/Bitbucket).
- Confirm no `.env`, `*.db`, or `*.joblib` runtime artifacts are tracked in Git (`.gitignore` excludes them while keeping `backend/.env.example` and `frontend/.env.example`).
- Note that PredictIQ runs as a **single-instance** web service when using SQLite (do not horizontally scale multiple web instances against one SQLite file).

---

## 2. Deploy the FastAPI Backend on Render

### Option A: Blueprint Deploy (`render.yaml`) — Recommended

1. In the [Render Dashboard](https://dashboard.render.com/), click **New +** → **Blueprint**.
2. Connect your repository containing `render.yaml` at the repository root.
3. Render automatically reads [render.yaml](render.yaml) with:
   - **Root Directory:** `backend`
   - **Build Command:** `pip install --upgrade pip && pip install -r requirements.txt`
   - **Start Command:** `uvicorn app.main:app --host 0.0.0.0 --port $PORT`
   - **Health Check Path:** `/api/health`
   - **Persistent Disk:** `predictiq-sqlite-data` mounted at `/var/data` (`1 GB`)
   - **Env Var:** `PREDICTIQ_DATA_DIR=/var/data` (stores both `predictiq.db` and retrained `.joblib` models on the persistent disk)
4. When prompted for un-synced environment variables:
   - `CORS_ORIGINS`: temporarily enter `http://localhost:5173` (you will update this with your exact Vercel URL right after Step 3).
   - `CORS_ORIGIN_REGEX`: optionally leave blank, or set `https://predictiq-.*\.vercel\.app` to allow Vercel preview deployments.
5. Click **Apply** and wait for the service to reach **Live** status.
6. Verify your backend URL (example: `https://predictiq-backend.onrender.com`):
   - `GET https://<your-render-url>/api/health` → `{"status":"ok","service":"PredictIQ API","database":"ok","model_ready":true,"model_version":"v1.0.0"}`

### Option B: Manual Render Web Service (or Free Tier without Persistent Disk)

> **Important SQLite Persistence Note:** Render Persistent Disks require a paid instance plan (`starter` or above). On Render's Free plan, persistent disks are unavailable; the filesystem resets on each deploy or sleep/wake cycle, and PredictIQ will re-initialize SQLite and train baseline `v1.0.0` automatically on startup.

1. Click **New +** → **Web Service** and select your repository.
2. Set:
   - **Root Directory:** `backend`
   - **Runtime:** `Python 3`
   - **Build Command:** `pip install --upgrade pip && pip install -r requirements.txt`
   - **Start Command:** `uvicorn app.main:app --host 0.0.0.0 --port $PORT`
   - **Health Check Path:** `/api/health`
3. Under **Disks** (Starter+ plans): add a disk mounted at `/var/data`.
4. Under **Environment Variables**:
   - `PYTHON_VERSION` = `3.12.8`
   - `PREDICTIQ_DATA_DIR` = `/var/data` *(omit if deploying on Free plan without disk)*
   - `CORS_ORIGINS` = `https://<your-vercel-domain>.vercel.app`

---

## 3. Deploy the React + Vite Frontend on Vercel

1. In the [Vercel Dashboard](https://vercel.com/new), click **Add New…** → **Project** and import the same repository.
2. Configure Project Settings:
   - **Framework Preset:** `Vite` (auto-detected from [frontend/vercel.json](frontend/vercel.json))
   - **Root Directory:** `frontend`
   - **Build Command:** `npm run build`
   - **Output Directory:** `dist`
3. Add the required Environment Variable:
   - `VITE_API_BASE_URL` = `https://<your-render-url>` *(no trailing slash, e.g. `https://predictiq-backend.onrender.com`)*
4. Click **Deploy**.
5. Note your assigned production domain (example: `https://predictiq-app.vercel.app`).

---

## 4. Connect CORS Between Vercel & Render

1. Open your `predictiq-backend` service in Render → **Environment**.
2. Set `CORS_ORIGINS` to your exact Vercel production URL (comma-separated if you also want localhost or a custom domain):
   ```text
   https://predictiq-app.vercel.app,http://localhost:5173
   ```
3. Save changes so Render restarts with the updated CORS allowlist.

---

## 5. Post-Deployment Smoke Verification

1. Open `https://<your-vercel-domain>` in a browser.
2. Confirm **Overview Dashboard** displays all 3 simulated machines (`Industrial Motor`, `Cooling Pump`, `Production Conveyor`) with live chart updates and zero CORS errors in DevTools.
3. Open **Live Simulator**, inject a simulated fault (e.g., `Bearing Wear`), verify a **Smart Alert** is created, and click **Reset All Healthy**.
4. Open **Self-Learning AI**, confirm an alert as `Real Failure` or `False Alarm`, and verify feedback persists across page reloads.
5. Open **Analytics & Reports** and click **Download CSV Report** to verify `/api/analytics/export` downloads `predictiq_telemetry_report.csv`.

---

## 6. Local Development Reference

- **Backend:**
  ```bash
  cd backend
  cp .env.example .env   # optional
  pip install -r requirements.txt
  uvicorn app.main:app --host 127.0.0.1 --port 8000 --reload
  ```
- **Frontend:**
  ```bash
  cd frontend
  cp .env.example .env   # leave VITE_API_BASE_URL empty to use Vite /api proxy
  npm install
  npm run dev
  ```
