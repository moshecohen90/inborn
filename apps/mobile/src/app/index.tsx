import { useRecordings } from "../recordings";
import { ChatRoute } from "../screens/ChatRoute";
import { Home } from "../screens/home/Home";

/** Home is what was recorded and kept; without a recorder (web, desktop) it is the chat. */
export default function Index() {
  const { service } = useRecordings();
  return service ? <Home /> : <ChatRoute />;
}
