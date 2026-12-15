"use client";

import { useEffect, useRef } from "react";
import type { ILocalVideoTrack, IRemoteVideoTrack } from "agora-rtc-sdk-ng";
import { Crown, Mic, MicOff, Monitor, Pin, User } from "lucide-react";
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
  isSingle?: boolean; // 仅 1 人时使用纯白无框极简布局（贴合腾讯会议单人视图）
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
  isSingle = false,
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

  // 无视频时：纯白/极浅灰腾讯会议风格（居中圆头像 + 下方麦标与姓名）
  const isAudioOnly = !hasVideo || !videoTrack;

  return (
    <div
      onDoubleClick={onPin}
      className={`relative w-full h-full rounded-xl overflow-hidden select-none transition-all duration-200 group ${
        isAudioOnly
          ? isSingle
            ? "bg-white"
            : isSpeaking
              ? "bg-[#F7F9FC] ring-2 ring-emerald-500 shadow-sm"
              : "bg-[#F7F8FA] ring-1 ring-gray-200/90"
          : isSpeaking && !isScreenShare
            ? "bg-black ring-2 ring-emerald-500 shadow-md"
            : "bg-black ring-1 ring-gray-200"
      }`}
    >
      {/* 视频或音频头像主体 */}
      {!isAudioOnly ? (
        <div
          ref={containerRef}
          className={`w-full h-full ${isScreenShare ? "bg-[#0f1117]" : "bg-black"}`}
        />
      ) : (
        <div className="w-full h-full flex flex-col items-center justify-center">
          {/* 居中圆形头像 + 主持人橙色小标 */}
          <div className="relative">
            <div
              className={`${avatarColor} ${
                compact
                  ? "w-11 h-11 text-sm"
                  : isSingle
                    ? "w-20 h-20 text-2xl"
                    : "w-16 h-16 sm:w-20 sm:h-20 text-xl sm:text-2xl"
              } rounded-full flex items-center justify-center font-semibold text-white shadow-md transition-all ${
                isSpeaking ? "ring-4 ring-emerald-400/50 scale-105" : ""
              }`}
            >
              {avatarText}
            </div>
            {isHost && (
              <span
                title="主持人"
                className="absolute -bottom-1 left-1/2 -translate-x-1/2 w-5 h-5 rounded-full bg-orange-500 text-white border-2 border-white flex items-center justify-center shadow-sm"
              >
                <User className="w-3 h-3 fill-white" />
              </span>
            )}
          </div>

          {/* 头像下方姓名与麦克风状态（还原腾讯会议样式） */}
          <div
            className={`flex items-center gap-1.5 ${
              compact ? "mt-2 text-xs" : "mt-3.5 text-sm"
            } text-gray-800 font-medium max-w-[85%]`}
          >
            {hasAudio ? (
              <Mic
                className={`w-3.5 h-3.5 shrink-0 ${
                  isSpeaking ? "text-emerald-500" : "text-gray-600"
                }`}
              />
            ) : (
              <MicOff className="w-3.5 h-3.5 text-red-500 shrink-0" />
            )}
            <span className="truncate">
              {name}
              {isLocal && !isSingle ? "（我）" : ""}
            </span>
          </div>
        </div>
      )}

      {/* 右上角置顶按钮 */}
      {onPin && !isSingle && (
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onPin();
          }}
          title={isPinned ? "取消置顶" : "置顶放大"}
          className={`absolute top-2.5 right-2.5 p-1.5 rounded-lg transition cursor-pointer ${
            isAudioOnly
              ? "bg-white/90 hover:bg-gray-100 text-gray-600 border border-gray-200 shadow-xs"
              : "bg-black/55 hover:bg-black/75 text-white backdrop-blur-sm"
          } ${isPinned ? "opacity-100 text-blue-600" : "opacity-0 group-hover:opacity-100"}`}
        >
          <Pin className="w-3.5 h-3.5" />
        </button>
      )}

      {/* 有视频画面时，左下角显示精致半透明姓名条 */}
      {!isAudioOnly && (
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
      )}
    </div>
  );
}
