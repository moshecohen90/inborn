import { useTranslation } from "react-i18next";
import { useRouter } from "expo-router";
import { LAUNCH_LOCALES, i18next } from "@inborn/i18n";
import { useAppServices } from "../../services/AppServices";
import { Screen } from "../../components/shell/Screen";
import { Row } from "../../components/shell/primitives";
import { languageName } from "../../lib/languageName";

/** The app's own language, from the launch locales (§7.8 D13, pseudo in dev builds). */
export function Language() {
  const { t, i18n } = useTranslation();
  const router = useRouter();
  const { updatePrefs } = useAppServices();
  const choose = (tag: string) => {
    updatePrefs({ locale: tag });
    void i18next.changeLanguage(tag);
    router.back();
  };
  return (
    <Screen header={{ back: true, title: t("settings.language.ui") }} testID="language">
      {[...LAUNCH_LOCALES, ...(__DEV__ ? ["pseudo"] : [])].map((tag) => (
        <Row key={tag} testID={`lang-${tag}`} label={languageName(tag)} value={tag === i18n.language ? "✓" : undefined} selected={tag === i18n.language} onPress={() => choose(tag)} />
      ))}
    </Screen>
  );
}
