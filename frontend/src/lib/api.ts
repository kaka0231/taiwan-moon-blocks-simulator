export type ThrowOutcome = "shengjiao" | "xiaojiao" | "yinjiao";
export type LeaderboardPeriod = "daily" | "weekly" | "all_time";

export interface UserPublic {
  id: number;
  display_name: string;
  is_guest: boolean;
  is_admin?: boolean;
  avatar_url: string | null;
  current_streak: number;
  best_streak: number;
}

export interface AuthResponse {
  access_token: string;
  token_type: string;
  user: UserPublic;
}

export interface ThrowResponse {
  result: ThrowOutcome;
  result_label: string;
  meaning: string;
  current_streak: number;
  ended_streak: number | null;
  is_new_personal_best: boolean;
  best_streak: number;
  wish_text: string | null;
  created_at: string;
}

export interface ThrowLogItem {
  id: number;
  result: ThrowOutcome;
  streak_after: number;
  wish_text: string | null;
  created_at: string;
}

export interface StreakRecordItem {
  id: number;
  streak_count: number;
  wish_text: string | null;
  ended_by: string;
  achieved_at: string;
}

export interface GameHistoryResponse {
  recent_throws: ThrowLogItem[];
  top_streaks: StreakRecordItem[];
}

export interface LeaderboardEntry {
  rank: number;
  user_id: number;
  display_name: string;
  avatar_url: string | null;
  is_guest: boolean;
  best_streak: number;
  is_active_streak: boolean;
  achieved_at: string;
}

export interface LeaderboardResponse {
  period: LeaderboardPeriod;
  period_label: string;
  timezone: string;
  entries: LeaderboardEntry[];
  my_rank: LeaderboardEntry | null;
}

export interface AdminUserItem {
  id: number;
  display_name: string;
  email: string | null;
  is_guest: boolean;
  current_streak: number;
  best_streak: number;
  created_at: string;
}

export interface AdminStreakItem {
  id: number;
  user_id: number;
  display_name: string;
  is_guest: boolean;
  streak_count: number;
  wish_text: string | null;
  ended_by: string;
  achieved_at: string;
}

export interface AdminOverviewResponse {
  users: AdminUserItem[];
  streaks: AdminStreakItem[];
}

const RAW_API_URL = (import.meta.env.VITE_API_URL as string | undefined) || "http://localhost:8000";
const API_BASE = RAW_API_URL.replace(/\/+$/, "");
const TOKEN_KEY = "jiaobei_access_token";

export function getStoredToken(): string | null {
  return localStorage.getItem(TOKEN_KEY);
}

export function setStoredToken(token: string | null): void {
  if (token) {
    localStorage.setItem(TOKEN_KEY, token);
  } else {
    localStorage.removeItem(TOKEN_KEY);
  }
}

async function request<T>(path: string, options: RequestInit = {}): Promise<T> {
  const token = getStoredToken();
  const headers = new Headers(options.headers);
  if (!headers.has("Content-Type") && options.body) {
    headers.set("Content-Type", "application/json");
  }
  if (token) {
    headers.set("Authorization", `Bearer ${token}`);
  }

  const controller = new AbortController();
  const timeoutId = window.setTimeout(() => controller.abort(), 45000);

  try {
    const res = await fetch(`${API_BASE}${path}`, {
      ...options,
      headers,
      signal: controller.signal,
    });

    if (!res.ok) {
      let detail = `請求失敗 (${res.status})`;
      try {
        const errData = (await res.json()) as { detail?: string };
        if (errData.detail) detail = errData.detail;
      } catch {
        // Ignore JSON parse error on non-JSON error responses
      }
      if (res.status === 401) {
        setStoredToken(null);
      }
      throw new Error(detail);
    }

    return (await res.json()) as T;
  } catch (err) {
    if (err instanceof DOMException && err.name === "AbortError") {
      throw new Error("伺服器喚醒逾時（Render 免費版冷啟動中），請再試一次。");
    }
    throw err;
  } finally {
    window.clearTimeout(timeoutId);
  }
}

export const api = {
  healthCheck: () => request<{ status: string }>("/api/health"),

  guestLogin: (displayName: string) =>
    request<AuthResponse>("/api/auth/guest", {
      method: "POST",
      body: JSON.stringify({ display_name: displayName }),
    }),

  googleLogin: (credential: string) =>
    request<AuthResponse>("/api/auth/google", {
      method: "POST",
      body: JSON.stringify({ credential }),
    }),

  getMe: () => request<UserPublic>("/api/auth/me"),

  updateMyName: (displayName: string) =>
    request<UserPublic>("/api/auth/me", {
      method: "PATCH",
      body: JSON.stringify({ display_name: displayName }),
    }),

  throwJiaobei: (wishText?: string) =>
    request<ThrowResponse>("/api/game/throw", {
      method: "POST",
      body: JSON.stringify({ wish_text: wishText || null }),
    }),

  getHistory: () => request<GameHistoryResponse>("/api/game/history"),

  getLeaderboard: (period: LeaderboardPeriod) =>
    request<LeaderboardResponse>(`/api/leaderboard?period=${period}&limit=20`),

  getAdminOverview: () => request<AdminOverviewResponse>("/api/admin/overview"),

  adminResetStreak: (userId: number) =>
    request<{ status: string }>(`/api/admin/users/${userId}/reset-streak`, {
      method: "POST",
    }),

  adminDeleteStreak: (recordId: number) =>
    request<{ status: string }>(`/api/admin/streaks/${recordId}`, {
      method: "DELETE",
    }),

  adminDeleteUser: (userId: number) =>
    request<{ status: string }>(`/api/admin/users/${userId}`, {
      method: "DELETE",
    }),
};
