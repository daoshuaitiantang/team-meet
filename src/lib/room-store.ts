/**
 * 服务端轻量会议房间状态管理（内存存储，挂载在 globalThis 避免开发热重载重置）
 * 适用于本地运行及单实例容器托管（如 Zeabur / Render / 自有服务器）
 */

export interface ParticipantInfo {
  uid: number;
  name: string;
  isHost: boolean;
  joinedAt: number;
  lastSeen: number;
}

export interface ChatMessage {
  id: number;
  uid: number;
  senderName: string;
  content: string;
  timestamp: number;
  isSystem?: boolean;
}

export type HostCommandType = "mute" | "mute_all" | "kick" | "end_meeting";

export interface RoomCommand {
  id: number;
  type: HostCommandType;
  targetUid?: number; // 为空表示广播给所有人（除发起者外）
  issuedBy: number;
  issuedByName: string;
  timestamp: number;
}

export interface RoomState {
  code: string; // 9 位纯数字会议码，例如 "382910445"
  title: string;
  passcode?: string; // 4 位数字入会密码
  hostUid: number | null;
  createdAt: number;
  ended: boolean;
  participants: Map<number, ParticipantInfo>;
  messages: ChatMessage[];
  commands: RoomCommand[];
  nextMsgId: number;
  nextCmdId: number;
}

const HEARTBEAT_TIMEOUT_MS = 20_000; // 20 秒无心跳视为掉线
const ROOM_EXPIRE_MS = 12 * 60 * 60 * 1000; // 12 小时后自动清理空房间

declare global {
  // eslint-disable-next-line no-var
  var __TEAM_MEET_ROOMS__: Map<string, RoomState> | undefined;
}

function getRoomMap(): Map<string, RoomState> {
  if (!globalThis.__TEAM_MEET_ROOMS__) {
    globalThis.__TEAM_MEET_ROOMS__ = new Map<string, RoomState>();
  }
  return globalThis.__TEAM_MEET_ROOMS__;
}

/** 规范化会议码：去除横杠和空格，仅保留数字 */
export function normalizeRoomCode(raw: string): string {
  return raw.replace(/\D/g, "").slice(0, 9);
}

/** 生成 9 位随机数字会议码 */
export function generateRoomCode(): string {
  const rooms = getRoomMap();
  for (let i = 0; i < 20; i++) {
    const code = String(Math.floor(100000000 + Math.random() * 900000000));
    if (!rooms.has(code)) return code;
  }
  return String(Date.now()).slice(-9);
}

/** 清理超时的参会者和过期房间 */
export function cleanupRoom(room: RoomState): void {
  const now = Date.now();
  for (const [uid, info] of room.participants.entries()) {
    if (now - info.lastSeen > HEARTBEAT_TIMEOUT_MS) {
      room.participants.delete(uid);
      // 若主持人离线，自动将主持人移交给最早入会的在线成员
      if (room.hostUid === uid) {
        const nextHost = Array.from(room.participants.values()).sort(
          (a, b) => a.joinedAt - b.joinedAt
        )[0];
        if (nextHost) {
          nextHost.isHost = true;
          room.hostUid = nextHost.uid;
        } else {
          room.hostUid = null;
        }
      }
    }
  }
}

function pruneOldRooms(): void {
  const rooms = getRoomMap();
  const now = Date.now();
  for (const [code, room] of rooms.entries()) {
    if (room.participants.size === 0 && now - room.createdAt > ROOM_EXPIRE_MS) {
      rooms.delete(code);
    }
  }
}

/** 生成 4 位随机数字入会密码 */
export function generatePasscode(): string {
  return String(Math.floor(1000 + Math.random() * 9000));
}

/** 校验会议密码（若房间未设置密码则直接放行） */
export function verifyRoomPasscode(
  codeRaw: string,
  passcodeRaw?: string
): { ok: boolean; error?: string } {
  const room = getRoom(codeRaw);
  if (!room || !room.passcode) return { ok: true };
  const input = String(passcodeRaw ?? "").replace(/\D/g, "");
  if (!input) {
    return { ok: false, error: "该会议已开启密码保护，请输入 4 位入会密码" };
  }
  if (input !== room.passcode) {
    return { ok: false, error: "入会密码错误，请向会议发起人核对 4 位密码" };
  }
  return { ok: true };
}

