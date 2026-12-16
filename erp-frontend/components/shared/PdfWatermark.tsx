'use client';

import React, { useEffect, useState } from 'react';
import { getCachedThemeWatermark, prepareThemeWatermarkPng } from '../../lib/pdfWatermark';

interface PdfWatermarkProps {
  logo?: string;
  /** Use true on scrolling/multi-page prints so fixed print positioning repeats on every printed page */
  multiPage?: boolean;
}

/**
 * Renders the business logo as a centered, colour-themed (#1E3A8A Navy)
 * watermark across A4 Print sheets and html2pdf.js exports.
 * Renders nothing when the user has not configured a business logo.
 */
export default function PdfWatermark({ logo, multiPage = false }: PdfWatermarkProps) {
  const [themedSrc, setThemedSrc] = useState<string | null>(() =>
    getCachedThemeWatermark(logo)?.dataUrl || null
  );

  useEffect(() => {
    let active = true;
    if (!logo) {
      setThemedSrc(null);
      return;
    }
    const cached = getCachedThemeWatermark(logo);
    if (cached) {
      setThemedSrc(cached.dataUrl);
      return;
    }
    prepareThemeWatermarkPng(logo).then((asset) => {
      if (active && asset?.dataUrl) {
        setThemedSrc(asset.dataUrl);
      }
    });
    return () => {
      active = false;
    };
  }, [logo]);

  if (!logo) return null;

  const posClass = multiPage
    ? 'absolute inset-0 print:fixed print:inset-0'
    : 'absolute inset-0';

  return (
    <div
      aria-hidden="true"
      className={`${posClass} pointer-events-none select-none flex items-center justify-center overflow-hidden z-20`}
    >
      {themedSrc ? (
        <img
          src={themedSrc}
          alt=""
          className="w-72 h-72 max-w-[60%] max-h-[60%] object-contain"
        />
      ) : (
        <img
          src={logo}
          alt=""
          className="w-72 h-72 max-w-[60%] max-h-[60%] object-contain opacity-[0.08] mix-blend-multiply"
        />
      )}
    </div>
  );
}
