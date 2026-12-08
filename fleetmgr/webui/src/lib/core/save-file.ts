/** Save blob as a download named filename. */
export function saveFile(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.click();
  // Safari still reads the URL a moment after the click.
  setTimeout(() => URL.revokeObjectURL(url), 40_000);
}
