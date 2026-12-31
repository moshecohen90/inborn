import { useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import { ActivityIndicator, FlatList, StyleSheet, Text, View } from "react-native";
import { Redirect, useFocusEffect, useRouter } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useTranslation } from "react-i18next";
import { isPaper, pageSource, safeFilename, type ComparedRow, type ComparedSide, type Comparison, type Recording } from "@inborn/core";
import { BannerSpacer } from "../../components/shell/bannerInset";
import { Button, MonoLabel, shellStyles } from "../../components/shell/primitives";
import { Header } from "../../components/shell/Screen";
import { COLUMN_WIDTH, PANEL_WIDTH } from "../../lib/layout";
import { listClipping } from "../../lib/listClipping";
import { shareFile } from "../../lib/share";
import { useTheme } from "../../lib/theme";
import { useMaxWidth, useWide } from "../../lib/useLayout";
import { openPaywall, useEntitlement } from "../../licence";
import type { RecordingsService, Written } from "../../recordings/service";
import { useComparison } from "../../recordings/useComparison";
import { useItem } from "../../recordings/useItem";
import { useType } from "../../services/type";
import { pageMeta } from "../home/meta";
import { Card } from "./Card";
import { changesText, hasPhoto, numbersOf, pieces } from "./compared";
import { HeaderButton } from "./HeaderButton";
import { Quote } from "./Quote";
import { ReadFailed } from "./ReadFailed";
import { unreadPages } from "./textBlocks";

interface Version {
  row: Recording;
  written: Written;
}

/** Two versions of a paper: every sentence that is not the same in both. `a` is taken for the older one. */
export function CompareScreen({ a, b }: { a: string; b: string }) {
  const theme = useTheme();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  /* Bought from here: the lock goes at once. */
  useEntitlement();
  const { t } = useTranslation();
  const one = useItem(a);
  const two = useItem(b);
  const [turned, setTurned] = useState(false);
  const [anyway, setAnyway] = useState(false);
  const { service, state } = one;
  const gone = !!state && [one, two].some(({ row }) => !row || !isPaper(row));
  useFocusEffect(
    useCallback(() => {
      if (gone && router.canGoBack()) router.back();
      else if (gone) router.replace("/");
    }, [gone, router]),
  );
  if (!service) return <Redirect href="/" />;
  const versions = [one, two].flatMap(({ row, written }) => (row && written ? [{ row, written }] : []));
  const [first, second] = turned ? [versions[1], versions[0]] : versions;
  const unread = [one, two].find((v) => v.failed && !v.written);
  const allowed = service.mayCompare(a, b);
  const wordless = versions.filter((v) => !v.written.lines.length);
  return (
    <View testID="compare" style={[styles.flex, { backgroundColor: theme.bg, paddingTop: insets.top }]}>
      {gone ? null : first && second && allowed && !wordless.length ? (
        <Changes key={String(turned)} service={service} before={first} after={second} anyway={anyway} onAnyway={() => setAnyway(true)} onTurn={() => setTurned(!turned)} />
      ) : (
        <>
          <Header title={t("compare.title")} />
          <BannerSpacer />
          <View style={styles.alone}>
            {!allowed ? (
              <Card testID="compare-locked" lines={[t("paywall.why.compare")]}>
                <Button testID="compare-unlock" title={t("item.lockedGo")} onPress={() => openPaywall("compare")} />
              </Card>
            ) : unread ? (
              <ReadFailed onRetry={unread.retry} />
            ) : wordless.length ? (
              <Card testID="compare-unread" lines={wordless.map((v) => t("compare.unread", { title: v.row.title }))} />
            ) : (
              <ActivityIndicator color={theme.text2} />
            )}
          </View>
        </>
      )}
    </View>
  );
}

interface ChangesProps {
  service: RecordingsService;
  before: Version;
  after: Version;
  /** Two papers that look unrelated are compared only when asked again. */
  anyway: boolean;
  onAnyway: () => void;
  onTurn: () => void;
}

