/**
 * A page of a customer's PDF as a picture (the owner, 31 Dec 2026: "pull the full PDF ... because then it sees the
 * pictures as well"). An assistant given a PDF often reads only its words, so the photos, a scan and a sketch are
 * drawn here, page by page, and handed over as pictures it can look at. Drawn on our own server: nothing is sent
 * anywhere to be read.
 */
import { renderPageAsImage, getDocumentProxy } from 'unpdf';

/* Wide enough to read a photo's caption and a damp meter, small enough for several in one answer. */
const WIDE = 1100, QUALITY = 72;
export const MAX_PICTURES = 4;

/** Pages (1 is the first in the file) as JPEGs: [{ page, data }] with data in base64, or { page, error }. */
export async function pagePictures(buf, pages) {
  const canvas = () => import('@napi-rs/canvas');
  const { loadImage, createCanvas } = await canvas();
  const pdf = await getDocumentProxy(new Uint8Array(buf));
  const out = [];
  for (const page of pages.slice(0, MAX_PICTURES)) {
    if (page < 1 || page > pdf.numPages) { out.push({ page, error: `there is no page ${page} in the file` }); continue; }
    try {
      const png = await loadImage(Buffer.from(await renderPageAsImage(new Uint8Array(buf), page, { canvasImport: canvas, width: WIDE })));
      const c = createCanvas(png.width, png.height);
      c.getContext('2d').drawImage(png, 0, 0);
      out.push({ page, data: c.toBuffer('image/jpeg', QUALITY).toString('base64') });
    } catch (e) { out.push({ page, error: `page ${page} could not be drawn (${String(e.message).slice(0, 80)})` }); }
  }
  return out;
}

/** A photo they sent, turned to a JPEG no wider than it needs to be. An iPhone's HEIC cannot be drawn here. */
export async function photoPicture(buf) {
  const { loadImage, createCanvas } = await import('@napi-rs/canvas');
  try {
    const img = await loadImage(buf), k = Math.min(1, WIDE / Math.max(img.width, img.height)), c = createCanvas(Math.max(1, Math.round(img.width * k)), Math.max(1, Math.round(img.height * k)));
    c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
    return { data: c.toBuffer('image/jpeg', QUALITY).toString('base64') };
  } catch { return { error: 'that photo could not be shown here: open the link' }; }
}
