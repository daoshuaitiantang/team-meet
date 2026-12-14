"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  KeyRound,
  Plus,
  Copy,
  Check,
  Trash2,
  Power,
  ShieldAlert,
  ArrowLeft,
  Lock,
  RefreshCw,
} from "lucide-react";

interface DynamicAccessCode {
  code: string;
  note: string;
  enabled: boolean;
  createdAt: number;
  expiresAt: number | null;
  usedCount: number;
  lastUsedAt: number | null;
}

export default function AdminPage() {
  const [adminPwd, setAdminPwd] = useState("");
  const [authed, setAuthed] = useState(false);
  const [isDefaultPassword, setIsDefaultPassword] = useState(false);
  const [envCodes, setEnvCodes] = useState<string[]>([]);
  const [dynamicCodes, setDynamicCodes] = useState<DynamicAccessCode[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [copiedCode, setCopiedCode] = useState("");

  // 新建授权码表单
  const [note, setNote] = useState("");
  const [customCode, setCustomCode] = useState("");
  const [expireDays, setExpireDays] = useState<string>("0"); // 0 表示永久

  const fetchCodes = useCallback(async (pwd: string) => {
    setLoading(true);
    setError("");
    try {
      const res = await fetch("/api/admin/codes", {
        headers: { "x-admin-password": pwd },
      });
      const data = await res.json();
      if (!res.ok) {
        setAuthed(false);
        setError(data.error || "管理员密码错误");
        return false;
      }
      setAuthed(true);
      setIsDefaultPassword(Boolean(data.isDefaultPassword));
      setEnvCodes(data.envCodes || []);
      setDynamicCodes(data.dynamicCodes || []);
      sessionStorage.setItem("team_meet_admin_pwd", pwd);
      return true;
    } catch {
      setError("请求失败，请检查网络");
      return false;
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const saved = sessionStorage.getItem("team_meet_admin_pwd");
    if (saved) {
      setAdminPwd(saved);
      void fetchCodes(saved);
    }
  }, [fetchCodes]);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    await fetchCodes(adminPwd);
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    const res = await fetch("/api/admin/codes", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-admin-password": adminPwd,
      },
      body: JSON.stringify({
        action: "create",
        note,
        customCode: customCode.trim() || undefined,
        expireDays: Number(expireDays) > 0 ? Number(expireDays) : null,
      }),
    });
    const data = await res.json();
    if (!res.ok) {
      setError(data.error || "生成授权码失败");
      return;
    }
    setNote("");
    setCustomCode("");
    await fetchCodes(adminPwd);
  };

  const handleToggle = async (code: string) => {
    await fetch("/api/admin/codes", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-admin-password": adminPwd,
      },
      body: JSON.stringify({ action: "toggle", code }),
    });
    await fetchCodes(adminPwd);
  };

  const handleDelete = async (code: string) => {
    await fetch("/api/admin/codes", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-admin-password": adminPwd,
      },
      body: JSON.stringify({ action: "delete", code }),
    });
    await fetchCodes(adminPwd);
  };

  const handleCopy = async (code: string) => {
    try {
      await navigator.clipboard.writeText(code);
      setCopiedCode(code);
      setTimeout(() => setCopiedCode(""), 2000);
    } catch {
      // 忽略剪贴板权限错误
    }
  };

  const formatTime = (ts: number | null) => {
    if (!ts) return "—";
    return new Date(ts).toLocaleString("zh-CN", {
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
    });
  };

  if (!authed) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-gradient-to-b from-[#0f131a] to-[#0c0f14] px-4">
        <div className="max-w-sm w-full bg-[#181c26] border border-white/10 rounded-2xl p-7 shadow-2xl">
          <div className="flex items-center justify-between mb-5">
            <div className="flex items-center gap-2.5">
              <div className="w-9 h-9 rounded-xl bg-amber-500/20 border border-amber-500/30 flex items-center justify-center">
                <Lock className="w-4 h-4 text-amber-400" />
              </div>
              <h1 className="text-lg font-semibold text-white">授权码管理后台</h1>
            </div>
            <Link
              href="/"
              className="text-xs text-gray-400 hover:text-white transition"
            >
              返回首页
            </Link>
          </div>

          {error && (
            <div className="mb-4 p-3 rounded-xl bg-red-500/15 border border-red-500/30 text-red-200 text-xs">
              {error}
            </div>
          )}

          <form onSubmit={handleLogin} className="space-y-4">
            <div>
              <label className="block text-xs text-gray-400 mb-1.5">
                管理员密码
              </label>
              <input
                type="password"
                required
                value={adminPwd}
                onChange={(e) => setAdminPwd(e.target.value)}
                placeholder="请输入 ADMIN_PASSWORD"
                className="w-full px-3.5 py-2.5 rounded-xl bg-[#0f131a] border border-white/10 text-white placeholder-gray-500 text-sm focus:outline-none focus:border-blue-500"
              />
            </div>
            <button
              type="submit"
              disabled={loading}
              className="w-full py-2.5 rounded-xl bg-blue-600 hover:bg-blue-500 disabled:opacity-60 text-white text-sm font-medium transition cursor-pointer"
            >
              {loading ? "验证中..." : "登录后台"}
            </button>
          </form>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#111318] text-gray-100">
      <header className="border-b border-white/10 bg-[#151922] px-6 py-4">
        <div className="max-w-5xl mx-auto flex items-center justify-between">
          <div className="flex items-center gap-3">
            <Link
              href="/"
              className="p-2 rounded-lg bg-white/5 hover:bg-white/10 text-gray-300 transition"
            >
              <ArrowLeft className="w-4 h-4" />
            </Link>
            <div>
              <h1 className="font-semibold text-base text-white">
                发起会议授权码管理后台
              </h1>
              <p className="text-xs text-gray-400">
                仅持有有效授权码的人可发起新会议；参会同事凭链接 + 4 位会议密码直接入会
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => fetchCodes(adminPwd)}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white/5 hover:bg-white/10 border border-white/10 text-xs text-gray-200 cursor-pointer"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            刷新
          </button>
        </div>
      </header>

      <main className="max-w-5xl mx-auto px-4 py-6 space-y-6">
        {isDefaultPassword && (
          <div className="p-4 rounded-xl bg-amber-500/15 border border-amber-500/30 text-amber-200 text-xs flex items-start gap-2.5 leading-relaxed">
            <ShieldAlert className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
            <div>
              <strong>安全提醒：</strong>当前正在使用默认管理员密码（
              <code className="px-1 py-0.5 rounded bg-black/30">admin888</code>
              ）。建议前往 Render 控制台的 <strong>Environment Variables</strong> 中添加{" "}
              <code className="px-1 py-0.5 rounded bg-black/30">ADMIN_PASSWORD</code>{" "}
              修改成你自己的专属密码。
            </div>
          </div>
        )}

        {error && (
          <div className="p-3.5 rounded-xl bg-red-500/15 border border-red-500/30 text-red-200 text-xs">
            {error}
          </div>
        )}

        {/* 生成新授权码 */}
        <section className="bg-[#181c26] border border-white/10 rounded-2xl p-5">
          <h2 className="text-sm font-semibold text-white mb-4 flex items-center gap-2">
            <Plus className="w-4 h-4 text-blue-400" />
            发放新授权码
          </h2>
          <form
            onSubmit={handleCreate}
            className="grid grid-cols-1 sm:grid-cols-4 gap-3 items-end"
          >
            <div>
              <label className="block text-xs text-gray-400 mb-1.5">
                备注（发给谁用）
              </label>
              <input
                type="text"
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder="例如：发给市场部李经理"
                maxLength={30}
                className="w-full px-3 py-2 rounded-xl bg-[#0f131a] border border-white/10 text-sm text-white placeholder-gray-500 focus:outline-none focus:border-blue-500"
              />
            </div>

            <div>
              <label className="block text-xs text-gray-400 mb-1.5">
                自定义授权码（留空自动生成）
              </label>
              <input
                type="text"
                value={customCode}
                onChange={(e) => setCustomCode(e.target.value)}
                placeholder="留空自动生成如 TM-8K4P2X"
                maxLength={32}
                className="w-full px-3 py-2 rounded-xl bg-[#0f131a] border border-white/10 text-sm font-mono uppercase text-white placeholder-gray-500 focus:outline-none focus:border-blue-500"
              />
            </div>

            <div>
              <label className="block text-xs text-gray-400 mb-1.5">有效期</label>
              <select
                value={expireDays}
                onChange={(e) => setExpireDays(e.target.value)}
                className="w-full px-3 py-2 rounded-xl bg-[#0f131a] border border-white/10 text-sm text-white focus:outline-none focus:border-blue-500"
              >
                <option value="0">永久有效</option>
                <option value="1">1 天</option>
                <option value="7">7 天</option>
                <option value="30">30 天</option>
              </select>
            </div>

            <button
              type="submit"
              className="py-2.5 px-4 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-sm font-medium flex items-center justify-center gap-1.5 transition cursor-pointer"
            >
              <KeyRound className="w-4 h-4" />
              生成授权码
            </button>
          </form>
        </section>

        {/* 动态授权码列表 */}
        <section className="bg-[#181c26] border border-white/10 rounded-2xl p-5">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-sm font-semibold text-white">
              后台已发放授权码 ({dynamicCodes.length})
            </h2>
            <span className="text-[11px] text-gray-400">
              提示：Render 免费版休眠重启后动态码会清空；长期固定码可配在下方环境变量中
            </span>
          </div>

          {dynamicCodes.length === 0 ? (
            <div className="text-center py-8 text-xs text-gray-500">
              还没有动态发放的授权码，点击上方「生成授权码」立刻创建一个
            </div>
          ) : (
            <div className="space-y-2.5">
              {dynamicCodes.map((item) => {
                const isExpired =
                  item.expiresAt !== null && Date.now() > item.expiresAt;
                return (
                  <div
                    key={item.code}
                    className="p-3.5 rounded-xl bg-white/[0.03] border border-white/10 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <button
                        type="button"
                        onClick={() => handleCopy(item.code)}
                        title="点击复制授权码"
                        className="px-3 py-1.5 rounded-lg bg-blue-500/15 hover:bg-blue-500/25 border border-blue-500/30 font-mono text-sm text-blue-200 flex items-center gap-1.5 cursor-pointer shrink-0"
                      >
                        <span>{item.code}</span>
                        {copiedCode === item.code ? (
                          <Check className="w-3.5 h-3.5 text-emerald-400" />
                        ) : (
                          <Copy className="w-3.5 h-3.5 text-blue-300" />
                        )}
                      </button>

                      <div className="min-w-0">
                        <div className="text-sm text-white font-medium flex items-center gap-2 flex-wrap">
                          <span className="truncate">{item.note}</span>
                          {isExpired ? (
                            <span className="text-[10px] px-2 py-0.5 rounded-full bg-gray-500/20 text-gray-400">
                              已过期
                            </span>
                          ) : item.enabled ? (
                            <span className="text-[10px] px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-300">
                              生效中
                            </span>
                          ) : (
                            <span className="text-[10px] px-2 py-0.5 rounded-full bg-red-500/20 text-red-300">
                              已停用
                            </span>
                          )}
                        </div>
                        <div className="text-[11px] text-gray-400 mt-0.5">
                          已发起会议 {item.usedCount} 次 · 有效期：
                          {item.expiresAt ? formatTime(item.expiresAt) : "永久"} ·
                          最近使用：{formatTime(item.lastUsedAt)}
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => handleToggle(item.code)}
                        className={`px-3 py-1.5 rounded-lg text-xs border flex items-center gap-1 transition cursor-pointer ${
                          item.enabled
                            ? "bg-amber-500/15 hover:bg-amber-500/25 border-amber-500/30 text-amber-300"
                            : "bg-emerald-500/15 hover:bg-emerald-500/25 border-emerald-500/30 text-emerald-300"
                        }`}
                      >
                        <Power className="w-3.5 h-3.5" />
                        {item.enabled ? "停用" : "启用"}
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDelete(item.code)}
                        className="p-1.5 rounded-lg bg-red-500/10 hover:bg-red-500/25 border border-red-500/25 text-red-300 transition cursor-pointer"
                        title="删除授权码"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        {/* 环境变量持久化授权码 */}
        <section className="bg-[#181c26] border border-white/10 rounded-2xl p-5">
          <h2 className="text-sm font-semibold text-white mb-2">
            环境变量永久固定授权码 ({envCodes.length})
          </h2>
          <p className="text-xs text-gray-400 mb-3">
            在 Render 环境变量中添加{" "}
            <code className="px-1.5 py-0.5 rounded bg-black/40 text-gray-200">
              ACCESS_CODES
            </code>
            （多个用英文逗号隔开，如{" "}
            <code className="px-1.5 py-0.5 rounded bg-black/40 text-gray-200">
              BOSS888,TEAM2026
            </code>
            ），即使服务器休眠重启也永久有效。
          </p>
          {envCodes.length === 0 ? (
            <div className="text-xs text-gray-500">暂未配置环境变量固定授权码</div>
          ) : (
            <div className="flex flex-wrap gap-2">
              {envCodes.map((code) => (
                <button
                  key={code}
                  type="button"
                  onClick={() => handleCopy(code)}
                  className="px-3 py-1.5 rounded-lg bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/30 font-mono text-xs text-emerald-200 flex items-center gap-1.5 cursor-pointer"
                >
                  <span>{code}</span>
                  {copiedCode === code ? (
                    <Check className="w-3 h-3" />
                  ) : (
                    <Copy className="w-3 h-3" />
                  )}
                </button>
              ))}
            </div>
          )}
        </section>
      </main>
    </div>
  );
}
