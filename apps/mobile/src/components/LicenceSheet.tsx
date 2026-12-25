import { Linking, ScrollView, StyleSheet, Text } from "react-native";
import { useTranslation } from "react-i18next";
import { licenceText } from "@inborn/core";
import { useTheme } from "../services/theme";
import { useType } from "../services/type";
import { Button } from "./shell/primitives";
import { Sheet } from "./shell/Sheet";

export interface LicenceSubject {
  /** What the licence covers, for the sheet title. */
  name: string;
  /** SPDX id or the licence's own name, as `NOTICE.json` spells it. */
  license: string;
  /** The component's copyright line; MIT needs it, Apache-2.0 ignores it. */
  attribution?: string;
  licenseUrl?: string;
}

/**
 * F54 · the full licence text, read on the device with no network (§11.4, §11.5 item 5). A licence we ship no
 * text for offers its link instead, which is the only honest thing a plane-mode app can do for it.
 */
export function LicenceSheet({ visible, subject, onClose }: { visible: boolean; subject: LicenceSubject | null; onClose: () => void }) {
  const { t } = useTranslation();
  const { theme } = useTheme();
  const type = useType();
  const text = subject ? licenceText(subject.license, subject.attribution) : null;
  return (
    <Sheet visible={visible && subject !== null} onClose={onClose} title={subject ? t("licenses.sheet.title", { name: subject.name }) : ""} testID="licence-sheet" scroll={false}>
      <Text style={[type.mono, { color: theme.text3 }]}>{subject?.license}</Text>
      {text ? (
        <ScrollView style={styles.body}>
          <Text testID="licence-text" selectable style={[type.mono, { color: theme.text2 }]}>
            {text}
          </Text>
        </ScrollView>
      ) : (
        <Text testID="licence-no-text" style={[type.bodySmall, { color: theme.text2 }]}>
          {t("licenses.sheet.noText")}
        </Text>
      )}
      {subject?.licenseUrl ? <Button title={t("licenses.sheet.open")} variant="link" onPress={() => void Linking.openURL(subject.licenseUrl!)} /> : null}
      <Button title={t("vault.close")} variant="secondary" onPress={onClose} />
    </Sheet>
  );
}

const styles = StyleSheet.create({ body: { flexGrow: 0, maxHeight: 320 } });
