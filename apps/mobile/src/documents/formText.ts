import { filledPage, type FilledPage, type FormPage } from "@inborn/core";
import { i18next } from "@inborn/i18n";

/** A page of a form that someone filled in, as text in the language of the app; null for every other page. */
export const formText = (form: FormPage | undefined): FilledPage | null => (form ? filledPage(form, i18next.t("documents.filledIn")) : null);
