import BUILD from "./buildInfo.generated.json";

/** The commit this bundle was built from, from `scripts/build-info.cjs` (the one source on web and native, F452). */
export const buildHash = (): string => BUILD.commit;

/** The day the bundle was built, YYYY-MM-DD. */
export const builtOn = (): string => BUILD.builtAt;
