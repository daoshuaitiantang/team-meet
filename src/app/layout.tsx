import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "轻会 TeamMeet · 公司内部高清视频会议",
  description: "基于声网 Agora 的轻量网页视频会议，打开链接输入会议码即可入会，支持屏幕共享与多人实时音视频。",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="zh-CN">
      <body className="antialiased min-h-screen bg-[#111318] text-gray-100">
        {children}
      </body>
    </html>
  );
}
