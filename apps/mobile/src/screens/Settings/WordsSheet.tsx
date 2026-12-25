import { useTranslation } from "react-i18next";
import type { LearnedWord } from "@inborn/core";
import { Sheet, SheetItem } from "../../components/chat/Sheet";

/** What Inborn was taught to write; a tap takes a word back. */
export function WordsSheet({ visible, onClose, words, onForget }: { visible: boolean; onClose: () => void; words: readonly LearnedWord[]; onForget: (word: LearnedWord) => void }) {
  const { t } = useTranslation();
  return (
    <Sheet visible={visible} onClose={onClose} title={t("settings.words")} testID="words-sheet">
      {words.map((w) => (
        <SheetItem key={w.heard} testID={`word-${w.heard}`} label={w.meant} hint={t("words.hint", { heard: w.heard })} onPress={() => onForget(w)} />
      ))}
    </Sheet>
  );
}