function Changes({ service, before, after, anyway, onAnyway, onTurn }: ChangesProps) {
  const theme = useTheme();
  const type = useType();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const wide = useWide();
  const maxWidth = useMaxWidth(COLUMN_WIDTH + PANEL_WIDTH);
  const { t, i18n } = useTranslation();
  const [unsent, setUnsent] = useState(false);
  const photos = useMemo(() => [before, after].filter((v) => hasPhoto(v.written.papers)), [before, after]);
  const { result, failed } = useComparison(before.written.lines, after.written.lines, photos.length > 0);
  const shown = result && (result.alike || anyway) ? result : null;
  const some = !!shown && shown.rows.length + shown.renumbered.length > 0;
  const older = before.row.id;
  const newer = after.row.id;
  useEffect(() => {
    if (some) service.countComparison(older, newer).catch((e: unknown) => console.warn("[compare] count", e));
  }, [some, service, older, newer]);

  const open = useCallback(
    ({ row: { id }, written }: Version, { page, line }: ComparedSide) => {
      if (pageSource(written.papers, page)) router.push({ pathname: "/item/page", params: { id, page, line } });
      else router.push({ pathname: "/item/[id]", params: { id, line } });
    },
    [router],
  );
  const renderItem = useCallback(({ item }: { item: ComparedRow }) => <Change change={item} wide={wide} onBefore={(s) => open(before, s)} onAfter={(s) => open(after, s)} />, [wide, open, before, after]);

  const numbers = shown?.renumbered.length ? t("compare.numbers", { list: numbersOf(shown) }) : null;
  /* Clauses that only have a new number are no change of the text, and they are not "no difference" either. */
  const found = shown?.rows.length ? t("compare.count", { count: shown.rows.length }) : (numbers ?? t("compare.none"));
  const notes = [
    ...photos.map((v) => t("compare.fromPhoto", { title: v.row.title })),
    ...[before, after].flatMap(({ row, written }) => {
      const pages = unreadPages(row, written.lines, (page) => !!pageSource(written.papers, page));
      return pages.length ? [`${row.title}, ${pages.map((page) => t("item.page", { page })).join(", ")}: ${t("scan.blank.title")}`] : [];
    }),
  ];
  const share = async (list: Comparison) => {
    setUnsent(false);
    try {
      const body = changesText({ before: before.row.title, after: after.row.title }, list, {
        title: t("compare.title"),
        before: t("compare.before"),
        after: t("compare.after"),
        count: found,
        numbers: list.rows.length ? numbers : null,
        notes: [...notes, t("compare.note")],
        kind: { changed: t("compare.kind.changed"), added: t("compare.kind.added"), removed: t("compare.kind.removed"), moved: t("compare.kind.moved") },
        page: (page) => t("item.page", { page }),
      });
      await shareFile({ filename: `${safeFilename(`${t("compare.title")} ${after.row.title}`, "changes")}.txt`, mimeType: "text/plain", body }, t("share.title"), newer);
    } catch (e: unknown) {
      console.warn("[share]", e);
      setUnsent(true);
    }
  };

  const say = (text: string) => (
    <Text key={text} style={[type.bodySmall, { color: theme.text2 }]}>
      {text}
    </Text>
  );
  const name = (label: string, { row }: Version, end?: ReactNode) => (
    <View style={wide ? styles.flex : null}>
      <View style={styles.label}>
        <MonoLabel>{label}</MonoLabel>
        {end}
      </View>
      <Text numberOfLines={2} style={[type.body, type.strong, { color: theme.text }]}>
        {row.title}
      </Text>
      <Text style={[type.mono, { color: theme.text2 }]}>{pageMeta(t, i18n.language, row)}</Text>
    </View>
  );
  const top = (
    <View style={styles.top}>
      <View style={[styles.names, wide ? styles.columns : null]}>
        {name(t("compare.before"), before)}
        {name(t("compare.after"), after, <Button testID="compare-swap" variant="link" title={t("compare.swap")} onPress={onTurn} style={styles.swap} />)}
      </View>
      {failed ? (
        say(t("vault.error.unknown"))
      ) : !result ? (
        <ActivityIndicator testID="compare-working" color={theme.text2} style={styles.working} />
      ) : !shown ? (
        <Card testID="compare-different" title={t("compare.different")}>
          <Button testID="compare-anyway" title={t("compare.different.go")} onPress={onAnyway} />
        </Card>
      ) : (
        <>
          <Text testID="compare-count" accessibilityRole="header" accessibilityLiveRegion="polite" style={[type.heading, { color: theme.text }]}>
            {found}
          </Text>
          {notes.map(say)}
          {say(t("compare.note"))}
          {unsent ? (
            <Text accessibilityRole="alert" style={[type.bodySmall, { color: theme.danger }]}>
              {t("share.sendFailed")}
            </Text>
          ) : null}
        </>
      )}
    </View>
  );
  return (
    <>
      <Header title={t("compare.title")} end={shown && some ? <HeaderButton testID="compare-share" icon="share" cta label={t("share.title")} onPress={() => void share(shown)} /> : undefined} />
      <BannerSpacer />
      <FlatList
        {...listClipping}
        testID="compare-list"
        data={shown?.rows ?? []}
        keyExtractor={(r) => `${r.kind}-${r.before?.line ?? ""}-${r.after?.line ?? ""}-${r.before?.marks[0]?.[0] ?? ""}-${r.after?.marks[0]?.[0] ?? ""}`}
        ListHeaderComponent={top}
        ListFooterComponent={shown?.rows.length && numbers ? say(numbers) : null}
        renderItem={renderItem}
        contentContainerStyle={[styles.page, { maxWidth, paddingBottom: insets.bottom + 24 }]}
      />
    </>
  );
}

