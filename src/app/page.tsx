"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import {
  Video,
  VideoOff,
  Mic,
  MicOff,
  PlusCircle,
  LogIn,
  MonitorUp,
  Users,
  ShieldCheck,
  Sparkles,
  KeyRound,
  Settings,
} from "lucide-react";
import Link from "next/link";

export default function HomePage() {
  const router = useRouter();

  const [nickname, setNickname] = useState("");
  const [roomCode, setRoomCode] = useState("");
  const [meetingTitle, setMeetingTitle] = useState("");
  const [authCode, setAuthCode] = useState("");
  const [micOn, setMicOn] = useState(true);
  const [camOn, setCamOn] = useState(false);
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    const savedName = localStorage.getItem("team_meet_nickname");
    if (savedName) setNickname(savedName);
    const savedAuthCode = localStorage.getItem("team_meet_auth_code");
    if (savedAuthCode) setAuthCode(savedAuthCode);
  }, []);

  const persistPrefs = (
    name: string,
    options?: { autoJoin?: boolean; passcode?: string }
  ) => {
    localStorage.setItem("team_meet_nickname", name);
    sessionStorage.setItem(
      "team_meet_entry_prefs",
      JSON.stringify({
        name,
        micOn,
        camOn,
        autoJoin: options?.autoJoin ?? false,
        passcode: options?.passcode || "",
      })
    );
  };

  /** 发起新会议 */
  const handleCreateMeeting = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    const cleanAuthCode = authCode.trim();
    if (!cleanAuthCode) {
      setError("请输入发起会议授权码（请联系管理员获取）");
      return;
    }
    const name = nickname.trim() || "主持人";
    setCreating(true);
    try {
      const res = await fetch("/api/room", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "create",
          title: meetingTitle.trim() || `${name}的快速会议`,
          authCode: cleanAuthCode,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "创建会议失败");
        return;
      }
      localStorage.setItem("team_meet_auth_code", cleanAuthCode);
      persistPrefs(name, { autoJoin: true, passcode: data.passcode });
      router.push(`/room/${data.code}`);
    } catch {
      setError("网络请求失败，请检查服务是否正常运行");
    } finally {
      setCreating(false);
    }
  };

  /** 输入会议码加入 */
  const handleJoinMeeting = (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    const cleanCode = roomCode.replace(/\D/g, "");
    if (cleanCode.length < 4) {
      setError("请输入有效的会议码（至少 4 位数字）");
      return;
    }
    const name = nickname.trim() || "参会者";
    persistPrefs(name, { autoJoin: false });
    router.push(`/room/${cleanCode}`);
  };

  return (
    <div className="min-h-screen flex flex-col bg-gradient-to-b from-[#0f131a] via-[#11151e] to-[#0c0f14]">
      {/* 顶部导航 */}
      <header className="w-full border-b border-white/10 px-6 py-4 flex items-center justify-between max-w-6xl mx-auto">
        <div className="flex items-center gap-3">
          <img
            src="/logo.png"
            alt="轻会 TeamMeet Logo"
            className="w-10 h-10 rounded-xl object-cover shadow-lg shadow-blue-600/25 ring-1 ring-white/10"
          />
          <div>
            <span className="font-semibold text-lg tracking-tight text-white">
              轻会 TeamMeet
            </span>
            <span className="ml-2 text-xs px-2 py-0.5 rounded-full bg-blue-500/15 text-blue-300 border border-blue-500/20">
              内部网页版
            </span>
          </div>
        </div>
        <div className="hidden sm:flex items-center gap-5 text-xs text-gray-400">
          <span className="flex items-center gap-1.5">
            <ShieldCheck className="w-4 h-4 text-emerald-400" />
            声网国内高速节点
          </span>
          <span className="flex items-center gap-1.5">
            <MonitorUp className="w-4 h-4 text-blue-400" />
            免安装浏览器直连
          </span>
          <span className="hidden md:flex items-center gap-1.5">
            <Users className="w-4 h-4 text-violet-400" />
            支持 10+ 人同屏
          </span>
          <Link
            href="/admin"
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white/5 hover:bg-white/10 border border-white/10 text-gray-300 hover:text-white transition"
          >
            <Settings className="w-3.5 h-3.5" />
            <span>授权管理</span>
          </Link>
        </div>
      </header>

      {/* 主内容 */}
      <main className="flex-1 flex flex-col items-center justify-center px-4 py-10 max-w-5xl mx-auto w-full">
        <div className="text-center mb-8 max-w-2xl">
          <h1 className="text-3xl sm:text-4xl font-bold tracking-tight text-white mb-3">
            打开链接或输入会议码，即刻开会
          </h1>
          <p className="text-gray-400 text-sm sm:text-base">
            专为团队内部打造的轻量视频会议，支持高清音视频、独立窗口屏幕共享、文字聊天与主持人控场。
          </p>
        </div>

        {/* 通用入参：昵称 + 音视频默认开关 */}
        <div className="w-full max-w-3xl bg-[#181c26]/90 border border-white/10 rounded-2xl p-5 mb-6 flex flex-col sm:flex-row items-stretch sm:items-center gap-4">
          <div className="flex-1">
            <label className="block text-xs text-gray-400 mb-1.5">
              你的入会名称
            </label>
            <input
              type="text"
              value={nickname}
              onChange={(e) => setNickname(e.target.value)}
              placeholder="例如：张三（产品部）"
              maxLength={24}
              className="w-full px-3.5 py-2.5 rounded-xl bg-[#0f131a] border border-white/10 text-white placeholder-gray-500 text-sm focus:outline-none focus:border-blue-500 transition"
            />
          </div>
          <div className="flex items-end gap-2.5 pt-1 sm:pt-5">
            <button
              type="button"
              onClick={() => setMicOn((v) => !v)}
              className={`flex items-center gap-2 px-3.5 py-2.5 rounded-xl text-sm border transition cursor-pointer ${
                micOn
                  ? "bg-blue-500/15 border-blue-500/40 text-blue-200"
                  : "bg-red-500/15 border-red-500/40 text-red-300"
              }`}
            >
              {micOn ? <Mic className="w-4 h-4" /> : <MicOff className="w-4 h-4" />}
              <span>{micOn ? "开麦入会" : "静音入会"}</span>
            </button>
            <button
              type="button"
              onClick={() => setCamOn((v) => !v)}
              className={`flex items-center gap-2 px-3.5 py-2.5 rounded-xl text-sm border transition cursor-pointer ${
                camOn
                  ? "bg-blue-500/15 border-blue-500/40 text-blue-200"
                  : "bg-red-500/15 border-red-500/40 text-red-300"
              }`}
            >
              {camOn ? (
                <Video className="w-4 h-4" />
              ) : (
                <VideoOff className="w-4 h-4" />
              )}
              <span>{camOn ? "开摄像头" : "关摄像头"}</span>
            </button>
          </div>
        </div>

        {error && (
          <div className="w-full max-w-3xl mb-5 px-4 py-3 rounded-xl bg-red-500/15 border border-red-500/30 text-red-200 text-sm">
            {error}
          </div>
        )}

        {/* 双卡片：发起会议 & 加入会议 */}
        <div className="w-full max-w-3xl grid grid-cols-1 md:grid-cols-2 gap-5">
          {/* 发起新会议 */}
          <form
            onSubmit={handleCreateMeeting}
            className="bg-[#181c26]/90 border border-white/10 rounded-2xl p-6 flex flex-col justify-between hover:border-blue-500/40 transition"
          >
            <div>
              <div className="w-11 h-11 rounded-xl bg-blue-600/20 border border-blue-500/30 flex items-center justify-center mb-4">
                <Sparkles className="w-5 h-5 text-blue-400" />
              </div>
              <h2 className="text-lg font-semibold text-white mb-1">
                发起新会议
              </h2>
              <p className="text-xs text-gray-400 mb-5">
                自动生成 9 位会议码与直达链接，发到微信/钉钉/飞书即可入会。
              </p>

              <label className="block text-xs text-gray-400 mb-1.5">
                会议主题（可选）
              </label>
              <input
                type="text"
                value={meetingTitle}
                onChange={(e) => setMeetingTitle(e.target.value)}
                placeholder="例如：本周需求评审会"
                maxLength={40}
                className="w-full px-3.5 py-2.5 rounded-xl bg-[#0f131a] border border-white/10 text-white placeholder-gray-500 text-sm focus:outline-none focus:border-blue-500 transition mb-3.5"
              />

              <label className="flex items-center gap-1.5 text-xs text-amber-300 mb-1.5">
                <KeyRound className="w-3.5 h-3.5" />
                <span>发起授权码（必填）</span>
              </label>
              <input
                type="text"
                required
                value={authCode}
                onChange={(e) => setAuthCode(e.target.value)}
                placeholder="请输入管理员发放的授权码"
                maxLength={32}
                className="w-full px-3.5 py-2.5 rounded-xl bg-[#0f131a] border border-amber-500/35 text-white placeholder-gray-500 text-sm font-mono uppercase focus:outline-none focus:border-amber-400 transition mb-5"
              />
            </div>

            <button
              type="submit"
              disabled={creating}
              className="w-full py-3 rounded-xl bg-blue-600 hover:bg-blue-500 disabled:opacity-60 text-white font-medium text-sm flex items-center justify-center gap-2 transition cursor-pointer shadow-lg shadow-blue-600/25"
            >
              <PlusCircle className="w-4 h-4" />
              <span>{creating ? "正在创建..." : "立即发起会议"}</span>
            </button>
          </form>

          {/* 加入已有会议 */}
          <form
            onSubmit={handleJoinMeeting}
            className="bg-[#181c26]/90 border border-white/10 rounded-2xl p-6 flex flex-col justify-between hover:border-emerald-500/40 transition"
          >
            <div>
              <div className="w-11 h-11 rounded-xl bg-emerald-600/20 border border-emerald-500/30 flex items-center justify-center mb-4">
                <LogIn className="w-5 h-5 text-emerald-400" />
              </div>
              <h2 className="text-lg font-semibold text-white mb-1">
                加入会议
              </h2>
              <p className="text-xs text-gray-400 mb-5">
                输入同事发来的 9 位会议号（带不带短横线均可）。
              </p>

              <label className="block text-xs text-gray-400 mb-1.5">
                会议码
              </label>
              <input
                type="text"
                value={roomCode}
                onChange={(e) => setRoomCode(e.target.value)}
                placeholder="例如：382-910-445"
                maxLength={15}
                className="w-full px-3.5 py-2.5 rounded-xl bg-[#0f131a] border border-white/10 text-white placeholder-gray-500 text-sm tracking-wider font-mono focus:outline-none focus:border-emerald-500 transition mb-5"
              />
            </div>

            <button
              type="submit"
              className="w-full py-3 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-medium text-sm flex items-center justify-center gap-2 transition cursor-pointer shadow-lg shadow-emerald-600/20"
            >
              <LogIn className="w-4 h-4" />
              <span>加入会议</span>
            </button>
          </form>
        </div>
      </main>

      <footer className="py-4 text-center text-xs text-gray-500">
        Powered by Next.js + Agora RTC Web SDK
      </footer>
    </div>
  );
}
