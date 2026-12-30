import { useEffect, useMemo, useRef } from "react";
import { Animated, Easing, PanResponder } from "react-native";

const FAR = 90;
const FLICK = 0.5;
const BACK_MS = 200;
/* Longer than a sheet takes to leave: one that is still there then was kept open. */
const KEPT_MS = 450;

/** The top of a sheet follows the finger down, and lets the sheet go when it was pulled far or flicked. */
export function usePullDown(visible: boolean, onClose: () => void) {
  const y = useRef(new Animated.Value(0)).current;
  const close = useRef(onClose);
  close.current = onClose;
  const kept = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => {
    if (visible) y.setValue(0);
    return () => clearTimeout(kept.current);
  }, [visible, y]);
  const pan = useMemo(() => {
    const back = () => Animated.timing(y, { toValue: 0, duration: BACK_MS, easing: Easing.bezier(0.23, 1, 0.32, 1), useNativeDriver: false }).start();
    return PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onPanResponderTerminationRequest: () => false,
      onPanResponderMove: (_, g) => y.setValue(Math.max(0, g.dy)),
      onPanResponderRelease: (_, g) => {
        if (g.dy < FAR && (g.dy <= 0 || g.vy < FLICK)) return back();
        close.current();
        kept.current = setTimeout(back, KEPT_MS);
      },
      onPanResponderTerminate: back,
    });
  }, [y]);
  return { handlers: pan.panHandlers, moved: { transform: [{ translateY: y }] } };
}
