import { webDoorsApply } from "../../web/doors";
import { BrowserModelFiles } from "./BrowserModelFiles";
import { DesktopModelFiles } from "./DesktopModelFiles";

/** The browser downloads its models; the desktop app opens files the reader already has. */
export function ModelFiles({ onChanged }: { onChanged: () => void }) {
  return webDoorsApply() ? <BrowserModelFiles onChanged={onChanged} /> : <DesktopModelFiles onChanged={onChanged} />;
}
