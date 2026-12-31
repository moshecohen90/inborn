import { Redirect, useLocalSearchParams, useRouter } from "expo-router";
import { useRecordings } from "../recordings";
import { ChatRoute } from "../screens/ChatRoute";

export default function ChatPage() {
  const router = useRouter();
  const { service } = useRecordings();
  const { focus } = useLocalSearchParams<{ focus?: string }>();
  if (!service) return <Redirect href="/" />;
  return <ChatRoute focus={focus === "1"} onHome={() => (router.canGoBack() ? router.back() : router.replace("/"))} />;
}
