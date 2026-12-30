import type { AccessibilityProps } from "react-native";

/** What a long press does, for whoever cannot hold: a screen reader lists it under the element's actions. */
export const heldAction = (label: string, run: () => void): AccessibilityProps => ({
  accessibilityActions: [{ name: "longpress", label }],
  onAccessibilityAction: (e) => {
    if (e.nativeEvent.actionName === "longpress") run();
  },
});
