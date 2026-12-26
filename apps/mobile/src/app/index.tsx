import { useRecordings } from "../recordings";
import { ChatRoute } from "../screens/ChatRoute";
import { Home } from "../screens/home/Home";
import { NotOpened } from "../screens/home/NotOpened";
import { useAppServices } from "../services/AppServices";

/** Home is what was recorded and kept; without a recorder (web, desktop) it is the chat. */
export default function Index() {
  const { service } = useRecordings();
  const { notOpened } = useAppServices();
  if (notOpened) return <NotOpened />;
  return service ? <Home /> : <ChatRoute />;
}
