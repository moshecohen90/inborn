import { useEffect, useState } from "react";
import { router, useLocalSearchParams, useNavigation } from "expo-router";
import { PAYWALL_REASONS } from "@inborn/core";
import { PaywallScreen } from "../screens/paywall";
import { readReason } from "../licence";
import { useAppServices } from "../services/AppServices";

/** S60 (spec §8.7): StoreKit 2 / Play Billing / licence keys through the licence store (src/licence). A sheet over what was tapped, or the second step of the opening. */
export default function PaywallRoute() {
  const { reason, intro: step } = useLocalSearchParams<{ reason?: string; intro?: string }>();
  const intro = step === "1";
  const navigation = useNavigation();
  /* Opened by a link with nothing under it, iOS shows it as a full page: the clock would lie on its buttons. */
  const [sheet] = useState(() => !intro && router.canGoBack());
  const { updatePrefs } = useAppServices();
  useEffect(() => {
    if (!intro) return;
    const seen = () => updatePrefs({ openingSeen: true });
    /* Not before this page covers the opening: the first screen would flash under the slide. */
    const arrived = navigation.addListener("transitionEnd" as never, ((e: { data?: { closing?: boolean } }) => e.data?.closing || seen()) as never);
    const left = navigation.addListener("beforeRemove" as never, seen as never);
    return () => {
      arrived();
      left();
    };
  }, [intro, navigation, updatePrefs]);
  return <PaywallScreen intro={intro} modal={sheet} reason={readReason(reason, PAYWALL_REASONS)} onClose={() => (router.canGoBack() ? router.back() : router.replace("/"))} onOpenDoc={(doc) => router.push(`/legal/${doc}`)} />;
}
