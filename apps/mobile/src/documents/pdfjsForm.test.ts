import { filledPage } from "@inborn/core";
import { getDocument } from "pdfjs-dist/legacy/build/pdf.mjs";
import { describe, expect, it } from "vitest";
import { isFilled, readForm } from "./pdfjsForm";

/** A one-page PDF with the given print and annotations. */
function pdf(printed: [number, number, string][], annots: string[]) {
  const content = `BT /F1 11 Tf ${printed.map(([x, y, t]) => `1 0 0 1 ${x} ${y} Tm (${t}) Tj`).join(" ")} ET`;
  const refs = annots.map((_, i) => `${6 + i} 0 R`).join(" ");
  const objects = [
    `<< /Type /Catalog /Pages 2 0 R /AcroForm << /Fields [${refs}] >> >>`,
    "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
    `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> /Annots [${refs}] >>`,
    `<< /Length ${content.length} >>\nstream\n${content}\nendstream`,
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
    ...annots.map((a) => `<< /Type /Annot /P 3 0 R ${a} >>`),
  ];
  let file = "%PDF-1.7\n";
  const at = objects.map((o, i) => {
    const start = file.length;
    file += `${i + 1} 0 obj\n${o}\nendobj\n`;
    return start;
  });
  const xref = file.length;
  file += `xref\n0 ${at.length + 1}\n0000000000 65535 f \n${at.map((a) => `${String(a).padStart(10, "0")} 00000 n \n`).join("")}trailer\n<< /Size ${at.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return new TextEncoder().encode(file);
}

async function read(printed: [number, number, string][], annots: string[]) {
  const doc = await getDocument({ data: pdf(printed, annots), isEvalSupported: false, disableFontFace: true, verbosity: 0 }).promise;
  const page = await doc.getPage(1);
  const form = await readForm(page);
  const filled = await isFilled(page);
  await doc.destroy();
  return { filled, text: form && filledPage(form, "Filled in:")?.text };
}

const field = (type: string, name: string, rect: string, more: string) => `/Subtype /Widget /FT /${type} /T (${name}) /Rect [${rect}] ${more}`;

describe("a filled PDF form in a browser or on a desktop", () => {
  it("reads what was typed, chosen and ticked, each at its printed name", async () => {
    const { filled, text } = await read(
      [[60, 740, "Name"], [60, 710, "Marital status"], [60, 680, "Smoker"], [145, 680, "Yes"], [205, 680, "No"]],
      [
        field("Tx", "n", "160 735 400 755", "/V (Ana Ruiz)"),
        field("Ch", "m", "160 705 400 725", "/Ff 131072 /V (02) /Opt [[(01) (Single)] [(02) (Married)]]"),
        field("Btn", "y", "125 678 137 690", "/V /Off /AS /Off"),
        field("Btn", "z", "185 678 197 690", "/V /On /AS /On"),
      ],
    );
    expect(filled).toBe(true);
    expect(text).toContain("Name Ana Ruiz");
    expect(text).toContain("Marital status Married");
    expect(text).toContain("Smoker [ ] Yes [X] No");
    expect(text).toContain("- Marital status: Married");
  });

  it("never hands over a password or a hidden field", async () => {
    const { text } = await read(
      [[60, 740, "Name"], [60, 710, "PIN"]],
      [field("Tx", "n", "160 735 400 755", "/V (Ana Ruiz)"), field("Tx", "p", "160 705 400 725", "/Ff 8192 /V (4711)"), field("Tx", "h", "160 605 400 625", "/F 2 /V (hidden words)")],
    );
    expect(text).toContain("Ana Ruiz");
    expect(text).not.toMatch(/4711|hidden words/);
  });

  it("holds a form for empty while only the form's own choice stands in it", async () => {
    const own = field("Tx", "k", "160 735 400 755", "/V (Germany) /DV (Germany)");
    expect((await read([[60, 740, "Country"]], [own])).filled).toBe(false);
  });
  it("the machine code an official form prints on itself is nobody's answer", async () => {
    const { filled, text } = await read([[60, 740, "Name"]], [field("Tx", "PDF417BarCode1", "160 60 400 90", "/Ff 4097 /V (G-28|09/14/26|1) /DV (G-28|09/17/18|1)"), field("Tx", "n", "160 735 400 755", "")]);
    expect(filled).toBe(false);
    expect(text).toBeFalsy();
  });
});
