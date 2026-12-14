/**
 * 发起会议授权码管理（支持 Render 环境变量持久化码 + /admin 后台动态生成/停用码）
 */

export interface DynamicAccessCode {
  code: string;
  note: string; // 备注，例如“发给销售部张总”
  enabled: boolean;
  createdAt: number;
  expiresAt: number | null; // null 表示永久有效
  usedCount: number;
  lastUsedAt: number | null;
}

declare global {
  // eslint-disable-next-line no-var
  var __TEAM_MEET_AUTH_CODES__: Map<string, DynamicAccessCode> | undefined;
}

function getDynamicCodeMap(): Map<string, DynamicAccessCode> {
  if (!globalThis.__TEAM_MEET_AUTH_CODES__) {
    globalThis.__TEAM_MEET_AUTH_CODES__ = new Map<string, DynamicAccessCode>();
  }
  return globalThis.__TEAM_MEET_AUTH_CODES__;
}

/** 获取管理员密码（优先读环境变量 ADMIN_PASSWORD，未设置时回退默认初始密码 admin888） */
export function getAdminPasswordConfig(): {
  password: string;
  isDefault: boolean;
} {
  const envPwd = (process.env.ADMIN_PASSWORD || "").trim();
  if (envPwd) {
    return { password: envPwd, isDefault: false };
  }
  return { password: "admin888", isDefault: true };
}

/** 校验管理员密码 */
export function verifyAdminPassword(input?: string | null): boolean {
  const { password } = getAdminPasswordConfig();
  return Boolean(input && input.trim() === password);
}

/** 获取环境变量中配置的持久化授权码（逗号分隔，大小写不敏感） */
export function getEnvAccessCodes(): string[] {
  const raw = (process.env.ACCESS_CODES || "").trim();
  if (!raw) return [];
  return raw
    .split(/[,，\n]+/)
    .map((s) => s.trim().toUpperCase())
    .filter(Boolean);
}

/** 生成易读的随机授权码，例如 TM-8K4P2X */
export function generateRandomAccessCode(): string {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"; // 去掉易混淆的 0/O/1/I
  let suffix = "";
  for (let i = 0; i < 6; i++) {
    suffix += chars[Math.floor(Math.random() * chars.length)];
  }
  return `TM-${suffix}`;
}

/** 校验发起会议授权码是否有效，并累计使用次数 */
export function verifyAccessCode(rawCode?: string | null): {
  ok: boolean;
  error?: string;
} {
  const code = String(rawCode || "").trim().toUpperCase();
  if (!code) {
    return {
      ok: false,
      error: "请输入发起会议授权码（请联系管理员获取）",
    };
  }

  // 1. 检查环境变量持久化授权码
  const envCodes = getEnvAccessCodes();
  if (envCodes.includes(code)) {
    return { ok: true };
  }

  // 2. 检查后台动态授权码
  const dynamicMap = getDynamicCodeMap();
  const record = dynamicMap.get(code);
  if (!record) {
    return {
      ok: false,
      error: "授权码无效，请联系管理员获取正确授权码",
    };
  }

  if (!record.enabled) {
    return {
      ok: false,
      error: "该授权码已被管理员停用",
    };
  }

  if (record.expiresAt !== null && Date.now() > record.expiresAt) {
    return {
      ok: false,
      error: "该授权码已过期，请联系管理员重新获取",
    };
  }

  record.usedCount += 1;
  record.lastUsedAt = Date.now();
  return { ok: true };
}

/** 新增/生成动态授权码 */
export function createDynamicAccessCode(options: {
  customCode?: string;
  note?: string;
  expireDays?: number | null;
}): { ok: boolean; error?: string; item?: DynamicAccessCode } {
  const map = getDynamicCodeMap();
  const code = options.customCode?.trim()
    ? options.customCode.trim().toUpperCase().replace(/\s+/g, "")
    : generateRandomAccessCode();

  if (code.length < 3 || code.length > 32) {
    return { ok: false, error: "授权码长度需在 3~32 位之间" };
  }

  if (map.has(code) || getEnvAccessCodes().includes(code)) {
    return { ok: false, error: "该授权码已存在，请换一个" };
  }

  const now = Date.now();
  const expiresAt =
    options.expireDays && options.expireDays > 0
      ? now + options.expireDays * 24 * 60 * 60 * 1000
      : null;

  const item: DynamicAccessCode = {
    code,
    note: options.note?.trim() || "未填写备注",
    enabled: true,
    createdAt: now,
    expiresAt,
    usedCount: 0,
    lastUsedAt: null,
  };

  map.set(code, item);
  return { ok: true, item };
}

/** 启用/停用动态授权码 */
export function toggleDynamicAccessCode(codeRaw: string): DynamicAccessCode | null {
  const map = getDynamicCodeMap();
  const code = codeRaw.trim().toUpperCase();
  const item = map.get(code);
  if (!item) return null;
  item.enabled = !item.enabled;
  return item;
}

/** 删除动态授权码 */
export function deleteDynamicAccessCode(codeRaw: string): boolean {
  const map = getDynamicCodeMap();
  return map.delete(codeRaw.trim().toUpperCase());
}

/** 列出全部动态授权码（按创建时间倒序） */
export function listDynamicAccessCodes(): DynamicAccessCode[] {
  return Array.from(getDynamicCodeMap().values()).sort(
    (a, b) => b.createdAt - a.createdAt
  );
}
