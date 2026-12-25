import { StyleSheet, Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import { lastAnswerCost } from "../../lib/lastAnswer";
import { chipLabel } from "../../lib/models";
import { useAppServices } from "../../services/AppServices";
import { useTheme } from "../../services/theme";
import { useType } from "../../services/type";
import { getVault } from "../../vault";

const QUANT = /Q\d[A-Z0-9_]*|F16|BF16|IQ\d[A-Z0-9_]*/i;
const NONE = "—";

/** The model on this device and what its latest answer cost, for whoever wants the numbers. */
export function TechnicalDetails() {
  const type = useType();
  const { theme } = useTheme();
  const { t } = useTranslation();
  const { engine: loaded } = useAppServices();
  const info = "devInfo" in loaded.engine ? (loaded.engine.devInfo as { desc?: string }) : undefined;
  const quant = QUANT.exec(info?.desc ?? "")?.[0]?.toUpperCase() ?? getVault().model(loaded.model.id)?.quant;
  const cost = lastAnswerCost();
  const u = cost?.usage;
  const speed = u && u.tokPerSec > 0 ? u.tokPerSec : undefined;
  const rows: [string, string, string][] = [
    ["model", t("ledger.model"), chipLabel(t, loaded.model.id)],
    ["quant", t("ledger.quant"), quant || NONE],
    ["context", t("ledger.context"), u ? `${u.promptTokens + u.completionTokens} / ${cost.nCtx}` : NONE],
    ["msPerToken", t("ledger.msPerToken"), speed ? `${Math.round(1000 / speed)} ms` : NONE],
    ["tokPerSec", t("ledger.tokPerSec"), speed ? speed.toFixed(1) : NONE],
    ["ttft", t("ledger.ttft"), u ? `${Math.round(u.ttftMs)} ms` : NONE],
    ["tokens", t("ledger.tokens"), u ? `${u.promptTokens} + ${u.completionTokens}` : NONE],
    ["time", t("ledger.time"), u && speed ? `${((u.ttftMs + (u.completionTokens * 1000) / speed) / 1000).toFixed(1)} s` : NONE],
  ];
  return (
    <View testID="ledger" style={[styles.receipt, { borderColor: theme.border }]}>
      {rows.map(([id, label, value]) => (
        <View key={id} style={styles.row}>
          <Text style={[type.monoLabel, { color: theme.text3 }]}>{label}</Text>
          <Text testID={`ledger-${id}`} style={[type.mono, { color: theme.text2 }]}>
            {value}
          </Text>
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  receipt: { borderTopWidth: StyleSheet.hairlineWidth, borderBottomWidth: StyleSheet.hairlineWidth, paddingVertical: 8, gap: 4 },
  row: { flexDirection: "row", justifyContent: "space-between", gap: 12, minHeight: 20 },
});
