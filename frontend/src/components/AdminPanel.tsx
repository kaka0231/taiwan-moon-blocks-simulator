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
  UserCheck,
  UserX,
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
  const [userType, setUserType] = useState<"registered" | "guest">("registered");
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
  const [selectedIds, setSelectedIds] = useState<number[]>([]);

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
          user_type: userType,
          q: appliedQuery,
          visibility: userType === "registered" ? visibility : "all",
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
          user_type: userType,
          q: appliedQuery,
          visibility: userType === "registered" ? visibility : "all",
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
  }, [userType, tab, appliedQuery, visibility, minStreak, sort, page]);

  useEffect(() => {
    setSelectedIds([]);
    void loadData();
  }, [loadData]);

  const currentPageIds = tab === "streaks" ? streaks.map((s) => s.id) : users.map((u) => u.id);
  const allPageSelected =
    currentPageIds.length > 0 && currentPageIds.every((id) => selectedIds.includes(id));

  const toggleSelectOne = (id: number) => {
    setSelectedIds((prev) => (prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]));
  };

  const toggleSelectAllOnPage = () => {
    if (allPageSelected) {
      setSelectedIds([]);
    } else {
      setSelectedIds(currentPageIds);
    }
  };

  const handleBatchHide = async (hidden: boolean) => {
    if (selectedIds.length === 0) return;
    setBusyKey(hidden ? "batch-hide" : "batch-unhide");
    try {
      if (tab === "users") {
        await api.adminBatchHideUsers(selectedIds, hidden);
      } else {
        await api.adminBatchHideStreaks(selectedIds, hidden);
      }
      setSelectedIds([]);
      await loadData();
      onMutated();
    } catch (err) {
      setError(err instanceof Error ? err.message : "批量操作失敗");
    } finally {
      setBusyKey(null);
    }
  };

  const handleSwitchUserType = (next: "registered" | "guest") => {
    setUserType(next);
    setVisibility("all");
    setPage(1);
  };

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
    if (!window.confirm("確定要永久刪除這筆連勝紀錄嗎？")) return;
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
    if (!window.confirm(`確定要永久刪除「${name}」及其所有紀錄嗎？`)) return;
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
    if (!window.confirm("確定要清空所有訪客帳號與訪客紀錄嗎？此動作無法復原。")) return;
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

  const isGuestView = userType === "guest";

  return (
    <div className="flex h-full flex-col gap-3">
      {/* Primary Area Switcher: Logged-in Users vs Guests */}
      <div className="grid grid-cols-2 gap-2.5">
        <button
          type="button"
          onClick={() => handleSwitchUserType("registered")}
          className={`flex items-center justify-between rounded-xl border px-4 py-3 text-left transition ${
            !isGuestView
              ? "border-[#D99B38] bg-[#2D1D12] shadow-md"
              : "border-[#D4A456]/20 bg-[#1A110E] hover:border-[#D4A456]/45"
          }`}
        >
          <div className="flex items-center gap-2.5">
            <UserCheck className={`h-5 w-5 ${!isGuestView ? "text-[#E8B85B]" : "text-[#8C7D70]"}`} />
            <div>
              <div className="text-sm font-bold text-[#F5EFE6]">已登入用戶紀錄</div>
              <div className="text-[11px] text-[#9C8D7E]">
                會上排行榜 · {stats?.registered_users ?? 0} 位玩家 / {stats?.registered_streaks ?? 0} 筆連勝
                {stats && (stats.hidden_users > 0 || stats.hidden_streaks > 0)
                  ? ` · 已隱藏 ${stats.hidden_users} 人 / ${stats.hidden_streaks} 筆`
                  : ""}
              </div>
            </div>
          </div>
        </button>

        <button
          type="button"
          onClick={() => handleSwitchUserType("guest")}
          className={`flex items-center justify-between rounded-xl border px-4 py-3 text-left transition ${
            isGuestView
              ? "border-[#D99B38] bg-[#2D1D12] shadow-md"
              : "border-[#D4A456]/20 bg-[#1A110E] hover:border-[#D4A456]/45"
          }`}
        >
          <div className="flex items-center gap-2.5">
            <UserX className={`h-5 w-5 ${isGuestView ? "text-[#E8B85B]" : "text-[#8C7D70]"}`} />
            <div>
              <div className="text-sm font-bold text-[#F5EFE6]">訪客遊玩紀錄</div>
              <div className="text-[11px] text-[#9C8D7E]">
                存於資料庫但不上榜 · {stats?.guest_users ?? 0} 位訪客 / {stats?.guest_streaks ?? 0} 筆連勝
              </div>
            </div>
          </div>
        </button>
      </div>

      {/* Sub-Tabs + Utility Actions */}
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
            {isGuestView ? "訪客連勝紀錄" : "登入連勝紀錄"}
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
            {isGuestView ? "訪客清單" : "登入玩家清單"}
          </button>
        </div>

        <div className="flex items-center gap-2">
          {isGuestView && stats && stats.guest_users > 0 && (
            <button
              type="button"
              onClick={() => void handlePurgeGuests()}
              disabled={busyKey === "purge-guests"}
              className="inline-flex items-center gap-1 rounded-lg border border-red-400/35 bg-red-950/60 px-3 py-1.5 text-xs font-semibold text-red-200 hover:bg-red-900/70 disabled:opacity-50"
            >
              <Trash2 className="h-3.5 w-3.5" />
              {busyKey === "purge-guests" ? "清空中..." : "清空全部訪客紀錄"}
            </button>
          )}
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
      </div>

      {/* Search & Filters */}
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-12">
        <div className={`relative ${isGuestView ? "sm:col-span-6" : "sm:col-span-5"}`}>
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#8C7D70]" />
          <input
            type="text"
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
            placeholder={
              isGuestView
                ? tab === "streaks"
                  ? "搜尋訪客暱稱或問事內容..."
                  : "搜尋訪客暱稱..."
                : tab === "streaks"
                  ? "搜尋玩家暱稱、Email 或問事內容..."
                  : "搜尋玩家暱稱或 Email..."
            }
            className="w-full rounded-xl border border-[#D4A456]/25 bg-[#120B09] py-2 pl-9 pr-3 text-xs text-[#F5EFE6] placeholder-[#7B6B5D] focus:border-[#D99B38] focus:outline-none"
          />
        </div>

        {!isGuestView && (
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
        )}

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
            tab === "streaks"
              ? isGuestView
                ? "sm:col-span-4"
                : "sm:col-span-3"
              : isGuestView
                ? "sm:col-span-6"
                : "sm:col-span-5"
          }`}
        >
          <option value="streak_desc">排序：連勝最高優先</option>
          <option value="newest">排序：最新時間優先</option>
        </select>
      </div>

      {error && <p className="text-xs text-red-400">{error}</p>}

      {/* Bulk Action Bar when rows are selected */}
      {!isGuestView && selectedIds.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#D99B38]/45 bg-[#2A1C13] px-3.5 py-2 text-xs text-[#F2DFC1]">
          <span>
            已選取 <strong className="text-[#E8B85B] tabular-nums">{selectedIds.length}</strong>{" "}
            {tab === "users" ? "位玩家" : "筆紀錄"}
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => void handleBatchHide(true)}
              disabled={busyKey === "batch-hide"}
              className="inline-flex items-center gap-1 rounded-lg bg-[#A91F1A] px-3 py-1 text-xs font-bold text-white hover:bg-[#8E1814] disabled:opacity-50"
            >
              <EyeOff className="h-3.5 w-3.5" />
              {busyKey === "batch-hide" ? "處理中..." : "批量隱藏"}
            </button>
            <button
              type="button"
              onClick={() => void handleBatchHide(false)}
              disabled={busyKey === "batch-unhide"}
              className="inline-flex items-center gap-1 rounded-lg border border-[#D4A456]/40 bg-[#241814] px-3 py-1 text-xs font-semibold text-[#E8D5B7] hover:border-[#D99B38] disabled:opacity-50"
            >
              <Eye className="h-3.5 w-3.5" />
              批量取消隱藏
            </button>
            <button
              type="button"
              onClick={() => setSelectedIds([])}
              className="text-[#B5A798] hover:text-white"
            >
              清除選取
            </button>
          </div>
        </div>
      )}

      {/* Spacious Data Table */}
      <div className="flex-1 overflow-auto rounded-xl border border-[#D4A456]/20 bg-[#120B09]/80 temple-scroll">
        {loading && streaks.length === 0 && users.length === 0 ? (
          <div className="py-16 text-center text-sm text-[#9C8D7E]">載入資料中...</div>
        ) : tab === "streaks" ? (
          streaks.length === 0 ? (
            <div className="py-16 text-center text-sm text-[#9C8D70]">
              {isGuestView ? "目前沒有符合條件的訪客連勝紀錄。" : "沒有符合條件的登入連勝紀錄。"}
            </div>
          ) : (
            <table className="w-full text-left text-xs">
              <thead className="sticky top-0 border-b border-[#D4A456]/20 bg-[#1B120F] text-[#B5A798]">
                <tr>
                  {!isGuestView && (
                    <th className="w-10 px-3 py-2.5">
                      <input
                        type="checkbox"
                        checked={allPageSelected}
                        onChange={toggleSelectAllOnPage}
                        aria-label="全選本頁紀錄"
                        className="h-4 w-4 cursor-pointer accent-[#D99B38]"
                      />
                    </th>
                  )}
                  <th className="px-3.5 py-2.5">{isGuestView ? "訪客" : "玩家"}</th>
                  <th className="px-3 py-2.5">連勝數</th>
                  <th className="px-3 py-2.5">問事內容</th>
                  <th className="px-3 py-2.5">時間 (UTC+8)</th>
                  {!isGuestView && <th className="px-3 py-2.5">榜單狀態</th>}
                  <th className="px-3.5 py-2.5 text-right">管理操作</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#D4A456]/10">
                {streaks.map((s) => {
                  const effectivelyHidden = !isGuestView && (s.is_hidden || s.user_hidden);
                  return (
                    <tr key={s.id} className={effectivelyHidden ? "bg-[#221614]/60 opacity-75" : "hover:bg-[#1D1310]"}>
                      {!isGuestView && (
                        <td className="px-3 py-2.5">
                          <input
                            type="checkbox"
                            checked={selectedIds.includes(s.id)}
                            onChange={() => toggleSelectOne(s.id)}
                            aria-label={`選取紀錄 ${s.id}`}
                            className="h-4 w-4 cursor-pointer accent-[#D99B38]"
                          />
                        </td>
                      )}
                      <td className="px-3.5 py-2.5">
                        <div className="font-semibold text-[#F5EFE6]">{s.display_name}</div>
                        <div className="text-[11px] text-[#8C7D70]">{s.email || `訪客 ID ${s.user_id}`}</div>
                      </td>
                      <td className="px-3 py-2.5 font-extrabold text-[#E8B85B] tabular-nums">{s.streak_count} 連</td>
                      <td className="max-w-[200px] truncate px-3 py-2.5 text-[#DFD3C3]">{s.wish_text || "—"}</td>
                      <td className="whitespace-nowrap px-3 py-2.5 text-[#9C8D7E] tabular-nums">
                        {formatTaipeiTime(s.achieved_at)}
                      </td>
                      {!isGuestView && (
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
                      )}
                      <td className="whitespace-nowrap px-3.5 py-2.5 text-right">
                        <div className="inline-flex items-center gap-1.5">
                          {!isGuestView && (
                            <button
                              type="button"
                              onClick={() => void handleToggleHideStreak(s.id)}
                              disabled={busyKey === `hide-streak-${s.id}`}
                              className="inline-flex items-center gap-1 rounded-lg border border-[#D4A456]/30 bg-[#241814] px-2.5 py-1 text-[11px] text-[#E8D5B7] hover:border-[#D99B38] disabled:opacity-50"
                            >
                              {s.is_hidden ? <Eye className="h-3 w-3" /> : <EyeOff className="h-3 w-3" />}
                              {s.is_hidden ? "取消隱藏" : "隱藏此筆"}
                            </button>
                          )}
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
          <div className="py-16 text-center text-sm text-[#9C8D7E]">
            {isGuestView ? "目前沒有符合條件的訪客。" : "沒有符合條件的登入玩家。"}
          </div>
        ) : (
          <table className="w-full text-left text-xs">
            <thead className="sticky top-0 border-b border-[#D4A456]/20 bg-[#1B120F] text-[#B5A798]">
              <tr>
                {!isGuestView && (
                  <th className="w-10 px-3 py-2.5">
                    <input
                      type="checkbox"
                      checked={allPageSelected}
                      onChange={toggleSelectAllOnPage}
                      aria-label="全選本頁玩家"
                      className="h-4 w-4 cursor-pointer accent-[#D99B38]"
                    />
                  </th>
                )}
                <th className="px-3.5 py-2.5">{isGuestView ? "訪客" : "玩家"}</th>
                <th className="px-3 py-2.5">目前連勝</th>
                <th className="px-3 py-2.5">歷史最佳</th>
                {!isGuestView && <th className="px-3 py-2.5">榜單狀態</th>}
                <th className="px-3.5 py-2.5 text-right">管理操作</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#D4A456]/10">
              {users.map((u) => (
                <tr key={u.id} className={!isGuestView && u.is_hidden ? "bg-[#221614]/60 opacity-75" : "hover:bg-[#1D1310]"}>
                  {!isGuestView && (
                    <td className="px-3 py-2.5">
                      <input
                        type="checkbox"
                        checked={selectedIds.includes(u.id)}
                        onChange={() => toggleSelectOne(u.id)}
                        aria-label={`選取玩家 ${u.display_name}`}
                        className="h-4 w-4 cursor-pointer accent-[#D99B38]"
                      />
                    </td>
                  )}
                  <td className="px-3.5 py-2.5">
                    <div className="font-semibold text-[#F5EFE6]">{u.display_name}</div>
                    <div className="text-[11px] text-[#8C7D70]">{u.email || `訪客 ID ${u.id}`}</div>
                  </td>
                  <td className="px-3 py-2.5 font-semibold text-[#DFD3C3] tabular-nums">{u.current_streak}</td>
                  <td className="px-3 py-2.5 font-extrabold text-[#E8B85B] tabular-nums">{u.best_streak} 連</td>
                  {!isGuestView && (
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
                  )}
                  <td className="whitespace-nowrap px-3.5 py-2.5 text-right">
                    <div className="inline-flex items-center gap-1.5">
                      {!isGuestView && (
                        <button
                          type="button"
                          onClick={() => void handleToggleHideUser(u.id)}
                          disabled={busyKey === `hide-user-${u.id}`}
                          className="inline-flex items-center gap-1 rounded-lg border border-[#D4A456]/30 bg-[#241814] px-2.5 py-1 text-[11px] text-[#E8D5B7] hover:border-[#D99B38] disabled:opacity-50"
                        >
                          {u.is_hidden ? <Eye className="h-3 w-3" /> : <EyeOff className="h-3 w-3" />}
                          {u.is_hidden ? "取消隱藏" : "隱藏該用戶"}
                        </button>
                      )}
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
