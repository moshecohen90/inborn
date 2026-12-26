import { StyleSheet, Text } from "react-native";
import { useTranslation } from "react-i18next";
import { useRouter } from "expo-router";
import { useTheme } from "../../services/theme";
import { Screen } from "../../components/shell/Screen";
import { Row, Section } from "../../components/shell/primitives";
import { useType } from "../../services/type";
import { buildHash } from "../../lib/appInfo";
import { appVersion } from "../../lib/problemReport";
import { lastAnswerCost } from "../../lib/lastAnswer";
import { TechnicalDetails } from "./TechnicalDetails";

/** About (S52): version + hash, licences, legal texts, and the numbers of the latest answer. */
export function About() {
  const type = useType();
  const { t } = useTranslation();
  const { theme } = useTheme();
  const router = useRouter();
  const { version, build } = appVersion();

  return (
    <Screen header={{ back: true, title: t("about.title") }} testID="about">
      <Section title={t("about.version")}>
        <Row label={`${version} (${build})`} value={buildHash()} />
      </Section>
      <Section title={t("about.licenses")}>
        <Row label={t("about.modelLicenses")} onPress={() => router.push("/settings/licenses")} chevron />
        <Row label={t("about.openSource")} onPress={() => router.push("/settings/licenses?oss=1")} chevron />
      </Section>
      <Section title={t("about.privacy")}>
        <Text style={[type.bodySmall, { color: theme.text2 }]}>{t("settings.privacy")}</Text>
        <Row testID="row-privacy" label={t("legal.privacy")} onPress={() => router.push("/legal/privacy")} chevron />
        <Row testID="row-terms" label={t("legal.terms")} onPress={() => router.push("/legal/terms")} chevron />
        <Row testID="row-accessibility" label={t("legal.accessibility")} onPress={() => router.push("/legal/accessibility")} chevron />
      </Section>
      {lastAnswerCost() ? (
        <Section title={t("about.technical")}>
          <TechnicalDetails />
        </Section>
      ) : null}
      <Text style={[styles.foot, type.caption, { color: theme.text3 }]}>{t("about.footer")}</Text>
    </Screen>
  );
}

const styles = StyleSheet.create({ foot: { paddingTop: 24, textAlign: "center" } });
