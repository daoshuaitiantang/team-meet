"use client";

import { useEffect, useRef } from "react";
import type { ILocalVideoTrack, IRemoteVideoTrack } from "agora-rtc-sdk-ng";
import { Crown, Mic, MicOff, Monitor, Pin } from "lucide-react";
import { getAvatarColor, getAvatarText } from "@/lib/format";

export interface VideoTileProps {
  uid: number;
  name: string;
  videoTrack?: ILocalVideoTrack | IRemoteVideoTrack | null;
  hasVideo: boolean;
  hasAudio: boolean;
  isLocal?: boolean;
  isHost?: boolean;
  isSpeaking?: boolean;
  isScreenShare?: boolean;
  isPinned?: boolean;
  compact?: boolean;
  onPin?: () => void;
}

export default function VideoTile({
  name,
  videoTrack,
  hasVideo,
  hasAudio,
  isLocal = false,
  isHost = false,
  isSpeaking = false,
  isScreenShare = false,
  isPinned = false,
  compact = false,
  onPin,
}: VideoTileProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const el = containerRef.current;
    if (!el || !videoTrack || !hasVideo) return;

    try {
      videoTrack.play(el, {
        fit: isScreenShare ? "contain" : "cover",
        mirror: isLocal && !isScreenShare,
      });
    } catch (err) {
      console.warn("视频轨道播放异常:", err);
    }

    return () => {
      try {
        videoTrack.stop();
      } catch {
        // 忽略组件卸载时的停止异常
      }
    };
  }, [videoTrack, hasVideo, isLocal, isScreenShare]);

  const avatarColor = getAvatarColor(name);
  const avatarText = getAvatarText(name);

  return (
    <div
      onDoubleClick={onPin}
      className={`relative w-full h-full rounded-xl overflow-hidden bg-[#1a1e29] select-none transition-all duration-200 group ${
        isSpeaking && !isScreenShare
          ? "ring-2 ring-emerald-400 shadow-lg shadow-emerald-500/20"
          : "ring-1 ring-white/10"
      }`}
    >
      {/* 视频播放容器 */}
      {hasVideo && videoTrack ? (
        <div
          ref={containerRef}
          className={`w-full h-full ${isScreenShare ? "bg-black" : ""}`}
        />
      ) : (
        <div className="w-full h-full flex flex-col items-center justify-center bg-gradient-to-br from-[#1d2230] to-[#131722]">
          <div
            className={`${avatarColor} ${
              compact ? "w-11 h-11 text-sm" : "w-16 h-16 sm:w-20 sm:h-20 text-xl sm:text-2xl"
            } rounded-full flex items-center justify-center font-semibold text-white shadow-lg`}
          >
            {avatarText}
          </div>
          {!compact && (
            <span className="mt-2.5 text-xs text-gray-400">摄像头已关闭</span>
          )}
        </div>
      )}

      {/* 右上角置顶按钮 */}
      {onPin && (
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onPin();
          }}
          title={isPinned ? "取消置顶" : "置顶放大"}
          className={`absolute top-2.5 right-2.5 p-1.5 rounded-lg bg-black/55 backdrop-blur-sm text-gray-200 hover:bg-black/80 transition cursor-pointer ${
            isPinned ? "opacity-100 text-blue-400" : "opacity-0 group-hover:opacity-100"
          }`}
        >
          <Pin className="w-3.5 h-3.5" />
        </button>
      )}

      {/* 左下角身份与麦克风状态栏 */}
      <div className="absolute bottom-2.5 left-2.5 right-2.5 flex items-center justify-between pointer-events-none">
        <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-black/60 backdrop-blur-sm text-xs text-white max-w-full">
          {isScreenShare ? (
            <Monitor className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
          ) : hasAudio ? (
            <Mic
              className={`w-3.5 h-3.5 shrink-0 ${
                isSpeaking ? "text-emerald-400" : "text-gray-200"
              }`}
            />
          ) : (
            <MicOff className="w-3.5 h-3.5 text-red-400 shrink-0" />
          )}

          {isHost && !isScreenShare && (
            <Crown className="w-3.5 h-3.5 text-amber-400 shrink-0" />
          )}

          <span className="truncate font-medium">
            {isScreenShare ? `${name} 的屏幕共享` : name}
            {isLocal && !isScreenShare ? "（我）" : ""}
          </span>
        </div>
      </div>
    </div>
  );
}
