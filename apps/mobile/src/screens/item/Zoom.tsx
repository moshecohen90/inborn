import { useEffect, useMemo, useRef, useState } from "react";
import { AccessibilityInfo, Animated, Easing, Image, PanResponder, StyleSheet, View, type GestureResponderEvent } from "react-native";
import type { TextPiece } from "@inborn/core";
import { glow, radius, withAlpha } from "@inborn/ui";
import { useTheme } from "../../lib/theme";
import { boundsOf, fit, keepIn, onPhoto, placeFor, WHOLE, zoomAt, type Placed, type Size } from "./pinch";

interface Props {
  uri: string;
  ratio: number;
  /** The words to light up and to go to. */
  found: readonly TextPiece[];
  label: string;
}

/* Android decodes a photo at the size it is laid out in: laid out large and shown small, it stays sharp when enlarged. */
const LAID_OUT = 3;
const DOUBLE_TAP_MS = 300;
const TAP_SLOP = 10;
const DOUBLE_TAP_SCALE = 2.5;
const PULL = 0.3;
const GLIDE_MS = 110;
const EASE_OUT = Easing.bezier(0.23, 1, 0.32, 1);

interface Touches {
  count: number;
  x: number;
  y: number;
  apart: number;
}

/** A page that can be pinched, dragged and double-tapped, and that goes by itself to the sentence it was opened for. */
export function Zoom({ uri, ratio, found: read, label }: Props) {
  const theme = useTheme();
  const found = useMemo(() => read.map((p) => onPhoto(p, ratio)), [read, ratio]);
  const [box, setBox] = useState<Size | null>(null);
  const fitted = useMemo(() => (box ? fit(box, ratio) : null), [box, ratio]);
  const frame = useRef<View>(null);
  const x = useRef(new Animated.Value(0)).current;
  const y = useRef(new Animated.Value(0)).current;
  const scale = useRef(new Animated.Value(1)).current;
  /* The responder is made once and reads everything from here. */
  const now = useRef({ placed: WHOLE as Placed, box, fitted, origin: { x: 0, y: 0 }, last: null as Touches | null, moved: 0, tappedAt: 0, touched: false, still: false });
  now.current.box = box;
  now.current.fitted = fitted;

  const { put, go, pan } = useMemo(() => {
    const n = now.current;
    const put = (v: Placed) => {
      n.placed = v;
      x.setValue(v.x);
      y.setValue(v.y);
      scale.setValue(v.scale);
    };
    const go = (v: Placed) => {
      if (n.still) return put(v);
      n.placed = v;
      const to = (value: Animated.Value, toValue: number) => Animated.timing(value, { toValue, duration: 260, easing: EASE_OUT, useNativeDriver: false });
      Animated.parallel([to(x, v.x), to(y, v.y), to(scale, v.scale)]).start();
    };
    /* A page caught while it glides goes on from where it is seen. */
    const grab = () => {
      x.stopAnimation((v) => (n.placed = { ...n.placed, x: v }));
      y.stopAnimation((v) => (n.placed = { ...n.placed, y: v }));
      scale.stopAnimation((v) => (n.placed = { ...n.placed, scale: v }));
    };
    const read = (e: GestureResponderEvent): Touches => {
      const [a, b] = e.nativeEvent.touches;
      if (!a) return { count: 0, x: 0, y: 0, apart: 0 };
      const centre = { x: n.origin.x + (n.box?.width ?? 0) / 2, y: n.origin.y + (n.box?.height ?? 0) / 2 };
      if (!b) return { count: 1, x: a.pageX - centre.x, y: a.pageY - centre.y, apart: 0 };
      return { count: 2, x: (a.pageX + b.pageX) / 2 - centre.x, y: (a.pageY + b.pageY) / 2 - centre.y, apart: Math.hypot(a.pageX - b.pageX, a.pageY - b.pageY) };
    };
    const settle = (vx = 0, vy = 0) => {
      if (n.box && n.fitted) go(keepIn({ ...n.placed, x: n.placed.x + vx * GLIDE_MS, y: n.placed.y + vy * GLIDE_MS }, n.box, n.fitted));
    };
    const pan = PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: () => true,
      onPanResponderTerminationRequest: () => false,
      onPanResponderGrant: (e) => {
        grab();
        n.touched = true;
        n.moved = 0;
        n.last = read(e);
      },
      onPanResponderMove: (e) => {
        const at = read(e);
        const last = n.last;
        n.last = at;
        /* A finger more or less moves the middle between them: start again from there. */
        if (!last || last.count !== at.count) {
          n.moved = TAP_SLOP;
          return;
        }
        if (!n.box || !n.fitted) return;
        n.moved += Math.hypot(at.x - last.x, at.y - last.y);
        const dragged = { ...n.placed, x: n.placed.x + at.x - last.x, y: n.placed.y + at.y - last.y };
        const next = last.apart && at.apart ? zoomAt(dragged, at.apart / last.apart, at) : dragged;
        n.placed = next;
        const shown = keepIn(next, n.box, n.fitted, PULL);
        x.setValue(shown.x);
        y.setValue(shown.y);
        scale.setValue(shown.scale);
      },
      onPanResponderRelease: (_, g) => {
        const at = n.last;
        n.last = null;
        if (n.moved >= TAP_SLOP) return settle(g.vx, g.vy);
        const time = Date.now();
        const twice = time - n.tappedAt < DOUBLE_TAP_MS;
        n.tappedAt = twice ? 0 : time;
        if (twice && at && n.box && n.fitted) go(n.placed.scale > 1.05 ? WHOLE : keepIn(zoomAt(n.placed, DOUBLE_TAP_SCALE, at), n.box, n.fitted));
        else settle();
      },
      onPanResponderTerminate: () => settle(),
    });
    return { put, go, pan };
  }, [scale, x, y]);

  useEffect(() => {
    void AccessibilityInfo.isReduceMotionEnabled().then((on) => (now.current.still = on));
  }, []);
  useEffect(() => {
    if (!box || !fitted) return;
    const area = boundsOf(found);
    if (now.current.touched || !area) put(keepIn(now.current.placed, box, fitted));
    else go(placeFor(area, box, fitted));
  }, [box, fitted, found, go, put]);

  const large = fitted && { width: fitted.width * LAID_OUT, height: fitted.height * LAID_OUT };
  return (
    <View
      ref={frame}
      testID="page-picture"
      style={[styles.box, { backgroundColor: theme.well }]}
      onLayout={(e) => {
        const { width, height } = e.nativeEvent.layout;
        if (width && height) setBox({ width, height });
        frame.current?.measureInWindow((left, top) => (now.current.origin = { x: left, y: top }));
      }}
      accessible
      accessibilityRole="image"
      accessibilityLabel={label}
      {...pan.panHandlers}
    >
      {box && large ? (
        <Animated.View
          pointerEvents="none"
          style={[
            styles.page,
            large,
            { left: (box.width - large.width) / 2, top: (box.height - large.height) / 2, transform: [{ translateX: x }, { translateY: y }, { scale: Animated.divide(scale, LAID_OUT) }] },
          ]}
        >
          <Image source={{ uri }} style={large} resizeMode="stretch" fadeDuration={0} />
          {found.map((p, i) => (
            <View key={i} style={[styles.lit, { left: `${p.x * 100}%`, top: `${p.y * 100}%`, width: `${p.width * 100}%`, height: `${p.height * 100}%`, transform: [{ rotate: `${p.lean ?? 0}deg` }] }]} />
          ))}
        </Animated.View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  box: { flex: 1, overflow: "hidden" },
  page: { position: "absolute" },
  /* Like a marker on paper, whatever the theme: the page under it is always a light one. */
  lit: { position: "absolute", backgroundColor: withAlpha(glow.filament, 0.38), borderRadius: radius.tag },
});
