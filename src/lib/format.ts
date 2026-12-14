export const SCREEN_UID_OFFSET = 1_000_000;

/** 判断某个 Agora UID 是否属于屏幕共享流 */
export function isScreenShareUid(uid: number): boolean {
  return uid >= SCREEN_UID_OFFSET;
}

/** 将屏幕共享 UID 还原为对应的参会者基础 UID */
export function getBaseUid(uid: number): number {
  return isScreenShareUid(uid) ? uid - SCREEN_UID_OFFSET : uid;
}

/** 格式化 9 位会议码，例如 382910445 -> 382-910-445 */
export function formatRoomCode(code: string): string {
  const digits = code.replace(/\D/g, "");
  if (digits.length === 9) {
    return `${digits.slice(0, 3)}-${digits.slice(3, 6)}-${digits.slice(6, 9)}`;
  }
  return digits;
}

/** 格式化会议持续时间 HH:MM:SS */
export function formatDuration(seconds: number): string {
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  const s = seconds % 60;
  const pad = (n: number) => String(n).padStart(2, "0");
  return h > 0 ? `${pad(h)}:${pad(m)}:${pad(s)}` : `${pad(m)}:${pad(s)}`;
}

/** 生成腾讯会议风格的邀请文案 */
export function buildInviteText(
  title: string,
  code: string,
  url: string,
  passcode?: string
): string {
  const lines = [
    `邀请你参加内部视频会议`,
    `会议主题：${title || "团队会议"}`,
    `会议号：${formatRoomCode(code)}`,
  ];
  if (passcode) {
    lines.push(`入会密码：${passcode}`);
  }
  lines.push(`点击链接直接入会：${url}`);
  return lines.join("\n");
}

const AVATAR_COLORS = [
  "bg-blue-600",
  "bg-emerald-600",
  "bg-violet-600",
  "bg-amber-600",
  "bg-rose-600",
  "bg-cyan-600",
  "bg-indigo-600",
  "bg-teal-600",
];

/** 根据昵称稳定生成头像背景色 */
export function getAvatarColor(name: string): string {
  let hash = 0;
  for (let i = 0; i < name.length; i++) {
    hash = name.charCodeAt(i) + ((hash << 5) - hash);
  }
  return AVATAR_COLORS[Math.abs(hash) % AVATAR_COLORS.length];
}

/** 取昵称首字或前两字母作为头像文字 */
export function getAvatarText(name: string): string {
  const trimmed = name.trim();
  if (!trimmed) return "客";
  return trimmed.slice(0, 2).toUpperCase();
}
