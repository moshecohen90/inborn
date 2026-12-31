import { useEffect, useRef } from "react";
import { useIsFocused, useRouter } from "expo-router";
import type { Recording } from "@inborn/core";
import type { RecordingsService } from "../../recordings/service";
import { usePaper, type PaperFlow } from "../home/usePaper";

/** Another version that is not in Inborn yet: it is kept in the folder of this paper, and the two are compared. */
export function useOtherVersion(service: RecordingsService, { id, folder }: Recording): PaperFlow {
  const router = useRouter();
  const inFront = useIsFocused();
  const front = useRef(false);
  useEffect(() => {
    front.current = inFront;
    return () => {
      front.current = false;
    };
  }, [inFront]);
  return usePaper({
    add: async (sheets, language, name) => {
      const other = await service.addPaper(sheets, language, name, folder);
      if (front.current) router.push({ pathname: "/item/compare", params: { a: id, b: other } });
    },
  });
}
