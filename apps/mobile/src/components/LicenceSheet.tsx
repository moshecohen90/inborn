import { useEffect, useState } from "react";
import { FlatList, Linking, ScrollView, StyleSheet, Text } from "react-native";
import { useTranslation } from "react-i18next";
import { licenceText } from "@inborn/core";
import { liteRtLm } from "../../modules/litert-lm";
import { listClipping } from "../lib/listClipping";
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
  /** The package whose own licence and notices the app carries (`NOTICE.json`). */
  notices?: string;
}

/** One text of two million characters is more than a single `Text` can lay out. */
const ROW_LINES = 20;
const rowsOf = (text: string): string[] => {
  const lines = text.split("\n");
  return Array.from({ length: Math.ceil(lines.length / ROW_LINES) }, (_, i) => lines.slice(i * ROW_LINES, (i + 1) * ROW_LINES).join("\n"));
};

/** Null until it is read, and wherever the package is not part of the app. */
function usePackageNotice(name: string | undefined): string[] | null {
  const [read, setRead] = useState<{ name: string; rows: string[] } | null>(null);
  useEffect(() => {
    if (!name || !liteRtLm) return;
    let current = true;
    liteRtLm.notice(name).then(
      (text) => current && setRead({ name, rows: rowsOf(text) }),
      () => undefined,
    );
    return () => {
      current = false;
    };
  }, [name]);
  return read && read.name === name ? read.rows : null;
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
  const rows = usePackageNotice(subject?.notices);
  return (
    <Sheet visible={visible && subject !== null} onClose={onClose} title={subject ? t("licenses.sheet.title", { name: subject.name }) : ""} testID="licence-sheet" scroll={false}>
      <Text style={[type.mono, { color: theme.text3 }]}>{subject?.license}</Text>
      {rows ? (
        <FlatList
          {...listClipping}
          testID="licence-notices"
          style={styles.body}
          data={rows}
          keyExtractor={(_, i) => String(i)}
          renderItem={({ item }) => (
            <Text selectable style={[type.mono, { color: theme.text2 }]}>
              {item}
            </Text>
          )}
        />
      ) : text ? (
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
