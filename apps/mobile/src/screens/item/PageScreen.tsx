import { useEffect, useRef, useState } from "react";
import { ActivityIndicator, StyleSheet, Text, View } from "react-native";
import { Redirect } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useTranslation } from "react-i18next";
import { findOnPage, isPaper, PAGE_MS, pageAt, pageSource, type Recording, type TextPiece, type TranscriptLine } from "@inborn/core";
import { Button } from "../../components/shell/primitives";
import { RenameField } from "../../components/shell/RenameField";
import { Header } from "../../components/shell/Screen";
import { useKeyboardLift } from "../../lib/keyboard";
import { SheetDrafts } from "../../lib/modalGuard";
import { useTheme } from "../../lib/theme";
import { useContentMaxWidth } from "../../lib/useLayout";
import { openPage, type PagePicture } from "../../recordings/pagePicture";
import type { RecordingsService, Written } from "../../recordings/service";
import { useItem } from "../../recordings/useItem";
import { useType } from "../../services/type";
import { HeaderButton } from "./HeaderButton";
import { ReadFailed } from "./ReadFailed";
import { Zoom } from "./Zoom";

interface Props {
  id: string;
  page: number;
  /** The sentence it was opened for. */
  line: number | null;
}

/** A page as it was photographed, with one sentence of its text beside it: the way to check a number that was read from paper. */
export function PageScreen(props: Props) {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const { service, state, row, written, failed, retry } = useItem(props.id);
  if (!service || (state && (!row || !isPaper(row)))) return <Redirect href="/" />;
  if (!row || !written)
    return (
      <View style={[styles.flex, { backgroundColor: theme.bg, paddingTop: insets.top }]}>
        {row && failed ? (
          <>
            <Header title={row.title} />
            <View style={styles.unread}>
              <ReadFailed onRetry={retry} />
            </View>
          </>
        ) : null}
      </View>
    );
  return <Pages {...props} service={service} row={row} written={written} />;
}

function Pages({ service, row, written, page: first, line: no }: Props & { service: RecordingsService; row: Recording; written: Written }) {
  const theme = useTheme();
  const type = useType();
  const insets = useSafeAreaInsets();
  const lift = useKeyboardLift();
  const maxWidth = useContentMaxWidth();
  const { t } = useTranslation();
  const [page, setPage] = useState(first);
  const [editing, setEditing] = useState<TranscriptLine | null>(null);
  const [drafts] = useState(() => new Map<string, string>());
  const pages = Math.max(1, Math.round(row.durationMs / PAGE_MS));
  const lines = written.lines.filter((l) => pageAt(l.startMs) === page);
  const line = lines.find((l) => l.no === no) ?? null;
  const { picture, failed } = usePagePicture(service, written, page);
  const { found, looking } = useFound(picture, lines, line);
  const turn = (to: number) => {
    setEditing(null);
    setPage(to);
  };
  const state = failed ? t("item.page.failed") : !line || editing ? null : looking ? t("item.page.looking") : found.length ? null : t("item.page.notFound");

  return (
    <View testID="page" style={[styles.flex, { backgroundColor: theme.bg, paddingTop: insets.top, paddingBottom: lift }]}>
      <Header
        title={pages > 1 ? t("item.page.of", { page, pages }) : row.title}
        end={
          pages > 1 ? (
            <>
              <HeaderButton testID="page-previous" icon="chevronLeft" label={t("a11y.previousPage")} disabled={page <= 1} onPress={() => turn(page - 1)} />
              <HeaderButton testID="page-next" icon="chevronRight" label={t("a11y.nextPage")} disabled={page >= pages} onPress={() => turn(page + 1)} />
            </>
          ) : undefined
        }
      />
      {picture ? (
        <Zoom key={picture.uri} uri={picture.uri} ratio={picture.ratio} found={found} label={t("item.page.picture", { page })} />
      ) : (
        <View style={[styles.flex, styles.waiting, { backgroundColor: theme.well }]}>{failed ? null : <ActivityIndicator color={theme.text2} />}</View>
      )}
      {line || state ? (
        <View style={[styles.panel, { borderTopColor: theme.border, paddingBottom: (lift ? 0 : insets.bottom) + 12 }]}>
          <View style={[styles.column, { maxWidth }]}>
            {line && editing ? (
              <SheetDrafts.Provider value={drafts}>
                <RenameField
                  testID="page-line-text"
                  multiline
                  of={editing.no}
                  value={editing.text}
                  onCancel={() => setEditing(null)}
                  onSave={async (text) => {
                    if (line.no !== editing.no || line.text !== editing.text) throw new Error("the sentence is not there any more");
                    await service.correct(row.id, line.no, text);
                    setEditing(null);
                  }}
                />
              </SheetDrafts.Provider>
            ) : line ? (
              <Text testID="page-line" selectable style={[type.body, { color: theme.text }]}>
                {line.text}
              </Text>
            ) : null}
            {state ? (
              <Text testID="page-state" accessibilityLiveRegion="polite" style={[type.caption, { color: theme.text2 }]}>
                {state}
              </Text>
            ) : null}
            {line && !editing ? <Button testID="page-correct" variant="secondary" title={t("item.editLine")} onPress={() => setEditing(line)} /> : null}
          </View>
        </View>
      ) : null}
    </View>
  );
}

