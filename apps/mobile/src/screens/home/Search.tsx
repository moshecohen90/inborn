import { useEffect, useMemo, useState } from "react";
import { FlatList, Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import { Redirect, useRouter } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useTranslation } from "react-i18next";
import type { AskedLine, Recording, RecordingHit } from "@inborn/core";
import { Icon } from "@inborn/ui";
import { ProTag } from "../../components/chat/Sheet";
import { shape } from "../../components/chat/styles";
import { BannerSpacer } from "../../components/shell/bannerInset";
import { Header } from "../../components/shell/Screen";
import { listClipping } from "../../lib/listClipping";
import { afterSheetClose } from "../../lib/sheetHandover";
import { useTheme } from "../../lib/theme";
import { useContentMaxWidth } from "../../lib/useLayout";
import { openPaywall, useEntitlement } from "../../licence";
import { useRecordings } from "../../recordings";
import type { RecordingsService, RecordingsState } from "../../recordings/service";
import { useType } from "../../services/type";
import { AskSheet } from "../ask/AskSheet";
import { Quote } from "../item/Quote";
import { placeIn, rowMeta } from "./meta";

/** Every word that was kept, and one question to all of it. */
export function SearchScreen() {
  const { service, state } = useRecordings();
  if (!service || !state) return <Redirect href="/" />;
  return <Search service={service} state={state} />;
}

function Search({ service, state }: { service: RecordingsService; state: RecordingsState }) {
  const theme = useTheme();
  const type = useType();
  const insets = useSafeAreaInsets();
  const maxWidth = useContentMaxWidth();
  const router = useRouter();
  const { t, i18n } = useTranslation();
  const { can } = useEntitlement();
  const [query, setQuery] = useState("");
  const [asking, setAsking] = useState(false);
  const hits = useHits(service, query, state.revision);
  const { recordings, live, work } = state;
  const byId = useMemo(() => new Map(recordings.map((r) => [r.id, r])), [recordings]);
  const ids = useMemo(() => recordings.filter((r) => r.id !== live?.id).map((r) => r.id), [recordings, live?.id]);
  const open = (id: string, line: number | null) => router.push({ pathname: "/item/[id]", params: { id, ...(line === null ? {} : { line: String(line) }) } });
  const all = can("askEverything");
  const askAll = () => (all ? setAsking(true) : openPaywall("askEverything"));
  const place = (l: AskedLine) => {
    const r = byId.get(l.recordingId);
    return r ? placeIn(t, r, l.startMs) : "";
  };
  const column = { width: "100%", maxWidth, alignSelf: "center" } as const;
  const empty = !query.trim() ? t("search.start") : hits && !hits.length ? t("chats.noResults") : null;
  return (
    <View testID="search" style={[styles.flex, { backgroundColor: theme.bg, paddingTop: insets.top }]}>
      <Header title={t("chats.search")} />
      <BannerSpacer />
      <View style={[styles.top, column]}>
        <TextInput
          testID="search-input"
          autoFocus
          value={query}
          onChangeText={setQuery}
          placeholder={t("search.placeholder")}
          placeholderTextColor={theme.text3}
          accessibilityLabel={t("search.placeholder")}
          clearButtonMode="while-editing"
          autoCorrect={false}
          style={[shape.field, type.body, { backgroundColor: theme.well, borderColor: theme.border, color: theme.text }]}
        />
        <Pressable testID="ask-all" accessibilityRole="button" onPress={askAll} style={({ pressed }) => [styles.ask, { backgroundColor: pressed ? theme.surface1 : theme.bg, borderBottomColor: theme.border }]}>
          <Icon name="message" size={20} color={theme.text2} />
          <Text style={[type.body, styles.flex, { color: theme.text }]}>{t("search.ask")}</Text>
          {all ? <Icon name="chevronRight" size={18} color={theme.text3} /> : <ProTag reason="askEverything" />}
        </Pressable>
      </View>
      <FlatList
        {...listClipping}
        data={hits ?? []}
        keyExtractor={(h) => `${h.recordingId}-${h.line?.no ?? "title"}`}
        keyboardShouldPersistTaps="handled"
        ListEmptyComponent={empty ? <Text style={[type.body, styles.empty, { color: theme.text2 }]}>{empty}</Text> : null}
        renderItem={({ item: { recordingId, line } }) => {
          const row = byId.get(recordingId);
          if (!row) return null;
          return line ? <Quote testID={`hit-${line.no}`} text={line.text} place={placeIn(t, row, line.startMs)} from={row.title} onPress={() => open(row.id, line.no)} /> : <TitleHit row={row} meta={rowMeta(t, i18n.language, row, { live, work })} onPress={() => open(row.id, null)} />;
        }}
        contentContainerStyle={[styles.list, column, { paddingBottom: insets.bottom + 24 }]}
      />
      <AskSheet
        visible={asking}
        onClose={() => setAsking(false)}
        service={service}
        ids={ids}
        scope="all"
        place={place}
        from={(l) => byId.get(l.recordingId)?.title ?? ""}
        onSource={(l) => {
          setAsking(false);
          afterSheetClose(() => open(l.recordingId, l.no));
        }}
      />
    </View>
  );
}

/** Null until the first answer is back; the list of the last words stays up while the next one is looked for. */
function useHits(service: RecordingsService, query: string, revision: number): RecordingHit[] | null {
  const [hits, setHits] = useState<RecordingHit[] | null>(null);
  const words = query.trim();
  useEffect(() => {
    if (!words) return setHits(null);
    let alive = true;
    service.search(words).then(
      (found) => alive && setHits(found),
      (e: unknown) => console.warn("[search]", e),
    );
    return () => {
      alive = false;
    };
  }, [service, words, revision]);
  return hits;
}

function TitleHit({ row, meta, onPress }: { row: Recording; meta: string; onPress: () => void }) {
  const theme = useTheme();
  const type = useType();
  return (
    <Pressable testID={`hit-${row.id}`} accessibilityRole="button" onPress={onPress} style={styles.title}>
      <Text numberOfLines={1} style={[type.body, { color: theme.text }]}>
        {row.title}
      </Text>
      <Text numberOfLines={1} style={[type.mono, { color: theme.text3 }]}>
        {meta}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  top: { paddingHorizontal: 16, paddingTop: 8, gap: 4 },
  ask: { flexDirection: "row", alignItems: "center", gap: 12, minHeight: 56, borderBottomWidth: StyleSheet.hairlineWidth },
  list: { paddingHorizontal: 16, paddingTop: 16, gap: 14 },
  title: { gap: 2, minHeight: 48, justifyContent: "center" },
  empty: { paddingVertical: 8 },
});
