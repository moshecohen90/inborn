import { Redirect } from "expo-router";

/** The old address of the model files; links to it in shortcuts and old notes land on the list in Storage. */
export default function VaultRoute() {
  return <Redirect href="/settings/storage" />;
}
