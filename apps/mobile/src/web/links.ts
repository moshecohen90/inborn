import { SITE_ORIGIN } from "@inborn/core";

/** The marketing site (spec §13.4) is a separate origin; these are only links, never a fetch. */
export const GET_APP_URL = `${SITE_ORIGIN}/`;

/** Where a browser reader goes to buy. Each points at the site's download page until that store listing is live. */
export const STORE_LINKS: Readonly<Record<"appStore" | "play" | "desktop", string>> = {
  appStore: `${GET_APP_URL}download`,
  play: `${GET_APP_URL}download`,
  desktop: `${GET_APP_URL}download`,
};

/** The stores where a reader can really get the app today: a badge for a listing that does not exist leads nowhere. */
export const LIVE_STORES: readonly ("appStore" | "play")[] = ["play"];
