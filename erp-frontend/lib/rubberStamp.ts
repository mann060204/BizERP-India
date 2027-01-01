import { getPrintBillTheme } from './printThemes';

export type StampStyle = 'none' | 'round-all' | 'round-logo' | 'round-business' | 'rect-owner';

export interface StampStyleOption {
  key: StampStyle;
  label: string;
  desc: string;
}

export const STAMP_STYLE_OPTIONS: StampStyleOption[] = [
  {
    key: 'none',
    label: 'No Stamp',
    desc: 'Plain Authorised Signatory text only',
  },
  {
    key: 'round-all',
    label: 'Round Official Seal (All Combined)',
    desc: 'Circular seal with Logo + Business Name + Owner Name',
  },
  {
    key: 'round-logo',
    label: 'Round Logo Seal (Logo Only)',
    desc: 'Circular official seal featuring Business Logo only',
  },
  {
    key: 'round-business',
    label: 'Round Firm Seal (Business Only)',
    desc: 'Traditional round rubber stamp with Business Name & City',
  },
  {
    key: 'rect-owner',
    label: 'Rectangular Stamp (Business + Owner)',
    desc: 'Rectangular ink box stamp with Firm Name & Owner signature',
  },
];

export const STAMP_COLOR_OPTIONS = [
  { key: 'navy', label: 'Royal Navy Ink', hex: '#1e3a8a' },
  { key: 'blue', label: 'Stamp Ink Blue', hex: '#1d4ed8' },
  { key: 'violet', label: 'Deep Indigo Ink', hex: '#4338ca' },
  { key: 'crimson', label: 'Crimson Red Ink', hex: '#9f1239' },
  { key: 'black', label: 'Classic Black Ink', hex: '#111827' },
  { key: 'theme', label: 'Match Bill Theme', hex: '' },
] as const;

export function resolveStampHex(stampColor?: string | null, printColor?: string | null): string {
  if (!stampColor || stampColor === 'navy') return '#1e3a8a';
  if (stampColor === 'theme') return getPrintBillTheme(printColor).heading;
  const found = STAMP_COLOR_OPTIONS.find((c) => c.key === stampColor);
  if (found?.hex) return found.hex;
  if (stampColor.startsWith('#')) return stampColor;
  return '#1e3a8a';
}

export function normalizeStampStyle(raw?: string | null): StampStyle {
  if (
    raw === 'round-all' ||
    raw === 'round-logo' ||
    raw === 'round-business' ||
    raw === 'rect-owner'
  ) {
    return raw;
  }
  return 'none';
}

function getBusinessInitials(name: string): string {
  const words = String(name || 'BZ')
    .replace(/[^a-zA-Z0-9\s]/g, ' ')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (words.length === 0) return 'BZ';
  if (words.length === 1) return words[0].slice(0, 2).toUpperCase();
  return `${words[0][0]}${words[1][0]}`.toUpperCase();
}

function loadImgElement(src: string, timeoutMs = 2000): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    let settled = false;
    const done = (res: HTMLImageElement | null) => {
      if (settled) return;
      settled = true;
      resolve(res);
    };
    const timer = setTimeout(() => done(null), timeoutMs);
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      clearTimeout(timer);
      done(img);
    };
    img.onerror = () => {
      clearTimeout(timer);
      done(null);
    };
    img.src = src;
  });
}

function drawArcText(
  ctx: CanvasRenderingContext2D,
  text: string,
  cx: number,
  cy: number,
  radius: number,
  centerAngleRad: number,
  isBottomArc: boolean,
  stepAngleRad: number
) {
  const chars = Array.from(text);
  if (chars.length === 0) return;
  const totalSpan = (chars.length - 1) * stepAngleRad;
  chars.forEach((ch, idx) => {
    const offset = idx * stepAngleRad - totalSpan / 2;
    const theta = isBottomArc ? centerAngleRad - offset : centerAngleRad + offset;
    ctx.save();
    ctx.translate(cx + radius * Math.cos(theta), cy + radius * Math.sin(theta));
    ctx.rotate(isBottomArc ? theta - Math.PI / 2 : theta + Math.PI / 2);
    ctx.fillText(ch, 0, 0);
    ctx.restore();
  });
}

