import { useTranslation } from "react-i18next";
import { Button } from "../../components/shell/primitives";
import { Card } from "./Card";

/** The item is there but its text would not load. */
export function ReadFailed({ onRetry }: { onRetry: () => void }) {
  const { t } = useTranslation();
  return (
    <Card testID="item-read-failed" lines={[t("vault.error.unknown")]}>
      <Button title={t("vault.retry")} variant="link" onPress={onRetry} />
    </Card>
  );
}
