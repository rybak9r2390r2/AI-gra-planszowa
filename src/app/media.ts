// Przygotowanie załączników w przeglądarce: PDF jako Base64, zdjęcia lekko przeskalowane przez <canvas>.
import { LIMITS, scaleToFit } from "../ai/gemini.ts";
import type { Attachment } from "../ai/gemini.ts";

function readAsDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result));
    r.onerror = () => reject(r.error ?? new Error("Nie udało się odczytać pliku."));
    r.readAsDataURL(blob);
  });
}

async function toBase64(blob: Blob): Promise<string> {
  const url = await readAsDataUrl(blob);
  return url.slice(url.indexOf(",") + 1);
}

async function resizeImage(file: File, maxSide = 1600, quality = 0.85): Promise<Blob> {
  const bitmap = await createImageBitmap(file);
  try {
    const { width, height } = scaleToFit(bitmap.width, bitmap.height, maxSide);
    // Małe zdjęcia JPEG/WEBP wysyłamy bez zmian (brak strat jakości).
    if (width === bitmap.width && file.size < 1.5 * 1024 * 1024 && /jpe?g|webp/.test(file.type)) return file;
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("Brak obsługi canvas.");
    ctx.fillStyle = "#fff";
    ctx.fillRect(0, 0, width, height);
    ctx.drawImage(bitmap, 0, 0, width, height);
    return await new Promise<Blob>((resolve, reject) =>
      canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("Nie udało się skompresować zdjęcia."))), "image/jpeg", quality),
    );
  } finally {
    bitmap.close();
  }
}

export async function prepareAttachment(file: File): Promise<Attachment> {
  const type = file.type || (/\.pdf$/i.test(file.name) ? "application/pdf" : "");
  if (type === "application/pdf") {
    if (file.size > LIMITS.pdfBytes) {
      throw new Error(`${file.name}: PDF ma ${(file.size / 1048576).toFixed(1)} MB, limit to ${LIMITS.pdfBytes / 1048576} MB. Zapisz same strony z punktacją albo zrób zdjęcia.`);
    }
    return { mimeType: "application/pdf", data: await toBase64(file), name: file.name };
  }
  if (type.startsWith("image/")) {
    try {
      const blob = await resizeImage(file);
      return { mimeType: blob.type || "image/jpeg", data: await toBase64(blob), name: file.name };
    } catch {
      // Np. HEIC, którego przeglądarka nie dekoduje: Gemini przyjmuje go bezpośrednio.
      if (/heic|heif/.test(type) && file.size <= LIMITS.imageBytes) return { mimeType: type, data: await toBase64(file), name: file.name };
      throw new Error(`${file.name}: nie udało się przygotować zdjęcia.`);
    }
  }
  throw new Error(`${file.name}: nieobsługiwany typ pliku. Użyj PDF albo zdjęcia (JPG, PNG, WEBP).`);
}
