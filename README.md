# 轻会 TeamMeet（基于声网 Agora 的公司内部网页视频会议）

纯网页端视频会议应用，打开链接输入会议码即可入会，无需安装客户端。

## 核心功能
- **会议码 & 直达链接入会**：一键生成 9 位会议号（如 `382-910-445`）和腾讯会议风格邀请文案
- **高清多人音视频**：基于声网 Agora RTC（国内多线直连，每月 10,000 分钟免费额度）
- **独立双流屏幕共享**：共享桌面或指定窗口时保留本人摄像头小窗，远端自动放大共享画面
- **多视图切换**：支持宫格视图、演讲者视图、双击任意画面置顶放大
- **实时文字聊天 & 成员控场**：内置聊天室、成员列表、主持人一键静音/全员静音/踢人/结束会议
- **硬件切换**：支持会中切换麦克风与摄像头设备

---

## 第一步：3 分钟获取声网 App ID（免费）

1. 打开声网中国区控制台：[https://console.shengwang.cn/](https://console.shengwang.cn/) 注册并登录账号。
2. 点击 **创建项目** → 输入项目名（如 `team-meet`）→ 鉴权机制推荐选 **安全模式：APP ID + Token**（或调试模式仅 APP ID）。
3. 进入项目详情，复制 **App ID** 和 **App 证书（App Certificate）**。

---

## 第二步：本地运行测试

1. 复制 `.env.example` 为 `.env.local`，填入刚才获取的密钥：
   ```env
   AGORA_APP_ID=你的AppID
   AGORA_APP_CERTIFICATE=你的App证书
   ```
2. 启动开发服务器：
   ```bash
   npm run dev
   ```
3. 浏览器打开 `http://localhost:3000` 即可测试（可同时开两个浏览器标签页模拟多人入会与屏幕共享）。

---

## 第三步：0 服务器免费上线（推荐 Zeabur）

因为没有云服务器和域名，推荐直接部署到 **Zeabur**（支持单容器常驻，免费送 HTTPS 域名，国内大部分网络可直连）：

1. 将本目录推送到一个 GitHub 仓库（可设为 Private 私有仓库）。
2. 打开 [https://zeabur.com](https://zeabur.com) 用 GitHub 登录 → 创建项目 → 选择你的仓库导入。
3. 在服务设置 → **Variables（环境变量）** 中添加：
   - `AGORA_APP_ID`
   - `AGORA_APP_CERTIFICATE`
4. 在 **Networking（网络）** 中点击 **Generate Domain** 生成免费 HTTPS 域名（如 `team-meet.zeabur.app`）。
5. 部署完成后，直接把 `https://你的域名` 发给同事即可开会！
