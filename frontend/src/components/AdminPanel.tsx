import {
  ChevronLeft,
  ChevronRight,
  Eye,
  EyeOff,
  RefreshCw,
  RotateCcw,
  Search,
  Shield,
  Trash2,
  Users,
} from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import {
  api,
  type AdminStats,
  type AdminStreakItem,
  type AdminUserItem,
} from "../lib/api";

interface AdminPanelProps {
  currentUserId: number;
  onMutated: () => void;
}

const PAGE_SIZE = 20;

function formatTaipeiTime(iso: string): string {
  try {
    return new Date(iso).toLocaleString("zh-TW", {
      timeZone: "Asia/Taipei",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      hour12: false,
    });
  } catch {
    return iso;
  }
}

export function AdminPanel({ currentUserId, onMutated }: AdminPanelProps) {
  const [tab, setTab] = useState<"streaks" | "users">("streaks");
  const [searchInput, setSearchInput] = useState("");
  const [appliedQuery, setAppliedQuery] = useState("");
  const [visibility, setVisibility] = useState<"all" | "visible" | "hidden">("all");
  const [minStreak, setMinStreak] = useState(0);
  const [sort, setSort] = useState<"streak_desc" | "newest">("streak_desc");
  const [page, setPage] = useState(1);

  const [streaks, setStreaks] = useState<AdminStreakItem[]>([]);
  const [users, setUsers] = useState<AdminUserItem[]>([]);
  const [total, setTotal] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [stats, setStats] = useState<AdminStats | null>(null);

  const [loading, setLoading] = useState(false);
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Debounce search input
  useEffect(() => {
    const timer = window.setTimeout(() => {
      setAppliedQuery(searchInput.trim());
      setPage(1);
    }, 300);
    return () => window.clearTimeout(timer);
  }, [searchInput]);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      if (tab === "streaks") {
        const res = await api.getAdminStreaks({
          q: appliedQuery,
          visibility,
          min_streak: minStreak,
          sort,
          page,
          page_size: PAGE_SIZE,
        });
        setStreaks(res.items);
        setTotal(res.total);
        setTotalPages(res.total_pages);
        setStats(res.stats);
      } else {
        const res = await api.getAdminUsers({
          q: appliedQuery,
          visibility,
          sort,
          page,
          page_size: PAGE_SIZE,
        });
        setUsers(res.items);
        setTotal(res.total);
        setTotalPages(res.total_pages);
        setStats(res.stats);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "載入管理資料失敗");
    } finally {
      setLoading(false);
    }
  }, [tab, appliedQuery, visibility, minStreak, sort, page]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const handleToggleHideUser = async (userId: number) => {
    setBusyKey(`hide-user-${userId}`);
    try {
      await api.adminToggleHideUser(userId);
      await loadData();
      onMutated();
    } catch (err) {
      setError(err instanceof Error ? err.message : "操作失敗");
    } finally {
      setBusyKey(null);
    }
  };

  const handleToggleHideStreak = async (recordId: number) => {
    setBusyKey(`hide-streak-${recordId}`);
    try {
      await api.adminToggleHideStreak(recordId);
      await loadData();
      onMutated();
    } catch (err) {
      setError(err instanceof Error ? err.message : "操作失敗");
    } finally {
      setBusyKey(null);
    }
  };

  const handleDeleteStreak = async (recordId: number) => {
    if (!window.confirm("確定要永久刪除這筆連勝紀錄嗎？（如果只是想移出排行榜，建議使用「隱藏」）")) return;
    setBusyKey(`del-streak-${recordId}`);
    try {
      await api.adminDeleteStreak(recordId);
      await loadData();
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
      await loadData();
      onMutated();
    } catch (err) {
      setError(err instanceof Error ? err.message : "歸零失敗");
    } finally {
      setBusyKey(null);
    }
  };

  const handleDeleteUser = async (userId: number, name: string) => {
    if (!window.confirm(`確定要永久刪除玩家「${name}」及其所有紀錄嗎？`)) return;
    setBusyKey(`del-user-${userId}`);
    try {
      await api.adminDeleteUser(userId);
      await loadData();
      onMutated();
    } catch (err) {
      setError(err instanceof Error ? err.message : "刪除帳號失敗");
    } finally {
      setBusyKey(null);
    }
  };

  const handlePurgeGuests = async () => {
    if (!window.confirm("確定要清除資料庫中殘留的舊版訪客測試資料嗎？")) return;
    setBusyKey("purge-guests");
    try {
      await api.adminPurgeLegacyGuests();
      await loadData();
      onMutated();
    } catch (err) {
      setError(err instanceof Error ? err.message : "清理失敗");
    } finally {
      setBusyKey(null);
    }
  };

  return (
    <div className="flex h-full flex-col gap-3">
      {/* Top Stats Summary */}
      <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
        <div className="rounded-xl border border-[#D4A456]/20 bg-[#1D1310] px-3.5 py-2.5">
          <p className="text-[11px] text-[#9C8D7E]">正式登入玩家</p>
          <p className="text-xl font-bold text-[#F5EFE6] tabular-nums">{stats?.total_users ?? "-"}</p>
        </div>
        <div className="rounded-xl border border-[#D4A456]/20 bg-[#1D1310] px-3.5 py-2.5">
          <p className="text-[11px] text-[#9C8D7E]">正式連勝紀錄</p>
          <p className="text-xl font-bold text-[#E8B85B] tabular-nums">{stats?.total_streaks ?? "-"}</p>
        </div>
        <div className="rounded-xl border border-[#D4A456]/20 bg-[#1D1310] px-3.5 py-2.5">
          <p className="text-[11px] text-[#9C8D7E]">已隱藏玩家</p>
          <p className="text-xl font-bold text-amber-400 tabular-nums">{stats?.hidden_users ?? "-"}</p>
        </div>
        <div className="rounded-xl border border-[#D4A456]/20 bg-[#1D1310] px-3.5 py-2.5">
          <p className="text-[11px] text-[#9C8D7E]">已隱藏單筆紀錄</p>
          <p className="text-xl font-bold text-amber-400 tabular-nums">{stats?.hidden_streaks ?? "-"}</p>
        </div>
      </div>

      {/* Legacy Guest Cleanup Notice (only if old guest rows exist in DB) */}
      {stats && stats.legacy_guest_count > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-500/35 bg-amber-950/35 px-3.5 py-2 text-xs text-amber-200">
          <span>
            偵測到資料庫有 {stats.legacy_guest_count} 筆舊版測試殘留的訪客資料（新版訪客已改為純本機運行、不會寫入資料庫）。
          </span>
          <button
            type="button"
            onClick={() => void handlePurgeGuests()}
            disabled={busyKey === "purge-guests"}
            className="rounded-lg bg-amber-600 px-3 py-1 text-xs font-bold text-white hover:bg-amber-500 disabled:opacity-50"
          >
            {busyKey === "purge-guests" ? "清理中..." : "一鍵清除舊訪客資料"}
          </button>
        </div>
      )}

      {/* Tabs + Filter Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex items-center gap-1 rounded-xl border border-[#D4A456]/20 bg-[#120B09] p-1">
          <button
            type="button"
            onClick={() => {
              setTab("streaks");
              setPage(1);
            }}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-xs font-semibold transition ${
              tab === "streaks" ? "bg-[#A91F1A] text-[#F5EFE6]" : "text-[#B5A798] hover:text-[#F5EFE6]"
            }`}
          >
            <Shield className="h-3.5 w-3.5" />
            連勝紀錄管理
          </button>
          <button
            type="button"
            onClick={() => {
              setTab("users");
              setPage(1);
            }}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-xs font-semibold transition ${
              tab === "users" ? "bg-[#A91F1A] text-[#F5EFE6]" : "text-[#B5A798] hover:text-[#F5EFE6]"
            }`}
          >
            <Users className="h-3.5 w-3.5" />
            玩家管理
          </button>
        </div>

        <button
          type="button"
          onClick={() => void loadData()}
          disabled={loading}
          className="inline-flex items-center gap-1.5 rounded-lg border border-[#D4A456]/25 bg-[#241814] px-3 py-1.5 text-xs text-[#DFD3C3] hover:border-[#D4A456]/55 disabled:opacity-50"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
          重新整理
        </button>
      </div>

      {/* Search & Filters */}
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-12">
        <div className="relative sm:col-span-5">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#8C7D70]" />
          <input
            type="text"
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
            placeholder={tab === "streaks" ? "搜尋玩家暱稱、Email 或問事內容..." : "搜尋玩家暱稱或 Email..."}
            className="w-full rounded-xl border border-[#D4A456]/25 bg-[#120B09] py-2 pl-9 pr-3 text-xs text-[#F5EFE6] placeholder-[#7B6B5D] focus:border-[#D99B38] focus:outline-none"
          />
        </div>

        <select
          value={visibility}
          onChange={(e) => {
            setVisibility(e.target.value as "all" | "visible" | "hidden");
            setPage(1);
          }}
          className="rounded-xl border border-[#D4A456]/25 bg-[#120B09] px-3 py-2 text-xs text-[#F5EFE6] focus:border-[#D99B38] focus:outline-none sm:col-span-2"
        >
          <option value="all">狀態：全部</option>
          <option value="visible">僅顯示中</option>
          <option value="hidden">僅已隱藏</option>
        </select>

        {tab === "streaks" && (
          <select
            value={minStreak}
            onChange={(e) => {
              setMinStreak(Number(e.target.value));
              setPage(1);
            }}
            className="rounded-xl border border-[#D4A456]/25 bg-[#120B09] px-3 py-2 text-xs text-[#F5EFE6] focus:border-[#D99B38] focus:outline-none sm:col-span-2"
          >
            <option value={0}>連勝：不限</option>
            <option value={3}>連勝 ≥ 3</option>
            <option value={5}>連勝 ≥ 5</option>
            <option value={10}>連勝 ≥ 10</option>
            <option value={20}>連勝 ≥ 20</option>
          </select>
        )}

        <select
          value={sort}
          onChange={(e) => {
            setSort(e.target.value as "streak_desc" | "newest");
            setPage(1);
          }}
          className={`rounded-xl border border-[#D4A456]/25 bg-[#120B09] px-3 py-2 text-xs text-[#F5EFE6] focus:border-[#D99B38] focus:outline-none ${
            tab === "streaks" ? "sm:col-span-3" : "sm:col-span-5"
          }`}
        >
          <option value="streak_desc">排序：連勝最高優先</option>
          <option value="newest">排序：最新時間優先</option>
        </select>
      </div>

      {error && <p className="text-xs text-red-400">{error}</p>}

      {/* Spacious Data Table */}
      <div className="flex-1 overflow-auto rounded-xl border border-[#D4A456]/20 bg-[#120B09]/80 temple-scroll">
        {loading && streaks.length === 0 && users.length === 0 ? (
          <div className="py-16 text-center text-sm text-[#9C8D7E]">載入資料中...</div>
        ) : tab === "streaks" ? (
          streaks.length === 0 ? (
            <div className="py-16 text-center text-sm text-[#9C8D70]">沒有符合條件的連勝紀錄。</div>
          ) : (
            <table className="w-full text-left text-xs">
              <thead className="sticky top-0 bg-[#1B120F] text-[#B5A798] border-b border-[#D4A456]/20">
                <tr>
                  <th className="px-3.5 py-2.5">玩家</th>
                  <th className="px-3 py-2.5">連勝數</th>
                  <th className="px-3 py-2.5">問事內容</th>
                  <th className="px-3 py-2.5">時間 (UTC+8)</th>
                  <th className="px-3 py-2.5">狀態</th>
                  <th className="px-3.5 py-2.5 text-right">管理操作</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#D4A456]/10">
                {streaks.map((s) => {
                  const effectivelyHidden = s.is_hidden || s.user_hidden;
                  return (
                    <tr key={s.id} className={effectivelyHidden ? "bg-[#221614]/60 opacity-75" : "hover:bg-[#1D1310]"}>
                      <td className="px-3.5 py-2.5">
                        <div className="font-semibold text-[#F5EFE6]">{s.display_name}</div>
                        <div className="text-[11px] text-[#8C7D70]">{s.email || `ID ${s.user_id}`}</div>
                      </td>
                      <td className="px-3 py-2.5 font-extrabold text-[#E8B85B] tabular-nums">{s.streak_count} 連</td>
                      <td className="max-w-[200px] truncate px-3 py-2.5 text-[#DFD3C3]">{s.wish_text || "—"}</td>
                      <td className="whitespace-nowrap px-3 py-2.5 text-[#9C8D7E] tabular-nums">
                        {formatTaipeiTime(s.achieved_at)}
                      </td>
                      <td className="px-3 py-2.5">
                        {s.user_hidden ? (
                          <span className="rounded-full bg-amber-900/70 px-2 py-0.5 text-[10px] font-semibold text-amber-200">
                            用戶已隱藏
                          </span>
                        ) : s.is_hidden ? (
                          <span className="rounded-full bg-stone-700 px-2 py-0.5 text-[10px] font-semibold text-stone-200">
                            此筆已隱藏
                          </span>
                        ) : (
                          <span className="rounded-full bg-emerald-950 px-2 py-0.5 text-[10px] font-semibold text-emerald-300">
                            榜單顯示中
                          </span>
                        )}
                      </td>
                      <td className="px-3.5 py-2.5 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => void handleToggleHideStreak(s.id)}
                            disabled={busyKey === `hide-streak-${s.id}`}
                            className="inline-flex items-center gap-1 rounded-lg border border-[#D4A456]/30 bg-[#241814] px-2.5 py-1 text-[11px] text-[#E8D5B7] hover:border-[#D99B38] disabled:opacity-50"
                          >
                            {s.is_hidden ? <Eye className="h-3 w-3" /> : <EyeOff className="h-3 w-3" />}
                            {s.is_hidden ? "取消隱藏" : "隱藏此筆"}
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleDeleteStreak(s.id)}
                            disabled={busyKey === `del-streak-${s.id}`}
                            className="inline-flex items-center gap-1 rounded-lg border border-red-400/35 bg-red-950/60 px-2 py-1 text-[11px] text-red-200 hover:bg-red-900/70 disabled:opacity-50"
                          >
                            <Trash2 className="h-3 w-3" /> 刪除
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )
        ) : users.length === 0 ? (
          <div className="py-16 text-center text-sm text-[#9C8D7E]">沒有符合條件的玩家。</div>
        ) : (
          <table className="w-full text-left text-xs">
            <thead className="sticky top-0 bg-[#1B120F] text-[#B5A798] border-b border-[#D4A456]/20">
              <tr>
                <th className="px-3.5 py-2.5">玩家</th>
                <th className="px-3 py-2.5">目前連勝</th>
                <th className="px-3 py-2.5">歷史最佳</th>
                <th className="px-3 py-2.5">榜單狀態</th>
                <th className="px-3.5 py-2.5 text-right">管理操作</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#D4A456]/10">
              {users.map((u) => (
                <tr key={u.id} className={u.is_hidden ? "bg-[#221614]/60 opacity-75" : "hover:bg-[#1D1310]"}>
                  <td className="px-3.5 py-2.5">
                    <div className="font-semibold text-[#F5EFE6]">{u.display_name}</div>
                    <div className="text-[11px] text-[#8C7D70]">{u.email || `ID ${u.id}`}</div>
                  </td>
                  <td className="px-3 py-2.5 font-semibold text-[#DFD3C3] tabular-nums">{u.current_streak}</td>
                  <td className="px-3 py-2.5 font-extrabold text-[#E8B85B] tabular-nums">{u.best_streak} 連</td>
                  <td className="px-3 py-2.5">
                    {u.is_hidden ? (
                      <span className="rounded-full bg-amber-900/70 px-2 py-0.5 text-[10px] font-semibold text-amber-200">
                        已隱藏（不上榜）
                      </span>
                    ) : (
                      <span className="rounded-full bg-emerald-950 px-2 py-0.5 text-[10px] font-semibold text-emerald-300">
                        正常顯示
                      </span>
                    )}
                  </td>
                  <td className="px-3.5 py-2.5 text-right whitespace-nowrap">
                    <div className="inline-flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => void handleToggleHideUser(u.id)}
                        disabled={busyKey === `hide-user-${u.id}`}
                        className="inline-flex items-center gap-1 rounded-lg border border-[#D4A456]/30 bg-[#241814] px-2.5 py-1 text-[11px] text-[#E8D5B7] hover:border-[#D99B38] disabled:opacity-50"
                      >
                        {u.is_hidden ? <Eye className="h-3 w-3" /> : <EyeOff className="h-3 w-3" />}
                        {u.is_hidden ? "取消隱藏" : "隱藏該用戶"}
                      </button>
                      {u.current_streak > 0 && (
                        <button
                          type="button"
                          onClick={() => void handleResetStreak(u.id, u.display_name)}
                          disabled={busyKey === `reset-${u.id}`}
                          className="inline-flex items-center gap-1 rounded-lg border border-[#D99B38]/40 bg-[#2C1E14] px-2 py-1 text-[11px] text-[#E8B85B] hover:bg-[#3A2719] disabled:opacity-50"
                        >
                          <RotateCcw className="h-3 w-3" /> 歸零連勝
                        </button>
                      )}
                      {u.id !== currentUserId && (
                        <button
                          type="button"
                          onClick={() => void handleDeleteUser(u.id, u.display_name)}
                          disabled={busyKey === `del-user-${u.id}`}
                          className="inline-flex items-center gap-1 rounded-lg border border-red-400/35 bg-red-950/60 px-2 py-1 text-[11px] text-red-200 hover:bg-red-900/70 disabled:opacity-50"
                        >
                          <Trash2 className="h-3 w-3" /> 刪除
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      {/* Pagination Footer */}
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[#B5A798]">
        <span>
          共 <strong className="text-[#F5EFE6] tabular-nums">{total}</strong> 筆符合條件（每頁 {PAGE_SIZE} 筆）
        </span>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setPage((p) => Math.max(1, p - 1))}
            disabled={page <= 1 || loading}
            className="inline-flex items-center gap-1 rounded-lg border border-[#D4A456]/25 bg-[#1D1310] px-2.5 py-1 text-xs text-[#DFD3C3] hover:border-[#D4A456]/55 disabled:opacity-40"
          >
            <ChevronLeft className="h-3.5 w-3.5" /> 上一頁
          </button>
          <span className="tabular-nums">
            第 <strong className="text-[#F5EFE6]">{page}</strong> / {totalPages} 頁
          </span>
          <button
            type="button"
            onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
            disabled={page >= totalPages || loading}
            className="inline-flex items-center gap-1 rounded-lg border border-[#D4A456]/25 bg-[#1D1310] px-2.5 py-1 text-xs text-[#DFD3C3] hover:border-[#D4A456]/55 disabled:opacity-40"
          >
            下一頁 <ChevronRight className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>
    </div>
  );
}
