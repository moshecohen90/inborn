import { useTranslation } from "react-i18next";
import { Icon } from "@inborn/ui";
import { useTheme } from "../../lib/theme";
import { Sheet, SheetItem } from "./Sheet";

interface Props {
  visible: boolean;
  onClose: () => void;
  onImport: () => void;
  /** Absent where nothing can read a photo's text (web, desktop). */
  onPhoto?: (source: "library" | "camera") => void;
}

/** The [+] sheet (§7.3): a photo, the camera, or a file for this chat. */
export function AttachSheet({ visible, onClose, onImport, onPhoto }: Props) {
  const theme = useTheme();
  const { t } = useTranslation();
  return (
    <Sheet visible={visible} onClose={onClose} title={t("chat.attach.title")} testID="attach-sheet">
      {onPhoto ? (
        <>
          <SheetItem testID="attach-photo" label={t("chat.attach.photo")} onPress={() => onPhoto("library")} trailing={<Icon name="image" size={18} color={theme.text2} />} />
          <SheetItem testID="attach-camera" label={t("chat.attach.camera")} onPress={() => onPhoto("camera")} trailing={<Icon name="camera" size={18} color={theme.text2} />} />
        </>
      ) : null}
      <SheetItem testID="attach-import" label={t("chat.attach.import")} hint={t("chat.attach.importHint")} onPress={onImport} trailing={<Icon name="upload" size={18} color={theme.text2} />} />
    </Sheet>
  );
}
