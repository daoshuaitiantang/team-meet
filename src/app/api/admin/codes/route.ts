import { NextRequest, NextResponse } from "next/server";
import {
  createDynamicAccessCode,
  deleteDynamicAccessCode,
  getAdminPasswordConfig,
  getEnvAccessCodes,
  listDynamicAccessCodes,
  toggleDynamicAccessCode,
  verifyAdminPassword,
} from "@/lib/auth-store";

function checkAuth(req: NextRequest): boolean {
  const pwd = req.headers.get("x-admin-password");
  return verifyAdminPassword(pwd);
}

/** 获取授权码列表 */
export async function GET(req: NextRequest) {
  if (!checkAuth(req)) {
    return NextResponse.json({ error: "管理员密码错误" }, { status: 401 });
  }

  const { isDefault } = getAdminPasswordConfig();
  return NextResponse.json({
    isDefaultPassword: isDefault,
    envCodes: getEnvAccessCodes(),
    dynamicCodes: listDynamicAccessCodes(),
  });
}

/** 管理授权码：create | toggle | delete */
export async function POST(req: NextRequest) {
  if (!checkAuth(req)) {
    return NextResponse.json({ error: "管理员密码错误" }, { status: 401 });
  }

  try {
    const body = await req.json();
    const action = String(body.action || "");

    if (action === "create") {
      const expireDays =
        body.expireDays === null || body.expireDays === "" || Number(body.expireDays) <= 0
          ? null
          : Number(body.expireDays);

      const res = createDynamicAccessCode({
        customCode: body.customCode,
        note: body.note,
        expireDays,
      });

      if (!res.ok) {
        return NextResponse.json({ error: res.error }, { status: 400 });
      }
      return NextResponse.json({ ok: true, item: res.item });
    }

    if (action === "toggle") {
      const item = toggleDynamicAccessCode(String(body.code || ""));
      if (!item) {
        return NextResponse.json({ error: "授权码不存在" }, { status: 404 });
      }
      return NextResponse.json({ ok: true, item });
    }

    if (action === "delete") {
      const deleted = deleteDynamicAccessCode(String(body.code || ""));
      if (!deleted) {
        return NextResponse.json({ error: "授权码不存在" }, { status: 404 });
      }
      return NextResponse.json({ ok: true });
    }

    return NextResponse.json({ error: "未知操作" }, { status: 400 });
  } catch (err) {
    console.error("[/api/admin/codes] 操作失败:", err);
    return NextResponse.json({ error: "服务端处理失败" }, { status: 500 });
  }
}
