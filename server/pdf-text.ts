export async function extractPdfTextFromDataUrl(dataUrl: string): Promise<string> {
  const match = dataUrl.match(/^data:application\/pdf;base64,([A-Za-z0-9+/=]+)$/i);
  if (!match) return '';
  const bytes = Buffer.from(match[1], 'base64');
  const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs');
  const document = await pdfjs.getDocument({
    data: new Uint8Array(bytes),
    useWorkerFetch: false,
    useSystemFonts: true,
  }).promise;
  const pages: string[] = [];
  for (let pageNumber = 1; pageNumber <= Math.min(document.numPages, 40); pageNumber++) {
    const page = await document.getPage(pageNumber);
    const content = await page.getTextContent();
    const text = content.items.map((item) => ('str' in item ? item.str : '')).filter(Boolean).join(' ').replace(/\s+/g, ' ').trim();
    if (text) pages.push(text);
  }
  return pages.join('\n\n').slice(0, 100_000);
}
