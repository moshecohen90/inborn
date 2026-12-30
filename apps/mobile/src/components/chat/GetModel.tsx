import { useTranslation } from "react-i18next";
import { Button } from "../shell/primitives";

export interface EmptyModelProps {
  /** Opens the screen that lists what this device can download. */
  onGet: () => void;
}

export function GetModel({ onGet }: EmptyModelProps) {
  const { t } = useTranslation();
  return <Button testID="get-model" title={t("vault.confirm.go")} onPress={onGet} />;
}
