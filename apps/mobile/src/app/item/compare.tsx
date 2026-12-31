import { Redirect, useLocalSearchParams } from "expo-router";
import { CompareScreen } from "../../screens/item/CompareScreen";

export default function CompareRoute() {
  const { a, b } = useLocalSearchParams<{ a: string; b: string }>();
  if (typeof a !== "string" || typeof b !== "string" || !a || !b || a === b) return <Redirect href="/" />;
  return <CompareScreen key={`${a}/${b}`} a={a} b={b} />;
}
