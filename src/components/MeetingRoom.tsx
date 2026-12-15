"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import type AgoraRTCType from "agora-rtc-sdk-ng";
import type {
  IAgoraRTCClient,
  IAgoraRTCRemoteUser,
  ICameraVideoTrack,
  ILocalAudioTrack,
  ILocalVideoTrack,
  IMicrophoneAudioTrack,
  IRemoteAudioTrack,
  IRemoteVideoTrack,
} from "agora-rtc-sdk-ng";
import {
  Mic,
  MicOff,
  Video,
  VideoOff,
  MonitorUp,
  MonitorOff,
  Users,
  MessageSquare,
  Copy,
  Check,
  PhoneOff,
  LayoutGrid,
  Maximize2,
  Send,
  Crown,
  VolumeX,
  UserX,
  ChevronUp,
  X,
  AlertTriangle,
  LogIn,
  Disc,
  Square,
  Eye,
  EyeOff,
  Lock,
  ShieldCheck,
  UserPlus,
  LogOut,
  ChevronDown,
  Signal,
  Maximize,
  Minimize,
} from "lucide-react";
import VideoTile from "@/components/VideoTile";
import {
  buildInviteText,
  formatDuration,
  formatRoomCode,
  getBaseUid,
  isScreenShareUid,
  SCREEN_UID_OFFSET,
} from "@/lib/format";

interface ParticipantInfo {
  uid: number;
  name: string;
  isHost: boolean;
  joinedAt: number;
  lastSeen: number;
}

interface ChatMessage {
  id: number;
  uid: number;
  senderName: string;
  content: string;
  timestamp: number;
  isSystem?: boolean;
}

interface RoomCommand {
  id: number;
  type: "mute" | "mute_all" | "kick" | "end_meeting";
  targetUid?: number;
  issuedBy: number;
  issuedByName: string;
  timestamp: number;
}

interface RemoteMedia {
  uid: number;
  videoTrack?: IRemoteVideoTrack;
  audioTrack?: IRemoteAudioTrack;
  hasVideo: boolean;
  hasAudio: boolean;
}

type SidePanelTab = "none" | "participants" | "chat";
type LayoutMode = "grid" | "speaker";

