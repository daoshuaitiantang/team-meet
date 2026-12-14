import { NextRequest, NextResponse } from "next/server";
import {
  addChatMessage,
  cleanupRoom,
  createRoom,
  getRoom,
  HostCommandType,
  issueHostCommand,
  joinRoomParticipant,
  leaveRoomParticipant,
  normalizeRoomCode,
  verifyRoomPasscode,
} from "@/lib/room-store";
import { verifyAccessCode } from "@/lib/auth-store";

/**
 * GET /api/room?code=xxx&uid=123&sinceMsgId=0&sinceCmdId=0
 * 同步房间元信息、成员列表、增量聊天消息与主持人控制指令，并刷新心跳
 */
export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url);
  const code = normalizeRoomCode(searchParams.get("code") || "");
  const uid = Number(searchParams.get("uid") || "0");
  const sinceMsgId = Number(searchParams.get("sinceMsgId") || "0");
  const sinceCmdId = Number(searchParams.get("sinceCmdId") || "0");

  if (!code) {
    return NextResponse.json({ error: "缺少会议码" }, { status: 400 });
  }

  const room = getRoom(code);
  if (!room) {
    return NextResponse.json({
      exists: false,
      code,
      title: "团队会议",
      requiresPasscode: false,
      hostUid: null,
      ended: false,
      participants: [],
      messages: [],
      commands: [],
      latestMsgId: sinceMsgId,
      latestCmdId: sinceCmdId,
    });
  }

  // 刷新当前参会者心跳
  if (uid > 0) {
    const me = room.participants.get(uid);
    if (me) {
      me.lastSeen = Date.now();
    }
  }

  cleanupRoom(room);

  const messages = room.messages.filter((m) => m.id > sinceMsgId);
  const commands = room.commands.filter(
    (c) =>
      c.id > sinceCmdId &&
      c.issuedBy !== uid &&
      (c.targetUid === undefined || c.targetUid === uid)
  );

  const latestMsgId =
    room.messages.length > 0
      ? room.messages[room.messages.length - 1].id
      : sinceMsgId;
  const latestCmdId =
    room.commands.length > 0
      ? room.commands[room.commands.length - 1].id
      : sinceCmdId;

  const isMember = uid > 0 && room.participants.has(uid);

  return NextResponse.json({
    exists: true,
    code: room.code,
    title: room.title,
    requiresPasscode: Boolean(room.passcode),
    passcode: isMember ? room.passcode : undefined,
    hostUid: room.hostUid,
    createdAt: room.createdAt,
    ended: room.ended,
    participants: Array.from(room.participants.values()).sort(
      (a, b) => a.joinedAt - b.joinedAt
    ),
    messages,
    commands,
    latestMsgId,
    latestCmdId,
  });
}

/**
 * POST /api/room
 * 支持 action: create | join | leave | chat | command
 */
export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const action = String(body.action || "");

    if (action === "create") {
      const authCheck = verifyAccessCode(body.authCode);
      if (!authCheck.ok) {
        return NextResponse.json(
          { error: authCheck.error, code: "INVALID_AUTH_CODE" },
          { status: 403 }
        );
      }
      const room = createRoom(body.title);
      return NextResponse.json({
        code: room.code,
        title: room.title,
        passcode: room.passcode,
        createdAt: room.createdAt,
      });
    }

    const code = normalizeRoomCode(String(body.code || ""));
    if (!code || code.length < 4) {
      return NextResponse.json({ error: "无效的会议码" }, { status: 400 });
    }

    if (action === "join") {
      const uid = Number(body.uid);
      const name = String(body.name || "").trim();
      const title = body.title ? String(body.title) : undefined;
      if (!Number.isInteger(uid) || uid <= 0) {
        return NextResponse.json({ error: "无效 UID" }, { status: 400 });
      }
      const check = verifyRoomPasscode(code, body.passcode);
      if (!check.ok) {
        return NextResponse.json(
          { error: check.error, code: "INVALID_PASSCODE" },
          { status: 403 }
        );
      }
      const room = joinRoomParticipant(code, uid, name, title);
      return NextResponse.json({
        code: room.code,
        title: room.title,
        passcode: room.passcode,
        hostUid: room.hostUid,
        participants: Array.from(room.participants.values()),
        latestMsgId:
          room.messages.length > 0
            ? room.messages[room.messages.length - 1].id
            : 0,
        latestCmdId:
          room.commands.length > 0
            ? room.commands[room.commands.length - 1].id
            : 0,
      });
    }

    if (action === "leave") {
      const uid = Number(body.uid);
      if (Number.isInteger(uid) && uid > 0) {
        leaveRoomParticipant(code, uid);
      }
      return NextResponse.json({ ok: true });
    }

    if (action === "chat") {
      const uid = Number(body.uid);
      const senderName = String(body.senderName || "");
      const content = String(body.content || "");
      const msg = addChatMessage(code, uid, senderName, content);
      if (!msg) {
        return NextResponse.json({ error: "发送失败" }, { status: 400 });
      }
      return NextResponse.json({ ok: true, message: msg });
    }

    if (action === "command") {
      const issuedBy = Number(body.issuedBy);
      const type = String(body.type || "") as HostCommandType;
      const targetUid =
        body.targetUid !== undefined ? Number(body.targetUid) : undefined;
      const res = issueHostCommand(code, issuedBy, type, targetUid);
      if (!res.ok) {
        return NextResponse.json({ error: res.error }, { status: 403 });
      }
      return NextResponse.json({ ok: true, command: res.command });
    }

    return NextResponse.json({ error: "未知操作类型" }, { status: 400 });
  } catch (err) {
    console.error("[/api/room] 处理请求失败:", err);
    return NextResponse.json({ error: "服务端处理失败" }, { status: 500 });
  }
}
