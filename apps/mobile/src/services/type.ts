import { Platform, StyleSheet, type TextStyle } from "react-native";
import { fontFace, typeScale, type FontKind, type FontWeightInput, type TypeName, type TypeStep } from "@inborn/ui";

const platform = Platform.OS === "web" ? "web" : "native";

/** The `fontFamily` + `fontWeight` pair for a bundled Plex face, resolved once per platform (§9.3). Use it wherever a text style is not one of the scale steps. */
export function font(kind: FontKind = "sans", weight: FontWeightInput = "400"): Pick<TextStyle, "fontFamily" | "fontWeight"> {
  return fontFace(kind, weight, platform);
}

export type TypeStyles = Record<TypeName | "headline" | "mono" | "strong", TextStyle>;

function textStyle(step: TypeStep): TextStyle {
  return {
    ...font(step.font, step.fontWeight),
    fontSize: step.fontSize,
    lineHeight: step.lineHeight,
    ...(step.letterSpacing !== undefined ? { letterSpacing: step.letterSpacing } : {}),
    ...(step.uppercase ? { textTransform: "uppercase" as const } : {}),
  };
}

const steps = Object.fromEntries((Object.keys(typeScale) as TypeName[]).map((k) => [k, textStyle(typeScale[k])])) as Record<TypeName, TextStyle>;
const sheet: TypeStyles = StyleSheet.create({ ...steps, headline: steps.display, mono: steps.monoReadout, strong: font("sans", "600") });

/** Last in the style of a one-line `TextInput` that takes a step of the scale: iPhone draws the typed text at the bottom of the step's line height and cuts its g and p. */
export const oneLine: TextStyle = Platform.OS === "ios" ? { lineHeight: undefined } : {};

/** The §9.3 text styles: `const type = useType()` then `style={[type.body, …]}`. The phone's own text size is applied by the system on top. */
export const useType = (): TypeStyles => sheet;
