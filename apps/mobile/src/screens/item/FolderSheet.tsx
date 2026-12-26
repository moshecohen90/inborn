import { useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import { Icon } from "@inborn/ui";
import { Sheet, SheetItem } from "../../components/chat/Sheet";
import { NotSaved } from "../../components/shell/NotSaved";
import { RenameField } from "../../components/shell/RenameField";
import { useSaving } from "../../lib/saving";
import { useTheme } from "../../lib/theme";
import { folderNamed } from "../../recordings/folders";
import { useType } from "../../services/type";

interface Props {
  visible: boolean;
  onClose: () => void;
  folders: readonly string[];
  /** Where the item is now; undefined where a folder is only opened, not filled. */
  chosen?: string | null;
  onPick: (folder: string | null) => unknown;
}

/** The client, the case or the person an item belongs to. */
export function FolderSheet({ visible, onClose, folders, chosen, onPick }: Props) {
  const theme = useTheme();
  const type = useType();
  const { t } = useTranslation();
  const [naming, setNaming] = useState(false);
  const { failed, save, forget } = useSaving();
  const fills = chosen !== undefined;
  const close = () => {
    onClose();
    setNaming(false);
    forget();
  };
  const pick = (folder: string | null) => void save(() => onPick(folder), close);
  const typing = fills && (naming || !folders.length);
  return (
    <Sheet visible={visible} onClose={close} title={t(typing ? "folder.new" : "folder.title")} testID="folder-sheet">
      {typing ? (
        <View style={styles.body}>
          <Text style={[type.body, { color: theme.text2 }]}>{t("folder.hint")}</Text>
          <RenameField
            testID="folder-name"
            label={t("folder.name")}
            value=""
            onCancel={close}
            onSave={async (name) => {
              await onPick(folderNamed(name, folders));
              close();
            }}
          />
        </View>
      ) : (
        <>
          {fills ? <SheetItem testID="folder-new" label={t("folder.new")} trailing={<Icon name="plus" size={20} color={theme.text2} />} onPress={() => setNaming(true)} /> : null}
          {folders.map((f) => (
            <SheetItem key={f} testID={`pick-folder-${f}`} label={f} trailing={f === chosen ? <Icon name="check" size={20} color={theme.accent} /> : null} onPress={() => pick(f)} />
          ))}
          {chosen ? <SheetItem testID="folder-none" label={t("folder.none")} onPress={() => pick(null)} /> : null}
          <NotSaved shown={failed} />
        </>
      )}
    </Sheet>
  );
}

const styles = StyleSheet.create({
  body: { paddingHorizontal: 12, paddingBottom: 8, gap: 12 },
});