export default function MeetingRoom({ roomCode }: { roomCode: string }) {
  const router = useRouter();
  const normalizedCode = roomCode.replace(/\D/g, "").slice(0, 9);

  // 基础身份与状态
  const [stage, setStage] = useState<"lobby" | "joining" | "in-meeting" | "ended">("lobby");
  const [endedReason, setEndedReason] = useState("你已离开会议");
  const [nickname, setNickname] = useState("");
  const [roomTitle, setRoomTitle] = useState("团队会议");
  const [requiresPasscode, setRequiresPasscode] = useState(false);
  const [passcodeInput, setPasscodeInput] = useState("");
  const [roomPasscode, setRoomPasscode] = useState("");
  const [myUid, setMyUid] = useState<number>(0);
  const [hostUid, setHostUid] = useState<number | null>(null);
  const [errorMsg, setErrorMsg] = useState("");
  const [toast, setToast] = useState<string | null>(null);

  // 音视频开关（默认开麦、关闭摄像头以节省流量并保护隐私）
  const [micOn, setMicOn] = useState(true);
  const [camOn, setCamOn] = useState(false);
  const [isScreenSharing, setIsScreenSharing] = useState(false);
  const [showLocalScreenPreview, setShowLocalScreenPreview] = useState(false);

  // 本地录屏状态
  const [isRecording, setIsRecording] = useState(false);
  const [recordingSec, setRecordingSec] = useState(0);

  // 硬件设备列表
  const [mics, setMics] = useState<MediaDeviceInfo[]>([]);
  const [cams, setCams] = useState<MediaDeviceInfo[]>([]);
  const [selectedMicId, setSelectedMicId] = useState("");
  const [selectedCamId, setSelectedCamId] = useState("");
  const [showMicMenu, setShowMicMenu] = useState(false);
  const [showCamMenu, setShowCamMenu] = useState(false);

  // 媒体轨道状态
  const [localVideoTrack, setLocalVideoTrack] = useState<ICameraVideoTrack | null>(null);
  const [localScreenTrack, setLocalScreenTrack] = useState<ILocalVideoTrack | null>(null);
  const [remoteUsers, setRemoteUsers] = useState<Map<number, RemoteMedia>>(new Map());
  const [speakingUids, setSpeakingUids] = useState<Set<number>>(new Set());

  // UI 布局与侧边栏
  const [layoutMode, setLayoutMode] = useState<LayoutMode>("grid");
  const [pinnedUid, setPinnedUid] = useState<number | null>(null);
  const [sidePanel, setSidePanel] = useState<SidePanelTab>("none");
  const [copied, setCopied] = useState(false);
  const [elapsedSec, setElapsedSec] = useState(0);
  const [showMeetingDetail, setShowMeetingDetail] = useState(false);
  const [showHostMenu, setShowHostMenu] = useState(false);
  const [showEndMenu, setShowEndMenu] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [latestChatBubble, setLatestChatBubble] = useState<ChatMessage | null>(null);

  // 房间成员 & 聊天
  const [participants, setParticipants] = useState<ParticipantInfo[]>([]);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [chatInput, setChatInput] = useState("");
  const [unreadCount, setUnreadCount] = useState(0);

  // Refs（避免闭包陈旧值）
  const agoraRef = useRef<typeof AgoraRTCType | null>(null);
  const mainClientRef = useRef<IAgoraRTCClient | null>(null);
  const screenClientRef = useRef<IAgoraRTCClient | null>(null);
  const localAudioTrackRef = useRef<IMicrophoneAudioTrack | null>(null);
  const localVideoTrackRef = useRef<ICameraVideoTrack | null>(null);
  const localScreenTrackRef = useRef<ILocalVideoTrack | null>(null);
  const localScreenAudioTrackRef = useRef<ILocalAudioTrack | null>(null);
  const lastMsgIdRef = useRef(0);
  const lastCmdIdRef = useRef(0);
  const sidePanelRef = useRef<SidePanelTab>("none");
  const chatEndRef = useRef<HTMLDivElement | null>(null);
  const hasAutoJoinedRef = useRef(false);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const recordChunksRef = useRef<Blob[]>([]);
  const recordStreamsRef = useRef<MediaStream[]>([]);
  const recordAudioCtxRef = useRef<AudioContext | null>(null);
  const roomPasscodeRef = useRef("");

  useEffect(() => {
    sidePanelRef.current = sidePanel;
    if (sidePanel === "chat") {
      setUnreadCount(0);
      setTimeout(() => chatEndRef.current?.scrollIntoView({ behavior: "smooth" }), 50);
    }
  }, [sidePanel]);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    setTimeout(() => {
      setToast((prev) => (prev === msg ? null : prev));
    }, 3200);
  }, []);

  // 读取本地保存的昵称与首页透传配置
  useEffect(() => {
    const savedName = localStorage.getItem("team_meet_nickname") || "";
    const rawPrefs = sessionStorage.getItem("team_meet_entry_prefs");

    // 预查询房间标题与是否需要密码
    fetch(`/api/room?code=${normalizedCode}`)
      .then((r) => r.json())
      .then((data) => {
        if (data?.title) setRoomTitle(data.title);
        if (typeof data?.requiresPasscode === "boolean") {
          setRequiresPasscode(data.requiresPasscode);
        }
      })
      .catch(() => {});

    if (rawPrefs) {
      try {
        const prefs = JSON.parse(rawPrefs);
        sessionStorage.removeItem("team_meet_entry_prefs");
        const entryName = prefs.name || savedName || "参会者";
        const entryPasscode = String(prefs.passcode || "");
        setNickname(entryName);
        setMicOn(Boolean(prefs.micOn));
        setCamOn(Boolean(prefs.camOn));
        if (entryPasscode) {
          setPasscodeInput(entryPasscode);
          setRoomPasscode(entryPasscode);
          roomPasscodeRef.current = entryPasscode;
        }
        if (prefs.autoJoin && !hasAutoJoinedRef.current) {
          hasAutoJoinedRef.current = true;
          void joinMeeting(
            entryName,
            Boolean(prefs.micOn),
            Boolean(prefs.camOn),
            entryPasscode
          );
        }
        return;
      } catch {
        // 忽略解析异常
      }
    }

    if (savedName) setNickname(savedName);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [normalizedCode]);

  // 会议计时器
  useEffect(() => {
    if (stage !== "in-meeting") return;
    const timer = setInterval(() => {
      setElapsedSec((s) => s + 1);
    }, 1000);
    return () => clearInterval(timer);
  }, [stage]);

  // 录屏计时器
  useEffect(() => {
    if (!isRecording) {
      setRecordingSec(0);
      return;
    }
    const timer = setInterval(() => {
      setRecordingSec((s) => s + 1);
    }, 1000);
    return () => clearInterval(timer);
  }, [isRecording]);

  /** 停止录屏并自动下载保存视频 */
  const stopRecording = useCallback(() => {
    const recorder = mediaRecorderRef.current;
    if (recorder && recorder.state !== "inactive") {
      try {
        recorder.stop();
      } catch {
        // 忽略重复停止异常
      }
    }
    recordStreamsRef.current.forEach((stream) => {
      stream.getTracks().forEach((t) => t.stop());
    });
    recordStreamsRef.current = [];
    if (recordAudioCtxRef.current) {
      recordAudioCtxRef.current.close().catch(() => {});
      recordAudioCtxRef.current = null;
    }
    mediaRecorderRef.current = null;
    setIsRecording(false);
  }, []);

  /** 开启/停止本地录屏（自动合并系统声音与麦克风，停止后下载到本地） */
  const toggleRecording = useCallback(async () => {
    if (isRecording) {
      stopRecording();
      showToast("录屏已停止，正在保存视频文件...");
      return;
    }

    if (
      typeof navigator === "undefined" ||
      !navigator.mediaDevices?.getDisplayMedia ||
      typeof MediaRecorder === "undefined"
    ) {
      showToast("当前浏览器不支持录屏功能，建议使用最新版 Chrome 或 Edge");
      return;
    }

    try {
      const displayStream = await navigator.mediaDevices.getDisplayMedia({
        video: { frameRate: { ideal: 30 } },
        audio: true,
      });

      const streamsToClean: MediaStream[] = [displayStream];
      const finalTracks: MediaStreamTrack[] = [...displayStream.getVideoTracks()];

      // 尝试用 Web Audio 混音合并：屏幕系统声音（同事声音）+ 本人麦克风声音
      let audioCtx: AudioContext | null = null;
      try {
        const displayAudioTracks = displayStream.getAudioTracks();
        let micStream: MediaStream | null = null;
        try {
          micStream = await navigator.mediaDevices.getUserMedia({ audio: true });
          streamsToClean.push(micStream);
        } catch {
          // 无麦克风权限时跳过混音本地麦
        }

        if (displayAudioTracks.length > 0 && micStream && micStream.getAudioTracks().length > 0) {
          audioCtx = new AudioContext();
          const dest = audioCtx.createMediaStreamDestination();
          audioCtx
            .createMediaStreamSource(new MediaStream(displayAudioTracks))
            .connect(dest);
          audioCtx.createMediaStreamSource(micStream).connect(dest);
          finalTracks.push(...dest.stream.getAudioTracks());
        } else if (displayAudioTracks.length > 0) {
          finalTracks.push(...displayAudioTracks);
        } else if (micStream && micStream.getAudioTracks().length > 0) {
          finalTracks.push(...micStream.getAudioTracks());
        }
      } catch {
        // 音频混音失败则直接回退到原始系统音轨
        finalTracks.push(...displayStream.getAudioTracks());
      }

      const combinedStream = new MediaStream(finalTracks);
      const candidateMimeTypes = [
        "video/webm;codecs=vp9,opus",
        "video/webm;codecs=vp8,opus",
        "video/webm",
        "video/mp4",
      ];
      const mimeType =
        candidateMimeTypes.find((t) => MediaRecorder.isTypeSupported(t)) || "";

      const recorder = mimeType
        ? new MediaRecorder(combinedStream, { mimeType })
        : new MediaRecorder(combinedStream);

      recordChunksRef.current = [];
      recordStreamsRef.current = streamsToClean;
      recordAudioCtxRef.current = audioCtx;
      mediaRecorderRef.current = recorder;

      recorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) {
          recordChunksRef.current.push(ev.data);
        }
      };

      recorder.onstop = () => {
        const chunks = recordChunksRef.current;
        if (chunks.length > 0) {
          const blob = new Blob(chunks, { type: mimeType || "video/webm" });
          const url = URL.createObjectURL(blob);
          const now = new Date();
          const pad = (n: number) => String(n).padStart(2, "0");
          const stamp = `${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(
            now.getDate()
          )}_${pad(now.getHours())}${pad(now.getMinutes())}`;
          const ext = mimeType.includes("mp4") ? "mp4" : "webm";
          const a = document.createElement("a");
          a.href = url;
          a.download = `会议录屏_${normalizedCode}_${stamp}.${ext}`;
          document.body.appendChild(a);
          a.click();
          document.body.removeChild(a);
          setTimeout(() => URL.revokeObjectURL(url), 5000);
          showToast(`录屏已保存到本地（${a.download}）`);
        }
        recordChunksRef.current = [];
      };

      // 监听用户点击浏览器原生的“停止共享”按钮
      const videoTrack = displayStream.getVideoTracks()[0];
      if (videoTrack) {
        videoTrack.onended = () => {
          stopRecording();
        };
      }

      recorder.start(1000);
      setIsRecording(true);
      showToast("已开始录屏（如需录进同事声音，请选择共享标签页/屏幕时勾选“音频”）");
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "";
      if (!msg.includes("Permission denied") && !msg.includes("NotAllowedError")) {
        showToast("启动录屏失败，请检查浏览器权限");
      }
    }
  }, [isRecording, normalizedCode, showToast, stopRecording]);

  /** 停止屏幕共享 */
  const stopScreenShare = useCallback(async () => {
    try {
      if (localScreenTrackRef.current) {
        localScreenTrackRef.current.stop();
        localScreenTrackRef.current.close();
        localScreenTrackRef.current = null;
        setLocalScreenTrack(null);
      }
      if (localScreenAudioTrackRef.current) {
        localScreenAudioTrackRef.current.stop();
        localScreenAudioTrackRef.current.close();
        localScreenAudioTrackRef.current = null;
      }
      if (screenClientRef.current) {
        await screenClientRef.current.leave();
        screenClientRef.current = null;
      }
    } catch (err) {
      console.warn("停止屏幕共享时出现异常:", err);
    } finally {
      setIsScreenSharing(false);
      setShowLocalScreenPreview(false);
    }
  }, []);

  /** 彻底释放本地音视频与客户端连接 */
  const cleanupAgora = useCallback(async () => {
    stopRecording();
    await stopScreenShare();

    try {
      if (localAudioTrackRef.current) {
        localAudioTrackRef.current.stop();
        localAudioTrackRef.current.close();
        localAudioTrackRef.current = null;
      }
      if (localVideoTrackRef.current) {
        localVideoTrackRef.current.stop();
        localVideoTrackRef.current.close();
        localVideoTrackRef.current = null;
        setLocalVideoTrack(null);
      }
      if (mainClientRef.current) {
        await mainClientRef.current.leave();
        mainClientRef.current.removeAllListeners();
        mainClientRef.current = null;
      }
    } catch (err) {
      console.warn("清理声网连接异常:", err);
    }
    setRemoteUsers(new Map());
  }, [stopScreenShare]);

  /** 离开会议 */
  const leaveMeeting = useCallback(
    async (reason = "你已离开会议") => {
      const currentUid = myUid;
      await cleanupAgora();
      if (currentUid > 0) {
        fetch("/api/room", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            action: "leave",
            code: normalizedCode,
            uid: currentUid,
          }),
        }).catch(() => {});
      }
      setEndedReason(reason);
      setStage("ended");
    },
    [cleanupAgora, myUid, normalizedCode]
  );

  // 页面卸载时尽量清理资源
  useEffect(() => {
    const handleBeforeUnload = () => {
      if (myUid > 0) {
        navigator.sendBeacon(
          "/api/room",
          JSON.stringify({
            action: "leave",
            code: normalizedCode,
            uid: myUid,
          })
        );
      }
    };
    window.addEventListener("beforeunload", handleBeforeUnload);
    return () => {
      window.removeEventListener("beforeunload", handleBeforeUnload);
      void cleanupAgora();
    };
  }, [cleanupAgora, myUid, normalizedCode]);

  /** 刷新硬件设备列表 */
  const refreshDevices = useCallback(async () => {
    const AgoraRTC = agoraRef.current;
    if (!AgoraRTC) return;
    try {
      const [micList, camList] = await Promise.all([
        AgoraRTC.getMicrophones(),
        AgoraRTC.getCameras(),
      ]);
      setMics(micList);
      setCams(camList);
      if (!selectedMicId && micList[0]) setSelectedMicId(micList[0].deviceId);
      if (!selectedCamId && camList[0]) setSelectedCamId(camList[0].deviceId);
    } catch {
      // 无设备权限时忽略
    }
  }, [selectedCamId, selectedMicId]);

  /** 加入会议核心逻辑 */
  const joinMeeting = async (
    entryName: string,
    initialMic: boolean,
    initialCam: boolean,
    entryPasscode?: string
  ) => {
    const finalName = entryName.trim() || "参会者";
    const finalPasscode = (entryPasscode ?? passcodeInput).replace(/\D/g, "");
    localStorage.setItem("team_meet_nickname", finalName);
    setNickname(finalName);
    setErrorMsg("");
    setStage("joining");

    // 生成 6 位纯数字基础 UID（100000 ~ 899999），为屏幕共享预留 +1000000 偏移空间
    const uid = Math.floor(100000 + Math.random() * 800000);
    setMyUid(uid);

    try {
      // 1. 请求服务端签发声网 Token（含 4 位入会密码校验）
      const tokenRes = await fetch("/api/token", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          channel: normalizedCode,
          uid,
          passcode: finalPasscode,
        }),
      });
      const tokenData = await tokenRes.json();
      if (!tokenRes.ok) {
        if (tokenData.code === "INVALID_PASSCODE") {
          setRequiresPasscode(true);
        }
        setErrorMsg(tokenData.error || "获取声网入会凭证失败");
        setStage("lobby");
        return;
      }

      // 2. 动态加载声网 Web SDK（仅客户端）
      const AgoraRTC = (await import("agora-rtc-sdk-ng")).default;
      AgoraRTC.setLogLevel(3); // 仅输出 warning 和 error
      agoraRef.current = AgoraRTC;

      const client = AgoraRTC.createClient({ mode: "rtc", codec: "vp8" });
      mainClientRef.current = client;

      // 启用音量指示器，用于说话者高亮
      client.enableAudioVolumeIndicator();
      client.on("volume-indicator", (volumes) => {
        const active = new Set<number>();
        volumes.forEach((v) => {
          if (v.level > 12) {
            active.add(Number(v.uid));
          }
        });
        setSpeakingUids(active);
      });

      // 监听远端成员发布音视频流
      client.on("user-published", async (user: IAgoraRTCRemoteUser, mediaType) => {
        const remoteUid = Number(user.uid);
        // 忽略自己的屏幕共享流（本地已单独渲染预览）
        if (remoteUid === uid + SCREEN_UID_OFFSET) return;

        await client.subscribe(user, mediaType);

        if (mediaType === "audio") {
          user.audioTrack?.play();
        }

        setRemoteUsers((prev) => {
          const next = new Map(prev);
          const existing = next.get(remoteUid) || {
            uid: remoteUid,
            hasVideo: false,
            hasAudio: false,
          };
          if (mediaType === "video") {
            existing.videoTrack = user.videoTrack;
            existing.hasVideo = true;
          }
          if (mediaType === "audio") {
            existing.audioTrack = user.audioTrack;
            existing.hasAudio = true;
          }
          next.set(remoteUid, existing);
          return next;
        });
      });

      client.on("user-unpublished", (user: IAgoraRTCRemoteUser, mediaType) => {
        const remoteUid = Number(user.uid);
        setRemoteUsers((prev) => {
          const next = new Map(prev);
          const existing = next.get(remoteUid);
          if (!existing) return prev;
          if (mediaType === "video") {
            existing.videoTrack = undefined;
            existing.hasVideo = false;
          }
          if (mediaType === "audio") {
            existing.audioTrack = undefined;
            existing.hasAudio = false;
          }
          next.set(remoteUid, { ...existing });
          return next;
        });
      });

      client.on("user-joined", (user: IAgoraRTCRemoteUser) => {
        const remoteUid = Number(user.uid);
        if (remoteUid === uid + SCREEN_UID_OFFSET) return;
        setRemoteUsers((prev) => {
          if (prev.has(remoteUid)) return prev;
          const next = new Map(prev);
          next.set(remoteUid, {
            uid: remoteUid,
            hasVideo: false,
            hasAudio: false,
          });
          return next;
        });
      });

      client.on("user-left", (user: IAgoraRTCRemoteUser) => {
        const remoteUid = Number(user.uid);
        setRemoteUsers((prev) => {
          const next = new Map(prev);
          next.delete(remoteUid);
          return next;
        });
        setPinnedUid((prev) => (prev === remoteUid ? null : prev));
      });

      // 3. 加入声网频道
      await client.join(tokenData.appId, normalizedCode, tokenData.token || null, uid);

      // 4. 按需创建并发布本地音视频轨道（静音/关闭视频入会时不提前发布，避免声网 TRACK_IS_DISABLED 报错）
      const tracksToPublish: Array<IMicrophoneAudioTrack | ICameraVideoTrack> = [];
      let actualMicOn = initialMic;
      let actualCamOn = initialCam;

      if (initialMic) {
        try {
          const micTrack = await AgoraRTC.createMicrophoneAudioTrack();
          localAudioTrackRef.current = micTrack;
          tracksToPublish.push(micTrack);
        } catch {
          actualMicOn = false;
          showToast("未检测到麦克风或未授予麦克风权限，已以静音模式入会");
        }
      }

      if (initialCam) {
        try {
          const camTrack = await AgoraRTC.createCameraVideoTrack({
            encoderConfig: "720p_2",
          });
          localVideoTrackRef.current = camTrack;
          setLocalVideoTrack(camTrack);
          tracksToPublish.push(camTrack);
        } catch {
          actualCamOn = false;
          showToast("未检测到摄像头或未授予权限，已关闭视频入会");
        }
      }

      setMicOn(actualMicOn);
      setCamOn(actualCamOn);

      if (tracksToPublish.length > 0) {
        await client.publish(tracksToPublish);
      }

      // 5. 在服务端房间登记昵称与主持人身份
      const roomRes = await fetch("/api/room", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "join",
          code: normalizedCode,
          uid,
          name: finalName,
          passcode: finalPasscode,
        }),
      });
      const roomData = await roomRes.json();
      if (roomRes.ok) {
        setRoomTitle(roomData.title || "团队会议");
        if (roomData.passcode) {
          setRoomPasscode(roomData.passcode);
          roomPasscodeRef.current = roomData.passcode;
        }
        setHostUid(roomData.hostUid);
        setParticipants(roomData.participants || []);
        lastMsgIdRef.current = 0; // 首次同步拉取历史聊天
        lastCmdIdRef.current = roomData.latestCmdId || 0; // 忽略进房前的历史指令
      }

      await refreshDevices();
      setStage("in-meeting");
    } catch (err: unknown) {
      console.error("加入会议失败:", err);
      await cleanupAgora();
      const message =
        err instanceof Error ? err.message : "加入会议失败，请检查网络或声网配置";
      setErrorMsg(message);
      setStage("lobby");
    }
  };

  /** 定时同步房间成员、聊天消息与主持人指令 */
  useEffect(() => {
    if (stage !== "in-meeting" || myUid <= 0) return;

    let cancelled = false;
    const syncRoom = async () => {
      try {
        const res = await fetch(
          `/api/room?code=${normalizedCode}&uid=${myUid}&sinceMsgId=${lastMsgIdRef.current}&sinceCmdId=${lastCmdIdRef.current}`
        );
        if (!res.ok || cancelled) return;
        const data = await res.json();

        if (data.title) setRoomTitle(data.title);
        setHostUid(data.hostUid ?? null);
        if (Array.isArray(data.participants)) {
          setParticipants(data.participants);
        }

        if (Array.isArray(data.messages) && data.messages.length > 0) {
          lastMsgIdRef.current = data.latestMsgId;
          setMessages((prev) => [...prev, ...data.messages]);
          if (sidePanelRef.current !== "chat") {
            const nonSystem = data.messages.filter(
              (m: ChatMessage) => !m.isSystem && m.uid !== myUid
            );
            if (nonSystem.length > 0) {
              setUnreadCount((c) => c + nonSystem.length);
              const newest = nonSystem[nonSystem.length - 1];
              setLatestChatBubble(newest);
              setTimeout(() => {
                setLatestChatBubble((prev) => (prev?.id === newest.id ? null : prev));
              }, 5000);
            }
          } else {
            setTimeout(
              () => chatEndRef.current?.scrollIntoView({ behavior: "smooth" }),
              50
            );
          }
        }

        if (Array.isArray(data.commands) && data.commands.length > 0) {
          lastCmdIdRef.current = data.latestCmdId;
          for (const cmd of data.commands as RoomCommand[]) {
            if (cmd.type === "mute" || cmd.type === "mute_all") {
              if (localAudioTrackRef.current) {
                await localAudioTrackRef.current.setEnabled(false);
                setMicOn(false);
              }
              showToast(
                cmd.type === "mute_all"
                  ? `主持人 ${cmd.issuedByName} 开启了全员静音`
                  : `主持人 ${cmd.issuedByName} 已将你静音`
              );
            } else if (cmd.type === "kick") {
              await leaveMeeting(`你已被主持人 ${cmd.issuedByName} 移出会议`);
              return;
            } else if (cmd.type === "end_meeting") {
              await leaveMeeting(`主持人 ${cmd.issuedByName} 已结束本次会议`);
              return;
            }
          }
        }
      } catch {
        // 静默重试
      }
    };

    void syncRoom();
    const timer = setInterval(syncRoom, 1800);
    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, [leaveMeeting, myUid, normalizedCode, showToast, stage]);

  /** 切换麦克风 */
  const toggleMic = async () => {
    const AgoraRTC = agoraRef.current;
    const client = mainClientRef.current;
    if (!AgoraRTC || !client) return;

    if (!localAudioTrackRef.current) {
      try {
        const micTrack = await AgoraRTC.createMicrophoneAudioTrack();
        localAudioTrackRef.current = micTrack;
        await client.publish([micTrack]);
        setMicOn(true);
        await refreshDevices();
      } catch {
        showToast("无法开启麦克风，请检查浏览器权限");
      }
      return;
    }

    const next = !micOn;
    await localAudioTrackRef.current.setEnabled(next);
    setMicOn(next);
  };

  /** 切换摄像头 */
  const toggleCam = async () => {
    const AgoraRTC = agoraRef.current;
    const client = mainClientRef.current;
    if (!AgoraRTC || !client) return;

    if (!localVideoTrackRef.current) {
      try {
        const camTrack = await AgoraRTC.createCameraVideoTrack({
          encoderConfig: "720p_2",
        });
        localVideoTrackRef.current = camTrack;
        setLocalVideoTrack(camTrack);
        await client.publish([camTrack]);
        setCamOn(true);
        await refreshDevices();
      } catch {
        showToast("无法开启摄像头，请检查浏览器权限");
      }
      return;
    }

    const next = !camOn;
    await localVideoTrackRef.current.setEnabled(next);
    setCamOn(next);
  };

  /** 切换麦克风硬件设备 */
  const switchMicDevice = async (deviceId: string) => {
    setSelectedMicId(deviceId);
    setShowMicMenu(false);
    if (localAudioTrackRef.current) {
      try {
        await localAudioTrackRef.current.setDevice(deviceId);
        showToast("已切换麦克风设备");
      } catch {
        showToast("切换麦克风失败");
      }
    }
  };

  /** 切换摄像头硬件设备 */
  const switchCamDevice = async (deviceId: string) => {
    setSelectedCamId(deviceId);
    setShowCamMenu(false);
    if (localVideoTrackRef.current) {
      try {
        await localVideoTrackRef.current.setDevice(deviceId);
        showToast("已切换摄像头设备");
      } catch {
        showToast("切换摄像头失败");
      }
    }
  };

  /** 开启/停止屏幕共享（使用独立 Client，不顶掉摄像头） */
  const toggleScreenShare = async () => {
    if (isScreenSharing) {
      await stopScreenShare();
      showToast("已停止屏幕共享");
      return;
    }

    const AgoraRTC = agoraRef.current;
    if (!AgoraRTC) return;

    const screenUid = myUid + SCREEN_UID_OFFSET;
    try {
      const screenTracks = await AgoraRTC.createScreenVideoTrack(
        {
          encoderConfig: "1080p_2",
          optimizationMode: "detail",
        },
        "auto"
      );

      let videoTrack: ILocalVideoTrack;
      let audioTrack: ILocalAudioTrack | null = null;
      if (Array.isArray(screenTracks)) {
        [videoTrack, audioTrack] = screenTracks;
      } else {
        videoTrack = screenTracks;
      }

      // 为屏幕共享独立 UID 获取 Token
      const tokenRes = await fetch("/api/token", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          channel: normalizedCode,
          uid: screenUid,
          passcode: roomPasscodeRef.current,
        }),
      });
      const tokenData = await tokenRes.json();
      if (!tokenRes.ok) {
        videoTrack.close();
        audioTrack?.close();
        showToast(tokenData.error || "屏幕共享鉴权失败");
        return;
      }

      const sClient = AgoraRTC.createClient({ mode: "rtc", codec: "vp8" });
      await sClient.join(
        tokenData.appId,
        normalizedCode,
        tokenData.token || null,
        screenUid
      );
      await sClient.publish(audioTrack ? [videoTrack, audioTrack] : [videoTrack]);

      // 监听用户在浏览器原生浮条点“停止共享”
      videoTrack.on("track-ended", () => {
        void stopScreenShare();
        showToast("已停止屏幕共享");
      });

      screenClientRef.current = sClient;
      localScreenTrackRef.current = videoTrack;
      localScreenAudioTrackRef.current = audioTrack;
      setLocalScreenTrack(videoTrack);
      setIsScreenSharing(true);
      showToast("正在共享屏幕");
    } catch (err: unknown) {
      // 用户取消选择共享窗口不算严重错误
      const msg = err instanceof Error ? err.message : "";
      if (!msg.includes("PERMISSION_DENIED") && !msg.includes("NotAllowedError")) {
        showToast("开启屏幕共享失败，请确认浏览器支持并授权");
      }
    }
  };

  /** 发送文字聊天 */
  const handleSendChat = async (e: React.FormEvent) => {
    e.preventDefault();
    const content = chatInput.trim();
    if (!content) return;
    setChatInput("");
    try {
      await fetch("/api/room", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "chat",
          code: normalizedCode,
          uid: myUid,
          senderName: nickname,
          content,
        }),
      });
    } catch {
      showToast("发送消息失败");
    }
  };

  /** 主持人下发控制指令 */
  const sendHostCommand = async (
    type: "mute" | "mute_all" | "kick" | "end_meeting",
    targetUid?: number
  ) => {
    try {
      const res = await fetch("/api/room", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "command",
          code: normalizedCode,
          issuedBy: myUid,
          type,
          targetUid,
        }),
      });
      if (!res.ok) {
        const data = await res.json();
        showToast(data.error || "操作失败");
        return;
      }
      if (type === "mute_all") showToast("已向全体参会者发送静音指令");
      if (type === "mute") showToast("已发送静音指令");
      if (type === "kick") showToast("已将该成员移出会议");
      if (type === "end_meeting") {
        await leaveMeeting("你已结束全员会议");
      }
    } catch {
      showToast("网络错误，指令发送失败");
    }
  };

  /** 复制会议邀请信息 */
  const handleCopyInvite = async () => {
    const url = `${window.location.origin}/room/${normalizedCode}`;
    const text = buildInviteText(
      roomTitle,
      normalizedCode,
      url,
      roomPasscode || undefined
    );
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      showToast(
        roomPasscode
          ? `已复制会议邀请（含会议码、4位密码 ${roomPasscode} 与直达链接）`
          : "已复制会议邀请（含会议码与直达链接），可直接粘贴到微信/钉钉/飞书"
      );
      setTimeout(() => setCopied(false), 2500);
    } catch {
      showToast("复制失败，请手动复制浏览器地址栏链接");
    }
  };

  // 构建昵称映射表
  const nameMap = useMemo(() => {
    const map = new Map<number, ParticipantInfo>();
    participants.forEach((p) => map.set(p.uid, p));
    return map;
  }, [participants]);

  const isMeHost = hostUid === myUid && myUid > 0;

  // 汇总所有需要展示的视频画面（区分普通人像流与屏幕共享流）
  const { screenTiles, cameraTiles } = useMemo(() => {
    const screens: Array<{
      key: string;
      uid: number;
      name: string;
      videoTrack?: ILocalVideoTrack | IRemoteVideoTrack | null;
      hasVideo: boolean;
      isLocal: boolean;
    }> = [];

    const cameras: Array<{
      key: string;
      uid: number;
      name: string;
      videoTrack?: ILocalVideoTrack | IRemoteVideoTrack | null;
      hasVideo: boolean;
      hasAudio: boolean;
      isLocal: boolean;
      isHost: boolean;
      isSpeaking: boolean;
    }> = [];

    // 本地本人
    if (myUid > 0) {
      cameras.push({
        key: `local-${myUid}`,
        uid: myUid,
        name: nickname || "我",
        videoTrack: localVideoTrack,
        hasVideo: camOn && Boolean(localVideoTrack),
        hasAudio: micOn,
        isLocal: true,
        isHost: isMeHost,
        isSpeaking: speakingUids.has(myUid),
      });
    }

    // 本地屏幕共享
    if (isScreenSharing && localScreenTrack) {
      screens.push({
        key: `local-screen-${myUid}`,
        uid: myUid + SCREEN_UID_OFFSET,
        name: nickname || "我",
        videoTrack: localScreenTrack,
        hasVideo: true,
        isLocal: true,
      });
    }

    // 远端成员与远端屏幕共享
    remoteUsers.forEach((media) => {
      if (isScreenShareUid(media.uid)) {
        if (media.hasVideo && media.videoTrack) {
          const baseUid = getBaseUid(media.uid);
          const owner = nameMap.get(baseUid);
          screens.push({
            key: `remote-screen-${media.uid}`,
            uid: media.uid,
            name: owner?.name || `成员-${String(baseUid).slice(-4)}`,
            videoTrack: media.videoTrack,
            hasVideo: true,
            isLocal: false,
          });
        }
      } else {
        const info = nameMap.get(media.uid);
        cameras.push({
          key: `remote-${media.uid}`,
          uid: media.uid,
          name: info?.name || `成员-${String(media.uid).slice(-4)}`,
          videoTrack: media.videoTrack,
          hasVideo: media.hasVideo,
          hasAudio: media.hasAudio,
          isLocal: false,
          isHost: Boolean(info?.isHost) || hostUid === media.uid,
          isSpeaking: speakingUids.has(media.uid),
        });
      }
    });

    return { screenTiles: screens, cameraTiles: cameras };
  }, [
    camOn,
    hostUid,
    isMeHost,
    isScreenSharing,
    localScreenTrack,
    localVideoTrack,
    micOn,
    myUid,
    nameMap,
    nickname,
    remoteUsers,
    speakingUids,
  ]);

  // 决定焦点画面（优先：屏幕共享 > 手动置顶 > 演讲者视图下正在说话的人）
  const activeScreen = screenTiles[0] || null;
  const pinnedCamera =
    !activeScreen && pinnedUid
      ? cameraTiles.find((c) => c.uid === pinnedUid) || null
      : null;
  const speakerFocus =
    !activeScreen && !pinnedCamera && layoutMode === "speaker"
      ? cameraTiles.find((c) => c.isSpeaking && !c.isLocal) ||
        cameraTiles.find((c) => !c.isLocal) ||
        cameraTiles[0] ||
        null
      : null;

  const isSpotlightMode = Boolean(activeScreen || pinnedCamera || speakerFocus);

  // 根据参会人数自动计算宫格列数
  const gridColsClass = useMemo(() => {
    const count = cameraTiles.length;
    if (count <= 1) return "grid-cols-1 max-w-4xl mx-auto";
    if (count === 2) return "grid-cols-1 md:grid-cols-2";
    if (count <= 4) return "grid-cols-2";
    if (count <= 6) return "grid-cols-2 lg:grid-cols-3";
    if (count <= 9) return "grid-cols-3";
    return "grid-cols-3 lg:grid-cols-4";
  }, [cameraTiles.length]);

  // ==================== 1. 已离开 / 结束页 ====================
  if (stage === "ended") {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#111318] px-4">
        <div className="max-w-md w-full bg-[#181c26] border border-white/10 rounded-2xl p-8 text-center">
          <div className="w-14 h-14 rounded-2xl bg-blue-600/20 border border-blue-500/30 flex items-center justify-center mx-auto mb-5">
            <PhoneOff className="w-7 h-7 text-blue-400" />
          </div>
          <h1 className="text-xl font-semibold text-white mb-2">{endedReason}</h1>
          <p className="text-sm text-gray-400 mb-6">
            会议号：{formatRoomCode(normalizedCode)}
          </p>
          <div className="flex gap-3">
            <button
              type="button"
              onClick={() => {
                setElapsedSec(0);
                setStage("lobby");
              }}
              className="flex-1 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-sm font-medium transition cursor-pointer"
            >
              重新加入
            </button>
            <button
              type="button"
              onClick={() => router.push("/")}
              className="flex-1 py-2.5 rounded-xl bg-white/10 hover:bg-white/15 text-gray-200 text-sm font-medium transition cursor-pointer"
            >
              返回首页
            </button>
          </div>
        </div>
      </div>
    );
  }

  // ==================== 2. 进房前准备页（Lobby） ====================
  if (stage === "lobby" || stage === "joining") {
    return (
      <div className="min-h-screen flex items-center justify-center bg-gradient-to-b from-[#0f131a] to-[#0c0f14] px-4">
        <div className="max-w-md w-full bg-[#181c26] border border-white/10 rounded-2xl p-7 shadow-2xl">
          <div className="flex items-center justify-between mb-6">
            <div>
              <span className="text-xs text-blue-400 font-medium">
                会议号 {formatRoomCode(normalizedCode)}
              </span>
              <h1 className="text-xl font-semibold text-white mt-0.5">
                {roomTitle}
              </h1>
            </div>
            <button
              type="button"
              onClick={() => router.push("/")}
              className="text-xs text-gray-400 hover:text-white transition cursor-pointer"
            >
              返回首页
            </button>
          </div>

          {errorMsg && (
            <div className="mb-5 p-3.5 rounded-xl bg-red-500/15 border border-red-500/30 text-red-200 text-xs flex items-start gap-2.5 leading-relaxed">
              <AlertTriangle className="w-4 h-4 text-red-400 shrink-0 mt-0.5" />
              <span>{errorMsg}</span>
            </div>
          )}

          <form
            onSubmit={(e) => {
              e.preventDefault();
              void joinMeeting(nickname, micOn, camOn);
            }}
            className="space-y-5"
          >
            <div>
              <label className="block text-xs text-gray-400 mb-1.5">
                你的名称（参会时显示）
              </label>
              <input
                type="text"
                required
                value={nickname}
                onChange={(e) => setNickname(e.target.value)}
                placeholder="请输入你的姓名或昵称"
                maxLength={24}
                className="w-full px-3.5 py-2.5 rounded-xl bg-[#0f131a] border border-white/10 text-white placeholder-gray-500 text-sm focus:outline-none focus:border-blue-500 transition"
              />
            </div>

            {requiresPasscode && (
              <div>
                <label className="flex items-center gap-1.5 text-xs text-amber-300 mb-1.5">
                  <Lock className="w-3.5 h-3.5" />
                  <span>4 位入会密码（必填）</span>
                </label>
                <input
                  type="text"
                  inputMode="numeric"
                  required
                  value={passcodeInput}
                  onChange={(e) =>
                    setPasscodeInput(e.target.value.replace(/\D/g, "").slice(0, 4))
                  }
                  placeholder="请输入发起人提供的 4 位数字密码"
                  maxLength={4}
                  className="w-full px-3.5 py-2.5 rounded-xl bg-[#0f131a] border border-amber-500/40 text-white placeholder-gray-500 text-sm tracking-[0.35em] font-mono focus:outline-none focus:border-amber-400 transition"
                />
              </div>
            )}

            <div className="grid grid-cols-2 gap-3">
              <button
                type="button"
                onClick={() => setMicOn((v) => !v)}
                className={`py-3 rounded-xl border text-sm flex items-center justify-center gap-2 transition cursor-pointer ${
                  micOn
                    ? "bg-blue-500/15 border-blue-500/40 text-blue-200"
                    : "bg-red-500/15 border-red-500/40 text-red-300"
                }`}
              >
                {micOn ? <Mic className="w-4 h-4" /> : <MicOff className="w-4 h-4" />}
                <span>{micOn ? "开启麦克风" : "静音入会"}</span>
              </button>
              <button
                type="button"
                onClick={() => setCamOn((v) => !v)}
                className={`py-3 rounded-xl border text-sm flex items-center justify-center gap-2 transition cursor-pointer ${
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
                <span>{camOn ? "开启摄像头" : "关闭视频"}</span>
              </button>
            </div>

            <button
              type="submit"
              disabled={stage === "joining"}
              className="w-full py-3 rounded-xl bg-blue-600 hover:bg-blue-500 disabled:opacity-60 text-white font-medium text-sm flex items-center justify-center gap-2 transition cursor-pointer shadow-lg shadow-blue-600/25"
            >
              <LogIn className="w-4 h-4" />
              <span>{stage === "joining" ? "正在连接声网音视频..." : "进入会议"}</span>
            </button>
          </form>
        </div>
      </div>
    );
  }

  // ==================== 3. 会议室主界面（腾讯会议极简浅色风格） ====================
  const totalOnline = Math.max(cameraTiles.length, participants.length);
  const isSingleTile = cameraTiles.length === 1 && !isSpotlightMode;

  const toggleFullscreen = () => {
    if (typeof document === "undefined") return;
    if (!document.fullscreenElement) {
      document.documentElement
        .requestFullscreen?.()
        .then(() => setIsFullscreen(true))
        .catch(() => {});
    } else {
      document
        .exitFullscreen?.()
        .then(() => setIsFullscreen(false))
        .catch(() => {});
    }
  };

  return (
    <div
      onClick={() => {
        setShowMeetingDetail(false);
        setShowHostMenu(false);
        setShowEndMenu(false);
        setShowMicMenu(false);
        setShowCamMenu(false);
      }}
      className="h-screen w-screen flex flex-col bg-white text-gray-800 overflow-hidden"
    >
      {/* 顶部极简白栏（对标腾讯会议） */}
      <header className="h-12 px-4 border-b border-gray-200/80 bg-white flex items-center justify-between shrink-0 z-30">
        {/* 左侧：Logo + 会议详情下拉 + 计时 + 绿色信号 */}
        <div className="flex items-center gap-3 min-w-0 relative">
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              setShowMeetingDetail((v) => !v);
              setShowHostMenu(false);
              setShowEndMenu(false);
            }}
            className="flex items-center gap-2 px-2 py-1 rounded-lg hover:bg-gray-100 transition cursor-pointer shrink-0"
          >
            <img
              src="/logo.png"
              alt="TeamMeet"
              className="w-6 h-6 rounded-md object-cover shrink-0"
            />
            <span className="text-sm font-medium text-gray-800">会议详情</span>
            <ChevronDown className="w-3.5 h-3.5 text-gray-400" />
          </button>

          <span className="text-xs text-gray-500 font-mono tabular-nums">
            {formatDuration(elapsedSec)}
          </span>

          <span title="网络连接良好" className="inline-flex items-center text-emerald-500">
            <Signal className="w-4 h-4" />
          </span>

          {isRecording && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                void toggleRecording();
              }}
              title="点击停止录制并保存"
              className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-red-50 hover:bg-red-100 border border-red-200 text-red-600 text-xs font-mono transition cursor-pointer"
            >
              <span className="w-2 h-2 rounded-full bg-red-500 animate-pulse" />
              <span>REC {formatDuration(recordingSec)}</span>
            </button>
          )}

          {/* 会议详情下拉卡片 */}
          {showMeetingDetail && (
            <div
              onClick={(e) => e.stopPropagation()}
              className="absolute top-11 left-0 w-76 bg-white border border-gray-200 rounded-xl shadow-xl p-4 z-50 text-left space-y-3"
            >
              <div>
                <div className="text-sm font-semibold text-gray-900 truncate">
                  {roomTitle}
                </div>
                <div className="text-xs text-gray-400 mt-0.5">
                  轻会 TeamMeet · 内部高清会议
                </div>
              </div>
              <div className="space-y-1.5 text-xs border-t border-gray-100 pt-2.5">
                <div className="flex items-center justify-between">
                  <span className="text-gray-500">会议号</span>
                  <span className="font-mono font-medium text-gray-800">
                    {formatRoomCode(normalizedCode)}
                  </span>
                </div>
                {roomPasscode && (
                  <div className="flex items-center justify-between">
                    <span className="text-gray-500">入会密码</span>
                    <span className="font-mono font-semibold text-amber-600">
                      {roomPasscode}
                    </span>
                  </div>
                )}
                <div className="flex items-center justify-between">
                  <span className="text-gray-500">在线人数</span>
                  <span className="text-gray-800">{totalOnline} 人</span>
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  void handleCopyInvite();
                  setShowMeetingDetail(false);
                }}
                className="w-full py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-medium flex items-center justify-center gap-1.5 transition cursor-pointer"
              >
                {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                <span>复制邀请信息（含密码与链接）</span>
              </button>
            </div>
          )}
        </div>

        {/* 右侧：布局切换 + 主持人工具 + 全屏 */}
        <div className="flex items-center gap-1.5 relative">
          <button
            type="button"
            onClick={() => {
              setPinnedUid(null);
              setLayoutMode((m) => (m === "grid" ? "speaker" : "grid"));
            }}
            className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg hover:bg-gray-100 text-xs text-gray-700 transition cursor-pointer"
          >
            {layoutMode === "grid" ? (
              <>
                <LayoutGrid className="w-4 h-4 text-gray-600" />
                <span className="hidden sm:inline">宫格布局</span>
              </>
            ) : (
              <>
                <Maximize2 className="w-4 h-4 text-gray-600" />
                <span className="hidden sm:inline">演讲者布局</span>
              </>
            )}
          </button>

          {isMeHost && (
            <div className="relative">
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setShowHostMenu((v) => !v);
                  setShowMeetingDetail(false);
                }}
                className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg hover:bg-gray-100 text-xs text-gray-700 transition cursor-pointer"
              >
                <ShieldCheck className="w-4 h-4 text-emerald-600" />
                <span className="hidden sm:inline">主持人工具</span>
                <ChevronDown className="w-3.5 h-3.5 text-gray-400" />
              </button>

              {showHostMenu && (
                <div
                  onClick={(e) => e.stopPropagation()}
                  className="absolute top-10 right-0 w-44 bg-white border border-gray-200 rounded-xl shadow-xl p-1.5 z-50"
                >
                  <button
                    type="button"
                    onClick={() => {
                      void sendHostCommand("mute_all");
                      setShowHostMenu(false);
                    }}
                    className="w-full px-3 py-2 rounded-lg hover:bg-gray-100 text-left text-xs text-gray-700 flex items-center gap-2 cursor-pointer"
                  >
                    <VolumeX className="w-3.5 h-3.5 text-amber-600" />
                    <span>全员静音</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setSidePanel("participants");
                      setShowHostMenu(false);
                    }}
                    className="w-full px-3 py-2 rounded-lg hover:bg-gray-100 text-left text-xs text-gray-700 flex items-center gap-2 cursor-pointer"
                  >
                    <Users className="w-3.5 h-3.5 text-blue-600" />
                    <span>管理参会成员</span>
                  </button>
                </div>
              )}
            </div>
          )}

          <button
            type="button"
            onClick={toggleFullscreen}
            title={isFullscreen ? "退出全屏" : "全屏显示"}
            className="p-1.5 rounded-lg hover:bg-gray-100 text-gray-600 transition cursor-pointer"
          >
            {isFullscreen ? (
              <Minimize className="w-4 h-4" />
            ) : (
              <Maximize className="w-4 h-4" />
            )}
          </button>
        </div>
      </header>

      {/* 中间区域：纯白视频画布 + 浅色右侧聊天/成员抽屉 */}
      <div className="flex-1 flex min-h-0 relative bg-white">
        {/* 顶部居中轻量白色浮条提示（贴合腾讯会议浮条质感） */}
        {toast && (
          <div className="absolute top-3 left-1/2 -translate-x-1/2 z-30 px-4 py-2 rounded-xl bg-white border border-gray-200/90 text-xs text-gray-700 shadow-lg flex items-center gap-2">
            <span>{toast}</span>
          </div>
        )}

        {/* 未开聊天面板时的左下角新消息预览气泡 */}
        {latestChatBubble && sidePanel !== "chat" && (
          <button
            type="button"
            onClick={() => {
              setLatestChatBubble(null);
              setSidePanel("chat");
            }}
            className="absolute bottom-4 left-4 z-30 max-w-xs px-3.5 py-2.5 rounded-xl bg-white/95 hover:bg-gray-50 border border-gray-200 shadow-lg text-left transition cursor-pointer"
          >
            <div className="text-[11px] font-medium text-blue-600 mb-0.5">
              {latestChatBubble.senderName} 发来消息
            </div>
            <div className="text-xs text-gray-700 line-clamp-2 break-words">
              {latestChatBubble.content}
            </div>
          </button>
        )}

        {/* 视频主区域 */}
        <main className="flex-1 p-3 sm:p-5 min-w-0 min-h-0 flex flex-col">
          {isSpotlightMode ? (
            <div className="flex-1 flex flex-col lg:flex-row gap-3 min-h-0">
              {/* 主焦点画面（屏幕共享或置顶演讲者） */}
              <div className="flex-1 min-h-0">
                {activeScreen ? (
                  activeScreen.isLocal && !showLocalScreenPreview ? (
                    <div className="w-full h-full rounded-2xl bg-[#F7F9FC] border border-emerald-200 flex flex-col items-center justify-center p-6 text-center select-none">
                      <div className="w-16 h-16 rounded-2xl bg-emerald-50 border border-emerald-200 flex items-center justify-center mb-4">
                        <MonitorUp className="w-8 h-8 text-emerald-600" />
                      </div>
                      <div className="inline-flex items-center gap-2 mb-2">
                        <span className="w-2.5 h-2.5 rounded-full bg-emerald-500 animate-pulse" />
                        <h2 className="text-lg font-semibold text-gray-900">
                          你正在共享屏幕
                        </h2>
                      </div>
                      <p className="text-xs sm:text-sm text-gray-500 max-w-md mb-6 leading-relaxed">
                        已自动隐藏本地重复画面避免套娃。其他参会者正在高清观看你的屏幕，直接切到你要演示的 PPT 或文档即可。
                      </p>
                      <div className="flex flex-wrap items-center justify-center gap-3">
                        <button
                          type="button"
                          onClick={toggleScreenShare}
                          className="px-5 py-2.5 rounded-xl bg-red-500 hover:bg-red-600 text-white text-sm font-medium flex items-center gap-2 transition cursor-pointer shadow-sm"
                        >
                          <MonitorOff className="w-4 h-4" />
                          <span>停止共享</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => setShowLocalScreenPreview(true)}
                          className="px-4 py-2.5 rounded-xl bg-white hover:bg-gray-50 border border-gray-200 text-gray-700 text-sm flex items-center gap-2 transition cursor-pointer"
                        >
                          <Eye className="w-4 h-4" />
                          <span>预览我的画面</span>
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div className="relative w-full h-full">
                      <VideoTile
                        uid={activeScreen.uid}
                        name={activeScreen.name}
                        videoTrack={activeScreen.videoTrack}
                        hasVideo={activeScreen.hasVideo}
                        hasAudio={false}
                        isLocal={activeScreen.isLocal}
                        isScreenShare={true}
                      />
                      {activeScreen.isLocal && (
                        <button
                          type="button"
                          onClick={() => setShowLocalScreenPreview(false)}
                          className="absolute top-3 left-3 z-10 px-3 py-1.5 rounded-lg bg-white/90 hover:bg-white border border-gray-200 text-xs text-gray-800 shadow flex items-center gap-1.5 transition cursor-pointer"
                        >
                          <EyeOff className="w-3.5 h-3.5" />
                          <span>隐藏预览（防套娃）</span>
                        </button>
                      )}
                    </div>
                  )
                ) : (pinnedCamera || speakerFocus) ? (
                  <VideoTile
                    uid={(pinnedCamera || speakerFocus)!.uid}
                    name={(pinnedCamera || speakerFocus)!.name}
                    videoTrack={(pinnedCamera || speakerFocus)!.videoTrack}
                    hasVideo={(pinnedCamera || speakerFocus)!.hasVideo}
                    hasAudio={(pinnedCamera || speakerFocus)!.hasAudio}
                    isLocal={(pinnedCamera || speakerFocus)!.isLocal}
                    isHost={(pinnedCamera || speakerFocus)!.isHost}
                    isSpeaking={(pinnedCamera || speakerFocus)!.isSpeaking}
                    isPinned={Boolean(pinnedCamera)}
                    onPin={() =>
                      setPinnedUid((prev) =>
                        prev === (pinnedCamera || speakerFocus)!.uid
                          ? null
                          : (pinnedCamera || speakerFocus)!.uid
                      )
                    }
                  />
                ) : null}
              </div>

              {/* 侧边/底部小窗缩略图条 */}
              <div className="flex lg:flex-col gap-2.5 overflow-x-auto lg:overflow-y-auto lg:w-52 shrink-0 pb-1 lg:pb-0">
                {cameraTiles
                  .filter(
                    (tile) =>
                      activeScreen ||
                      tile.uid !== (pinnedCamera || speakerFocus)?.uid
                  )
                  .map((tile) => (
                    <div
                      key={tile.key}
                      className="w-36 h-26 lg:w-full lg:h-34 shrink-0"
                    >
                      <VideoTile
                        uid={tile.uid}
                        name={tile.name}
                        videoTrack={tile.videoTrack}
                        hasVideo={tile.hasVideo}
                        hasAudio={tile.hasAudio}
                        isLocal={tile.isLocal}
                        isHost={tile.isHost}
                        isSpeaking={tile.isSpeaking}
                        compact={true}
                        onPin={() => setPinnedUid(tile.uid)}
                      />
                    </div>
                  ))}
              </div>
            </div>
          ) : (
            /* 宫格视图（1人时纯白居中极简，多人时浅灰清爽卡片） */
            <div
              className={`flex-1 grid ${gridColsClass} gap-3 min-h-0 auto-rows-fr`}
            >
              {cameraTiles.map((tile) => (
                <div key={tile.key} className="min-h-[160px]">
                  <VideoTile
                    uid={tile.uid}
                    name={tile.name}
                    videoTrack={tile.videoTrack}
                    hasVideo={tile.hasVideo}
                    hasAudio={tile.hasAudio}
                    isLocal={tile.isLocal}
                    isHost={tile.isHost}
                    isSpeaking={tile.isSpeaking}
                    isSingle={isSingleTile}
                    onPin={() => setPinnedUid(tile.uid)}
                  />
                </div>
              ))}
            </div>
          )}
        </main>

        {/* 右侧浅色抽屉：成员管理 / 聊天室 */}
        {sidePanel !== "none" && (
          <aside className="w-80 max-w-[85vw] border-l border-gray-200 bg-white flex flex-col shrink-0 z-20 shadow-sm">
            <div className="h-12 px-4 border-b border-gray-200 flex items-center justify-between">
              <div className="flex items-center gap-5 text-sm font-medium">
                <button
                  type="button"
                  onClick={() => setSidePanel("participants")}
                  className={`py-3 border-b-2 transition cursor-pointer ${
                    sidePanel === "participants"
                      ? "border-blue-600 text-blue-600"
                      : "border-transparent text-gray-500 hover:text-gray-800"
                  }`}
                >
                  成员 ({totalOnline})
                </button>
                <button
                  type="button"
                  onClick={() => setSidePanel("chat")}
                  className={`py-3 border-b-2 transition cursor-pointer ${
                    sidePanel === "chat"
                      ? "border-blue-600 text-blue-600"
                      : "border-transparent text-gray-500 hover:text-gray-800"
                  }`}
                >
                  聊天
                </button>
              </div>
              <button
                type="button"
                onClick={() => setSidePanel("none")}
                className="p-1 text-gray-400 hover:text-gray-700 rounded-lg hover:bg-gray-100 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {sidePanel === "participants" ? (
              <div className="flex-1 flex flex-col min-h-0">
                {isMeHost && (
                  <div className="p-3 border-b border-gray-100 flex gap-2 bg-gray-50/70">
                    <button
                      type="button"
                      onClick={() => sendHostCommand("mute_all")}
                      className="flex-1 py-2 rounded-lg bg-white hover:bg-gray-100 border border-gray-200 text-xs text-gray-700 flex items-center justify-center gap-1.5 transition cursor-pointer"
                    >
                      <VolumeX className="w-3.5 h-3.5 text-amber-600" />
                      全员静音
                    </button>
                    <button
                      type="button"
                      onClick={handleCopyInvite}
                      className="px-3 py-2 rounded-lg bg-blue-50 hover:bg-blue-100 border border-blue-200 text-xs text-blue-600 font-medium transition cursor-pointer"
                    >
                      邀请
                    </button>
                  </div>
                )}

                <div className="flex-1 overflow-y-auto p-3 space-y-2">
                  {cameraTiles.map((tile) => (
                    <div
                      key={tile.key}
                      className="px-3 py-2.5 rounded-xl bg-gray-50/80 border border-gray-100 flex items-center justify-between gap-2"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <div className="w-8 h-8 rounded-full bg-blue-100 text-blue-700 text-xs font-semibold flex items-center justify-center shrink-0">
                          {tile.name.slice(0, 1).toUpperCase()}
                        </div>
                        <div className="min-w-0">
                          <div className="text-sm text-gray-800 truncate flex items-center gap-1.5 font-medium">
                            <span className="truncate">{tile.name}</span>
                            {tile.isLocal && (
                              <span className="text-[11px] text-gray-400 font-normal">
                                (我)
                              </span>
                            )}
                            {tile.isHost && (
                              <span className="text-[10px] px-1.5 py-0.5 rounded bg-orange-100 text-orange-600 font-medium shrink-0">
                                主持人
                              </span>
                            )}
                          </div>
                          <div className="text-[11px] text-gray-400">
                            {tile.hasAudio ? "已开麦" : "已静音"} ·{" "}
                            {tile.hasVideo ? "已开视频" : "视频关闭"}
                          </div>
                        </div>
                      </div>

                      {isMeHost && !tile.isLocal && (
                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            type="button"
                            title="静音该成员"
                            onClick={() => sendHostCommand("mute", tile.uid)}
                            className="p-1.5 rounded-lg hover:bg-gray-200/70 text-gray-500 hover:text-amber-600 transition cursor-pointer"
                          >
                            <MicOff className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            title="移出会议"
                            onClick={() => sendHostCommand("kick", tile.uid)}
                            className="p-1.5 rounded-lg hover:bg-red-50 text-gray-500 hover:text-red-600 transition cursor-pointer"
                          >
                            <UserX className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            ) : (
              /* 浅色清爽聊天标签页 */
              <div className="flex-1 flex flex-col min-h-0 bg-[#F9FAFB]">
                <div className="flex-1 overflow-y-auto p-3.5 space-y-3">
                  {messages.length === 0 && (
                    <div className="text-center text-xs text-gray-400 py-12">
                      暂无聊天消息，发一条文字消息给参会同事吧
                    </div>
                  )}
                  {messages.map((msg) =>
                    msg.isSystem ? (
                      <div
                        key={msg.id}
                        className="text-center text-[11px] text-gray-400 py-0.5"
                      >
                        {msg.content}
                      </div>
                    ) : (
                      <div
                        key={msg.id}
                        className={`flex flex-col ${
                          msg.uid === myUid ? "items-end" : "items-start"
                        }`}
                      >
                        <span className="text-[11px] text-gray-400 mb-1 px-1">
                          {msg.uid === myUid ? "我" : msg.senderName}
                        </span>
                        <div
                          className={`px-3 py-2 rounded-2xl text-xs leading-relaxed max-w-[85%] break-words shadow-2xs ${
                            msg.uid === myUid
                              ? "bg-blue-600 text-white rounded-tr-sm"
                              : "bg-white text-gray-800 border border-gray-200/80 rounded-tl-sm"
                          }`}
                        >
                          {msg.content}
                        </div>
                      </div>
                    )
                  )}
                  <div ref={chatEndRef} />
                </div>

                <form
                  onSubmit={handleSendChat}
                  className="p-3 bg-white border-t border-gray-200 flex gap-2"
                >
                  <input
                    type="text"
                    value={chatInput}
                    onChange={(e) => setChatInput(e.target.value)}
                    placeholder="说点什么，回车发送..."
                    maxLength={500}
                    className="flex-1 px-3 py-2 rounded-xl bg-gray-100 border border-transparent text-xs text-gray-800 placeholder-gray-400 focus:outline-none focus:bg-white focus:border-blue-500 transition"
                  />
                  <button
                    type="submit"
                    className="px-3 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white transition cursor-pointer flex items-center justify-center"
                  >
                    <Send className="w-4 h-4" />
                  </button>
                </form>
              </div>
            )}
          </aside>
        )}
      </div>

      {/* 底部极简白底控制栏（对标腾讯会议：仅保留最核心实用按钮） */}
      <footer className="h-17 px-3 sm:px-6 border-t border-gray-200/90 bg-white flex items-center justify-between shrink-0 z-30">
        {/* 左下角：快捷聊天图标（呼应腾讯会议左下角气泡按钮） */}
        <div className="hidden sm:flex items-center w-24">
          <button
            type="button"
            onClick={() => setSidePanel((p) => (p === "chat" ? "none" : "chat"))}
            title="打开/收起文字聊天"
            className={`relative p-2.5 rounded-xl border transition cursor-pointer ${
              sidePanel === "chat"
                ? "bg-blue-50 border-blue-200 text-blue-600"
                : "bg-gray-50 hover:bg-gray-100 border-gray-200 text-gray-600"
            }`}
          >
            <MessageSquare className="w-4 h-4" />
            {unreadCount > 0 && (
              <span className="absolute -top-1 -right-1 min-w-[16px] h-4 px-1 rounded-full bg-red-500 text-white text-[10px] flex items-center justify-center font-semibold">
                {unreadCount > 99 ? "99+" : unreadCount}
              </span>
            )}
          </button>
        </div>

        {/* 中间居中：7 个精简核心控制按钮 */}
        <div className="flex items-center justify-center gap-0.5 sm:gap-2 flex-1">
          {/* 1. 静音 / 解除静音 */}
          <div className="relative flex items-center">
            <button
              type="button"
              onClick={toggleMic}
              className={`flex flex-col items-center justify-center px-2.5 sm:px-3 py-1.5 rounded-xl transition cursor-pointer ${
                micOn
                  ? "hover:bg-gray-100 text-gray-700"
                  : "hover:bg-red-50 text-red-500"
              }`}
            >
              {micOn ? <Mic className="w-5 h-5" /> : <MicOff className="w-5 h-5" />}
              <span className="text-[11px] mt-0.5 font-medium">
                {micOn ? "静音" : "解除静音"}
              </span>
            </button>
            {mics.length > 1 && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setShowMicMenu((v) => !v);
                  setShowCamMenu(false);
                }}
                className="p-0.5 text-gray-400 hover:text-gray-700 rounded hover:bg-gray-100 cursor-pointer"
              >
                <ChevronUp className="w-3.5 h-3.5" />
              </button>
            )}
            {showMicMenu && (
              <div
                onClick={(e) => e.stopPropagation()}
                className="absolute bottom-14 left-0 w-60 bg-white border border-gray-200 rounded-xl shadow-xl p-1.5 z-50"
              >
                <div className="px-2.5 py-1 text-[11px] text-gray-400">
                  选择麦克风
                </div>
                {mics.map((m) => (
                  <button
                    key={m.deviceId}
                    type="button"
                    onClick={() => switchMicDevice(m.deviceId)}
                    className={`w-full text-left px-2.5 py-2 rounded-lg text-xs truncate cursor-pointer ${
                      selectedMicId === m.deviceId
                        ? "bg-blue-50 text-blue-600 font-medium"
                        : "text-gray-700 hover:bg-gray-100"
                    }`}
                  >
                    {m.label || "默认麦克风"}
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* 2. 开启视频 / 停止视频 */}
          <div className="relative flex items-center">
            <button
              type="button"
              onClick={toggleCam}
              className={`flex flex-col items-center justify-center px-2.5 sm:px-3 py-1.5 rounded-xl transition cursor-pointer ${
                camOn
                  ? "hover:bg-gray-100 text-gray-700"
                  : "hover:bg-red-50 text-red-500"
              }`}
            >
              {camOn ? <Video className="w-5 h-5" /> : <VideoOff className="w-5 h-5" />}
              <span className="text-[11px] mt-0.5 font-medium">
                {camOn ? "停止视频" : "开启视频"}
              </span>
            </button>
            {cams.length > 1 && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setShowCamMenu((v) => !v);
                  setShowMicMenu(false);
                }}
                className="p-0.5 text-gray-400 hover:text-gray-700 rounded hover:bg-gray-100 cursor-pointer"
              >
                <ChevronUp className="w-3.5 h-3.5" />
              </button>
            )}
            {showCamMenu && (
              <div
                onClick={(e) => e.stopPropagation()}
                className="absolute bottom-14 left-0 w-60 bg-white border border-gray-200 rounded-xl shadow-xl p-1.5 z-50"
              >
                <div className="px-2.5 py-1 text-[11px] text-gray-400">
                  选择摄像头
                </div>
                {cams.map((c) => (
                  <button
                    key={c.deviceId}
                    type="button"
                    onClick={() => switchCamDevice(c.deviceId)}
                    className={`w-full text-left px-2.5 py-2 rounded-lg text-xs truncate cursor-pointer ${
                      selectedCamId === c.deviceId
                        ? "bg-blue-50 text-blue-600 font-medium"
                        : "text-gray-700 hover:bg-gray-100"
                    }`}
                  >
                    {c.label || "默认摄像头"}
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* 3. 共享屏幕（腾讯会议标志性翠绿图标） */}
          <button
            type="button"
            onClick={toggleScreenShare}
            className={`flex flex-col items-center justify-center px-2.5 sm:px-3 py-1.5 rounded-xl transition cursor-pointer ${
              isScreenSharing
                ? "bg-emerald-50 text-emerald-600 hover:bg-emerald-100"
                : "hover:bg-gray-100 text-emerald-600"
            }`}
          >
            {isScreenSharing ? (
              <MonitorOff className="w-5 h-5" />
            ) : (
              <MonitorUp className="w-5 h-5" />
            )}
            <span className="text-[11px] mt-0.5 font-medium text-gray-700">
              {isScreenSharing ? "停止共享" : "共享屏幕"}
            </span>
          </button>

          {/* 4. 邀请 */}
          <button
            type="button"
            onClick={handleCopyInvite}
            className="flex flex-col items-center justify-center px-2.5 sm:px-3 py-1.5 rounded-xl hover:bg-gray-100 text-gray-700 transition cursor-pointer"
          >
            {copied ? (
              <Check className="w-5 h-5 text-emerald-600" />
            ) : (
              <UserPlus className="w-5 h-5" />
            )}
            <span className="text-[11px] mt-0.5 font-medium">
              {copied ? "已复制" : "邀请"}
            </span>
          </button>

          {/* 5. 成员(N) */}
          <button
            type="button"
            onClick={() =>
              setSidePanel((p) => (p === "participants" ? "none" : "participants"))
            }
            className={`flex flex-col items-center justify-center px-2.5 sm:px-3 py-1.5 rounded-xl transition cursor-pointer ${
              sidePanel === "participants"
                ? "bg-blue-50 text-blue-600"
                : "hover:bg-gray-100 text-gray-700"
            }`}
          >
            <Users className="w-5 h-5" />
            <span className="text-[11px] mt-0.5 font-medium">
              成员({totalOnline})
            </span>
          </button>

          {/* 6. 聊天 */}
          <button
            type="button"
            onClick={() => setSidePanel((p) => (p === "chat" ? "none" : "chat"))}
            className={`relative flex flex-col items-center justify-center px-2.5 sm:px-3 py-1.5 rounded-xl transition cursor-pointer ${
              sidePanel === "chat"
                ? "bg-blue-50 text-blue-600"
                : "hover:bg-gray-100 text-gray-700"
            }`}
          >
            <MessageSquare className="w-5 h-5" />
            <span className="text-[11px] mt-0.5 font-medium">聊天</span>
            {unreadCount > 0 && (
              <span className="absolute top-1 right-1.5 min-w-[16px] h-4 px-1 rounded-full bg-red-500 text-white text-[10px] flex items-center justify-center font-semibold">
                {unreadCount > 99 ? "99+" : unreadCount}
              </span>
            )}
          </button>

          {/* 7. 录制 */}
          <button
            type="button"
            onClick={toggleRecording}
            className={`flex flex-col items-center justify-center px-2.5 sm:px-3 py-1.5 rounded-xl transition cursor-pointer ${
              isRecording
                ? "bg-red-50 text-red-600 hover:bg-red-100"
                : "hover:bg-gray-100 text-gray-700"
            }`}
          >
            {isRecording ? (
              <Square className="w-5 h-5 fill-red-500 text-red-500" />
            ) : (
              <Disc className="w-5 h-5" />
            )}
            <span className="text-[11px] mt-0.5 font-medium">
              {isRecording ? "停止录制" : "录制"}
            </span>
          </button>
        </div>

        {/* 右下角：精简单一红色“结束会议/离开会议”按钮 */}
        <div className="relative flex items-center justify-end sm:w-24">
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              if (isMeHost) {
                setShowEndMenu((v) => !v);
              } else {
                void leaveMeeting("你已离开会议");
              }
            }}
            className="flex flex-col items-center justify-center px-3 py-1.5 rounded-xl hover:bg-red-50 text-red-500 transition cursor-pointer"
          >
            <LogOut className="w-5 h-5" />
            <span className="text-[11px] mt-0.5 font-medium">
              {isMeHost ? "结束会议" : "离开会议"}
            </span>
          </button>

          {showEndMenu && isMeHost && (
            <div
              onClick={(e) => e.stopPropagation()}
              className="absolute bottom-14 right-0 w-40 bg-white border border-gray-200 rounded-xl shadow-xl p-1.5 z-50 space-y-1"
            >
              <button
                type="button"
                onClick={() => void sendHostCommand("end_meeting")}
                className="w-full py-2 px-3 rounded-lg bg-red-500 hover:bg-red-600 text-white text-xs font-medium transition cursor-pointer"
              >
                结束全员会议
              </button>
              <button
                type="button"
                onClick={() => void leaveMeeting("你已离开会议")}
                className="w-full py-2 px-3 rounded-lg hover:bg-gray-100 text-gray-700 text-xs font-medium transition cursor-pointer"
              >
                仅自己离开
              </button>
            </div>
          )}
        </div>
      </footer>
    </div>
  );
}
