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
