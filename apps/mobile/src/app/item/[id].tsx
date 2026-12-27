import { Redirect, useLocalSearchParams } from "expo-router";
import { ItemScreen } from "../../screens/item/Item";

export default function ItemRoute() {
  const { id, line, spoken } = useLocalSearchParams<{ id: string; line?: string; spoken?: string }>();
  if (typeof id !== "string" || !id) return <Redirect href="/" />;
  return <ItemScreen key={id} id={id} line={typeof line === "string" ? Number(line) || null : null} spoken={spoken === "1"} />;
}
