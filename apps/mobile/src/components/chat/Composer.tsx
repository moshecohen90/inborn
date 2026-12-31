import { useEffect, useRef, useState, type RefObject } from "react";
import { ActivityIndicator, Platform, Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import { useTranslation } from "react-i18next";
import { directionOf } from "@inborn/core";
import { Icon, MIN_TOUCH, radius } from "@inborn/ui";
import { useFontScale, useLargeText, useTheme } from "../../lib/theme";
import { useType } from "../../services/type";
import { ctaColors, DISABLED_OPACITY } from "../shell/primitives";
import { captureHardwareEnter } from "../../../modules/hardware-keys";
import { composerCanSend } from "../../images/intake";

/** The one line above the field: what the composer or the chat has to say now. */
export interface ComposerLine {
  id: string;
  text: string;
  tone?: "accent" | "danger";
  busy?: boolean;
  action?: { id: string; label: string; onPress: () => void };
}

interface ComposerProps {
  value: string;
  onChange: (text: string) => void;
  onSend: () => void;
  onStop: () => void;
  busy: boolean;
  /** Holds Send only, for a model that failed to load; a loading model queues the send instead (`line`). */
  disabled?: boolean;
  line?: ComposerLine | null;
  placeholder: string;
  /** Opens the attach-documents sheet (§7.3); absent = the [+] stays disabled. */
  onAttach?: () => void;
  attachedCount?: number;
  /** Dictation on / off (§8.2). */
  onMic?: () => void;
  /** Dictation state: the field pulses amber while listening, the mic turns into a stop square. */
  mic?: "idle" | "starting" | "listening" | "transcribing";
  inputRef?: RefObject<TextInput | null>;
  /** The field as the middle of an empty page: taller, with the green edge. */
  roomy?: boolean;
}

const LINE = 25;

const web = Platform.OS === "web";
/* A <textarea> starts two rows tall, which left an empty field a line above the [+] and send at every width (F111);
   `numberOfLines` is an Android prop that would clamp the field there, so the one row is asked for on the web alone. */
const webField = web ? { numberOfLines: 1 } : {};
/** One line of text plus the field's own padding: the height the empty field and the 44 pt buttons share. */
const MIN_FIELD = 45;
/* The box already draws the amber focus border; the browser's own ring on top of it read as a second, misaligned field. */
const webInput = web ? ({ outlineStyle: "none" } as object) : null;

/** Anchored composer (§9.6): well field, amber focus border, grows to six lines, 44 pt targets; attach and mic sit in text-2, dimmed while they wait for M5. */
export function Composer({ value, onChange, onSend, onStop, busy, disabled, line = null, placeholder, onAttach, attachedCount = 0, onMic, mic = "idle", inputRef, roomy = false }: ComposerProps) {
  const theme = useTheme();
  const type = useType();
  const { t } = useTranslation();
  const scale = useFontScale();
  const large = useLargeText();
  const [focused, setFocused] = useState(false);
  const dir = value ? directionOf(value) : "ltr";
  const canSend = composerCanSend({ text: value, busy, disabled });
  const send = ctaColors(theme, !canSend);
  /* A physical keyboard's Enter sends while the field has focus; Shift+Enter still breaks the line (QA T28, F108). Latest props through a ref: the capture is armed once per focus. */
  const enter = useRef({ canSend, onSend });
  enter.current = { canSend, onSend };
  useEffect(() => {
    if (!focused) return;
    return captureHardwareEnter(() => {
      if (!enter.current.canSend) return false;
      enter.current.onSend();
      return true;
    });
  }, [focused]);
  const maxHeight = LINE * 6 * scale + 20;
  const field = useRef<TextInput | null>(null);
  /* react-native-web renders a plain <textarea>, which never grows with its content, so §9.6's growth to six lines is
     measured here; `auto` first, or the previous height would be the floor of the next measurement. */
  useEffect(() => {
    const node = field.current as unknown as HTMLTextAreaElement | null;
    if (!web || !node) return;
    node.style.height = "auto";
    node.style.height = `${Math.min(Math.max(node.scrollHeight, MIN_FIELD), maxHeight)}px`;
  }, [value, maxHeight]);
  const listening = mic === "listening";
  const micBusy = mic === "starting" || mic === "transcribing";
  return (
    <View style={styles.wrap}>
      {line ? (
        <View testID={line.id} aria-live="polite" style={[styles.line, large && styles.lineWraps]}>
          {line.busy ? <ActivityIndicator size="small" color={theme.accent} /> : null}
          <Text style={[type.caption, styles.lineText, large && styles.lineTextWraps, { color: line.tone === "danger" ? theme.danger : line.tone === "accent" ? theme.accent : theme.text2 }]}>{line.text}</Text>
          {line.action ? (
            <Pressable testID={line.action.id} accessibilityRole="button" onPress={line.action.onPress} hitSlop={8} style={styles.lineAction}>
              <Text style={[type.caption, { color: theme.sealed }]}>{line.action.label}</Text>
            </Pressable>
          ) : null}
        </View>
      ) : null}
      <View testID={listening ? "composer-listening" : undefined} style={[styles.box, roomy ? styles.roomy : null, { backgroundColor: theme.well, borderColor: listening ? theme.accent : roomy ? theme.sealed : focused ? `${theme.accent}99` : theme.border }]}>
        <Pressable
          testID="attach"
          accessibilityRole="button"
          accessibilityLabel={t("chat.attach")}
          accessibilityState={{ disabled: !onAttach }}
          disabled={!onAttach}
          onPress={onAttach}
          style={[styles.iconBtn, { opacity: onAttach ? 1 : DISABLED_OPACITY }]}
        >
          <Icon name={attachedCount ? "paperclip" : "plus"} size={22} color={attachedCount ? theme.accent : theme.text2} />
          {attachedCount ? (
            <View style={[styles.badge, { backgroundColor: theme.accent }]}>
              <Text allowFontScaling={false} style={[styles.badgeText, { color: theme.bg }]}>
                {attachedCount}
              </Text>
            </View>
          ) : null}
        </Pressable>
        <TextInput
          ref={(node) => {
            field.current = node;
            if (inputRef) inputRef.current = node;
          }}
          testID="composer-input"
          value={value}
          onChangeText={onChange}
          placeholder={placeholder}
          placeholderTextColor={theme.text3}
          multiline
          {...webField}
          onFocus={() => setFocused(true)}
          onBlur={() => setFocused(false)}
          style={[type.body, styles.input, webInput, { color: theme.text, maxHeight, writingDirection: dir, textAlign: dir === "rtl" ? "right" : "left" }]}
        />
        <Pressable
          testID="mic"
          accessibilityRole="button"
          accessibilityLabel={listening ? t("voice.stopDictation") : t("chat.dictate")}
          accessibilityState={{ disabled: !onMic, busy: micBusy }}
          disabled={!onMic}
          onPress={onMic}
          style={[styles.iconBtn, { opacity: onMic ? 1 : DISABLED_OPACITY }]}
        >
          {listening ? <View style={[styles.micStop, { backgroundColor: theme.danger }]} /> : <Icon name="mic" size={22} color={micBusy ? theme.accent : theme.text2} />}
        </Pressable>
        {busy ? (
          /* Stopping your own answer is not a breach: §9.2 keeps danger for UNSEALED, deletion and errors (QA F246). */
          <Pressable testID="stop" accessibilityRole="button" accessibilityLabel={t("chat.stop")} onPress={onStop} style={styles.iconBtn}>
            <View style={[styles.sendDot, { backgroundColor: theme.ctaFill, borderColor: "transparent" }]}>
              <Icon name="stop" size={14} color={theme.ctaText} fill />
            </View>
          </Pressable>
        ) : (
          <Pressable testID="send" accessibilityRole="button" accessibilityLabel={t("chat.send")} accessibilityState={{ disabled: !canSend }} disabled={!canSend} onPress={onSend} style={styles.iconBtn}>
            <View style={[styles.sendDot, { backgroundColor: send.fill, borderColor: send.edge }]}>
              <Icon name="arrowUp" size={20} color={send.ink} strokeWidth={2.5} />
            </View>
          </Pressable>
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { paddingHorizontal: 12, paddingTop: 6, paddingBottom: 8, gap: 6 },
  line: { flexDirection: "row", alignItems: "center", gap: 8, paddingHorizontal: 4 },
  lineText: { flex: 1 },
  /* In large text a long button goes under the words; a short one stays beside them. */
  lineWraps: { flexWrap: "wrap", rowGap: 0 },
  lineTextWraps: { flexBasis: "60%" },
  lineAction: { minHeight: MIN_TOUCH, minWidth: MIN_TOUCH, alignItems: "center", justifyContent: "center", paddingHorizontal: 6 },
  roomy: { minHeight: 64, borderWidth: 1.5, alignItems: "center" },
  box: { flexDirection: "row", alignItems: "flex-end", borderWidth: 1, borderRadius: radius.control, paddingLeft: 4, paddingRight: 4 },
  iconBtn: { width: 44, height: 44, alignItems: "center", justifyContent: "center" },
  micStop: { width: 16, height: 16, borderRadius: 3 },
  badge: { position: "absolute", top: 6, right: 4, minWidth: 16, height: 16, borderRadius: 8, paddingHorizontal: 4, alignItems: "center", justifyContent: "center" },
  badgeText: { fontSize: 10, fontWeight: "700" },
  input: { flex: 1, minHeight: 44, paddingVertical: 10, paddingHorizontal: 4 },
  /* The filled circle is 36 for the look; the finger gets the 44 of `iconBtn` around it, because margin is not touchable (F322). */
  sendDot: { width: 36, height: 36, borderRadius: 18, borderWidth: 1, alignItems: "center", justifyContent: "center" },
});
