import { useMemo, useState, useSyncExternalStore, type ReactNode } from "react";
import { Pressable, ScrollView, StyleSheet, Text, View, type ScrollViewProps } from "react-native";
import { useTranslation } from "react-i18next";
import { isPaper, leftOut, mergeItems, PAGE_MS, type NoteItem, type NoteKind, type Recording, type TranscriptLine } from "@inborn/core";
import { Icon, MIN_TOUCH, radius } from "@inborn/ui";
import { SheetItem } from "../../components/chat/Sheet";
import { NotSaved } from "../../components/shell/NotSaved";
import { MonoLabel } from "../../components/shell/primitives";
import { Sheet } from "../../components/shell/Sheet";
import { heldAction } from "../../lib/heldAction";
import { useSaving } from "../../lib/saving";
import { useTheme } from "../../lib/theme";
import { useContentMaxWidth } from "../../lib/useLayout";
import type { ItemPlayer } from "../../recordings/player";
import type { Written } from "../../recordings/service";
import { useType } from "../../services/type";
import { placeIn } from "../home/meta";
import { CheckTag } from "./CheckTag";
import { Quote } from "./Quote";

const ORDER: readonly NoteKind[] = ["task", "decision", "date", "point"];
/* Up to ten minutes everything worth knowing fits on the page anyway. */
const FOLD_MS = 10 * 60_000;
/* What a longer paper says besides stands in its text; here it stays one tap away. */
const FOLD_POINTS = 12;
const QUOTES = 2;
const LEFT_OUT_SHOWN = 5;

type Shown = Omit<NoteItem, "id"> & { id?: string };

interface Props {
  row: Recording;
  written: Written;
  player: ItemPlayer;
  top: ReactNode;
  end: ReactNode;
  onLine: (line: TranscriptLine) => void;
  onScroll: ScrollViewProps["onScroll"];
  onTick: (itemId: string, done: boolean) => Promise<unknown>;
  onDrop: (itemId: string) => Promise<unknown>;
  onRight: (itemId: string) => Promise<unknown>;
}

export const sectionKey = (paper: boolean, kind: NoteKind): string => `item.${paper ? "paper" : "section"}.${kind}s`;

/** What came of it, what to do and by when: of a talk each beside the sentence it was taken from, of a paper the sentence itself. */
export function Notes({ row, written, player, top, end, onLine, onScroll, onTick, onDrop, onRight }: Props) {
  const theme = useTheme();
  const type = useType();
  const maxWidth = useContentMaxWidth();
  const { t } = useTranslation();
  const paper = isPaper(row);
  const [unfolded, setUnfolded] = useState(false);
  const [chosen, setChosen] = useState<string | null>(null);
  const [allLeft, setAllLeft] = useState(false);
  const { failed, save, forget } = useSaving();
  const close = () => {
    setChosen(null);
    forget();
  };
  const { notes, draft, lines } = written;
  const items: Shown[] = useMemo(() => {
    const parts = draft?.parts ?? [];
    return notes?.items ?? (paper ? parts.flatMap((p) => p.items) : mergeItems(parts, row.language));
  }, [notes, draft, row.language, paper]);
  const byNo = useMemo(() => new Map(lines.map((l) => [l.no, l])), [lines]);
  /* A paper is read on its page; a talk is not heard again, so a passed-over dose or date must show by itself. */
  const left = useMemo(() => (paper || !notes ? [] : leftOut(lines, notes)), [paper, notes, lines]);
  const foldable = paper ? items.filter((i) => i.kind === "point").length > FOLD_POINTS : row.durationMs >= FOLD_MS;
  const onePage = paper && row.durationMs <= PAGE_MS;
  return (
    <ScrollView testID="item-notes" keyboardShouldPersistTaps="handled" onScroll={onScroll} scrollEventThrottle={100} contentContainerStyle={[styles.page, { maxWidth }]}>
      {top}
      {ORDER.map((kind) => {
        const own = items.filter((i) => i.kind === kind);
        if (!own.length) return null;
        const folds = kind === "point" && foldable;
        const open = !folds || unfolded;
        const label = t(sectionKey(paper, kind));
        return (
          <View key={kind} style={styles.section}>
            {folds ? (
              <Pressable testID="item-points" accessibilityRole="button" accessibilityState={{ expanded: open }} onPress={() => setUnfolded(!open)} style={styles.fold}>
                <MonoLabel>{`${label} · ${own.length}`}</MonoLabel>
                <Icon name={open ? "chevronDown" : "chevronRight"} size={16} color={theme.text3} />
              </Pressable>
            ) : (
              <MonoLabel>{label}</MonoLabel>
            )}
            {kind === "task" && !paper ? <Text style={[type.bodySmall, { color: theme.text2 }]}>{t("ask.voices")}</Text> : null}
            {open
              ? own.map((item) => (
                  <Note
                    key={item.id ?? `${kind}-${item.lines[0]}-${item.text}`}
                    item={item}
                    lines={item.lines.flatMap((no) => byNo.get(no) ?? []).slice(0, QUOTES)}
                    player={paper ? null : player}
                    place={(ms) => (onePage ? "" : placeIn(t, row, ms))}
                    onLine={onLine}
                    onTick={(id, done) => void save(() => onTick(id, done))}
                    onHold={(id) => {
                      forget();
                      setChosen(id);
                    }}
                  />
                ))
              : null}
          </View>
        );
      })}
      {left.length ? (
        <View testID="item-left-out" style={styles.section}>
          <MonoLabel>{t("item.section.leftOut")}</MonoLabel>
          {(allLeft ? left : left.slice(0, LEFT_OUT_SHOWN)).map((l) => (
            <PlayedQuote key={l.no} line={l} place={placeIn(t, row, l.startMs)} player={player} onLine={onLine} />
          ))}
          {!allLeft && left.length > LEFT_OUT_SHOWN ? (
            <Pressable testID="left-out-more" accessibilityRole="button" onPress={() => setAllLeft(true)} style={styles.fold}>
              <Text style={[type.bodySmall, { color: theme.text2 }]}>{t("item.section.more", { count: left.length - LEFT_OUT_SHOWN })}</Text>
            </Pressable>
          ) : null}
        </View>
      ) : null}
      {items.length ? <Text style={[type.caption, { color: theme.text3 }]}>{t(paper ? "item.paper.aiNotice" : "item.aiNotice")}</Text> : null}
      {end}
      <Sheet visible={chosen !== null} onClose={close} title={items.find((i) => i.id === chosen)?.text} testID="note-menu">
        {items.find((i) => i.id === chosen)?.check ? (
          <SheetItem testID="note-right" label={t("item.form.right")} onPress={() => void save(() => chosen && onRight(chosen), close)} />
        ) : null}
        <SheetItem testID="note-remove" label={t("item.removeNote")} danger onPress={() => void save(() => chosen && onDrop(chosen), close)} />
        <NotSaved shown={failed} />
      </Sheet>
    </ScrollView>
  );
}

