import { GoogleLogin } from "@react-oauth/google";
import {
  Camera,
  ChevronDown,
  ChevronUp,
  Flame,
  History,
  Loader2,
  LogOut,
  Pencil,
  RotateCcw,
  Shield,
  Trophy,
  UserCheck,
  Volume2,
  VolumeX,
  X,
} from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { templeAudio } from "./audio/woodSound";
import { AdminPanel } from "./components/AdminPanel";
import { JiaobeiViewport, type JiaobeiViewportHandle } from "./components/JiaobeiViewport";
import { LeaderboardPanel } from "./components/LeaderboardPanel";
import {
  api,
  getStoredToken,
  setStoredToken,
  type GameHistoryResponse,
  type LeaderboardPeriod,
  type LeaderboardResponse,
  type ThrowOutcome as ApiThrowOutcome,
  type ThrowResponse,
  type UserPublic,
} from "./lib/api";
import {
  CAMERA_PRESETS,
  DIVINATION_META,
  WOOD_FINISHES,
  type CameraPreset,
  type DivinationResultType,
  type ThrowOutcome as SceneThrowOutcome,
  type ThrowPhase,
  type WoodFinish,
} from "./types/jiaobei";

const GOOGLE_CLIENT_ID = import.meta.env.VITE_GOOGLE_CLIENT_ID || "";

const OUTCOME_LABEL: Record<ApiThrowOutcome, string> = {
  shengjiao: "聖筊",
  xiaojiao: "笑筊",
  yinjiao: "陰筊",
};

const OUTCOME_MEANING: Record<ApiThrowOutcome, string> = {
  shengjiao: "神明應允！一平一凸，吉兆連連，連續聖筊 +1！",
  xiaojiao: "神明微笑不語（兩平朝上），請釐清心意後再誠心擲筊。本輪連勝結算。",
  yinjiao: "神明暫不應允（兩凸朝上），事有保留或時機未到。本輪連勝結算。",
};

const GUEST_STORAGE_KEY = "jiaobei_local_guest_v1";

interface LocalGuestState {
  display_name: string;
  current_streak: number;
  best_streak: number;
  recent_throws: GameHistoryResponse["recent_throws"];
  top_streaks: GameHistoryResponse["top_streaks"];
}

function loadLocalGuest(): LocalGuestState {
  try {
    const raw = localStorage.getItem(GUEST_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<LocalGuestState>;
      return {
        display_name: parsed.display_name || "訪客",
        current_streak: typeof parsed.current_streak === "number" ? parsed.current_streak : 0,
        best_streak: typeof parsed.best_streak === "number" ? parsed.best_streak : 0,
        recent_throws: Array.isArray(parsed.recent_throws) ? parsed.recent_throws.slice(0, 20) : [],
        top_streaks: Array.isArray(parsed.top_streaks) ? parsed.top_streaks.slice(0, 10) : [],
      };
    }
  } catch {
    // ignore storage errors
  }
  return {
    display_name: "訪客",
    current_streak: 0,
    best_streak: 0,
    recent_throws: [],
    top_streaks: [],
  };
}

function saveLocalGuest(state: LocalGuestState): void {
  try {
    localStorage.setItem(GUEST_STORAGE_KEY, JSON.stringify(state));
  } catch {
    // ignore storage errors
  }
}

function rollLocalOutcome(): ApiThrowOutcome {
  const r = Math.floor(Math.random() * 4);
  if (r < 2) return "shengjiao";
  if (r === 2) return "xiaojiao";
  return "yinjiao";
}

function mapServerToSceneOutcome(res: ThrowResponse): SceneThrowOutcome {
  const randomSwap = Math.random() < 0.5;
  let type: DivinationResultType = "sheng";
  let leftSide: SceneThrowOutcome["leftSide"] = randomSwap ? "flat" : "convex";
  let rightSide: SceneThrowOutcome["rightSide"] = randomSwap ? "convex" : "flat";

  if (res.result === "xiaojiao") {
    type = "xiao";
    leftSide = "flat";
    rightSide = "flat";
  } else if (res.result === "yinjiao") {
    type = "yin";
    leftSide = "convex";
    rightSide = "convex";
  }

  return {
    type,
    leftSide,
    rightSide,
    guidance: res.meaning,
  };
}

