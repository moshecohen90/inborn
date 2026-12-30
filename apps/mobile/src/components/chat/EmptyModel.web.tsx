import { useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import { radius } from "@inborn/ui";
import { font } from "../../services/type";
import { useTheme } from "../../services/theme";
import { leaveDoor, webBoot } from "../../web/boot";
import { doorBack, readDoorReturn, saveDoorReturn } from "../../web/doorReturn";
import { webDoorsApply } from "../../web/doors";
import { lastProtection } from "../../web/durable";
import { ModelOffer } from "../../web/ModelOffer";
import { GetModel, type EmptyModelProps } from "./GetModel";

/** The empty chat without a model: the browser downloads right here, the desktop shell opens its own list. */
export function EmptyModel(props: EmptyModelProps) {
  return webDoorsApply() ? <BrowserModel /> : <GetModel {...props} />;
}

function BrowserModel() {
  const { t } = useTranslation();
  const { theme } = useTheme();
  const boot = webBoot();
  const [back] = useState(() => doorBack(readDoorReturn(), boot.choices.filter((c) => c.installed).map((c) => c.source.id), boot.source?.id ?? null));
  if (!boot.source) return boot.catalogError ? <CatalogDoor /> : null;
  const holdsModel = boot.choices.some((c) => c.installed) || boot.status.kind === "partial";
  return (
    <ModelOffer
      boot={boot}
      theme={theme}
      note={!holdsModel && lastProtection() ? t("web.modelGone") : null}
      onBack={back ? () => leaveDoor(back) : undefined}
      onReady={() => {
        saveDoorReturn(null);
        /* The app services picked their engine at boot, before the file existed. */
        location.reload();
      }}
    />
  );
}

/** The catalog itself did not arrive, so there is nothing to offer and nothing to blame on this browser. */
function CatalogDoor() {
  const { t } = useTranslation();
  const { theme } = useTheme();
  return (
    <View testID="catalog-door" style={styles.door}>
      <Text style={[styles.headline, { color: theme.text }]}>{t("web.catalog.title")}</Text>
      <Text style={[styles.body, { color: theme.text2 }]}>{t("web.catalog.explain")}</Text>
      <Pressable testID="catalog-retry" accessibilityRole="button" onPress={() => location.reload()} style={[styles.cta, { backgroundColor: theme.ctaFill }]}>
        <Text style={[styles.body, styles.strong, { color: theme.ctaText }]}>{t("web.catalog.retry")}</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  door: { width: "100%", maxWidth: 440, gap: 12 },
  headline: { ...font("sans", "600"), fontSize: 22, letterSpacing: -0.2 },
  body: { ...font("sans"), fontSize: 16, lineHeight: 22 },
  strong: { fontWeight: "600" },
  cta: { minHeight: 44, paddingHorizontal: 20, borderRadius: radius.control, alignItems: "center", justifyContent: "center" },
});
