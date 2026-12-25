import { useEffect } from "react";
import { File, Paths } from "expo-file-system";
import { resetEngine } from "../../engine";
import { useAppServices } from "../../services/AppServices";
import { useVault, type VaultStore } from "../../vault";
import { DEV_AUTOINSTALL, DEV_VAULT_FILE, devBuild } from "../../vault/devFlags";
import { userTap } from "../../vault/intent";

/* Once per app run, not per visit to the screen. */
let autoInstallRan = false;

const devTap = (vault: VaultStore, id: string) => userTap(vault.model(id)?.bytes ?? 0);

function takeCommands(name: string): string[][] {
  const file = new File(Paths.document, name);
  if (!file.exists) return [];
  const lines = file.textSync().split("\n");
  file.delete();
  return lines.map((line) => line.trim().split(/\s+/));
}

/** Dev bundles only: the switches in vault/devFlags stand in for the taps an unattended phone cannot make. */
export function useDevModels(): void {
  const { vault } = useVault();
  const { modelChanged } = useAppServices();

  useEffect(() => {
    if (!DEV_AUTOINSTALL || !devBuild() || autoInstallRan) return;
    const id = DEV_AUTOINSTALL;
    autoInstallRan = true;
    void vault.ready().then(() => {
      if (vault.state(id).kind !== "ready") void vault.install(id, devTap(vault, id));
    });
  }, [vault]);

  useEffect(() => {
    const commandFile = DEV_VAULT_FILE;
    if (!commandFile || !devBuild()) return;
    const use = async (id: string) => {
      vault.setDefault(id);
      await resetEngine();
      modelChanged();
    };
    const timer = setInterval(() => {
      for (const [cmd, id] of takeCommands(commandFile)) {
        if (!id) continue;
        if (cmd === "install") void vault.install(id, devTap(vault, id));
        else if (cmd === "use") void use(id);
        else if (cmd === "remove") void vault.remove(id);
      }
    }, 1500);
    return () => clearInterval(timer);
  }, [vault, modelChanged]);
}
