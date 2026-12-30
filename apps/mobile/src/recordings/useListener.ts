import { useVault } from "../vault/hooks";
import { fileView, type FileView } from "./fileView";
import { listenerFor } from "./speechModels";

/** The better listener for this language while it is not on the phone; null when it is, or cannot be had here. */
export function useListener(language: string | null): FileView | null {
  const { vault } = useVault();
  if (!language) return null;
  const id = listenerFor(language);
  const model = vault.offered().find((m) => m.id === id);
  if (!model || vault.locate(id) || (vault.state(id).kind === "not-installed" && !vault.canDeliver(id))) return null;
  return fileView(vault, model);
}
