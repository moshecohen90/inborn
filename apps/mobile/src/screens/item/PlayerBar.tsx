import { useMemo, useState, useSyncExternalStore } from "react";
import { Pressable, StyleSheet, Text, View, type GestureResponderEvent } from "react-native";
import Svg, { Path } from "react-native-svg";
import { useTranslation } from "react-i18next";
import { clock } from "@inborn/core";
import { Icon, MIN_TOUCH, radius } from "@inborn/ui";
import { useTheme } from "../../lib/theme";
import type { ItemPlayer } from "../../recordings/player";
import { useType } from "../../services/type";

const HEIGHT = 32;
const STEP_MS = 15_000;

/** Play, where it is, and how fast. The drawing is the recording's own loudness; dragging over it moves the sound. */
export function PlayerBar({ player, peaks }: { player: ItemPlayer; peaks: readonly number[] }) {
  const theme = useTheme();
  const type = useType();
  const { t } = useTranslation();
  const { playing, positionMs, durationMs, speed, failed } = useSyncExternalStore(player.subscribe, player.getState);
  const [width, setWidth] = useState(0);
  const [drag, setDrag] = useState<number | null>(null);
  const share = drag ?? (durationMs ? Math.min(1, positionMs / durationMs) : 0);
  const at = drag === null ? positionMs : drag * durationMs;
  const shareAt = (e: GestureResponderEvent) => (width ? Math.max(0, Math.min(1, e.nativeEvent.locationX / width)) : 0);
  const bar = (
    <View style={[styles.bar, { backgroundColor: theme.surface1, borderColor: theme.border }]}>
      <PlayButton testID="item-play" playing={playing} onPress={() => player.toggle()} />
      <View style={styles.middle}>
        <View
          testID="item-position"
          accessible
          accessibilityRole="adjustable"
          hitSlop={{ top: 8, bottom: 8 }}
          accessibilityLabel={t("item.player.position", { time: clock(at), total: clock(durationMs) })}
          accessibilityActions={[{ name: "increment" }, { name: "decrement" }]}
          onAccessibilityAction={(e) => player.seek(positionMs + (e.nativeEvent.actionName === "increment" ? STEP_MS : -STEP_MS))}
          onLayout={(e) => setWidth(e.nativeEvent.layout.width)}
          onStartShouldSetResponder={() => true}
          onMoveShouldSetResponder={() => true}
          onResponderTerminationRequest={() => false}
          onResponderGrant={(e) => setDrag(shareAt(e))}
          onResponderMove={(e) => setDrag(shareAt(e))}
          onResponderRelease={(e) => {
            player.seek(shareAt(e) * durationMs);
            setDrag(null);
          }}
          onResponderTerminate={() => setDrag(null)}
          style={styles.wave}
        >
          <View pointerEvents="none">
            <Wave peaks={peaks} width={width} color={theme.text3} />
          </View>
          <View pointerEvents="none" style={[styles.heard, { width: share * width }]}>
            <Wave peaks={peaks} width={width} color={theme.text} />
          </View>
        </View>
        <Text style={[type.mono, { color: theme.text2 }]}>{`${clock(at)} / ${clock(durationMs)}`}</Text>
      </View>
      <Pressable testID="item-speed" accessibilityRole="button" accessibilityLabel={t("item.player.speed", { speed })} onPress={() => player.nextSpeed()} style={styles.speed}>
        <Text style={[type.mono, { color: theme.text2 }]}>{`${speed}×`}</Text>
      </Pressable>
    </View>
  );
  return (
    <View style={styles.box}>
      {bar}
      {failed ? (
        <Text accessibilityRole="alert" style={[type.bodySmall, { color: theme.danger }]}>
          {t("item.player.failed")}
        </Text>
      ) : null}
    </View>
  );
}

export function PlayButton({ playing, onPress, testID }: { playing: boolean; onPress: () => void; testID: string }) {
  const theme = useTheme();
  const { t } = useTranslation();
  return (
    <Pressable testID={testID} accessibilityRole="button" accessibilityLabel={playing ? t("recorder.pause") : t("item.player.play")} onPress={onPress} style={[styles.play, { backgroundColor: theme.ctaFill }]}>
      <Icon name={playing ? "pause" : "play"} size={20} color={theme.ctaText} />
    </Pressable>
  );
}

function Wave({ peaks, width, color }: { peaks: readonly number[]; width: number; color: string }) {
  const d = useMemo(() => wavePath(peaks, width), [peaks, width]);
  return (
    <Svg width={width} height={HEIGHT}>
      <Path d={d} stroke={color} strokeWidth={2} strokeLinecap="round" />
    </Svg>
  );
}

const GAP = 4;

/** One upright stroke every four points; a file without a drawing gets a flat line of dots. */
export function wavePath(peaks: readonly number[], width: number): string {
  const strokes = Math.floor(width / GAP);
  let d = "";
  for (let i = 0; i < strokes; i++) {
    const from = Math.floor((i / strokes) * peaks.length);
    const to = Math.max(from + 1, Math.floor(((i + 1) / strokes) * peaks.length));
    const loud = Math.max(0, ...peaks.slice(from, to));
    const half = Math.max(1, (loud * (HEIGHT - 4)) / 2);
    const x = i * GAP + GAP / 2;
    d += `M${x} ${(HEIGHT / 2 - half).toFixed(1)}V${(HEIGHT / 2 + half).toFixed(1)}`;
  }
  return d;
}

const styles = StyleSheet.create({
  box: { gap: 4 },
  bar: { flexDirection: "row", alignItems: "center", gap: 12, paddingLeft: 12, paddingVertical: 10, borderWidth: 1, borderRadius: radius.card },
  play: { width: MIN_TOUCH, height: MIN_TOUCH, borderRadius: MIN_TOUCH / 2, alignItems: "center", justifyContent: "center" },
  middle: { flex: 1, gap: 2 },
  wave: { height: HEIGHT },
  heard: { position: "absolute", left: 0, top: 0, bottom: 0, overflow: "hidden" },
  speed: { minWidth: 52, height: MIN_TOUCH, alignItems: "center", justifyContent: "center" },
});
