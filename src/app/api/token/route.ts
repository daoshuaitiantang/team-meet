import { NextRequest, NextResponse } from "next/server";
import { RtcRole, RtcTokenBuilder } from "agora-token";
import { normalizeRoomCode, verifyRoomPasscode } from "@/lib/room-store";

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const channel = normalizeRoomCode(String(body.channel ?? ""));
    const uid = Number(body.uid);

    if (!channel || channel.length < 4) {
      return NextResponse.json(
        { error: "无效的会议码，请输入至少 4 位数字" },
        { status: 400 }
      );
    }

    if (!Number.isInteger(uid) || uid <= 0) {
      return NextResponse.json(
        { error: "无效的用户 UID" },
        { status: 400 }
      );
    }

    // 校验 4 位入会密码（若房间启用了密码保护）
    const check = verifyRoomPasscode(channel, body.passcode);
    if (!check.ok) {
      return NextResponse.json(
        { error: check.error, code: "INVALID_PASSCODE" },
        { status: 403 }
      );
    }

    const appId = (process.env.AGORA_APP_ID || "").trim();
    const appCertificate = (process.env.AGORA_APP_CERTIFICATE || "").trim();

    if (!appId || appId === "你的声网AppID") {
      return NextResponse.json(
        {
          error:
            "尚未配置声网 AGORA_APP_ID。请在项目根目录创建 .env.local 文件并填写 AGORA_APP_ID（以及可选的 AGORA_APP_CERTIFICATE）后重启服务。",
          code: "MISSING_AGORA_CONFIG",
        },
        { status: 503 }
      );
    }

    // 未配置 App Certificate 时，支持声网控制台“调试模式（无证书）”直接入会
    if (!appCertificate) {
      return NextResponse.json({
        appId,
        token: null,
        channel,
        uid,
        mode: "testing",
      });
    }

    // 签发有效期 12 小时的 RTC Token
    const tokenExpireSeconds = 12 * 3600;
    const privilegeExpireSeconds = 12 * 3600;

    const token = RtcTokenBuilder.buildTokenWithUid(
      appId,
      appCertificate,
      channel,
      uid,
      RtcRole.PUBLISHER,
      tokenExpireSeconds,
      privilegeExpireSeconds
    );

    return NextResponse.json({
      appId,
      token,
      channel,
      uid,
      mode: "secure",
    });
  } catch (err) {
    console.error("[/api/token] 签发声网 Token 失败:", err);
    return NextResponse.json(
      { error: "签发声网 Token 失败，请检查服务端日志" },
      { status: 500 }
    );
  }
}
