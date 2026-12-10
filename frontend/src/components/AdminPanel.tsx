import { RefreshCw, RotateCcw, Shield, Trash2, Users } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { api, type AdminOverviewResponse } from "../lib/api";

interface AdminPanelProps {
  currentUserId: number;
  onMutated: () => void;
}

export function AdminPanel({ currentUserId, onMutated }: AdminPanelProps) {
  const [tab, setTab] = useState<"streaks" | "users">("streaks");
  const [data, setData] = useState<AdminOverviewResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const loadOverview = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await api.getAdminOverview();
      setData(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : "載入管理資料失敗");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadOverview();
  }, [loadOverview]);

  const handleDeleteStreak = async (recordId: number) => {
    if (!window.confirm("確定要刪除這筆連勝紀錄嗎？")) return;
    setBusyKey(`streak-${recordId}`);
    try {
      await api.adminDeleteStreak(recordId);
      await loadOverview();
      onMutated();
    } catch (err) {
      setError(err instanceof Error ? err.message : "刪除失敗");
    } finally {
      setBusyKey(null);
    }
  };

  const handleResetStreak = async (userId: number, name: string) => {
    if (!window.confirm(`確定要歸零「${name}」目前進行中的連勝嗎？`)) return;
    setBusyKey(`reset-${userId}`);
    try {
      await api.adminResetStreak(userId);
      await loadOverview();
      onMutated();
    } catch (err) {
      setError(err instanceof Error ? err.message : "歸零失敗");
    } finally {
      setBusyKey(null);
    }
  };

  const handleDeleteUser = async (userId: number, name: string) => {
    if (!window.confirm(`確定要刪除玩家「${name}」及其所有紀錄嗎？此動作無法復原。`)) return;
    setBusyKey(`user-${userId}`);
    try {
      await api.adminDeleteUser(userId);
      await loadOverview();
      onMutated();
    } catch (err) {
      setError(err instanceof Error ? err.message : "刪除帳號失敗");
    } finally {
      setBusyKey(null);
    }
  };

  return (
    <div className="flex flex-col">
      <div className="mb-3 flex items-center justify-between">
        <div className="flex items-center gap-2">
          <Shield className="h-4 w-4 text-[#E8B85B]" />
          <span className="text-sm font-semibold text-[#F5EFE6]">排行榜與玩家管理</span>
        </div>
        <button
          type="button"
          onClick={() => void loadOverview()}
          disabled={loading}
          className="inline-flex items-center gap-1 rounded-lg border border-[#D4A456]/25 bg-[#241814] px-2.5 py-1 text-xs text-[#DFD3C3] hover:border-[#D4A456]/55 disabled:opacity-50"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
          重整
        </button>
      </div>

      <div className="mb-3 grid grid-cols-2 gap-1.5 rounded-xl border border-[#D4A456]/15 bg-[#120B09] p-1">
        <button
          type="button"
          onClick={() => setTab("streaks")}
          className={`rounded-lg py-1.5 text-xs font-semibold transition ${
            tab === "streaks" ? "bg-[#A91F1A] text-[#F5EFE6]" : "text-[#B5A798] hover:text-[#F5EFE6]"
          }`}
        >
          連勝紀錄 ({data?.streaks.length ?? 0})
        </button>
        <button
          type="button"
          onClick={() => setTab("users")}
          className={`inline-flex items-center justify-center gap-1 rounded-lg py-1.5 text-xs font-semibold transition ${
            tab === "users" ? "bg-[#A91F1A] text-[#F5EFE6]" : "text-[#B5A798] hover:text-[#F5EFE6]"
          }`}
        >
          <Users className="h-3.5 w-3.5" />
          玩家清單 ({data?.users.length ?? 0})
        </button>
      </div>

      {error && <p className="mb-2 text-xs text-red-400">{error}</p>}

      <div className="max-h-[52vh] space-y-2 overflow-y-auto pr-1 temple-scroll">
        {loading && !data ? (
          <p className="py-8 text-center text-xs text-[#9C8D7E]">載入管理資料中...</p>
        ) : tab === "streaks" ? (
          data && data.streaks.length > 0 ? (
            data.streaks.map((s) => (
              <div
                key={s.id}
                className="flex items-center justify-between gap-2 rounded-xl border border-[#D4A456]/15 bg-[#1D1310] px-3 py-2.5 text-xs"
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5">
                    <span className="truncate font-semibold text-[#F5EFE6]">{s.display_name}</span>
                    {s.is_guest && <span className="rounded bg-[#2C1F1B] px-1.5 py-0.5 text-[10px] text-[#B5A798]">訪客</span>}
                  </div>
                  <p className="truncate text-[11px] text-[#9C8D7E]">
                    #{s.id} · {s.wish_text || "無問事內容"}
                  </p>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <span className="font-bold text-[#E8B85B] tabular-nums">{s.streak_count} 連</span>
                  <button
                    type="button"
                    onClick={() => void handleDeleteStreak(s.id)}
                    disabled={busyKey === `streak-${s.id}`}
                    className="inline-flex items-center gap-1 rounded-lg border border-red-400/35 bg-red-950/60 px-2 py-1 text-[11px] text-red-200 hover:bg-red-900/70 disabled:opacity-50"
                  >
                    <Trash2 className="h-3 w-3" /> 刪除
                  </button>
                </div>
              </div>
            ))
          ) : (
            <p className="py-8 text-center text-xs text-[#9C8D7E]">目前沒有任何已結算的連勝紀錄。</p>
          )
        ) : data && data.users.length > 0 ? (
          data.users.map((u) => (
            <div
              key={u.id}
              className="flex items-center justify-between gap-2 rounded-xl border border-[#D4A456]/15 bg-[#1D1310] px-3 py-2.5 text-xs"
            >
              <div className="min-w-0">
                <div className="flex items-center gap-1.5">
                  <span className="truncate font-semibold text-[#F5EFE6]">{u.display_name}</span>
                  {u.is_guest && <span className="rounded bg-[#2C1F1B] px-1.5 py-0.5 text-[10px] text-[#B5A798]">訪客</span>}
                </div>
                <p className="truncate text-[11px] text-[#9C8D7E]">
                  ID {u.id} {u.email ? `· ${u.email}` : ""} · 進行中 {u.current_streak} / 最佳 {u.best_streak}
                </p>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                {u.current_streak > 0 && (
                  <button
                    type="button"
                    onClick={() => void handleResetStreak(u.id, u.display_name)}
                    disabled={busyKey === `reset-${u.id}`}
                    title="歸零目前連勝"
                    className="inline-flex items-center gap-1 rounded-lg border border-[#D99B38]/40 bg-[#2C1E14] px-2 py-1 text-[11px] text-[#E8B85B] hover:bg-[#3A2719] disabled:opacity-50"
                  >
                    <RotateCcw className="h-3 w-3" /> 歸零
                  </button>
                )}
                {u.id !== currentUserId && (
                  <button
                    type="button"
                    onClick={() => void handleDeleteUser(u.id, u.display_name)}
                    disabled={busyKey === `user-${u.id}`}
                    title="刪除帳號與紀錄"
                    className="inline-flex items-center gap-1 rounded-lg border border-red-400/35 bg-red-950/60 px-2 py-1 text-[11px] text-red-200 hover:bg-red-900/70 disabled:opacity-50"
                  >
                    <Trash2 className="h-3 w-3" /> 移除
                  </button>
                )}
              </div>
            </div>
          ))
        ) : (
          <p className="py-8 text-center text-xs text-[#9C8D7E]">目前沒有任何玩家。</p>
        )}
      </div>
    </div>
  );
}
