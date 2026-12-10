# 臺灣擲筊模擬器 (Taiwanese Jiaobei Simulator)

前後端分離的臺灣擲筊模擬器練習專案，專為 **Vercel（前端）+ Render（後端）** 免費部署設計。

## 專案結構

```text
.
├── backend/          # FastAPI + SQLAlchemy (部署於 Render)
├── frontend/         # React + Vite + TypeScript + Tailwind CSS (部署於 Vercel)
└── README.md
```

## 核心功能
- **後端權威擲筊**：50% 聖筊、25% 笑筊、25% 陰筊，連勝由後端計算與記錄，防止前端竄改分數。
- **三種排行榜（台灣時間 `UTC+8`）**：
  - 每日排行榜（今日最高單次連勝）
  - 週排行榜（本週一至今最高單次連勝）
  - 累積排行榜（歷史最高單次連勝）
- **雙登入模式**：支援 **Google 登入 (OAuth 2.0)** 與 **訪客試玩**。
- **廟宇互動體驗**：SVG 紅木雙筊拋擲動畫、Web Audio API 擬真木筊聲響、問事輸入框與個人戰績。

---

## 本地開發啟動方式

### 1. 啟動後端 (`backend/`)
```powershell
cd backend
python -m venv .venv
.\.venv\Scripts\Activate.ps1
pip install -r requirements.txt
Copy-Item .env.example .env
uvicorn app.main:app --reload --port 8000
```
後端啟動後可開啟 `http://localhost:8000/docs` 查看自動產生的 Swagger API 文件。

### 2. 啟動前端 (`frontend/`)
```powershell
cd frontend
npm install
Copy-Item .env.example .env.local
npm run dev
```
前端預設運行於 `http://localhost:5173`。

---

## 部署指南：Vercel + Render

### 1. 部署後端到 Render
1. 將專案推上 GitHub。
2. 在 Render 建立 **PostgreSQL** 資料庫，複製其 Internal/External `DATABASE_URL`。
3. 在 Render 建立 **Web Service**，連接同一個 GitHub 倉庫：
   - **Root Directory**: `backend`
   - **Build Command**: `pip install -r requirements.txt`
   - **Start Command**: `uvicorn app.main:app --host 0.0.0.0 --port $PORT`
4. 在 Render **Environment Variables** 設定：
   - `DATABASE_URL`: 你的 PostgreSQL 連線字串
   - `JWT_SECRET`: 一串隨機長密鑰
   - `GOOGLE_CLIENT_ID`: （選填）Google Cloud Console 申請的 Client ID
   - `FRONTEND_ORIGINS`: 先填 `http://localhost:5173`，待 Vercel 部署完成後補上 Vercel 網址（逗號分隔）

### 2. 部署前端到 Vercel
1. 在 Vercel Import 同一個 GitHub 倉庫：
   - **Root Directory**: `frontend`
   - **Framework Preset**: `Vite`
2. 在 Vercel **Environment Variables** 設定：
   - `VITE_API_URL`: 你的 Render 後端網址（例如 `https://jiaobei-api.onrender.com`，結尾不要加 `/`）
   - `VITE_GOOGLE_CLIENT_ID`: （選填）與後端相同的 Google Client ID
3. 部署完成後，回到 Render 將 Vercel 網址加入 `FRONTEND_ORIGINS`（例如 `http://localhost:5173,https://your-app.vercel.app`）以放行 CORS。

### 3. Google Cloud Console 設定（啟用 Google 登入時）
1. 至 [Google Cloud Console](https://console.cloud.google.com/) → **APIs & Services** → **Credentials** → 建立 **OAuth 2.0 Client ID**（Web application）。
2. 在 **Authorized JavaScript origins** 加入：
   - `http://localhost:5173`
   - `https://your-app.vercel.app`
3. 將產生的 Client ID 分別填入前後端的環境變量即可。
