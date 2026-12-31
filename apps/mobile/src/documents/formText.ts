import { filledPage, filledPicture, type FilledPage, type FormPage, type TextPiece } from "@inborn/core";
import { i18next } from "@inborn/i18n";

/** A page of a form that someone filled in, as text in the language of the app; null for every other page. `seen`: its words as the photo reader found them, when the page is a picture. */
export function formText(form: FormPage | undefined, seen?: TextPiece[]): FilledPage | null {
  if (!form) return null;
  const heading = i18next.t("documents.filledIn");
  return seen ? filledPicture(form.fields, seen, heading) : filledPage(form, heading);
}
