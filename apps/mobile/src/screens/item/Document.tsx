import { useMemo, useState, type ReactNode } from "react";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import { formOf, isDictated, UNPLACED, type FormItem, type Recording, type RecordingForm, type TranscriptLine } from "@inborn/core";
import { radius } from "@inborn/ui";
import { SheetItem } from "../../components/chat/Sheet";
import { NotSaved } from "../../components/shell/NotSaved";
import { RenameField } from "../../components/shell/RenameField";
import { MonoLabel } from "../../components/shell/primitives";
import { Sheet } from "../../components/shell/Sheet";
import { useSaving } from "../../lib/saving";
import { useTheme } from "../../lib/theme";
import { useContentMaxWidth } from "../../lib/useLayout";
import type { ItemPlayer } from "../../recordings/player";
import { useType } from "../../services/type";
import { placeIn } from "../home/meta";
import { PlayedQuote } from "./Notes";

const QUOTES = 2;

type Change = { section?: string; text?: string } | null;

interface Props {
  row: Recording;
  form: RecordingForm;
  lines: readonly TranscriptLine[];
  player: ItemPlayer;
  top: ReactNode;
  end: ReactNode;
  onLine: (line: TranscriptLine) => void;
  /** null takes the sentence out. */
  onEdit: (itemId: string, change: Change) => Promise<unknown>;
}

export const formSectionKey = (form: string, section: string): string => (section === UNPLACED ? "form.other" : `form.${form}.${section}`);

/** What was said, under the headings of the document it was made into: a draft to check against the sound. */
export function Document({ row, form, lines, player, top, end, onLine, onEdit }: Props) {
  const theme = useTheme();
  const type = useType();
  const maxWidth = useContentMaxWidth();
  const { t } = useTranslation();
  const [chosen, setChosen] = useState<string | null>(null);
  const [writing, setWriting] = useState(false);
  const { failed, save, forget } = useSaving();
  const byNo = useMemo(() => new Map(lines.map((l) => [l.no, l])), [lines]);
  const dictated = isDictated(row);
  const names = [...(formOf(form.form)?.sections.map((s) => s.id) ?? []), UNPLACED];
  const held = form.items.find((i) => i.id === chosen);
  const close = () => {
    setChosen(null);
    setWriting(false);
    forget();
  };
  const write = (change: Change) => held && onEdit(held.id, change);
  const edit = (change: Change) => void save(() => write(change), close);
  const quotes = (i: FormItem): TranscriptLine[] => {
    const said = i.lines.flatMap((no) => byNo.get(no) ?? []);
    return dictated ? said.filter((l) => i.check && l.text !== i.text) : said.slice(0, QUOTES);
  };
  return (
    <ScrollView testID="item-document" contentContainerStyle={[styles.page, { maxWidth }]}>
      {top}
      {form.coveredMs > 0 ? (
        <>
          <View style={styles.notice}>
            <Text style={[type.bodySmall, { color: theme.text }]}>{t(dictated ? "item.form.review" : "item.form.reviewTalk")}</Text>
            <Text style={[type.caption, { color: theme.text2 }]}>{t("item.form.hint")}</Text>
          </View>
          {names.map((section) => {
            const own = form.items.filter((i) => i.section === section);
            if (!own.length && section === UNPLACED) return null;
            return (
              <View key={section} testID={`section-${section}`} style={styles.section}>
                <MonoLabel>{t(formSectionKey(form.form, section))}</MonoLabel>
                {own.length ? null : <Text style={[type.bodySmall, { color: theme.text3 }]}>{t("item.form.empty")}</Text>}
                {own.map((i) => {
                  const first = byNo.get(i.lines[0] ?? -1);
                  return (
                    <View key={i.id} style={styles.item}>
                      <Pressable testID={`form-${i.id}`} accessibilityRole="button" accessibilityHint={t("item.form.hint")} onPress={() => first && onLine(first)} onLongPress={() => setChosen(i.id)} style={({ pressed }) => (pressed ? { backgroundColor: theme.surface2 } : null)}>
                        <Text style={[type.body, { color: theme.text }]}>{i.text}</Text>
                      </Pressable>
                      {i.check ? (
                        <Pressable testID={`check-${i.id}`} accessibilityRole="button" hitSlop={12} onPress={() => setChosen(i.id)} style={[styles.check, { borderColor: theme.accent }]}>
                          <Text style={[type.caption, { color: theme.accent }]}>{t("item.form.check")}</Text>
                        </Pressable>
                      ) : null}
                      {quotes(i).map((l) => (
                        <PlayedQuote key={l.no} line={l} place={placeIn(t, row, l.startMs)} player={player} onLine={onLine} />
                      ))}
                    </View>
                  );
                })}
              </View>
            );
          })}
          {dictated ? null : <Text style={[type.caption, { color: theme.text3 }]}>{t("item.aiNotice")}</Text>}
        </>
      ) : null}
      {end}
      <Sheet visible={!!held} onClose={close} title={writing ? t("item.editLine") : held?.text} testID="form-menu">
        {held && writing ? <RenameField testID="form-text" multiline value={held.text} onCancel={close} onSave={(text) => write({ text })?.then(close)} /> : null}
        {held && !writing ? (
          <>
            {held.check ? <SheetItem testID="form-right" label={t("item.form.right")} onPress={() => edit({ text: held.text })} /> : null}
            <SheetItem testID="form-correct" label={t("item.editLine")} onPress={() => setWriting(true)} />
            {names
              .filter((s) => s !== held.section && s !== UNPLACED)
              .map((s) => (
                <SheetItem key={s} testID={`move-${s}`} label={t("item.form.move", { section: t(formSectionKey(form.form, s)) })} onPress={() => edit({ section: s })} />
              ))}
            <SheetItem testID="form-take-out" label={t("item.takeOut")} danger onPress={() => edit(null)} />
            <NotSaved shown={failed} />
          </>
        ) : null}
      </Sheet>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  page: { width: "100%", alignSelf: "center", paddingHorizontal: 16, paddingBottom: 24, gap: 24 },
  notice: { gap: 4 },
  section: { gap: 10 },
  item: { gap: 6 },
  check: { alignSelf: "flex-start", borderWidth: 1, borderRadius: radius.tag, paddingHorizontal: 6, paddingVertical: 1 },
});