export function createRoom(title?: string): RoomState {
  pruneOldRooms();
  const rooms = getRoomMap();
  const code = generateRoomCode();
  const room: RoomState = {
    code,
    title: title?.trim() || "快速会议",
    passcode: generatePasscode(),
    hostUid: null,
    createdAt: Date.now(),
    ended: false,
    participants: new Map(),
    messages: [],
    commands: [],
    nextMsgId: 1,
    nextCmdId: 1,
  };
  rooms.set(code, room);
  return room;
}

export function getOrCreateRoom(codeRaw: string, title?: string): RoomState {
  pruneOldRooms();
  const code = normalizeRoomCode(codeRaw);
  const rooms = getRoomMap();
  let room = rooms.get(code);
  if (!room) {
    room = {
      code,
      title: title?.trim() || "团队会议",
      hostUid: null,
      createdAt: Date.now(),
      ended: false,
      participants: new Map(),
      messages: [],
      commands: [],
      nextMsgId: 1,
      nextCmdId: 1,
    };
    rooms.set(code, room);
  }
  return room;
}

export function getRoom(codeRaw: string): RoomState | undefined {
  const code = normalizeRoomCode(codeRaw);
  return getRoomMap().get(code);
}

export function joinRoomParticipant(
  codeRaw: string,
  uid: number,
  name: string,
  title?: string
): RoomState {
  const room = getOrCreateRoom(codeRaw, title);
  cleanupRoom(room);

  // 如果房间之前被结束且当前无人，重新激活房间
  if (room.ended && room.participants.size === 0) {
    room.ended = false;
    room.commands = [];
  }

  const now = Date.now();
  const existing = room.participants.get(uid);
  const isFirst = room.hostUid === null || room.participants.size === 0;

  if (existing) {
    existing.name = name.trim() || existing.name;
    existing.lastSeen = now;
  } else {
    const isHost = isFirst || room.hostUid === uid;
    if (isHost) {
      room.hostUid = uid;
    }
    room.participants.set(uid, {
      uid,
      name: name.trim() || `成员-${String(uid).slice(-4)}`,
      isHost,
      joinedAt: now,
      lastSeen: now,
    });
    room.messages.push({
      id: room.nextMsgId++,
      uid: 0,
      senderName: "系统",
      content: `${name.trim() || `成员-${String(uid).slice(-4)}`} 加入了会议`,
      timestamp: now,
      isSystem: true,
    });
    if (room.messages.length > 200) {
      room.messages.shift();
    }
  }

  return room;
}

export function leaveRoomParticipant(codeRaw: string, uid: number): void {
  const room = getRoom(codeRaw);
  if (!room) return;
  const participant = room.participants.get(uid);
  if (participant) {
    room.participants.delete(uid);
    room.messages.push({
      id: room.nextMsgId++,
      uid: 0,
      senderName: "系统",
      content: `${participant.name} 离开了会议`,
      timestamp: Date.now(),
      isSystem: true,
    });
    if (room.hostUid === uid) {
      const nextHost = Array.from(room.participants.values()).sort(
        (a, b) => a.joinedAt - b.joinedAt
      )[0];
      if (nextHost) {
        nextHost.isHost = true;
        room.hostUid = nextHost.uid;
      } else {
        room.hostUid = null;
      }
    }
  }
}

export function addChatMessage(
  codeRaw: string,
  uid: number,
  senderName: string,
  content: string
): ChatMessage | null {
  const room = getRoom(codeRaw);
  if (!room) return null;
  const trimmed = content.trim();
  if (!trimmed) return null;

  const msg: ChatMessage = {
    id: room.nextMsgId++,
    uid,
    senderName: senderName.trim() || "匿名成员",
    content: trimmed.slice(0, 1000),
    timestamp: Date.now(),
  };
  room.messages.push(msg);
  if (room.messages.length > 200) {
    room.messages.shift();
  }
  return msg;
}

export function issueHostCommand(
  codeRaw: string,
  issuedBy: number,
  type: HostCommandType,
  targetUid?: number
): { ok: boolean; error?: string; command?: RoomCommand } {
  const room = getRoom(codeRaw);
  if (!room) return { ok: false, error: "会议不存在" };

  const issuer = room.participants.get(issuedBy);
  if (!issuer || !issuer.isHost) {
    return { ok: false, error: "仅主持人可执行此操作" };
  }

  const cmd: RoomCommand = {
    id: room.nextCmdId++,
    type,
    targetUid,
    issuedBy,
    issuedByName: issuer.name,
    timestamp: Date.now(),
  };
  room.commands.push(cmd);
  if (room.commands.length > 100) {
    room.commands.shift();
  }

  if (type === "end_meeting") {
    room.ended = true;
  }

  return { ok: true, command: cmd };
}
