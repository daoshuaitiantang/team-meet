import MeetingRoom from "@/components/MeetingRoom";

export default async function RoomPage({
  params,
}: {
  params: Promise<{ code: string }>;
}) {
  const { code } = await params;
  return <MeetingRoom roomCode={code} />;
}