/** The picture of a page while it is on screen. */
function usePagePicture(service: RecordingsService, written: Written, page: number): { picture: PagePicture | null; failed: boolean } {
  const source = pageSource(written.papers, page);
  const key = source ? `${source.paper.id}/${source.index}` : null;
  const [shown, setShown] = useState<{ key: string | null; picture: PagePicture | null }>({ key: null, picture: null });
  useEffect(() => {
    if (!source) return;
    let alive = true;
    let open: PagePicture | null = null;
    openPage(source.paper, source.index, service.path(source.paper.file)).then(
      (picture) => {
        if (!alive) return picture.drop();
        open = picture;
        setShown({ key, picture });
      },
      (e: unknown) => {
        console.warn("[page] open", e);
        if (alive) setShown({ key, picture: null });
      },
    );
    return () => {
      alive = false;
      open?.drop();
    };
  }, [service, key]);
  const here = shown.key === key;
  return { picture: here ? shown.picture : null, failed: !key || (here && !shown.picture) };
}

const NOWHERE: TextPiece[] = [];

/** Where the sentence stands on the picture. Its place stays when the text is corrected. */
function useFound(picture: PagePicture | null, lines: TranscriptLine[], line: TranscriptLine | null): { found: TextPiece[]; looking: boolean } {
  const [at, setAt] = useState<{ picture: PagePicture; no: number; found: TextPiece[] } | null>(null);
  const texts = useRef<string[]>([]);
  texts.current = lines.map((l) => l.text);
  const no = line?.no ?? null;
  const index = line ? lines.indexOf(line) : -1;
  useEffect(() => {
    if (!picture || no === null) return;
    let alive = true;
    const say = (found: TextPiece[]) => alive && setAt({ picture, no, found });
    picture.pieces().then(
      (pieces) => say(findOnPage(texts.current, index, pieces)),
      (e: unknown) => {
        console.warn("[page] find", e);
        say(NOWHERE);
      },
    );
    return () => {
      alive = false;
    };
  }, [picture, no]);
  const here = at && at.picture === picture && at.no === no ? at : null;
  return { found: here?.found ?? NOWHERE, looking: !!picture && no !== null && !here };
}

const styles = StyleSheet.create({
  unread: { padding: 16 },
  flex: { flex: 1 },
  waiting: { alignItems: "center", justifyContent: "center" },
  panel: { borderTopWidth: StyleSheet.hairlineWidth, paddingHorizontal: 16, paddingTop: 12 },
  column: { width: "100%", alignSelf: "center", gap: 10 },
});
