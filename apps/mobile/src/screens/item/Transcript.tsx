import { memo, useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import { FlatList, StyleSheet, Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import { isPaper, lineAt, paperText, paragraphs, type Recording, type TranscriptLine } from "@inborn/core";
import { RenameField } from "../../components/shell/RenameField";
import { MonoLabel } from "../../components/shell/primitives";
import { Sheet } from "../../components/shell/Sheet";
import { listClipping } from "../../lib/listClipping";
import { useTheme } from "../../lib/theme";
import { useContentMaxWidth } from "../../lib/useLayout";
import type { ItemPlayer } from "../../recordings/player";
import { useType } from "../../services/type";
import { placeIn } from "../home/meta";

const PAUSE_MS = 2000;
const BLOCK_MS = 30_000;

export interface TextBlock {
  key: string;
  /** Where it begins; a page is named once. */
  place: string | null;
  lines: TranscriptLine[];
}

/** The text as it is read: a talk in stretches of half a minute, a paper as its paragraphs stand on it. */
export function textBlocks(row: Recording, lines: readonly TranscriptLine[], place: (ms: number) => string): TextBlock[] {
  if (!isPaper(row)) return paragraphs(lines, PAUSE_MS, BLOCK_MS).map((p) => ({ key: String(p.lines[0]!.no), place: place(p.startMs), lines: p.lines }));
  return paperText(lines).map((p, i, all) => ({ key: String(p.lines[0]!.no), place: p.page === all[i - 1]?.page ? null : place(p.lines[0]!.startMs), lines: p.lines }));
}

interface Props {
  row: Recording;
  lines: TranscriptLine[];
  player: ItemPlayer;
  /** The line a note or a search result led to; on a paper there is no player to show it. */
  marked: number | null;
  top: ReactNode;
  end: ReactNode;
  onLine: (line: TranscriptLine) => void;
  onCorrect: (no: number, text: string) => void;
}

/** Every word, in step with the sound: a tap on a sentence plays it, a long press puts it right. */
export function Transcript({ row, lines, player, marked, top, end, onLine, onCorrect }: Props) {
  const { t } = useTranslation();
  const maxWidth = useContentMaxWidth();
  const list = useRef<FlatList<TextBlock>>(null);
  const follow = useRef(true);
  const [editing, setEditing] = useState<TranscriptLine | null>(null);
  const blocks = useMemo(() => textBlocks(row, lines, (ms) => placeIn(t, row, ms)), [row, lines, t]);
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
      onLine(line);
    },
    [onLine],
  );
  const renderItem = useCallback(({ item, index }: { item: TextBlock; index: number }) => <Block block={item} active={index === at ? active : null} onLine={play} onEdit={setEditing} />, [at, active, play]);
  return (
    <>
      <FlatList
        {...listClipping}
        ref={list}
        testID="item-text"
        data={blocks}
        keyExtractor={(b) => b.key}
        ListHeaderComponent={<View style={styles.top}>{top}</View>}
        ListFooterComponent={<View style={styles.end}>{end}</View>}
        renderItem={renderItem}
        onScrollBeginDrag={() => (follow.current = false)}
        onScrollToIndexFailed={({ index, averageItemLength }) => {
          /* The blocks in between have no height yet: jump near it, then land on it. */
          list.current?.scrollToOffset({ offset: averageItemLength * index, animated: false });
          requestAnimationFrame(() => list.current?.scrollToIndex({ index, viewOffset: 60, animated: false }));
        }}
        contentContainerStyle={[styles.page, { maxWidth }]}
      />
      <Sheet visible={editing !== null} onClose={() => setEditing(null)} title={t("item.editLine")} testID="line-edit">
        {editing ? (
          <RenameField
            testID="line-text"
            multiline
            value={editing.text}
            onCancel={() => setEditing(null)}
            onSave={(text) => {
              onCorrect(editing.no, text);
              setEditing(null);
            }}
          />
        ) : null}
      </Sheet>
    </>
  );
}

/* These scripts write no space between sentences. */
const NO_SPACE = /[぀-ヿ一-鿿]$/u;

const Block = memo(function Block({ block, active, onLine, onEdit }: { block: TextBlock; active: number | null; onLine: (line: TranscriptLine) => void; onEdit: (line: TranscriptLine) => void }) {
  const theme = useTheme();
  const type = useType();
  return (
    <View style={styles.block}>
      {block.place ? <MonoLabel>{block.place}</MonoLabel> : null}
      <Text style={[type.body, { color: theme.text }]}>
        {block.lines.map((l) => (
          <Text key={l.no} testID={`line-${l.no}`} onPress={() => onLine(l)} onLongPress={() => onEdit(l)} style={l.no === active ? { backgroundColor: theme.surface2, color: theme.accent } : null}>
            {NO_SPACE.test(l.text) || /[。！？]$/u.test(l.text) ? l.text : `${l.text} `}
          </Text>
        ))}
      </Text>
    </View>
  );
});

const styles = StyleSheet.create({
  page: { width: "100%", alignSelf: "center", paddingHorizontal: 16, paddingBottom: 24 },
  top: { gap: 24, paddingBottom: 24 },
  end: { gap: 16 },
  block: { gap: 4, paddingBottom: 18 },
});
