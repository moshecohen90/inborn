import { memo, useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import { FlatList, Pressable, StyleSheet, Text, View, type ScrollViewProps } from "react-native";
import { useTranslation } from "react-i18next";
import { lineAt, pageAt, type Recording, type TranscriptLine } from "@inborn/core";
import { SheetItem } from "../../components/chat/Sheet";
import { NotSaved } from "../../components/shell/NotSaved";
import { RenameField } from "../../components/shell/RenameField";
import { MonoLabel } from "../../components/shell/primitives";
import { Sheet } from "../../components/shell/Sheet";
import { heldAction } from "../../lib/heldAction";
import { listClipping } from "../../lib/listClipping";
import { useSaving } from "../../lib/saving";
import { useTheme } from "../../lib/theme";
import { useContentMaxWidth } from "../../lib/useLayout";
import type { ItemPlayer } from "../../recordings/player";
import { useType } from "../../services/type";
import { placeIn } from "../home/meta";
import { textBlocks, type TextBlock } from "./textBlocks";

interface Props {
  row: Recording;
  lines: TranscriptLine[];
  player: ItemPlayer;
  /** The line a note or a search result led to; on a paper there is no player to show it. */
  marked: number | null;
  top: ReactNode;
  end: ReactNode;
  onLine: (line: TranscriptLine) => void;
  onScroll: ScrollViewProps["onScroll"];
  /** Left out where the text is only to be read. */
  onCorrect?: (no: number, text: string) => Promise<unknown>;
  /** The clean text of a dictation: no minutes, doubtful sentences underlined, and any sentence can be taken out. */
  onStrike?: (no: number) => Promise<unknown>;
  /** A paper: which of its pages there is a picture of, and the way to it. */
  pages?: ItemPages;
  /** Somebody is at work in this text: what arrives now must not take it off the screen. */
  onUse?: () => void;
}

export interface ItemPages {
  /** Those no word could be read on. */
  unread: readonly number[];
  shown(page: number): boolean;
  open(page: number): void;
}

/** Every word, in step with the sound: a tap on a sentence plays it or shows it on its page, a long press puts it right. */
export function Transcript({ row, lines, player, marked, top, end, onLine, onScroll, onCorrect, onStrike, pages, onUse }: Props) {
  const { t } = useTranslation();
  const theme = useTheme();
  const type = useType();
  const prose = !!onStrike;
  const maxWidth = useContentMaxWidth();
  const list = useRef<FlatList<TextBlock>>(null);
  const follow = useRef(true);
  const [editing, setEditing] = useState<TranscriptLine | null>(null);
  const { failed, save, forget } = useSaving();
  /* The text can be written out anew while a sentence is open; its number then stands for another one. */
  const still = (line: TranscriptLine) => {
    if (!onCorrect || !lines.some((l) => l.no === line.no && l.text === line.text)) throw new Error("the sentence is not there any more");
  };
  const close = () => {
    setEditing(null);
    forget();
  };
  const blocks = useMemo(() => textBlocks(row, lines, (ms) => placeIn(t, row, ms), prose, pages?.unread), [row, lines, t, prose, pages]);
  const playing = useSyncExternalStore(player.subscribe, () => player.getState().playing);
  const heard = useSyncExternalStore(player.subscribe, () => {
    const { playing: on, positionMs } = player.getState();
    return on || positionMs > 0 ? (lineAt(lines, positionMs)?.no ?? null) : null;
  });
  const active = heard ?? marked;
  const at = active === null ? -1 : blocks.findIndex((b) => b.lines.some((l) => l.no === active));

  useEffect(() => {
    if (playing) follow.current = true;
  }, [playing]);
  useEffect(() => {
    if (at >= 0 && follow.current) list.current?.scrollToIndex({ index: at, viewOffset: 60, animated: true });
  }, [at]);

  const play = useCallback(
    (line: TranscriptLine) => {
      follow.current = true;
      onUse?.();
      onLine(line);
    },
    [onLine, onUse],
  );
  const edit = useCallback(
    (line: TranscriptLine) => {
      onUse?.();
      setEditing(line);
    },
    [onUse],
  );
  const renderItem = useCallback(({ item, index }: { item: TextBlock; index: number }) => <Block block={item} active={index === at ? active : null} prose={prose} pages={pages} onLine={play} onEdit={onCorrect ? edit : undefined} />, [at, active, prose, pages, play, edit, !onCorrect]);
  return (
    <>
      <FlatList
        keyboardShouldPersistTaps="handled"
        {...listClipping}
        ref={list}
        testID="item-text"
        data={blocks}
        keyExtractor={(b) => b.key}
        ListHeaderComponent={
          <View style={styles.top}>
            {top}
            {prose && onCorrect && row.audio && lines.length ? <Text style={[type.bodySmall, { color: theme.text2 }]}>{t("item.clean.hint")}</Text> : null}
            {prose && lines.some((l) => l.check) ? <Text style={[type.bodySmall, { color: theme.text2 }]}>{t("item.clean.check")}</Text> : null}
            {pages && lines.some((l) => pages.shown(pageAt(l.startMs))) ? <Text style={[type.caption, { color: theme.text2 }]}>{t("item.page.tip")}</Text> : null}
          </View>
        }
        ListFooterComponent={<View style={styles.end}>{end}</View>}
        renderItem={renderItem}
        onScroll={onScroll}
        scrollEventThrottle={100}
        onScrollBeginDrag={() => {
          follow.current = false;
          onUse?.();
        }}
        onScrollToIndexFailed={({ index, averageItemLength }) => {
          /* The blocks in between have no height yet: jump near it, then land on it. */
          list.current?.scrollToOffset({ offset: averageItemLength * index, animated: false });
          requestAnimationFrame(() => list.current?.scrollToIndex({ index, viewOffset: 60, animated: false }));
        }}
        contentContainerStyle={[styles.page, { maxWidth }]}
      />
      <Sheet visible={editing !== null} onClose={close} title={t("item.editLine")} testID="line-edit">
        {editing ? (
          <RenameField
            testID="line-text"
            multiline
            of={editing.no}
            value={editing.text}
            onCancel={close}
            onSave={async (text) => {
              still(editing);
              await onCorrect?.(editing.no, text);
              close();
            }}
          />
        ) : null}
        {editing?.check && onStrike ? (
          <SheetItem
            testID="line-right"
            label={t("item.form.right")}
            onPress={() =>
              void save(async () => {
                still(editing);
                await onCorrect?.(editing.no, editing.text);
              }, close)
            }
          />
        ) : null}
        {editing && onStrike ? (
          <SheetItem
            testID="line-strike"
            label={t("item.takeOut")}
            danger
            onPress={() =>
              void save(() => {
                still(editing);
                return onStrike(editing.no);
              }, close)
            }
          />
        ) : null}
        <NotSaved shown={failed} />
      </Sheet>
    </>
  );
}

/* These scripts write no space between sentences. */
const NO_SPACE = /[぀-ヿ一-鿿]$/u;

interface BlockProps {
  block: TextBlock;
  active: number | null;
  prose: boolean;
  pages?: ItemPages;
  onLine: (line: TranscriptLine) => void;
  onEdit?: (line: TranscriptLine) => void;
}

const Block = memo(function Block({ block, active, prose, pages, onLine, onEdit }: BlockProps) {
  const { t } = useTranslation();
  const theme = useTheme();
  const type = useType();
  const page = block.page ?? pageAt(block.lines[0]!.startMs);
  return (
    <View style={styles.block}>
      {block.place ? (
        <View style={styles.place}>
          <MonoLabel>{block.place}</MonoLabel>
          {pages?.shown(page) ? (
            <Pressable testID={`show-page-${page}`} accessibilityRole="button" hitSlop={12} onPress={() => pages.open(page)}>
              <Text style={[type.caption, { color: theme.accent }]}>{t("item.page.show")}</Text>
            </Pressable>
          ) : null}
        </View>
      ) : null}
      {block.lines.length ? null : <Text style={[type.body, { color: theme.text2 }]}>{t("scan.blank.title")}</Text>}
      <Text style={[type.body, { color: theme.text }]}>
        {block.lines.map((l) => (
          <Text
            key={l.no}
            testID={`line-${l.no}`}
            onPress={() => onLine(l)}
            onLongPress={onEdit && (() => onEdit(l))}
            {...(onEdit && heldAction(t("item.editLine"), () => onEdit(l)))}
            style={[prose && l.check ? styles.check : null, l.no === active ? { backgroundColor: theme.surface2, color: theme.accent } : null]}
          >
            {NO_SPACE.test(l.text) || /[。！？]$/u.test(l.text) ? l.text : `${l.text} `}
          </Text>
        ))}
      </Text>
    </View>
  );
});

const styles = StyleSheet.create({
  page: { width: "100%", alignSelf: "center", paddingHorizontal: 16, paddingTop: 12, paddingBottom: 24 },
  top: { gap: 24, paddingBottom: 24 },
  end: { gap: 16 },
  block: { gap: 4, paddingBottom: 18 },
  place: { flexDirection: "row", alignItems: "center", gap: 12 },
  check: { textDecorationLine: "underline" },
});
