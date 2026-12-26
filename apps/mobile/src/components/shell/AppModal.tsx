import { useCallback, useEffect, useState } from "react";
import { Modal, type ModalProps, type NativeSyntheticEvent } from "react-native";
import { useEarlyEscape } from "../../lib/earlyEscape";
import { SheetDrafts, useModalGuard } from "../../lib/modalGuard";

export type AppModalProps = ModalProps & {
  onRequestClose: () => void;
  /** A new number presents the native window again. */
  attempt?: number;
};

/** Every modal in the app goes through here (lint-enforced): Esc closes it on the web from its first frame (F396, F401), and none stands above the lock. */
export function AppModal({ attempt, children, ...props }: AppModalProps) {
  const { visible: open = true, onRequestClose, onShow } = props;
  const { held, cover } = useModalGuard();
  const visible = open && !held;
  const [drafts] = useState(() => new Map<string, string>());
  const escapeShown = useEarlyEscape(visible, onRequestClose);
  const shown = useCallback(
    (e: NativeSyntheticEvent<unknown>) => {
      escapeShown();
      onShow?.(e);
    },
    [escapeShown, onShow],
  );
  useEffect(() => {
    if (!open) drafts.clear();
  }, [open, drafts]);
  return (
    <Modal key={attempt} {...props} visible={visible} animationType={held ? "none" : props.animationType} onShow={shown}>
      <SheetDrafts.Provider value={drafts}>{children}</SheetDrafts.Provider>
      {cover}
    </Modal>
  );
}