interface ChangeProps {
  change: ComparedRow;
  wide: boolean;
  onBefore: (side: ComparedSide) => void;
  onAfter: (side: ComparedSide) => void;
}

/** One sentence as it was and as it is now, the words that are not the same marked in both. */
function Change({ change: { kind, before, after }, wide, onBefore, onAfter }: ChangeProps) {
  const theme = useTheme();
  const type = useType();
  const { t } = useTranslation();
  const marked = (side: ComparedSide): ReactNode =>
    pieces(side).map((p, i) =>
      p.marked ? (
        <Text key={i} style={[type.strong, styles.marked, { color: theme.accent }]}>
          {p.text}
        </Text>
      ) : (
        p.text
      ),
    );
  const quote = (id: string, label: string, side: ComparedSide | null, onPress: (side: ComparedSide) => void, again: boolean) => {
    if (!side && !wide) return null;
    return (
      <View style={wide ? styles.flex : null}>
        {side ? (
          <Quote testID={`change-${id}`} whole place={`${label} · ${t("item.page", { page: side.page })}`} text={again ? null : marked(side)} onPress={() => onPress(side)} />
        ) : (
          <Text style={[type.bodySmall, styles.absent, { color: theme.text3 }]}>{t("compare.absent")}</Text>
        )}
      </View>
    );
  };
  /* A sentence that only stands elsewhere is read once. */
  const twice = !wide && kind === "moved" && !before?.marks.length && !after?.marks.length;
  return (
    <View testID={`change-${kind}`} style={[shellStyles.card, styles.change, { borderColor: theme.border, backgroundColor: theme.surface1 }]}>
      <MonoLabel>{t(`compare.kind.${kind}`)}</MonoLabel>
      <View style={[styles.sides, wide ? styles.columns : null]}>
        {quote("before", t("compare.before"), before, onBefore, twice)}
        {quote("after", t("compare.after"), after, onAfter, false)}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  alone: { padding: 16, width: "100%", maxWidth: COLUMN_WIDTH, alignSelf: "center" },
  page: { width: "100%", alignSelf: "center", paddingHorizontal: 16, paddingTop: 8 },
  top: { gap: 8, paddingBottom: 16 },
  names: { gap: 12, paddingBottom: 12 },
  label: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 12, minHeight: 16 },
  columns: { flexDirection: "row", gap: 16 },
  /* Its whole height can be pressed, and the line of the label stays as low as the other one. */
  swap: { marginVertical: -14, paddingHorizontal: 0 },
  working: { paddingVertical: 24 },
  change: { marginBottom: 12 },
  sides: { gap: 8 },
  absent: { paddingLeft: 14, paddingVertical: 4 },
  marked: { textDecorationLine: "underline" },
});