export default function App() {
  const viewportRef = useRef<JiaobeiViewportHandle | null>(null);

  // Auth state (logged-in Google user; null = local-only guest)
  const [user, setUser] = useState<UserPublic | null>(null);
  const [localGuest, setLocalGuest] = useState<LocalGuestState>(() => loadLocalGuest());
  const [authLoading, setAuthLoading] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [loginModalOpen, setLoginModalOpen] = useState(false);
  const [editingName, setEditingName] = useState(false);
  const [newNameInput, setNewNameInput] = useState("");

  // 3D scene & throw state
  const [woodFinish, setWoodFinish] = useState<WoodFinish>("vermilion");
  const [cameraPreset, setCameraPreset] = useState<CameraPreset>("angled");
  const [phase, setPhase] = useState<ThrowPhase>("idle_held");
  const [muted, setMuted] = useState(false);
  const [dockCollapsed, setDockCollapsed] = useState(false);

  // Game & backend sync state
  const [wishText, setWishText] = useState("");
  const [pendingServerRes, setPendingServerRes] = useState<ThrowResponse | null>(null);
  const [settledRes, setSettledRes] = useState<ThrowResponse | null>(null);
  const [isRequesting, setIsRequesting] = useState(false);
  const [throwError, setThrowError] = useState<string | null>(null);

  // Drawer state (leaderboard / history / admin)
  const [drawerOpen, setDrawerOpen] = useState<"leaderboard" | "history" | "admin" | null>(null);
  const [serverWaking, setServerWaking] = useState(false);
  const [period, setPeriod] = useState<LeaderboardPeriod>("daily");
  const [leaderboard, setLeaderboard] = useState<LeaderboardResponse | null>(null);
  const [lbLoading, setLbLoading] = useState(false);
  const [history, setHistory] = useState<GameHistoryResponse | null>(null);

  const pendingResRef = useRef<ThrowResponse | null>(null);
  pendingResRef.current = pendingServerRes;

  const isBusy = isRequesting || phase === "lifting" || phase === "tossing" || phase === "settling";

  const fetchLeaderboard = useCallback(async (targetPeriod: LeaderboardPeriod) => {
    setLbLoading(true);
    try {
      const res = await api.getLeaderboard(targetPeriod);
      setLeaderboard(res);
    } catch {
      // Keep previous leaderboard visible on transient error
    } finally {
      setLbLoading(false);
    }
  }, []);

  const fetchHistory = useCallback(async () => {
    if (!getStoredToken()) return;
    try {
      const res = await api.getHistory();
      setHistory(res);
    } catch {
      // Ignore silent history fetch error
    }
  }, []);

  // Pre-warm Render backend on page load and show a friendly waking banner if cold-starting
  useEffect(() => {
    let settled = false;
    const slowTimer = window.setTimeout(() => {
      if (!settled) setServerWaking(true);
    }, 1500);

    api
      .healthCheck()
      .then(() => {
        settled = true;
        window.clearTimeout(slowTimer);
        setServerWaking(false);
        void fetchLeaderboard(period);
      })
      .catch(() => {
        settled = true;
        window.clearTimeout(slowTimer);
        setServerWaking(false);
      });

    return () => {
      settled = true;
      window.clearTimeout(slowTimer);
    };
    // Run once on initial mount
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const token = getStoredToken();
    if (!token) return;
    api
      .getMe()
      .then((me) => {
        if (me.is_guest) {
          // Clear legacy guest token so guests run 100% locally without writing to DB
          setStoredToken(null);
          return;
        }
        setUser(me);
        void fetchHistory();
      })
      .catch(() => {
        setStoredToken(null);
      });
  }, [fetchHistory]);

  useEffect(() => {
    void fetchLeaderboard(period);
  }, [period, fetchLeaderboard]);

  const handleToggleMute = useCallback(() => {
    setMuted((prev) => {
      const next = !prev;
      templeAudio.setMuted(next);
      return next;
    });
  }, []);

  const handleGoogleSuccess = async (credential?: string) => {
    if (!credential) return;
    setAuthError(null);
    setAuthLoading(true);
    try {
      const res = await api.googleLogin(credential);
      setStoredToken(res.access_token);
      setUser(res.user);
      setLoginModalOpen(false);
      void fetchHistory();
      void fetchLeaderboard(period);
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : "Google 登入失敗");
    } finally {
      setAuthLoading(false);
    }
  };

  const handleLogout = () => {
    setStoredToken(null);
    setUser(null);
    setSettledRes(null);
    setHistory(null);
    void fetchLeaderboard(period);
  };

  const handleRenameSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = newNameInput.trim();
    if (!trimmed) {
      setEditingName(false);
      return;
    }
    try {
      if (!user) {
        setLocalGuest((prev) => {
          const next = { ...prev, display_name: trimmed.slice(0, 32) };
          saveLocalGuest(next);
          return next;
        });
      } else {
        const updated = await api.updateMyName(trimmed);
        setUser(updated);
      }
      setEditingName(false);
    } catch {
      setEditingName(false);
    }
  };

  const handleThrow = useCallback(async () => {
    if (isBusy) return;

    setThrowError(null);
    setSettledRes(null);

    // Guest mode: 100% local in browser (instant, never written to DB or leaderboard)
    if (!user) {
      const outcome = rollLocalOutcome();
      const nowIso = new Date().toISOString();
      const wish = wishText.trim() || null;
      const prevStreak = localGuest.current_streak;
      const nextStreak = outcome === "shengjiao" ? prevStreak + 1 : 0;
      const endedStreak = outcome !== "shengjiao" && prevStreak > 0 ? prevStreak : null;
      const isNewBest = outcome === "shengjiao" && nextStreak > localGuest.best_streak;
      const nextBest = Math.max(localGuest.best_streak, nextStreak);

      const localRes: ThrowResponse = {
        result: outcome,
        result_label: OUTCOME_LABEL[outcome],
        meaning: OUTCOME_MEANING[outcome],
        current_streak: nextStreak,
        ended_streak: endedStreak,
        is_new_personal_best: isNewBest,
        best_streak: nextBest,
        wish_text: wish,
        created_at: nowIso,
      };

      setPendingServerRes(localRes);
      pendingResRef.current = localRes;
      viewportRef.current?.throwBlocks(mapServerToSceneOutcome(localRes));
      return;
    }

    setIsRequesting(true);
    try {
      const serverRes = await api.throwJiaobei(wishText);
      setPendingServerRes(serverRes);
      pendingResRef.current = serverRes;
      const sceneOutcome = mapServerToSceneOutcome(serverRes);
      viewportRef.current?.throwBlocks(sceneOutcome);
    } catch (err) {
      setThrowError(err instanceof Error ? err.message : "擲筊連線失敗，請稍後再試");
    } finally {
      setIsRequesting(false);
    }
  }, [isBusy, user, wishText, localGuest]);

  const handleSettled = useCallback(() => {
    const res = pendingResRef.current;
    if (!res) return;

    setSettledRes(res);
    if (user) {
      setUser((prev) =>
        prev
          ? {
              ...prev,
              current_streak: res.current_streak,
              best_streak: res.best_streak,
            }
          : prev
      );
      void fetchLeaderboard(period);
      void fetchHistory();
    } else {
      setLocalGuest((prev) => {
        const nextThrows = [
          {
            id: Date.now(),
            result: res.result,
            streak_after: res.current_streak,
            wish_text: res.wish_text,
            created_at: res.created_at,
          },
          ...prev.recent_throws,
        ].slice(0, 20);
        const nextTop =
          res.ended_streak !== null
            ? [
                {
                  id: Date.now(),
                  streak_count: res.ended_streak,
                  wish_text: res.wish_text,
                  ended_by: res.result,
                  achieved_at: res.created_at,
                },
                ...prev.top_streaks,
              ]
                .sort((a, b) => b.streak_count - a.streak_count)
                .slice(0, 10)
            : prev.top_streaks;
        const nextState: LocalGuestState = {
          ...prev,
          current_streak: res.current_streak,
          best_streak: res.best_streak,
          recent_throws: nextThrows,
          top_streaks: nextTop,
        };
        saveLocalGuest(nextState);
        return nextState;
      });
    }

    if (res.is_new_personal_best && res.current_streak >= 3) {
      templeAudio.playTempleChime();
    }
  }, [user, fetchHistory, fetchLeaderboard, period]);

  const handlePrepare = useCallback(() => {
    if (isBusy) return;
    setSettledRes(null);
    viewportRef.current?.prepareBlocks();
  }, [isBusy]);

  // Space to throw, H to toggle dock, R to lift blocks
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const isTyping =
        target && (target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.tagName === "SELECT");
      if (isTyping || drawerOpen || loginModalOpen) return;

      if (e.code === "Space") {
        e.preventDefault();
        void handleThrow();
      } else if (e.key === "h" || e.key === "H") {
        setDockCollapsed((c) => !c);
      } else if (e.key === "r" || e.key === "R") {
        handlePrepare();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [drawerOpen, loginModalOpen, handlePrepare, handleThrow]);

  const sceneType: DivinationResultType | null = settledRes
    ? settledRes.result === "shengjiao"
      ? "sheng"
      : settledRes.result === "xiaojiao"
        ? "xiao"
        : "yin"
    : null;
  const outcomeMeta = sceneType ? DIVINATION_META[sceneType] : null;

  return (
    <div className="relative h-screen w-screen overflow-hidden bg-[#140E0C] select-none">
      {/* Full-viewport 3D Temple Stage */}
      <JiaobeiViewport
        ref={viewportRef}
        woodFinish={woodFinish}
        cameraPreset={cameraPreset}
        onPhaseChange={setPhase}
        onSettled={handleSettled}
      />

      {/* Top Navigation Bar */}
      <header className="pointer-events-none fixed inset-x-0 top-0 z-20 flex items-center justify-between gap-4 border-b border-[#D4A456]/15 bg-[#150E0C]/90 px-4 py-3 backdrop-blur sm:px-7">
        <div className="pointer-events-auto flex items-center gap-3">
          <h1 className="font-display text-lg font-bold tracking-wider text-[#F5EFE6] whitespace-nowrap sm:text-xl">
            臺灣擲筊
          </h1>
          <div className="hidden sm:flex items-center gap-2 rounded-full border border-[#D4A456]/25 bg-[#221714] px-3 py-1 text-xs tabular-nums">
            <Flame
              className={`h-3.5 w-3.5 ${(user?.current_streak ?? localGuest.current_streak) > 0 ? "text-[#E8B85B] animate-pulse" : "text-[#6E5C50]"}`}
            />
            <span className="text-[#DFD3C3]">
              連勝 <strong className="text-[#E8B85B]">{user?.current_streak ?? localGuest.current_streak}</strong>
            </span>
            <span className="text-[#6E5C50]">|</span>
            <span className="text-[#B5A798]">
              最佳 <strong className="text-[#F5EFE6]">{user?.best_streak ?? localGuest.best_streak}</strong>
            </span>
          </div>
        </div>

        <nav className="pointer-events-auto flex items-center gap-3 sm:gap-5 text-xs sm:text-sm font-medium">
          <button
            type="button"
            onClick={() => setDrawerOpen("leaderboard")}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[#D4A456]/25 bg-[#221714] px-3 py-1.5 text-[#E8B85B] transition hover:border-[#D4A456]/60"
          >
            <Trophy className="h-4 w-4" />
            <span>排行榜</span>
          </button>

          <button
            type="button"
            onClick={() => setDrawerOpen("history")}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[#D4A456]/20 bg-[#1D1310] px-3 py-1.5 text-[#DFD3C3] transition hover:border-[#D4A456]/50"
          >
            <History className="h-4 w-4" />
            <span className="hidden sm:inline">紀錄</span>
          </button>

          {user?.is_admin && (
            <button
              type="button"
              onClick={() => setDrawerOpen("admin")}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#E8B85B]/45 bg-[#2D1D12] px-3 py-1.5 text-[#E8B85B] transition hover:border-[#E8B85B]"
            >
              <Shield className="h-4 w-4" />
              <span className="hidden sm:inline">管理後台</span>
            </button>
          )}

          <button
            type="button"
            onClick={handleToggleMute}
            aria-label={muted ? "開啟木筊音效" : "關閉木筊音效"}
            className="flex h-8 items-center gap-1.5 rounded-lg border border-[#D4A456]/20 bg-[#1D1310] px-2.5 text-xs text-[#DFD3C3] transition hover:border-[#D4A456]/50"
          >
            {muted ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
          </button>

          {user && !user.is_guest ? (
            <div className="flex items-center gap-2 rounded-lg border border-[#D4A456]/25 bg-[#1D1310] px-2.5 py-1 text-xs text-[#E5DACB]">
              {user.avatar_url ? (
                <img
                  src={user.avatar_url}
                  alt={user.display_name}
                  className="h-5 w-5 rounded-full border border-[#D4A456]/40 object-cover"
                />
              ) : (
                <UserCheck className="h-3.5 w-3.5 text-[#D99B38]" />
              )}
              {editingName ? (
                <form onSubmit={(e) => void handleRenameSubmit(e)} className="flex items-center gap-1">
                  <input
                    type="text"
                    value={newNameInput}
                    onChange={(e) => setNewNameInput(e.target.value)}
                    maxLength={32}
                    autoFocus
                    onBlur={() => setEditingName(false)}
                    className="w-24 rounded border border-[#D99B38] bg-[#110B09] px-1.5 py-0.5 text-xs text-[#F5EFE6] focus:outline-none"
                  />
                </form>
              ) : (
                <>
                  <span className="max-w-[96px] truncate">{user.display_name}</span>
                  <button
                    type="button"
                    onClick={() => {
                      setNewNameInput(user.display_name);
                      setEditingName(true);
                    }}
                    title="修改暱稱"
                    className="text-[#B5A798] hover:text-[#E8B85B]"
                  >
                    <Pencil className="h-3 w-3" />
                  </button>
                </>
              )}
              <button
                type="button"
                onClick={handleLogout}
                title="登出"
                className="ml-0.5 text-[#B5A798] hover:text-white"
              >
                <LogOut className="h-3.5 w-3.5" />
              </button>
            </div>
          ) : (
            <div className="flex items-center gap-2">
              <div className="flex items-center gap-1.5 rounded-lg border border-[#D4A456]/20 bg-[#1D1310] px-2.5 py-1 text-xs text-[#DFD3C3]">
                {editingName ? (
                  <form onSubmit={(e) => void handleRenameSubmit(e)} className="flex items-center gap-1">
                    <input
                      type="text"
                      value={newNameInput}
                      onChange={(e) => setNewNameInput(e.target.value)}
                      placeholder="輸入暱稱"
                      maxLength={32}
                      autoFocus
                      onBlur={() => setEditingName(false)}
                      className="w-24 rounded border border-[#D99B38] bg-[#110B09] px-1.5 py-0.5 text-xs text-[#F5EFE6] focus:outline-none"
                    />
                  </form>
                ) : (
                  <>
                    <span className="max-w-[88px] truncate">{localGuest.display_name}</span>
                    <button
                      type="button"
                      onClick={() => {
                        setNewNameInput(localGuest.display_name);
                        setEditingName(true);
                      }}
                      title="修改訪客暱稱"
                      className="text-[#B5A798] hover:text-[#E8B85B]"
                    >
                      <Pencil className="h-3 w-3" />
                    </button>
                  </>
                )}
              </div>
              <button
                type="button"
                onClick={() => setLoginModalOpen(true)}
                className="rounded-lg bg-[#A91F1A] px-3.5 py-1.5 text-xs font-bold text-[#F5EFE6] shadow transition hover:bg-[#8E1814]"
              >
                登入
              </button>
            </div>
          )}
        </nav>
      </header>

      {/* Top-Center Floating Result & Warmup Banner */}
      <div className="pointer-events-none fixed inset-x-0 top-16 z-10 flex flex-col items-center px-4 pt-3">
        {serverWaking && (
          <div className="pointer-events-auto mb-2 flex items-center gap-2 rounded-xl border border-[#D99B38]/45 bg-[#21150F]/95 px-4 py-2 text-xs text-[#F5E6CC] shadow-xl backdrop-blur">
            <Loader2 className="h-3.5 w-3.5 animate-spin text-[#E8B85B]" />
            <span>正在喚醒雲端廟宇伺服器（首次開啟約需 20–40 秒），喚醒後擲筊即刻順暢…</span>
          </div>
        )}

        {settledRes && outcomeMeta && (
          <div
            className="pointer-events-auto max-w-xl rounded-xl border border-[#D4A456]/35 bg-[#1B120F]/92 px-6 py-3.5 text-center shadow-2xl backdrop-blur"
            role="status"
            aria-live="polite"
          >
            <div className="flex flex-wrap items-baseline justify-center gap-x-3 gap-y-1">
              <span
                className="font-display text-3xl font-black tracking-widest sm:text-4xl"
                style={{ color: outcomeMeta.accentHex }}
              >
                {settledRes.result_label}
              </span>
              <span className="text-xs text-[#C7B9A8]">{outcomeMeta.alias}</span>
              {settledRes.current_streak > 0 && (
                <span className="text-xs font-semibold tabular-nums text-[#E8B85B]">
                  · 連續 {settledRes.current_streak} 聖筊
                </span>
              )}
              {settledRes.is_new_personal_best && (
                <span className="rounded-full bg-[#A91F1A] px-2 py-0.5 text-[11px] font-bold text-white">
                  破個人紀錄！
                </span>
              )}
              {settledRes.ended_streak !== null && (
                <span className="text-xs text-[#DFD3C3]">
                  · 本輪結算 {settledRes.ended_streak} 連聖筊
                </span>
              )}
            </div>
            <p className="mt-1.5 text-xs leading-relaxed text-[#DFD3C3] sm:text-sm">{settledRes.meaning}</p>
          </div>
        )}

        {throwError && (
          <div className="pointer-events-auto mt-2 rounded-lg border border-red-400/40 bg-red-950/90 px-4 py-2 text-xs text-red-100">
            {throwError}
          </div>
        )}
      </div>

      {/* Bottom Floating Control Dock */}
      <div className="pointer-events-none fixed inset-x-0 bottom-0 z-20 flex justify-center px-3 pb-4 sm:px-6 sm:pb-6">
        <div className="pointer-events-auto w-full max-w-2xl rounded-2xl border border-[#D4A456]/30 bg-[#18100D]/92 p-3.5 shadow-2xl backdrop-blur-md">
          <div className="mb-2 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-xs text-[#B5A798]">
              {user ? (
                <span>
                  目前連勝 <strong className="text-[#E8B85B] tabular-nums">{user.current_streak}</strong> · 個人最佳{" "}
                  <strong className="text-[#F5EFE6] tabular-nums">{user.best_streak}</strong>
                </span>
              ) : (
                <span>
                  目前連勝 <strong className="text-[#E8B85B] tabular-nums">{localGuest.current_streak}</strong> · 個人最佳{" "}
                  <strong className="text-[#F5EFE6] tabular-nums">{localGuest.best_streak}</strong>
                  <span className="ml-2 text-[#D99B38]">（訪客模式・不列入排行榜）</span>
                </span>
              )}
            </div>
            <button
              type="button"
              onClick={() => setDockCollapsed((v) => !v)}
              className="inline-flex items-center gap-1 text-xs text-[#B5A798] hover:text-[#F5EFE6]"
            >
              {dockCollapsed ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
              {dockCollapsed ? "展開設定" : "收合"}
            </button>
          </div>

          {!dockCollapsed && (
            <div className="mb-3 space-y-2.5">
              <input
                type="text"
                value={wishText}
                onChange={(e) => setWishText(e.target.value)}
                placeholder="心中默念所求之事（選填，例如：專題順利過關）"
                maxLength={200}
                className="w-full rounded-xl border border-[#D4A456]/25 bg-[#110B09] px-3.5 py-2 text-xs text-[#F5EFE6] placeholder-[#7B6B5D] focus:border-[#D99B38] focus:outline-none sm:text-sm"
              />

              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                {/* Wood Finish */}
                <div className="flex items-center gap-1.5">
                  <span className="text-[#9C8D7E]">木質：</span>
                  {WOOD_FINISHES.map((w) => (
                    <button
                      key={w.id}
                      type="button"
                      onClick={() => setWoodFinish(w.id)}
                      className={`inline-flex items-center gap-1 rounded-lg border px-2 py-1 transition ${
                        woodFinish === w.id
                          ? "border-[#D99B38] bg-[#2D1E19] text-[#F5EFE6]"
                          : "border-[#D4A456]/15 bg-[#1D1310] text-[#B5A798] hover:text-[#F5EFE6]"
                      }`}
                    >
                      <span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: w.swatch }} />
                      {w.label}
                    </button>
                  ))}
                </div>

                {/* Camera Preset */}
                <div className="flex items-center gap-1.5">
                  <Camera className="h-3.5 w-3.5 text-[#9C8D7E]" />
                  {CAMERA_PRESETS.map((c) => (
                    <button
                      key={c.id}
                      type="button"
                      onClick={() => {
                        setCameraPreset(c.id);
                        viewportRef.current?.setCameraPreset(c.id);
                      }}
                      className={`rounded-lg border px-2 py-1 transition ${
                        cameraPreset === c.id
                          ? "border-[#D99B38] bg-[#2D1E19] text-[#F5EFE6]"
                          : "border-[#D4A456]/15 bg-[#1D1310] text-[#B5A798] hover:text-[#F5EFE6]"
                      }`}
                    >
                      {c.label}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          )}

          {/* Primary Actions */}
          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={handlePrepare}
              disabled={isBusy}
              title="重新捧起雙筊 (R)"
              className="inline-flex h-11 items-center justify-center gap-1.5 rounded-xl border border-[#D4A456]/30 bg-[#241814] px-3.5 text-xs font-semibold text-[#DFD3C3] transition hover:border-[#D4A456]/60 disabled:opacity-50"
            >
              <RotateCcw className="h-4 w-4" />
              <span className="hidden sm:inline">重捧</span>
            </button>

            <button
              type="button"
              onClick={() => void handleThrow()}
              disabled={isBusy}
              className="flex-1 h-11 rounded-xl bg-gradient-to-r from-[#8E1814] via-[#A91F1A] to-[#8E1814] text-sm font-extrabold tracking-widest text-[#F5EFE6] shadow-lg border border-[#D4A456]/40 transition hover:brightness-110 active:scale-[0.99] disabled:opacity-60 sm:text-base"
            >
              {isBusy ? "誠心擲筊中..." : "誠心擲筊 (空白鍵)"}
            </button>
          </div>
        </div>
      </div>

      {/* Login Modal */}
      {loginModalOpen && (
        <div className="fixed inset-0 z-40 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm">
          <div className="relative w-full max-w-md rounded-2xl border border-[#D4A456]/40 bg-[#1B120F] p-6 shadow-2xl">
            <button
              type="button"
              onClick={() => setLoginModalOpen(false)}
              className="absolute right-4 top-4 text-[#B5A798] hover:text-white"
            >
              <X className="h-5 w-5" />
            </button>
            <h2 className="font-display text-xl font-bold text-[#F5EFE6]">登入</h2>
            <p className="mt-1.5 text-xs leading-relaxed text-[#B5A798]">
              登入後即可將連續聖筊紀錄列入每日、週、累積排行榜，並保留個人戰績。
            </p>

            <div className="mt-5 flex flex-col items-center">
              {GOOGLE_CLIENT_ID ? (
                <div className={authLoading ? "pointer-events-none opacity-60" : ""}>
                  <GoogleLogin
                    onSuccess={(cred) => void handleGoogleSuccess(cred.credential)}
                    onError={() => setAuthError("登入視窗取消或發生錯誤")}
                  />
                </div>
              ) : (
                <div className="w-full rounded-xl border border-[#D4A456]/25 bg-[#241814] px-3.5 py-2.5 text-xs text-[#DFD3C3]">
                  尚未設定 <code className="text-[#E8B85B]">VITE_GOOGLE_CLIENT_ID</code>，暫無法使用帳號登入。
                </div>
              )}

              {authLoading && <p className="mt-3 text-xs text-[#E8B85B]">驗證登入中，請稍候...</p>}
              {authError && <p className="mt-3 text-xs text-red-400">{authError}</p>}
            </div>
          </div>
        </div>
      )}

      {/* Drawer Modal: Leaderboard, Personal History, or Spacious Admin Dashboard */}
      {drawerOpen && (
        <div className="fixed inset-0 z-40 flex items-center justify-center bg-black/75 p-3 sm:p-5 backdrop-blur-sm">
          <div
            className={`relative flex w-full flex-col rounded-2xl border border-[#D4A456]/40 bg-[#18100D] p-5 shadow-2xl ${
              drawerOpen === "admin" ? "max-w-5xl h-[86vh]" : "max-w-lg max-h-[86vh]"
            }`}
          >
            <div className="mb-4 flex shrink-0 items-center justify-between border-b border-[#D4A456]/20 pb-3">
              <div className="flex items-center gap-4">
                <button
                  type="button"
                  onClick={() => setDrawerOpen("leaderboard")}
                  className={`text-sm font-bold pb-1 transition ${
                    drawerOpen === "leaderboard"
                      ? "border-b-2 border-[#D99B38] text-[#F5EFE6]"
                      : "text-[#9C8D7E] hover:text-[#F5EFE6]"
                  }`}
                >
                  聖筊排行榜
                </button>
                <button
                  type="button"
                  onClick={() => setDrawerOpen("history")}
                  className={`text-sm font-bold pb-1 transition ${
                    drawerOpen === "history"
                      ? "border-b-2 border-[#D99B38] text-[#F5EFE6]"
                      : "text-[#9C8D7E] hover:text-[#F5EFE6]"
                  }`}
                >
                  個人戰績
                </button>
                {user?.is_admin && (
                  <button
                    type="button"
                    onClick={() => setDrawerOpen("admin")}
                    className={`text-sm font-bold pb-1 transition ${
                      drawerOpen === "admin"
                        ? "border-b-2 border-[#D99B38] text-[#E8B85B]"
                        : "text-[#9C8D7E] hover:text-[#E8B85B]"
                    }`}
                  >
                    管理後台
                  </button>
                )}
              </div>
              <button
                type="button"
                onClick={() => setDrawerOpen(null)}
                className="text-[#B5A798] hover:text-white"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {drawerOpen === "leaderboard" ? (
              <>
                {(!user || user.is_guest) && (
                  <div className="mb-3 flex items-center justify-between gap-2 rounded-xl border border-[#D99B38]/35 bg-[#2A1C13] px-3.5 py-2.5 text-xs text-[#E8D5B7]">
                    <span>目前為訪客模式，紀錄不會列入排行榜；登入即可參與爭霸！</span>
                    <button
                      type="button"
                      onClick={() => {
                        setDrawerOpen(null);
                        setLoginModalOpen(true);
                      }}
                      className="shrink-0 rounded-lg bg-[#A91F1A] px-2.5 py-1 text-[11px] font-bold text-white hover:bg-[#8E1814]"
                    >
                      登入
                    </button>
                  </div>
                )}
                <LeaderboardPanel
                  period={period}
                  onChangePeriod={setPeriod}
                  data={leaderboard}
                  loading={lbLoading}
                  currentUserId={user?.id ?? null}
                  onRefresh={() => void fetchLeaderboard(period)}
                />
              </>
            ) : drawerOpen === "admin" && user?.is_admin ? (
              <div className="min-h-0 flex-1">
                <AdminPanel
                  currentUserId={user.id}
                  onMutated={() => {
                    void fetchLeaderboard(period);
                    void fetchHistory();
                  }}
                />
              </div>
            ) : (
              <div className="max-h-[55vh] overflow-y-auto space-y-4 pr-1 temple-scroll">
                {!user && (
                  <p className="rounded-lg border border-[#D4A456]/20 bg-[#221714] px-3 py-2 text-[11px] text-[#C7B9A8]">
                    訪客戰績僅儲存在您目前的瀏覽器本機，不會上傳至伺服器或排行榜。
                  </p>
                )}
                <div>
                  <h3 className="mb-2 text-xs font-semibold text-[#D99B38]">近期擲筊紀錄</h3>
                  {(user ? history?.recent_throws : localGuest.recent_throws)?.length ? (
                    <div className="flex flex-wrap gap-2">
                      {(user ? history!.recent_throws : localGuest.recent_throws).map((t) => (
                        <span
                          key={t.id}
                          className={`rounded-lg border px-2.5 py-1 text-xs font-semibold ${
                            t.result === "shengjiao"
                              ? "border-[#D99B38]/40 bg-[#2D1F14] text-[#E8B85B]"
                              : "border-[#D4A456]/15 bg-[#201512] text-[#B5A798]"
                          }`}
                        >
                          {OUTCOME_LABEL[t.result]}
                          {t.result === "shengjiao" && ` #${t.streak_after}`}
                        </span>
                      ))}
                    </div>
                  ) : (
                    <p className="text-xs text-[#8C7D70]">尚無擲筊紀錄。</p>
                  )}
                </div>

                <div>
                  <h3 className="mb-2 text-xs font-semibold text-[#D99B38]">個人連勝結算榜</h3>
                  {(user ? history?.top_streaks : localGuest.top_streaks)?.length ? (
                    <div className="space-y-1.5">
                      {(user ? history!.top_streaks : localGuest.top_streaks).map((s) => (
                        <div
                          key={s.id}
                          className="flex items-center justify-between rounded-lg border border-[#D4A456]/15 bg-[#1D1310] px-3 py-2 text-xs"
                        >
                          <span className="truncate text-[#DFD3C3]">{s.wish_text || "誠心祈願"}</span>
                          <span className="font-bold text-[#E8B85B] tabular-nums">{s.streak_count} 連聖筊</span>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <p className="text-xs text-[#8C7D70]">尚無已結算的連勝紀錄。</p>
                  )}
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
