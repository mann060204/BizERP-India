import type jsPDF from 'jspdf';

export interface WatermarkPngAsset {
  dataUrl: string;
  width: number;
  height: number;
}

// BizERP Document Theme Primary Accent (#1E3A8A Navy / blue-900)
const THEME_NAVY: [number, number, number] = [30, 58, 138];
const WATERMARK_OPACITY = 0.085;

const watermarkCache = new Map<string, WatermarkPngAsset>();
const inFlightCache = new Map<string, Promise<WatermarkPngAsset | null>>();

export function getCachedThemeWatermark(logoUrl?: string): WatermarkPngAsset | null {
  if (!logoUrl) return null;
  return watermarkCache.get(logoUrl) || null;
}

/**
 * Converts a business logo URL/DataURL into a transparent-background,
 * Navy colour-theme tinted PNG with baked subtle opacity (~8.5%).
 * Strips solid white backgrounds cleanly so table headers/lines stay sharp.
 */
export async function prepareThemeWatermarkPng(
  logoUrl?: string
): Promise<WatermarkPngAsset | null> {
  if (!logoUrl || typeof window === 'undefined') return null;

  const cached = watermarkCache.get(logoUrl);
  if (cached) return cached;

  const existingPromise = inFlightCache.get(logoUrl);
  if (existingPromise) return existingPromise;

  const promise = new Promise<WatermarkPngAsset | null>((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      try {
        const natW = img.naturalWidth || img.width || 200;
        const natH = img.naturalHeight || img.height || 200;
        const maxDim = 440;
        const scale = Math.min(1, maxDim / Math.max(natW, natH));
        const cw = Math.max(1, Math.round(natW * scale));
        const ch = Math.max(1, Math.round(natH * scale));

        const canvas = document.createElement('canvas');
        canvas.width = cw;
        canvas.height = ch;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(null);
          return;
        }

        ctx.clearRect(0, 0, cw, ch);
        ctx.drawImage(img, 0, 0, cw, ch);

        const imgData = ctx.getImageData(0, 0, cw, ch);
        const data = imgData.data;

        let hasTransparency = false;
        for (let i = 3; i < data.length; i += 4) {
          if (data[i] < 245) {
            hasTransparency = true;
            break;
          }
        }

        for (let i = 0; i < data.length; i += 4) {
          const r = data[i];
          const g = data[i + 1];
          const b = data[i + 2];
          const a = data[i + 3];

          if (a < 10) {
            data[i + 3] = 0;
            continue;
          }

          if (!hasTransparency && r > 238 && g > 238 && b > 238) {
            data[i + 3] = 0;
            continue;
          }

          // Harmonize toward BizERP Navy (#1E3A8A) while keeping logo detail
          data[i] = Math.round(r * 0.4 + THEME_NAVY[0] * 0.6);
          data[i + 1] = Math.round(g * 0.4 + THEME_NAVY[1] * 0.6);
          data[i + 2] = Math.round(b * 0.4 + THEME_NAVY[2] * 0.6);
          data[i + 3] = Math.max(1, Math.round(a * WATERMARK_OPACITY));
        }

        ctx.putImageData(imgData, 0, 0);
        const asset: WatermarkPngAsset = {
          dataUrl: canvas.toDataURL('image/png'),
          width: cw,
          height: ch,
        };
        watermarkCache.set(logoUrl, asset);
        resolve(asset);
      } catch {
        resolve(null);
      }
    };
    img.onerror = () => resolve(null);
    img.src = logoUrl;
  }).finally(() => {
    inFlightCache.delete(logoUrl);
  });

  inFlightCache.set(logoUrl, promise);
  return promise;
}

/**
 * Stamps a centered, proportional theme-tinted logo watermark on every page
 * of a jsPDF document. Should be called AFTER tables/headers are drawn.
 */
export function drawJsPdfWatermarkOnAllPages(
  doc: jsPDF,
  watermark: WatermarkPngAsset | null
) {
  if (!watermark || !watermark.dataUrl) return;
  const totalPages = doc.getNumberOfPages();
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();

  const maxBox = Math.min(pageWidth, pageHeight) * 0.42;
  const scale = Math.min(maxBox / (watermark.width || 100), maxBox / (watermark.height || 100));
  const drawW = (watermark.width || 100) * scale;
  const drawH = (watermark.height || 100) * scale;
  const cx = (pageWidth - drawW) / 2;
  const cy = (pageHeight - drawH) / 2;

  for (let i = 1; i <= totalPages; i++) {
    doc.setPage(i);
    try {
      doc.addImage(watermark.dataUrl, 'PNG', cx, cy, drawW, drawH, 'biz_wm', 'FAST');
    } catch {
      // ignore invalid image frame
    }
  }
}
