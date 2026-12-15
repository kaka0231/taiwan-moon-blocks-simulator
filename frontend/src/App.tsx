import { GoogleLogin } from "@react-oauth/google";
import {
  Camera,
  ChevronDown,
  ChevronUp,
  Clock,
  Download,
  Flame,
  History,
  KeyRound,
  Loader2,
  LogOut,
  Pencil,
  RotateCcw,
  Share2,
  Shield,
  Sparkles,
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
  API_BASE,
  api,
  getStoredToken,
  setStoredToken,
  type AuthProvidersResponse,
  type GameHistoryResponse,
  type LeaderboardPeriod,
  type LeaderboardResponse,
  type ThrowOutcome as ApiThrowOutcome,
  type ThrowResponse,
  type UserPublic,
} from "./lib/api";
import { generateStreakCardDataUrl } from "./lib/shareCard";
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

const OAUTH_MERGE_KEY = "jiaobei_oauth_merge_guest_token";
const OAUTH_STATE_KEY = "jiaobei_oauth_csrf_state";

function createOAuthNonce(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return `${Date.now()}-${Math.random().toString(36).slice(2, 12)}`;
}

function formatTaipeiTime(iso: string, withSeconds = false): string {
  try {
    return new Date(iso).toLocaleString("zh-TW", {
      timeZone: "Asia/Taipei",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      ...(withSeconds ? { second: "2-digit" } : {}),
      hour12: false,
    });
  } catch {
    return "";
  }
}

