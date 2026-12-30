import { useState } from "react";
import { Text } from "react-native";
import { useTranslation } from "react-i18next";
import type { LearnedWord } from "@inborn/core";
import { Button } from "../../components/shell/primitives";
import { Sheet } from "../../components/shell/Sheet";
import { useTheme } from "../../lib/theme";
import { useType } from "../../services/type";

/** The same word put right a second time: whether Inborn should write it that way by itself. */
export function WordSheet({ word, onAlways, onHere }: { word: LearnedWord | null; onAlways: (word: LearnedWord) => void; onHere: (word: LearnedWord) => void }) {
  const theme = useTheme();
  const type = useType();
  const { t } = useTranslation();
  /* The words stay on the sheet while it slides away. */
  const [shown, setShown] = useState(word);
  if (word && word !== shown) setShown(word);
  if (!shown) return null;
  const words = { heard: shown.heard, meant: shown.meant };
  return (
    <Sheet visible={word !== null} onClose={() => onHere(shown)} title={t("words.ask.title", words)} testID="word-sheet">
      <Text style={[type.body, { color: theme.text2 }]}>{t("words.ask.body", words)}</Text>
      <Button testID="word-always" title={t("words.always")} onPress={() => onAlways(shown)} />
      <Button testID="word-here" variant="link" title={t("words.here")} onPress={() => onHere(shown)} />
    </Sheet>
  );
}
