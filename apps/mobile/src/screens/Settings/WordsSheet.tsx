import { useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import type { LearnedWord } from "@inborn/core";
import { Sheet, SheetItem } from "../../components/chat/Sheet";
import { Button } from "../../components/shell/primitives";
import { useTheme } from "../../services/theme";
import { useType } from "../../services/type";

/** What Inborn was taught to write; a tap asks whether to take a word back. */
export function WordsSheet({ visible, onClose, words, onForget }: { visible: boolean; onClose: () => void; words: readonly LearnedWord[]; onForget: (word: LearnedWord) => void }) {
  const { t } = useTranslation();
  const { theme } = useTheme();
  const type = useType();
  const [asked, setAsked] = useState<LearnedWord | null>(null);
  const back = () => setAsked(null);
  const close = () => {
    back();
    onClose();
  };
  return (
    <Sheet visible={visible} onClose={close} title={asked ? t("words.forget.title", { meant: asked.meant }) : t("settings.words.list")} testID="words-sheet">
      {asked ? (
        <View style={styles.body}>
          <Text style={[type.body, { color: theme.text2 }]}>{t("words.forget.body", { heard: asked.heard })}</Text>
          <Button
            testID="word-forget-go"
            variant="danger"
            title={t("words.forget.go")}
            onPress={() => {
              onForget(asked);
              back();
            }}
          />
          <Button variant="link" title={t("chats.cancel")} onPress={back} />
        </View>
      ) : (
        words.map((w) => <SheetItem key={w.heard} testID={`word-${w.heard}`} label={w.meant} hint={t("words.hint", { heard: w.heard })} onPress={() => setAsked(w)} />)
      )}
    </Sheet>
  );
}

const styles = StyleSheet.create({
  body: { paddingHorizontal: 12, paddingBottom: 8, gap: 12 },
});