function triggerHaptic(outcome: ApiThrowOutcome): void {
  if (typeof navigator === "undefined" || typeof navigator.vibrate !== "function") return;
  try {
    if (outcome === "shengjiao") {
      navigator.vibrate([35, 45, 35]);
    } else {
      navigator.vibrate(25);
    }
  } catch {
    // Ignore unsupported or blocked vibration
  }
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

  // Auth state (Google/GitHub/Discord/Password user or DB-backed guest)
  const [user, setUser] = useState<UserPublic | null>(null);
  const [authLoading, setAuthLoading] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [authNotice, setAuthNotice] = useState<string | null>(null);
  const [loginModalOpen, setLoginModalOpen] = useState(false);
  const [authMode, setAuthMode] = useState<"login" | "register">("login");
  const [accountInput, setAccountInput] = useState("");
  const [passwordInput, setPasswordInput] = useState("");
  const [nicknameInput, setNicknameInput] = useState("");
  const [mergeGuestChecked, setMergeGuestChecked] = useState(true);
  const [providers, setProviders] = useState<AuthProvidersResponse>({
    google_enabled: Boolean(GOOGLE_CLIENT_ID),
    github_client_id: null,
    discord_client_id: null,
  });
  const [editingName, setEditingName] = useState(false);
  const [newNameInput, setNewNameInput] = useState("");

  // 3D scene & throw state
  const [woodFinish, setWoodFinish] = useState<WoodFinish>("vermilion");
  const [cameraPreset, setCameraPreset] = useState<CameraPreset>("angled");
  const [phase, setPhase] = useState<ThrowPhase>("idle_held");
  const [muted, setMuted] = useState(false);
  const [dockCollapsed, setDockCollapsed] = useState(() =>
    typeof window !== "undefined" ? window.innerWidth < 640 : false
  );

  // Game & backend sync state
  const [wishText, setWishText] = useState("");
  const [pendingServerRes, setPendingServerRes] = useState<ThrowResponse | null>(null);
  const [settledRes, setSettledRes] = useState<ThrowResponse | null>(null);
  const [isRequesting, setIsRequesting] = useState(false);
  const [throwError, setThrowError] = useState<string | null>(null);

  // Drawer state (leaderboard / history / admin)
  const [drawerOpen, setDrawerOpen] = useState<"leaderboard" | "history" | "admin" | null>(null);
  const [serverWaking, setServerWaking] = useState(false);

  // Global SSE celebration banner
  const [marqueeBanner, setMarqueeBanner] = useState<{ display_name: string; streak: number; wish_text?: string | null } | null>(null);

  // Canvas share card modal
  const [shareCardUrl, setShareCardUrl] = useState<string | null>(null);
  const [shareCardStreak, setShareCardStreak] = useState<number>(0);

  // Change password modal (for password-registered accounts)
  const [pwModalOpen, setPwModalOpen] = useState(false);
  const [currentPwInput, setCurrentPwInput] = useState("");
  const [newPwInput, setNewPwInput] = useState("");
  const [pwLoading, setPwLoading] = useState(false);
  const [pwError, setPwError] = useState<string | null>(null);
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
        void api
          .getAuthProviders()
          .then((res) => setProviders(res))
          .catch(() => {});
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

  // Refresh enabled OAuth providers whenever login modal is opened
  useEffect(() => {
    if (!loginModalOpen) return;
    api
      .getAuthProviders()
      .then((res) => setProviders(res))
      .catch(() => {});
  }, [loginModalOpen]);

  // Global SSE high-streak marquee subscription (pause when tab is hidden to save battery & server hours)
  useEffect(() => {
    if (typeof EventSource === "undefined") return;
    let hideTimer: number | null = null;
    let es: EventSource | null = null;

    const handleHighStreak = (ev: MessageEvent<string>) => {
      try {
        const data = JSON.parse(ev.data) as { display_name: string; streak: number; wish_text?: string | null };
        setMarqueeBanner(data);
        if (hideTimer) window.clearTimeout(hideTimer);
        hideTimer = window.setTimeout(() => setMarqueeBanner(null), 7000);
      } catch {
        // Ignore malformed SSE payload
      }
    };

    const connect = () => {
      if (es || document.visibilityState === "hidden") return;
      es = new EventSource(`${API_BASE}/api/events/stream`);
      es.addEventListener("high_streak", handleHighStreak);
    };

    const disconnect = () => {
      if (!es) return;
      es.removeEventListener("high_streak", handleHighStreak);
      es.close();
      es = null;
    };

    const handleVisibilityChange = () => {
      if (document.visibilityState === "hidden") {
        disconnect();
      } else {
        connect();
      }
    };

    connect();
    document.addEventListener("visibilitychange", handleVisibilityChange);

    return () => {
      document.removeEventListener("visibilitychange", handleVisibilityChange);
      if (hideTimer) window.clearTimeout(hideTimer);
      disconnect();
    };
  }, []);

  // Discover enabled OAuth providers & handle GitHub / Discord OAuth redirect callback
  useEffect(() => {
    api
      .getAuthProviders()
      .then((res) => setProviders(res))
      .catch(() => {
        // Keep defaults
      });

    const params = new URLSearchParams(window.location.search);
    const code = params.get("code");
    const state = params.get("state");
    if (code && state && (state.startsWith("github:") || state.startsWith("discord:"))) {
      const redirectUri = `${window.location.origin}${window.location.pathname}`;
      const expectedState = sessionStorage.getItem(OAUTH_STATE_KEY);
      sessionStorage.removeItem(OAUTH_STATE_KEY);
      const mergeToken = sessionStorage.getItem(OAUTH_MERGE_KEY);
      sessionStorage.removeItem(OAUTH_MERGE_KEY);
      window.history.replaceState({}, document.title, redirectUri);

      if (!expectedState || state !== expectedState) {
        setAuthError("登入驗證狀態已過期或不相符，請重新點擊登入");
        setLoginModalOpen(true);
        return;
      }

      const provider = state.startsWith("github:") ? "github" : "discord";
      setAuthLoading(true);
      const req =
        provider === "github"
          ? api.githubLogin(code, redirectUri, mergeToken)
          : api.discordLogin(code, redirectUri, mergeToken);
      req
        .then((res) => {
          setStoredToken(res.access_token);
          setUser(res.user);
          setLoginModalOpen(false);
          if (res.merged_guest_records && res.merged_guest_records > 0) {
            setAuthNotice(`已將您先前的訪客戰績無縫轉正合併至帳號！`);
          }
          void fetchHistory();
          void fetchLeaderboard(period);
        })
        .catch((err) => {
          setAuthError(err instanceof Error ? err.message : "第三方登入失敗");
          setLoginModalOpen(true);
        })
        .finally(() => setAuthLoading(false));
    }
    // Run once on initial mount
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const token = getStoredToken();
    if (!token) return;
    api
      .getMe()
      .then((me) => {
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

  // Lazy-load personal history only when the history drawer is open
  useEffect(() => {
    if (drawerOpen === "history") {
      void fetchHistory();
    }
  }, [drawerOpen, user?.id, fetchHistory]);

  const handleToggleMute = useCallback(() => {
    setMuted((prev) => {
      const next = !prev;
      templeAudio.setMuted(next);
      return next;
    });
  }, []);

  const getMergeTokenIfEnabled = (): string | null => {
    if (!mergeGuestChecked || !user?.is_guest) return null;
    return getStoredToken();
  };

  const applyAuthSuccess = (res: { access_token: string; user: UserPublic; merged_guest_records?: number }) => {
    setStoredToken(res.access_token);
    setUser(res.user);
    setLoginModalOpen(false);
    setAccountInput("");
    setPasswordInput("");
    setNicknameInput("");
    if (res.merged_guest_records && res.merged_guest_records > 0) {
      setAuthNotice("已將您先前的訪客戰績無縫轉正合併至帳號！");
      window.setTimeout(() => setAuthNotice(null), 5000);
    }
    void fetchHistory();
    void fetchLeaderboard(period);
  };

  const handlePasswordAuthSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    setAuthLoading(true);
    try {
      const mergeToken = getMergeTokenIfEnabled();
      const res =
        authMode === "register"
          ? await api.registerWithPassword(accountInput, passwordInput, nicknameInput, mergeToken)
          : await api.loginWithPassword(accountInput, passwordInput, mergeToken);
      applyAuthSuccess(res);
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : authMode === "register" ? "註冊失敗" : "登入失敗");
    } finally {
      setAuthLoading(false);
    }
  };

  const handleGoogleSuccess = async (credential?: string) => {
    if (!credential) return;
    setAuthError(null);
    setAuthLoading(true);
    try {
      const res = await api.googleLogin(credential, getMergeTokenIfEnabled());
      applyAuthSuccess(res);
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : "Google 登入失敗");
    } finally {
      setAuthLoading(false);
    }
  };

  const handleStartOAuthRedirect = (provider: "github" | "discord") => {
    const mergeToken = getMergeTokenIfEnabled();
    if (mergeToken) {
      sessionStorage.setItem(OAUTH_MERGE_KEY, mergeToken);
    } else {
      sessionStorage.removeItem(OAUTH_MERGE_KEY);
    }
    const csrfState = `${provider}:${createOAuthNonce()}`;
    sessionStorage.setItem(OAUTH_STATE_KEY, csrfState);

    const redirectUri = `${window.location.origin}${window.location.pathname}`;
    if (provider === "github" && providers.github_client_id) {
      const url = new URL("https://github.com/login/oauth/authorize");
      url.searchParams.set("client_id", providers.github_client_id);
      url.searchParams.set("redirect_uri", redirectUri);
      url.searchParams.set("scope", "read:user user:email");
      url.searchParams.set("state", csrfState);
      window.location.href = url.toString();
    } else if (provider === "discord" && providers.discord_client_id) {
      const url = new URL("https://discord.com/api/oauth2/authorize");
      url.searchParams.set("client_id", providers.discord_client_id);
      url.searchParams.set("redirect_uri", redirectUri);
      url.searchParams.set("response_type", "code");
      url.searchParams.set("scope", "identify email");
      url.searchParams.set("state", csrfState);
      window.location.href = url.toString();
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
        const res = await api.guestLogin(trimmed);
        setStoredToken(res.access_token);
        setUser(res.user);
      } else {
        const updated = await api.updateMyName(trimmed);
        setUser(updated);
      }
      setEditingName(false);
    } catch {
      setEditingName(false);
    }
  };

  const handleOpenShareCard = (streak: number, wish?: string | null, timestampIso?: string) => {
    const url = generateStreakCardDataUrl({
      displayName: user?.display_name || "虔誠香客",
      streak,
      wishText: wish,
      timestampIso,
      siteUrl: window.location.host || "taiwan-moon-blocks-simulator.vercel.app",
    });
    setShareCardStreak(streak);
    setShareCardUrl(url);
  };

  const handleDownloadShareCard = () => {
    if (!shareCardUrl) return;
    const a = document.createElement("a");
    a.href = shareCardUrl;
    a.download = `jiaobei-${shareCardStreak}-streak.png`;
    a.click();
  };

  const handleNativeShareCard = async () => {
    if (!shareCardUrl) return;
    try {
      const res = await fetch(shareCardUrl);
      const blob = await res.blob();
      const file = new File([blob], `jiaobei-${shareCardStreak}-streak.png`, { type: "image/png" });
      if (navigator.share && navigator.canShare?.({ files: [file] })) {
        await navigator.share({
          title: `我在臺灣擲筊模擬器連擲 ${shareCardStreak} 個聖筊！`,
          text: `誠心祈願連擲 ${shareCardStreak} 聖筊，快來挑戰我的紀錄！`,
          files: [file],
        });
        return;
      }
    } catch {
      // Fall back to download if share canceled or unsupported
    }
    handleDownloadShareCard();
  };

  const handleChangePasswordSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setPwError(null);
    setPwLoading(true);
    try {
      await api.changePassword(currentPwInput, newPwInput);
      setPwModalOpen(false);
      setCurrentPwInput("");
      setNewPwInput("");
      setAuthNotice("密碼已成功更新！");
      window.setTimeout(() => setAuthNotice(null), 4000);
    } catch (err) {
      setPwError(err instanceof Error ? err.message : "修改密碼失敗");
    } finally {
      setPwLoading(false);
    }
  };

  const handleThrow = useCallback(async () => {
    if (isBusy) return;

    setThrowError(null);
    setSettledRes(null);
    setIsRequesting(true);
    // Start lifting blocks immediately so user feels zero network latency
    viewportRef.current?.beginLift();

    try {
      // Auto-create a DB-backed guest account if not yet created (excluded from leaderboards)
      if (!user) {
        const guestRes = await api.guestLogin("");
        setStoredToken(guestRes.access_token);
        setUser(guestRes.user);
      }
      const serverRes = await api.throwJiaobei(wishText);
      setPendingServerRes(serverRes);
      pendingResRef.current = serverRes;
      const sceneOutcome = mapServerToSceneOutcome(serverRes);
      viewportRef.current?.throwBlocks(sceneOutcome);
    } catch (err) {
      viewportRef.current?.prepareBlocks();
      setThrowError(err instanceof Error ? err.message : "擲筊連線失敗，請稍後再試");
    } finally {
      setIsRequesting(false);
    }
  }, [isBusy, user, wishText]);

  const handleSettled = useCallback(() => {
    const res = pendingResRef.current;
    if (!res) return;

    triggerHaptic(res.result);
    setSettledRes(res);
    setUser((prev) =>
      prev
        ? {
            ...prev,
            current_streak: res.current_streak,
            best_streak: res.best_streak,
          }
        : prev
    );
    if (res.is_new_personal_best && res.current_streak >= 3) {
      templeAudio.playTempleChime();
    }
    void fetchLeaderboard(period);
    if (drawerOpen === "history") {
      void fetchHistory();
    }
  }, [drawerOpen, fetchHistory, fetchLeaderboard, period]);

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
      if (isTyping || drawerOpen || loginModalOpen || pwModalOpen || shareCardUrl) return;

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
  }, [drawerOpen, loginModalOpen, pwModalOpen, shareCardUrl, handlePrepare, handleThrow]);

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
              className={`h-3.5 w-3.5 ${(user?.current_streak ?? 0) > 0 ? "text-[#E8B85B] animate-pulse" : "text-[#6E5C50]"}`}
            />
            <span className="text-[#DFD3C3]">
              連勝 <strong className="text-[#E8B85B]">{user?.current_streak ?? 0}</strong>
            </span>
            <span className="text-[#6E5C50]">|</span>
            <span className="text-[#B5A798]">
              最佳 <strong className="text-[#F5EFE6]">{user?.best_streak ?? 0}</strong>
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
              {user.has_password && (
                <button
                  type="button"
                  onClick={() => {
                    setPwError(null);
                    setPwModalOpen(true);
                  }}
                  title="修改密碼"
                  className="text-[#B5A798] hover:text-[#E8B85B]"
                >
                  <KeyRound className="h-3.5 w-3.5" />
                </button>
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
                    <span className="max-w-[88px] truncate">{user?.display_name ?? "訪客"}</span>
                    <button
                      type="button"
                      onClick={() => {
                        setNewNameInput(user?.display_name ?? "");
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
        {marqueeBanner && (
          <div className="pointer-events-auto mb-2 flex items-center gap-2 rounded-full border border-[#E8B85B]/70 bg-gradient-to-r from-[#5A120E]/95 via-[#8B1E18]/95 to-[#5A120E]/95 px-5 py-2 text-xs font-bold text-[#FFF3D1] shadow-2xl backdrop-blur animate-pulse">
            <Sparkles className="h-4 w-4 text-[#FFD76A]" />
            <span>
              全服賀報：恭喜「{marqueeBanner.display_name}」連擲 {marqueeBanner.streak} 聖筊！
            </span>
          </div>
        )}

        {serverWaking && (
          <div className="pointer-events-auto mb-2 flex items-center gap-2 rounded-xl border border-[#D99B38]/45 bg-[#21150F]/95 px-4 py-2 text-xs text-[#F5E6CC] shadow-xl backdrop-blur">
            <Loader2 className="h-3.5 w-3.5 animate-spin text-[#E8B85B]" />
            <span>正在喚醒雲端廟宇伺服器（首次開啟約需 20–40 秒），喚醒後擲筊即刻順暢…</span>
          </div>
        )}

        {authNotice && (
          <div className="pointer-events-auto mb-2 rounded-xl border border-emerald-400/40 bg-emerald-950/90 px-4 py-2 text-xs font-medium text-emerald-100 shadow-xl backdrop-blur">
            {authNotice}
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
            {(settledRes.current_streak >= 5 || (settledRes.ended_streak ?? 0) >= 5) && (
              <button
                type="button"
                onClick={() =>
                  handleOpenShareCard(
                    Math.max(settledRes.current_streak, settledRes.ended_streak ?? 0),
                    settledRes.wish_text,
                    settledRes.created_at
                  )
                }
                className="mt-2.5 inline-flex items-center gap-1.5 rounded-full border border-[#E8B85B]/60 bg-[#3B1912] px-4 py-1 text-xs font-bold text-[#FCE9B5] shadow transition hover:bg-[#522116]"
              >
                <Share2 className="h-3.5 w-3.5" />
                生成連勝認證卡
              </button>
            )}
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
              <span>
                目前連勝 <strong className="text-[#E8B85B] tabular-nums">{user?.current_streak ?? 0}</strong> · 個人最佳{" "}
                <strong className="text-[#F5EFE6] tabular-nums">{user?.best_streak ?? 0}</strong>
                {(!user || user.is_guest) && <span className="ml-2 text-[#D99B38]">（訪客模式・不列入排行榜）</span>}
              </span>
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
            <h2 className="font-display text-xl font-bold text-[#F5EFE6]">
              {authMode === "login" ? "登入" : "註冊新帳號"}
            </h2>
            <p className="mt-1 text-xs leading-relaxed text-[#B5A798]">
              登入後即可將連續聖筊紀錄列入每日、週、累積排行榜，並跨裝置保留個人戰績。
            </p>

            {/* Guest Streak Seamless Upgrade Checkbox */}
            {user?.is_guest && (user.current_streak > 0 || user.best_streak > 0) && (
              <label className="mt-3 flex cursor-pointer items-center gap-2 rounded-xl border border-[#D99B38]/40 bg-[#2A1C13] px-3.5 py-2.5 text-xs text-[#F2DFC1]">
                <input
                  type="checkbox"
                  checked={mergeGuestChecked}
                  onChange={(e) => setMergeGuestChecked(e.target.checked)}
                  className="h-4 w-4 accent-[#D99B38]"
                />
                <span>
                  無縫轉正：合併我剛剛的訪客戰績（目前連勝 <strong>{user.current_streak}</strong> / 最佳{" "}
                  <strong>{user.best_streak}</strong>）
                </span>
              </label>
            )}

            {/* Login / Register Mode Switch */}
            <div className="mt-4 grid grid-cols-2 gap-1 rounded-xl border border-[#D4A456]/20 bg-[#120B09] p-1">
              <button
                type="button"
                onClick={() => {
                  setAuthMode("login");
                  setAuthError(null);
                }}
                className={`rounded-lg py-1.5 text-xs font-semibold transition ${
                  authMode === "login" ? "bg-[#A91F1A] text-white" : "text-[#B5A798] hover:text-white"
                }`}
              >
                帳號登入
              </button>
              <button
                type="button"
                onClick={() => {
                  setAuthMode("register");
                  setAuthError(null);
                }}
                className={`rounded-lg py-1.5 text-xs font-semibold transition ${
                  authMode === "register" ? "bg-[#A91F1A] text-white" : "text-[#B5A798] hover:text-white"
                }`}
              >
                註冊帳號
              </button>
            </div>

            {/* Account / Email + Password Form */}
            <form onSubmit={(e) => void handlePasswordAuthSubmit(e)} className="mt-3.5 flex flex-col gap-2.5">
              <input
                type="text"
                required
                minLength={3}
                maxLength={64}
                value={accountInput}
                onChange={(e) => setAccountInput(e.target.value)}
                placeholder="帳號或 Email（至少 3 字元）"
                className="rounded-xl border border-[#D4A456]/30 bg-[#110B09] px-3.5 py-2.5 text-sm text-[#F5EFE6] placeholder-[#7B6B5D] focus:border-[#D99B38] focus:outline-none"
              />
              {authMode === "register" && (
                <input
                  type="text"
                  maxLength={32}
                  value={nicknameInput}
                  onChange={(e) => setNicknameInput(e.target.value)}
                  placeholder="排行榜顯示暱稱（選填）"
                  className="rounded-xl border border-[#D4A456]/30 bg-[#110B09] px-3.5 py-2.5 text-sm text-[#F5EFE6] placeholder-[#7B6B5D] focus:border-[#D99B38] focus:outline-none"
                />
              )}
              <input
                type="password"
                required
                minLength={authMode === "register" ? 6 : 1}
                maxLength={128}
                value={passwordInput}
                onChange={(e) => setPasswordInput(e.target.value)}
                placeholder={authMode === "register" ? "設定密碼（至少 6 字元）" : "密碼"}
                className="rounded-xl border border-[#D4A456]/30 bg-[#110B09] px-3.5 py-2.5 text-sm text-[#F5EFE6] placeholder-[#7B6B5D] focus:border-[#D99B38] focus:outline-none"
              />
              <button
                type="submit"
                disabled={authLoading}
                className="mt-1 rounded-xl bg-[#A91F1A] py-2.5 text-sm font-bold text-[#F5EFE6] transition hover:bg-[#8E1814] disabled:opacity-50"
              >
                {authLoading ? "處理中..." : authMode === "login" ? "登入" : "立即註冊並登入"}
              </button>
            </form>

            {/* Divider */}
            <div className="my-4 flex items-center gap-3 text-[11px] text-[#8C7D70]">
              <div className="h-px flex-1 bg-[#D4A456]/20" />
              <span>或使用第三方快速登入</span>
              <div className="h-px flex-1 bg-[#D4A456]/20" />
            </div>

            {/* Social OAuth Buttons (unified dark pill style & consistent width) */}
            <div className="mx-auto flex w-full max-w-[320px] flex-col items-center gap-2.5">
              {GOOGLE_CLIENT_ID && (
                <div
                  className={`flex w-full justify-center overflow-hidden rounded-full ${
                    authLoading ? "pointer-events-none opacity-60" : ""
                  }`}
                >
                  <GoogleLogin
                    theme="filled_black"
                    shape="pill"
                    size="large"
                    width="320"
                    text="signin_with"
                    onSuccess={(cred) => void handleGoogleSuccess(cred.credential)}
                    onError={() => setAuthError("Google 登入視窗取消或發生錯誤")}
                  />
                </div>
              )}

              {providers.github_client_id && (
                <button
                  type="button"
                  disabled={authLoading}
                  onClick={() => handleStartOAuthRedirect("github")}
                  className="flex h-10 w-full items-center justify-center gap-2.5 rounded-full border border-white/15 bg-[#202124] px-4 text-sm font-medium text-[#F5EFE6] shadow-sm transition hover:border-[#D4A456]/50 hover:bg-[#2B2D31] disabled:opacity-50"
                >
                  <svg className="h-4 w-4 fill-current" viewBox="0 0 24 24" aria-hidden="true">
                    <path d="M12 0.297C5.37 0.297 0 5.67 0 12.297c0 5.303 3.438 9.8 8.205 11.385.6.113.82-.258.82-.577 0-.285-.01-1.04-.015-2.04-3.338.724-4.042-1.61-4.042-1.61-.546-1.387-1.333-1.756-1.333-1.756-1.089-.745.083-.729.083-.729 1.205.084 1.839 1.237 1.839 1.237 1.07 1.834 2.807 1.304 3.492.997.107-.775.418-1.305.762-1.604-2.665-.305-5.467-1.334-5.467-5.931 0-1.311.469-2.381 1.236-3.221-.124-.303-.535-1.524.117-3.176 0 0 1.008-.322 3.301 1.23A11.509 11.509 0 0 1 12 6.097c1.02.005 2.047.138 3.006.404 2.291-1.552 3.297-1.23 3.297-1.23.653 1.653.242 2.874.118 3.176.77.84 1.235 1.911 1.235 3.221 0 4.609-2.807 5.624-5.479 5.921.43.372.823 1.102.823 2.222 0 1.606-.015 2.898-.015 3.293 0 .322.216.694.825.576C20.565 22.092 24 17.592 24 12.297 24 5.67 18.627.297 12 .297z" />
                  </svg>
                  <span>使用 GitHub 登入</span>
                </button>
              )}

              {providers.discord_client_id && (
                <button
                  type="button"
                  disabled={authLoading}
                  onClick={() => handleStartOAuthRedirect("discord")}
                  className="flex h-10 w-full items-center justify-center gap-2.5 rounded-full border border-[#5865F2]/60 bg-[#5865F2] px-4 text-sm font-medium text-white shadow-sm transition hover:bg-[#4752C4] disabled:opacity-50"
                >
                  <svg className="h-4 w-4 fill-current" viewBox="0 0 24 24" aria-hidden="true">
                    <path d="M20.317 4.37a19.791 19.791 0 0 0-4.885-1.515.074.074 0 0 0-.079.037c-.21.375-.444.864-.608 1.25a18.27 18.27 0 0 0-5.487 0 12.64 12.64 0 0 0-.617-1.25.077.077 0 0 0-.079-.037A19.736 19.736 0 0 0 3.677 4.37a.07.07 0 0 0-.032.027C.533 9.046-.32 13.58.099 18.057a.082.082 0 0 0 .031.057 19.9 19.9 0 0 0 5.993 3.03.078.078 0 0 0 .084-.028c.462-.63.874-1.295 1.226-1.994.021-.041.001-.09-.041-.106a13.107 13.107 0 0 1-1.872-.892.077.077 0 0 1-.008-.128 10.2 10.2 0 0 0 .372-.292.074.074 0 0 1 .077-.01c3.928 1.793 8.18 1.793 12.062 0a.074.074 0 0 1 .078.01c.12.098.246.198.373.292a.077.077 0 0 1-.006.127 12.299 12.299 0 0 1-1.873.892.077.077 0 0 0-.041.107c.36.698.772 1.362 1.225 1.993a.076.076 0 0 0 .084.028 19.839 19.839 0 0 0 6.002-3.03.077.077 0 0 0 .032-.054c.5-5.177-.838-9.674-3.549-13.66a.061.061 0 0 0-.031-.028zM8.02 15.33c-1.183 0-2.157-1.085-2.157-2.419 0-1.333.956-2.419 2.157-2.419 1.21 0 2.176 1.096 2.157 2.42 0 1.333-.956 2.418-2.157 2.418zm7.975 0c-1.183 0-2.157-1.085-2.157-2.419 0-1.333.955-2.419 2.157-2.419 1.21 0 2.176 1.096 2.157 2.42 0 1.333-.946 2.418-2.157 2.418z" />
                  </svg>
                  <span>使用 Discord 登入</span>
                </button>
              )}

              {authError && <p className="mt-1 text-xs text-red-400">{authError}</p>}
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
                {(!user || user.is_guest) && (
                  <p className="rounded-lg border border-[#D4A456]/20 bg-[#221714] px-3 py-2 text-[11px] text-[#C7B9A8]">
                    訪客擲筊紀錄會儲存在系統中供您查看，但不會列入排行榜；登入即可參與排行爭霸。
                  </p>
                )}

                {/* Personal Luck / Probability Stats */}
                {history?.stats && history.stats.total_throws > 0 && (() => {
                  const { total_throws, sheng_count, xiao_count, yin_count } = history.stats;
                  const shengPct = Math.round((sheng_count / total_throws) * 1000) / 10;
                  const xiaoPct = Math.round((xiao_count / total_throws) * 1000) / 10;
                  const yinPct = Math.round((yin_count / total_throws) * 1000) / 10;
                  return (
                    <div className="rounded-xl border border-[#D4A456]/25 bg-[#1D1310] p-3.5">
                      <div className="mb-2 flex items-center justify-between text-xs">
                        <span className="font-semibold text-[#D99B38]">個人運勢統計</span>
                        <span className="text-[#B5A798] tabular-nums">總計 {total_throws} 擲</span>
                      </div>
                      <div className="flex h-2.5 w-full overflow-hidden rounded-full bg-[#110B09]">
                        <div style={{ width: `${shengPct}%` }} className="bg-[#D99B38]" title={`聖筊 ${shengPct}%`} />
                        <div style={{ width: `${xiaoPct}%` }} className="bg-[#9E8B76]" title={`笑筊 ${xiaoPct}%`} />
                        <div style={{ width: `${yinPct}%` }} className="bg-[#7A2A22]" title={`陰筊 ${yinPct}%`} />
                      </div>
                      <div className="mt-2 grid grid-cols-3 gap-2 text-[11px] tabular-nums">
                        <div>
                          <span className="font-bold text-[#E8B85B]">聖筊 {shengPct}%</span>
                          <div className="text-[#8C7D70]">{sheng_count} 次（理論 50%）</div>
                        </div>
                        <div>
                          <span className="font-bold text-[#DFD3C3]">笑筊 {xiaoPct}%</span>
                          <div className="text-[#8C7D70]">{xiao_count} 次（理論 25%）</div>
                        </div>
                        <div>
                          <span className="font-bold text-[#C96B5E]">陰筊 {yinPct}%</span>
                          <div className="text-[#8C7D70]">{yin_count} 次（理論 25%）</div>
                        </div>
                      </div>
                    </div>
                  );
                })()}
                <div>
                  <h3 className="mb-2 text-xs font-semibold text-[#D99B38]">近期擲筊紀錄（台灣時間 UTC+8）</h3>
                  {history?.recent_throws.length ? (
                    <div className="space-y-1.5">
                      {history.recent_throws.map((t) => (
                        <div
                          key={t.id}
                          className="flex items-center justify-between gap-2 rounded-lg border border-[#D4A456]/15 bg-[#1D1310] px-3 py-2 text-xs"
                        >
                          <div className="flex min-w-0 items-center gap-2">
                            <span
                              className={`shrink-0 rounded-md border px-2 py-0.5 text-[11px] font-semibold ${
                                t.result === "shengjiao"
                                  ? "border-[#D99B38]/40 bg-[#2D1F14] text-[#E8B85B]"
                                  : "border-[#D4A456]/15 bg-[#201512] text-[#B5A798]"
                              }`}
                            >
                              {OUTCOME_LABEL[t.result]}
                              {t.result === "shengjiao" && ` #${t.streak_after}`}
                            </span>
                            <span className="truncate text-[#C7B9A8]">{t.wish_text || "誠心祈願"}</span>
                          </div>
                          <span className="inline-flex shrink-0 items-center gap-1 text-[11px] text-[#9C8D7E] tabular-nums">
                            <Clock className="h-3 w-3" />
                            {formatTaipeiTime(t.created_at, true)}
                          </span>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <p className="text-xs text-[#8C7D70]">尚無擲筊紀錄。</p>
                  )}
                </div>

                <div>
                  <h3 className="mb-2 text-xs font-semibold text-[#D99B38]">個人連勝結算榜</h3>
                  {history?.top_streaks.length ? (
                    <div className="space-y-1.5">
                      {history.top_streaks.map((s) => (
                        <div
                          key={s.id}
                          className="flex items-center justify-between gap-2 rounded-lg border border-[#D4A456]/15 bg-[#1D1310] px-3 py-2 text-xs"
                        >
                          <div className="min-w-0">
                            <div className="truncate text-[#DFD3C3]">{s.wish_text || "誠心祈願"}</div>
                            <div className="mt-0.5 inline-flex items-center gap-1 text-[11px] text-[#9C8D7E] tabular-nums">
                              <Clock className="h-3 w-3" />
                              {formatTaipeiTime(s.achieved_at)}
                            </div>
                          </div>
                          <div className="flex shrink-0 items-center gap-2">
                            <span className="font-bold text-[#E8B85B] tabular-nums">{s.streak_count} 連聖筊</span>
                            <button
                              type="button"
                              onClick={() => handleOpenShareCard(s.streak_count, s.wish_text, s.achieved_at)}
                              title="生成連勝認證卡"
                              className="rounded-md border border-[#D4A456]/30 bg-[#241814] p-1 text-[#E8B85B] hover:border-[#D99B38]"
                            >
                              <Share2 className="h-3 w-3" />
                            </button>
                          </div>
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

      {/* Share Certificate Card Preview Modal */}
      {shareCardUrl && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm">
          <div className="relative flex w-full max-w-sm flex-col items-center rounded-2xl border border-[#D4A456]/45 bg-[#18100D] p-5 shadow-2xl">
            <button
              type="button"
              onClick={() => setShareCardUrl(null)}
              className="absolute right-4 top-4 text-[#B5A798] hover:text-white"
            >
              <X className="h-5 w-5" />
            </button>
            <h3 className="mb-3 font-display text-lg font-bold text-[#FCE9B5]">聖筊連勝認證卡</h3>
            <img
              src={shareCardUrl}
              alt="聖筊連勝認證卡"
              className="max-h-[60vh] w-auto rounded-xl border border-[#D4A456]/35 shadow-lg"
            />
            <div className="mt-4 flex w-full gap-2.5">
              <button
                type="button"
                onClick={handleDownloadShareCard}
                className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl border border-[#D4A456]/40 bg-[#241814] py-2.5 text-xs font-bold text-[#F5EFE6] hover:border-[#D99B38]"
              >
                <Download className="h-4 w-4" />
                下載圖片
              </button>
              <button
                type="button"
                onClick={() => void handleNativeShareCard()}
                className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-[#A91F1A] py-2.5 text-xs font-bold text-white hover:bg-[#8E1814]"
              >
                <Share2 className="h-4 w-4" />
                分享戰績
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Change Password Modal */}
      {pwModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm">
          <div className="relative w-full max-w-md rounded-2xl border border-[#D4A456]/40 bg-[#1B120F] p-6 shadow-2xl">
            <button
              type="button"
              onClick={() => setPwModalOpen(false)}
              className="absolute right-4 top-4 text-[#B5A798] hover:text-white"
            >
              <X className="h-5 w-5" />
            </button>
            <h2 className="font-display text-xl font-bold text-[#F5EFE6]">修改密碼</h2>
            <p className="mt-1 text-xs text-[#B5A798]">請輸入目前密碼與新密碼（至少 6 字元）。</p>
            <form onSubmit={(e) => void handleChangePasswordSubmit(e)} className="mt-4 flex flex-col gap-3">
              <input
                type="password"
                required
                value={currentPwInput}
                onChange={(e) => setCurrentPwInput(e.target.value)}
                placeholder="目前密碼"
                className="rounded-xl border border-[#D4A456]/30 bg-[#110B09] px-3.5 py-2.5 text-sm text-[#F5EFE6] placeholder-[#7B6B5D] focus:border-[#D99B38] focus:outline-none"
              />
              <input
                type="password"
                required
                minLength={6}
                maxLength={128}
                value={newPwInput}
                onChange={(e) => setNewPwInput(e.target.value)}
                placeholder="新密碼（至少 6 字元）"
                className="rounded-xl border border-[#D4A456]/30 bg-[#110B09] px-3.5 py-2.5 text-sm text-[#F5EFE6] placeholder-[#7B6B5D] focus:border-[#D99B38] focus:outline-none"
              />
              {pwError && <p className="text-xs text-red-400">{pwError}</p>}
              <button
                type="submit"
                disabled={pwLoading}
                className="mt-1 rounded-xl bg-[#A91F1A] py-2.5 text-sm font-bold text-white transition hover:bg-[#8E1814] disabled:opacity-50"
              >
                {pwLoading ? "更新中..." : "確認修改密碼"}
              </button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
