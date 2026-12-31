import { useTranslation } from "react-i18next";
import { FORMS, FREE_DOCUMENTS, type Form, type FormId } from "@inborn/core";
import { Icon } from "@inborn/ui";
import { StyleSheet, Text, View } from "react-native";
import { Sheet, SheetItem } from "../../components/chat/Sheet";
import { MonoLabel } from "../../components/shell/primitives";
import { useTheme } from "../../lib/theme";
import { useEntitlement } from "../../licence";
import { useType } from "../../services/type";

type T = (key: string) => string;

/** What a form covers, in one line. */
export const formOutline = (t: T, form: Form): string => form.sections.map((s) => t(`form.${form.id}.${s.id}`)).join(" · ");

interface Props {
  visible: boolean;
  onClose: () => void;
  title: string;
  /** The profession whose forms come right after the ones for everyone. */
  lead: Form["group"] | null;
  /** Forms that are there already. */
  without?: readonly FormId[];
  /** Set where one of them is the standing choice; "clean" = no form. */
  chosen?: FormId | "clean" | null;
  onPick: (form: FormId) => void;
  onClean?: () => void;
}

/** The documents a dictation can be made into: for everyone first, then by profession. */
export function FormsSheet({ visible, onClose, title, lead, without = [], chosen, onPick, onClean }: Props) {
  const theme = useTheme();
  const type = useType();
  const { t } = useTranslation();
  const { can } = useEntitlement();
  const groups: Form["group"][] = lead === "medicine" ? ["everyone", "medicine", "law"] : ["everyone", "law", "medicine"];
  const mark = (id: FormId | "clean") => (chosen === id ? <Icon name="check" size={20} color={theme.sealed} /> : null);
  return (
    <Sheet visible={visible} onClose={onClose} title={title} testID="forms-sheet">
      {can("documents") ? null : (
        <Text testID="free-rule" style={[type.bodySmall, styles.rule, { color: theme.text2 }]}>
          {t("form.free.rule", { limit: FREE_DOCUMENTS })}
        </Text>
      )}
      {onClean ? <SheetItem testID="form-clean" label={t("form.clean")} hint={t("form.cleanHint")} trailing={mark("clean")} onPress={onClean} /> : null}
      {groups.map((group) => {
        const own = FORMS.filter((f) => f.group === group && !without.includes(f.id));
        if (!own.length) return null;
        return (
          <View key={group} style={styles.group}>
            <View style={styles.label}>
              <MonoLabel>{t(`form.group.${group}`)}</MonoLabel>
            </View>
            {own.map((f) => (
              <SheetItem key={f.id} testID={`pick-${f.id}`} label={t(`form.${f.id}`)} hint={formOutline(t, f)} trailing={mark(f.id)} onPress={() => onPick(f.id)} />
            ))}
          </View>
        );
      })}
    </Sheet>
  );
}

const styles = StyleSheet.create({
  rule: { paddingHorizontal: 12, paddingBottom: 4 },
  group: { paddingTop: 12 },
  label: { paddingHorizontal: 12 },
});