export interface RenderedStampPng {
  dataUrl: string;
  width: number;
  height: number;
  aspectRatio: number;
}

/**
 * Renders a high-DPI transparent PNG rubber stamp matching the inline SVG <RubberStamp /> component
 * for crisp embedding into pure-vector jsPDF Invoice & Quotation PDFs.
 */
export async function renderRubberStampPng(params: {
  business: any;
  stampStyle?: string | null;
  stampColor?: string | null;
  printColor?: string | null;
  logoDataUrl?: string | null;
}): Promise<RenderedStampPng | null> {
  if (typeof window === 'undefined') return null;
  const style = normalizeStampStyle(params.stampStyle ?? params.business?.stampStyle);
  if (style === 'none') return null;

  const ink = resolveStampHex(params.stampColor ?? params.business?.stampColor, params.printColor);
  const bizName = String(
    params.business?.businessName || params.business?.name || 'AUTHORIZED FIRM'
  )
    .trim()
    .toUpperCase();
  const ownerName = String(params.business?.ownerName || '').trim().toUpperCase();
  const city = String(params.business?.address?.city || '').trim().toUpperCase();
  const logoSrc = params.logoDataUrl || params.business?.logo || '';

  if (style === 'rect-owner') {
    const cw = 780;
    const ch = 340;
    const canvas = document.createElement('canvas');
    canvas.width = cw;
    canvas.height = ch;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;

    ctx.save();
    ctx.translate(cw / 2, ch / 2);
    ctx.rotate((-3 * Math.PI) / 180);
    ctx.globalAlpha = 0.88;
    ctx.strokeStyle = ink;
    ctx.fillStyle = ink;

    const bw = 700;
    const bh = 270;
    // Outer and inner crisp box
    ctx.lineWidth = 8;
    ctx.strokeRect(-bw / 2, -bh / 2, bw, bh);
    ctx.lineWidth = 3;
    ctx.strokeRect(-bw / 2 + 14, -bh / 2 + 14, bw - 28, bh - 28);

    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    const topText = `FOR, ${bizName.slice(0, 34)}`;
    ctx.font = 'bold 34px Helvetica, Arial, sans-serif';
    ctx.fillText(topText, 0, -68, bw - 56);

    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.moveTo(-bw / 2 + 34, -36);
    ctx.lineTo(bw / 2 - 34, -36);
    ctx.stroke();

    if (ownerName) {
      ctx.font = 'italic bold 42px Georgia, Times New Roman, serif';
      ctx.fillText(ownerName.slice(0, 26), 0, 14, bw - 60);
    } else {
      ctx.font = 'bold 32px Helvetica, Arial, sans-serif';
      ctx.fillText('AUTHORISED SEAL', 0, 14, bw - 60);
    }

    ctx.font = 'bold 26px Helvetica, Arial, sans-serif';
    ctx.fillText(ownerName ? 'PROPRIETOR / AUTHORISED SIGNATORY' : 'AUTHORISED SIGNATORY', 0, 82, bw - 56);

    ctx.restore();
    return { dataUrl: canvas.toDataURL('image/png'), width: cw, height: ch, aspectRatio: cw / ch };
  }

  // Round Seal Styles ('round-all', 'round-logo', 'round-business')
  const size = 680;
  const cx = size / 2;
  const cy = size / 2;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  let logoImg: HTMLImageElement | null = null;
  if ((style === 'round-all' || style === 'round-logo') && logoSrc) {
    logoImg = await loadImgElement(logoSrc);
  }

  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate((-6 * Math.PI) / 180);
  ctx.translate(-cx, -cy);
  ctx.globalAlpha = 0.88;
  ctx.strokeStyle = ink;
  ctx.fillStyle = ink;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  // Outer Double Ring
  ctx.lineWidth = 10;
  ctx.beginPath();
  ctx.arc(cx, cy, 304, 0, Math.PI * 2);
  ctx.stroke();

  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.arc(cx, cy, 286, 0, Math.PI * 2);
  ctx.stroke();

  // Inner Ring
  const innerR = style === 'round-logo' ? 210 : 178;
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.arc(cx, cy, innerR, 0, Math.PI * 2);
  ctx.stroke();

  // Side ornament stars between top & bottom curved text
  if (style !== 'round-logo') {
    ctx.font = 'bold 34px Helvetica, Arial, sans-serif';
    ctx.fillText('★', cx - 235, cy);
    ctx.fillText('★', cx + 235, cy);
  }

  const topLabel = bizName.slice(0, 30);
  const topStep = Math.min(0.16, 2.75 / Math.max(8, topLabel.length));

  if (style === 'round-all') {
    ctx.font = 'bold 42px Helvetica, Arial, sans-serif';
    drawArcText(ctx, topLabel, cx, cy, 234, -Math.PI / 2, false, topStep);

    const botLabel = 'AUTHORISED SIGNATORY';
    ctx.font = 'bold 34px Helvetica, Arial, sans-serif';
    drawArcText(ctx, botLabel, cx, cy, 234, Math.PI / 2, true, 0.125);

    if (logoImg) {
      const boxR = ownerName ? 112 : 146;
      const logoCy = ownerName ? cy - 28 : cy;
      ctx.save();
      ctx.beginPath();
      ctx.arc(cx, logoCy, boxR, 0, Math.PI * 2);
      ctx.clip();
      const natW = logoImg.naturalWidth || logoImg.width || 100;
      const natH = logoImg.naturalHeight || logoImg.height || 100;
      const scale = Math.min((boxR * 1.8) / natW, (boxR * 1.8) / natH);
      const dw = natW * scale;
      const dh = natH * scale;
      ctx.drawImage(logoImg, cx - dw / 2, logoCy - dh / 2, dw, dh);
      ctx.restore();
    } else {
      ctx.font = 'bold 92px Helvetica, Arial, sans-serif';
      ctx.fillText(getBusinessInitials(bizName), cx, ownerName ? cy - 32 : cy);
    }

    if (ownerName) {
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(cx - 142, cy + 78);
      ctx.lineTo(cx + 142, cy + 78);
      ctx.stroke();
      ctx.font = 'bold 30px Helvetica, Arial, sans-serif';
      ctx.fillText(ownerName.slice(0, 18), cx, cy + 114, 260);
    }
  } else if (style === 'round-logo') {
    // Dashed middle seal border for Logo-Only look
    ctx.save();
    ctx.setLineDash([12, 10]);
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.arc(cx, cy, 248, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();

    if (logoImg) {
      const boxR = 186;
      ctx.save();
      ctx.beginPath();
      ctx.arc(cx, cy, boxR, 0, Math.PI * 2);
      ctx.clip();
      const natW = logoImg.naturalWidth || logoImg.width || 100;
      const natH = logoImg.naturalHeight || logoImg.height || 100;
      const scale = Math.min((boxR * 1.82) / natW, (boxR * 1.82) / natH);
      const dw = natW * scale;
      const dh = natH * scale;
      ctx.drawImage(logoImg, cx - dw / 2, cy - dh / 2, dw, dh);
      ctx.restore();
    } else {
      ctx.font = 'bold 130px Helvetica, Arial, sans-serif';
      ctx.fillText(getBusinessInitials(bizName), cx, cy);
    }
  } else if (style === 'round-business') {
    ctx.font = 'bold 42px Helvetica, Arial, sans-serif';
    drawArcText(ctx, topLabel, cx, cy, 234, -Math.PI / 2, false, topStep);

    const botLabel = city ? `${city.slice(0, 20)} • SEAL` : 'OFFICIAL FIRM SEAL';
    ctx.font = 'bold 34px Helvetica, Arial, sans-serif';
    drawArcText(ctx, botLabel, cx, cy, 234, Math.PI / 2, true, 0.13);

    ctx.font = 'bold 32px Helvetica, Arial, sans-serif';
    ctx.fillText('FOR', cx, cy - 52);
    ctx.font = 'bold 44px Helvetica, Arial, sans-serif';
    ctx.fillText(getBusinessInitials(bizName), cx, cy + 4);
    ctx.font = 'bold 26px Helvetica, Arial, sans-serif';
    ctx.fillText('AUTH. SIGNATORY', cx, cy + 62);
  }

  ctx.restore();
  return { dataUrl: canvas.toDataURL('image/png'), width: size, height: size, aspectRatio: 1 };
}
