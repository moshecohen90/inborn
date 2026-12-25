import { Redirect, useLocalSearchParams } from "expo-router";
import { ItemScreen } from "../../screens/item/Item";

export default function ItemRoute() {
  const { id, line } = useLocalSearchParams<{ id: string; line?: string }>();
  if (typeof id !== "string" || !id) return <Redirect href="/" />;
  return <ItemScreen key={id} id={id} line={typeof line === "string" ? Number(line) || null : null} />;
}
