import { useMemo, useState } from "react";
import { StyleSheet, Text, TextInput, View } from "react-native";
import { useRouter } from "expo-router";
import { useTranslation } from "react-i18next";
import { Icon } from "@inborn/ui";
import type { Recording } from "@inborn/core";
import { Sheet, SheetItem } from "../../components/chat/Sheet";
import { shape } from "../../components/chat/styles";
import { PremiumTag } from "../../components/shell/PremiumTag";
import { readsPhotos } from "../../documents/extract";
import { afterSheetClose } from "../../lib/sheetHandover";
import { useTheme } from "../../lib/theme";
import { openPaywall } from "../../licence";
import type { RecordingsService, RecordingsState } from "../../recordings/service";
import { oneLine, useType } from "../../services/type";
import { rowMeta } from "../home/meta";
import type { PaperFlow } from "../home/usePaper";
import { inOrder, MANY, named, othersOf } from "./compared";

interface Props {
  visible: boolean;
  onClose: () => void;
  service: RecordingsService;
  state: RecordingsState;
  row: Recording;
  /** The way in for a version that is not in Inborn yet. */
  flow: PaperFlow;
}

/** Which other version a paper is compared with. */
export function CompareSheet({ visible, onClose, service, state, row, flow }: Props) {
  const theme = useTheme();
  const type = useType();
  const router = useRouter();
  const { t, i18n } = useTranslation();
  const [query, setQuery] = useState("");
  const others = useMemo(() => othersOf(row, state.recordings), [row, state.recordings]);
  const found = query.trim() ? named(others, query) : others;
  const close = () => {
    onClose();
    setQuery("");
  };
  /* Said before a file is picked and read, not after. */
  const go = (allowed: boolean, run: () => void) => () => {
    close();
    afterSheetClose(allowed ? run : () => openPaywall("compare"));
  };
  const more = service.comparisonsLeft() !== 0;
  const add = (icon: "file" | "camera") => (more ? <Icon name={icon} size={20} color={theme.text2} /> : <PremiumTag />);
  return (
    <Sheet visible={visible} onClose={close} title={t("item.menu.compare")} testID="compare-sheet">
      <SheetItem testID="compare-file" label={t("home.openFile")} trailing={add("file")} onPress={go(more, () => void flow.open())} />
      {readsPhotos() ? <SheetItem testID="compare-scan" label={t("home.scan")} trailing={add("camera")} onPress={go(more, flow.scan)} /> : null}
      {others.length > MANY ? (
        <View style={styles.search}>
          <TextInput
            testID="compare-find"
            value={query}
            onChangeText={setQuery}
            placeholder={t("chats.search")}
            placeholderTextColor={theme.text3}
            accessibilityLabel={t("chats.search")}
            clearButtonMode="while-editing"
            autoCorrect={false}
            style={[shape.field, type.body, oneLine, { backgroundColor: theme.well, borderColor: theme.border, color: theme.text }]}
          />
        </View>
      ) : null}
      {found.map((r) => {
        const allowed = service.mayCompare(row.id, r.id);
        return <SheetItem key={r.id} testID={`compare-with-${r.id}`} label={r.title} hint={rowMeta(t, i18n.language, r, state, r.folder === row.folder)} trailing={allowed ? null : <PremiumTag />} onPress={go(allowed, () => router.push({ pathname: "/item/compare", params: inOrder(row, r) }))} />;
      })}
      {found.length || !others.length ? null : <Text style={[type.body, styles.none, { color: theme.text2 }]}>{t("chats.noResults")}</Text>}
    </Sheet>
  );
}

const styles = StyleSheet.create({
  search: { paddingHorizontal: 12, paddingVertical: 8 },
  none: { paddingHorizontal: 12, paddingVertical: 12 },
});