interface NoteProps {
  item: Shown;
  lines: TranscriptLine[];
  /** Null on a paper: the note is the sentence, and there is nothing to hear. */
  player: ItemPlayer | null;
  place: (ms: number) => string;
  onLine: (line: TranscriptLine) => void;
  onTick: (itemId: string, done: boolean) => void;
  onHold: (itemId: string) => void;
}

function Note({ item, lines, player, place, onLine, onTick, onHold }: NoteProps) {
  const theme = useTheme();
  const type = useType();
  const { t } = useTranslation();
  const { id, done } = item;
  const first = lines[0];
  const hold = id ? () => onHold(id) : undefined;
  return (
    <View style={styles.note}>
      {item.kind === "task" && id ? (
        <Pressable testID={`tick-${id}`} accessibilityRole="checkbox" accessibilityLabel={item.text} accessibilityState={{ checked: !!done }} onPress={() => onTick(id, !done)} hitSlop={13} style={styles.tick}>
          <View style={[styles.box, { borderColor: done ? theme.ctaFill : theme.text3, backgroundColor: done ? theme.ctaFill : "transparent" }]}>{done ? <Icon name="check" size={14} color={theme.ctaText} /> : null}</View>
        </Pressable>
      ) : null}
      <View style={styles.said}>
        <Pressable accessibilityRole="button" disabled={!first} onPress={() => first && onLine(first)} onLongPress={hold} {...(hold && heldAction(t("item.removeNote"), hold))}>
          <Text style={[type.body, { color: done ? theme.text3 : theme.text }, done ? styles.done : null]}>{item.text}</Text>
        </Pressable>
        {item.check && id ? <CheckTag id={id} onPress={() => onHold(id)} /> : null}
        {player ? lines.map((l) => <PlayedQuote key={l.no} line={l} told={l.text === item.text} place={place(l.startMs)} player={player} onLine={onLine} />) : first && place(first.startMs) ? <Text style={[type.mono, { color: theme.text3 }]}>{place(first.startMs)}</Text> : null}
      </View>
    </View>
  );
}

/** A source sentence that lights up while the player is in it; `told`: the note above it already says it word for word. */
export function PlayedQuote({ line, told, place, player, onLine }: { line: TranscriptLine; told?: boolean; place: string; player: ItemPlayer; onLine: (line: TranscriptLine) => void }) {
  const active = useSyncExternalStore(player.subscribe, () => {
    const { playing, positionMs } = player.getState();
    return playing && positionMs >= line.startMs && positionMs < line.endMs;
  });
  return <Quote testID={`quote-${line.no}`} text={told ? null : line.text} place={place} active={active} onPress={() => onLine(line)} />;
}

const styles = StyleSheet.create({
  page: { width: "100%", alignSelf: "center", paddingHorizontal: 16, paddingTop: 12, paddingBottom: 24, gap: 24 },
  section: { gap: 14 },
  fold: { flexDirection: "row", alignItems: "center", gap: 6, minHeight: MIN_TOUCH },
  note: { flexDirection: "row", gap: 12 },
  tick: { paddingTop: 2 },
  box: { width: 22, height: 22, borderWidth: 1.5, borderRadius: radius.tag, alignItems: "center", justifyContent: "center" },
  said: { flex: 1, gap: 6 },
  done: { textDecorationLine: "line-through" },
});
