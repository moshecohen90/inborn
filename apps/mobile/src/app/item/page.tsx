import { Redirect, useLocalSearchParams } from "expo-router";
import { PageScreen } from "../../screens/item/PageScreen";

export default function PageRoute() {
  const { id, page, line } = useLocalSearchParams<{ id: string; page: string; line?: string }>();
  if (typeof id !== "string" || !id || !(Number(page) >= 1)) return <Redirect href="/" />;
  return <PageScreen key={`${id}/${page}/${line ?? ""}`} id={id} page={Number(page)} line={Number(line) || null} />;
}
