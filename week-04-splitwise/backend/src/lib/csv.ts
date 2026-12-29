// Spreadsheets run cells that start with these characters as formulas. A leading apostrophe makes
// them show the text instead.
const FORMULA = /^\s*[=+\-@]/;

const toCell = (text: string) => {
  const safe = FORMULA.test(text) ? `'${text}` : text;
  return `"${safe.replaceAll('"', '""')}"`;
};

export const toCsvRow = (values: string[]) => `${values.map(toCell).join(',')}\r\n`;
