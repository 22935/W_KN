export function createReaderPdf() {
  const objects = new Array(16).fill("");
  objects[1] =
    "<< /Type /Catalog /Pages 2 0 R /Outlines 5 0 R /PageMode /UseOutlines >>";
  objects[2] = "<< /Type /Pages /Kids [6 0 R 8 0 R 10 0 R] /Count 3 >>";
  objects[3] = "<< /Type /Font /Subtype /Type1 /BaseFont /Times-Roman >>";
  objects[4] = "<< /Type /Font /Subtype /Type1 /BaseFont /Times-Bold >>";
  objects[15] = "<< /Type /Font /Subtype /Type1 /BaseFont /Times-Italic >>";
  objects[5] = "<< /Type /Outlines /First 12 0 R /Last 14 0 R /Count 3 >>";
  const escape = (value) => value.replace(/[\\()]/g, "\\$&");
  const text = (value, x, y, size = 12, font = "F1") =>
    "BT /" +
    font +
    " " +
    size +
    " Tf 1 0 0 1 " +
    x +
    " " +
    y +
    " Tm (" +
    escape(value) +
    ") Tj ET";
  const paragraph = (value, y, size = 12) => {
    const words = value.split(" ");
    const lines = [];
    let line = "";
    for (const word of words) {
      if ((line + " " + word).length > 82) {
        lines.push(line);
        line = word;
      } else line += (line ? " " : "") + word;
    }
    if (line) lines.push(line);
    return lines
      .map((line, index) => text(line, 56, y - index * 18, size))
      .join("\n");
  };
  const header = (number) => [
    text("LOCAL READER VERIFICATION FIXTURE", 56, 758, 9),
    text("Yanshan / 2026", 464, 758, 9),
    "0.4 w 56 748 m 556 748 l S",
    text(
      "This PDF is generated test data, not a published research article.",
      142,
      34,
      9,
      "F3",
    ),
    text(String(number), 303, 18, 10),
  ];
  const contents = [
    [
      ...header(1),
      text("Dynamic Mode Decomposition", 119, 697, 24, "F2"),
      text("for Complex Systems", 181, 668, 24, "F2"),
      text("Local Reader Verification Fixture", 192, 623, 13, "F2"),
      text(
        "A self-contained PDF for interface and persistence tests",
        155,
        603,
        11,
        "F3",
      ),
      "0.5 w 56 576 m 556 576 l S",
      text("Abstract", 56, 552, 15, "F2"),
      paragraph(
        "Dynamic Mode Decomposition (DMD) is used here as a reading example. This locally generated document verifies rendering, text selection, document outlines, page navigation, reading notes, bookmarks, and searchable text. The content is a test fixture and does not make scientific claims.",
        529,
      ),
      text(
        "Keywords: reading workspace, DMD, structured notes, local first",
        56,
        414,
        11,
        "F3",
      ),
      "0.5 w 56 399 m 556 399 l S",
      text("1  Introduction", 56, 370, 19, "F2"),
      paragraph(
        "A personal research workspace should keep the source document close to the ideas it inspires. A note can preserve a quotation, a page reference, a question, or a connection to another project. Reading position and bibliographic information provide the context for returning to unfinished work.",
        340,
      ),
      paragraph(
        "The document viewer presents the original page without rewriting it. Notes remain editable and private. A saved bookmark links to a stable PDF resource rather than to an unrelated file with the same name.",
        226,
      ),
      paragraph(
        "The following pages contain distinctive terms to verify document search and page navigation. They are deliberately short so automated browser checks remain reproducible.",
        130,
      ),
    ].join("\n"),
    [
      ...header(2),
      text("2  Methodology", 56, 704, 21, "F2"),
      paragraph(
        "The Koopman operator appears on this page to provide a searchable term. The reader can search across pages, select a passage, and attach a note to the current PDF and page. No automatic summary or translation is claimed by this fixture.",
        666,
      ),
      text("2.1  A clear reading workflow", 56, 553, 16, "F2"),
      paragraph(
        "Collect the source, record bibliographic details, read with a purpose, and keep a short note in your own words. Related documents can be grouped by a project or connected through shared tags.",
        520,
      ),
      text("x(t + 1) = A x(t)", 235, 419, 18, "F3"),
      text("2.2  Durable context", 56, 363, 16, "F2"),
      paragraph(
        "Page references are bound to an immutable PDF resource. A translation note may keep both the source quote and a manually reviewed result. Saving uses the existing version checks so another window cannot be silently overwritten.",
        329,
      ),
    ].join("\n"),
    [
      ...header(3),
      text("3  References and further reading", 56, 704, 21, "F2"),
      paragraph(
        "This page verifies that a bookmark can point to a later page and that navigation is restored when the document is opened again.",
        660,
      ),
      text("References", 56, 573, 17, "F2"),
      paragraph(
        "[1] Yanshan. Local reader verification fixture. Generated for software testing, 2026.",
        537,
      ),
      paragraph(
        "[2] Mozilla PDF.js. Client-side PDF rendering library. Refer to the installed package for license and implementation documentation.",
        480,
      ),
      text("Reading checklist", 56, 386, 17, "F2"),
      paragraph(
        "Can you find the research question? Which claims need further evidence? What would you explain differently? Record your own interpretation, not just copied text.",
        350,
      ),
    ].join("\n"),
  ];
  for (let index = 0; index < 3; index++) {
    const page = 6 + index * 2;
    objects[page] =
      "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 3 0 R /F2 4 0 R /F3 15 0 R >> >> /Contents " +
      (page + 1) +
      " 0 R >>";
    objects[page + 1] =
      "<< /Length " +
      Buffer.byteLength(contents[index], "ascii") +
      " >>\nstream\n" +
      contents[index] +
      "\nendstream";
  }
  objects[12] =
    "<< /Title (1 Introduction) /Parent 5 0 R /Next 13 0 R /Dest [6 0 R /XYZ null 740 null] >>";
  objects[13] =
    "<< /Title (2 Methodology) /Parent 5 0 R /Prev 12 0 R /Next 14 0 R /Dest [8 0 R /XYZ null 740 null] >>";
  objects[14] =
    "<< /Title (3 References) /Parent 5 0 R /Prev 13 0 R /Dest [10 0 R /XYZ null 740 null] >>";
  let pdf = "%PDF-1.7\n";
  const offsets = [0];
  for (let index = 1; index < objects.length; index++) {
    offsets[index] = Buffer.byteLength(pdf, "ascii");
    pdf += index + " 0 obj\n" + objects[index] + "\nendobj\n";
  }
  const xref = Buffer.byteLength(pdf, "ascii");
  pdf += "xref\n0 " + objects.length + "\n0000000000 65535 f \n";
  for (let index = 1; index < objects.length; index++)
    pdf += String(offsets[index]).padStart(10, "0") + " 00000 n \n";
  pdf +=
    "trailer\n<< /Size " +
    objects.length +
    " /Root 1 0 R >>\nstartxref\n" +
    xref +
    "\n%%EOF\n";
  return Buffer.from(pdf, "ascii");
}
