import { useMemo, useState } from "react";
import type { LayoutChangeEvent } from "react-native";

/** Whether a page is longer than the view it scrolls in: only then does the fixed foot under it need a line of its own. */
export function useLongPage() {
  const [height, setHeight] = useState({ page: 0, screen: 0 });
  const scroll = useMemo(
    () => ({
      onLayout: (e: LayoutChangeEvent) => {
        const screen = e.nativeEvent.layout.height;
        setHeight((h) => ({ ...h, screen }));
      },
      onContentSizeChange: (_: number, page: number) => setHeight((h) => ({ ...h, page })),
    }),
    [],
  );
  return { long: height.page > height.screen + 1, scroll };
}
