import { Redirect, useRouter } from "expo-router";
import { useRecordings } from "../recordings";
import { ChatRoute } from "../screens/ChatRoute";

export default function ChatPage() {
  const router = useRouter();
  const { service } = useRecordings();
  if (!service) return <Redirect href="/" />;
  return <ChatRoute onHome={() => (router.canGoBack() ? router.back() : router.replace("/"))} />;
}
