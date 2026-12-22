/* Saves an export as a file using an ordinary browser download. */
const TYPES = [
  [/\.csv$/i, 'text/csv;charset=utf-8'],
  [/\.json$/i, 'application/json'],
];

export const browserDownloads = {
  async save({ filename, data }) {
    const type = (TYPES.find(([re]) => re.test(filename)) || [null, 'text/plain;charset=utf-8'])[1];
    const url = URL.createObjectURL(new Blob([data], { type }));
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.style.display = 'none';
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 10000);
  },
};
