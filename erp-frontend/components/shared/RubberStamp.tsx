'use client';

import React, { useId } from 'react';
import { normalizeStampStyle, resolveStampHex } from '../../lib/rubberStamp';

interface RubberStampProps {
  business: any;
  stampStyle?: string | null;
  stampColor?: string | null;
  printColor?: string | null;
  className?: string;
}

export default function RubberStamp({
  business,
  stampStyle,
  stampColor,
  printColor,
  className = '',
}: RubberStampProps) {
  const uid = useId().replace(/:/g, '_');
  const style = normalizeStampStyle(stampStyle ?? business?.stampStyle);

  if (style === 'none') {
    return <div className="h-9" aria-hidden="true" />;
  }

  const ink = resolveStampHex(stampColor ?? business?.stampColor, printColor);
  const bizName = String(business?.businessName || business?.name || 'AUTHORIZED FIRM')
    .trim()
    .toUpperCase();
  const ownerName = String(business?.ownerName || '').trim().toUpperCase();
  const city = String(business?.address?.city || '').trim().toUpperCase();
  const logoSrc = business?.logo || '';

  const initialsWords = bizName
    .replace(/[^a-zA-Z0-9\s]/g, ' ')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  const initials =
    initialsWords.length === 0
      ? 'BZ'
      : initialsWords.length === 1
      ? initialsWords[0].slice(0, 2)
      : `${initialsWords[0][0]}${initialsWords[1][0]}`;

  if (style === 'rect-owner') {
    return (
      <div className={`my-1 flex items-center justify-center ${className}`}>
        <svg
          viewBox="0 0 260 108"
          className="w-[126px] h-[52px] select-none"
          style={{ transform: 'rotate(-3deg)', opacity: 0.88 }}
          aria-label="Business & Owner Rubber Stamp"
        >
          <rect x="6" y="6" width="248" height="96" fill="none" stroke={ink} strokeWidth="2.8" />
          <rect x="11" y="11" width="238" height="86" fill="none" stroke={ink} strokeWidth="1.2" />
          <text
            x="130"
            y="30"
            textAnchor="middle"
            fill={ink}
            fontSize="11.5"
            fontWeight="800"
            fontFamily="Arial, Helvetica, sans-serif"
          >
            {`FOR, ${bizName.slice(0, 28)}`}
          </text>
          <line x1="20" y1="38" x2="240" y2="38" stroke={ink} strokeWidth="1" />
          <text
            x="130"
            y="62"
            textAnchor="middle"
            fill={ink}
            fontSize="14.5"
            fontWeight="700"
            fontStyle={ownerName ? 'italic' : 'normal'}
            fontFamily={ownerName ? 'Georgia, Times New Roman, serif' : 'Arial, Helvetica, sans-serif'}
          >
            {ownerName ? ownerName.slice(0, 24) : 'AUTHORISED SEAL'}
          </text>
          <text
            x="130"
            y="84"
            textAnchor="middle"
            fill={ink}
            fontSize="9"
            fontWeight="800"
            fontFamily="Arial, Helvetica, sans-serif"
          >
            {ownerName ? 'PROPRIETOR / AUTHORISED SIGNATORY' : 'AUTHORISED SIGNATORY'}
          </text>
        </svg>
      </div>
    );
  }

  const topArcId = `stamp_top_${uid}`;
  const botArcId = `stamp_bot_${uid}`;
  const clipId = `stamp_clip_${uid}`;
  const innerR = style === 'round-logo' ? 68 : 58;
  const topFontSize = bizName.length > 22 ? 11.5 : 13.5;

  return (
    <div className={`my-0.5 flex items-center justify-center ${className}`}>
      <svg
        viewBox="0 0 220 220"
        className="w-[74px] h-[74px] select-none"
        style={{ transform: 'rotate(-6deg)', opacity: 0.88 }}
        aria-label="Official Business Rubber Stamp"
      >
        <defs>
          {/* Top arc centered around 12 o'clock */}
          <path id={topArcId} d="M 34,110 A 76,76 0 1,1 186,110" />
          {/* Bottom arc centered around 6 o'clock (left to right readable) */}
          <path id={botArcId} d="M 28,110 A 82,82 0 1,0 192,110" />
          <clipPath id={clipId}>
            <circle cx="110" cy={style === 'round-all' && ownerName ? 100 : 110} r={style === 'round-logo' ? 58 : 38} />
          </clipPath>
        </defs>

        {/* Outer Double Ring */}
        <circle cx="110" cy="110" r="100" fill="none" stroke={ink} strokeWidth="3.5" />
        <circle cx="110" cy="110" r="94" fill="none" stroke={ink} strokeWidth="1.4" />
        <circle cx="110" cy="110" r={innerR} fill="none" stroke={ink} strokeWidth="1.5" />

        {style === 'round-logo' && (
          <circle
            cx="110"
            cy="110"
            r="81"
            fill="none"
            stroke={ink}
            strokeWidth="1.6"
            strokeDasharray="4 3.5"
          />
        )}

        {style !== 'round-logo' && (
          <>
            <text x="33" y="114" textAnchor="middle" fill={ink} fontSize="11" fontWeight="bold">
              ★
            </text>
            <text x="187" y="114" textAnchor="middle" fill={ink} fontSize="11" fontWeight="bold">
              ★
            </text>
            <text
              fill={ink}
              fontSize={topFontSize}
              fontWeight="800"
              letterSpacing="1.1"
              fontFamily="Arial, Helvetica, sans-serif"
            >
              <textPath href={`#${topArcId}`} startOffset="50%" textAnchor="middle">
                {bizName.slice(0, 30)}
              </textPath>
            </text>
            <text
              fill={ink}
              fontSize="10.5"
              fontWeight="800"
              letterSpacing="1"
              fontFamily="Arial, Helvetica, sans-serif"
            >
              <textPath href={`#${botArcId}`} startOffset="50%" textAnchor="middle">
                {style === 'round-business'
                  ? city
                    ? `${city.slice(0, 20)} • SEAL`
                    : 'OFFICIAL FIRM SEAL'
                  : 'AUTHORISED SIGNATORY'}
              </textPath>
            </text>
          </>
        )}

        {(style === 'round-all' || style === 'round-logo') &&
          (logoSrc ? (
            <image
              href={logoSrc}
              x={style === 'round-logo' ? 54 : 72}
              y={style === 'round-logo' ? 54 : ownerName ? 62 : 72}
              width={style === 'round-logo' ? 112 : 76}
              height={style === 'round-logo' ? 112 : 76}
              preserveAspectRatio="xMidYMid meet"
              clipPath={`url(#${clipId})`}
            />
          ) : (
            <text
              x="110"
              y={style === 'round-all' && ownerName ? 104 : 118}
              textAnchor="middle"
              fill={ink}
              fontSize={style === 'round-logo' ? 38 : 26}
              fontWeight="900"
              fontFamily="Arial, Helvetica, sans-serif"
            >
              {initials}
            </text>
          ))}

        {style === 'round-all' && ownerName && (
          <>
            <line x1="63" y1="135" x2="157" y2="135" stroke={ink} strokeWidth="1.2" />
            <text
              x="110"
              y="148"
              textAnchor="middle"
              fill={ink}
              fontSize="9.5"
              fontWeight="800"
              fontFamily="Arial, Helvetica, sans-serif"
            >
              {ownerName.slice(0, 18)}
            </text>
          </>
        )}

        {style === 'round-business' && (
          <>
            <text
              x="110"
              y="92"
              textAnchor="middle"
              fill={ink}
              fontSize="11"
              fontWeight="800"
              fontFamily="Arial, Helvetica, sans-serif"
            >
              FOR
            </text>
            <text
              x="110"
              y="116"
              textAnchor="middle"
              fill={ink}
              fontSize="20"
              fontWeight="900"
              fontFamily="Arial, Helvetica, sans-serif"
            >
              {initials}
            </text>
            <text
              x="110"
              y="134"
              textAnchor="middle"
              fill={ink}
              fontSize="8.5"
              fontWeight="800"
              fontFamily="Arial, Helvetica, sans-serif"
            >
              AUTH. SIGNATORY
            </text>
          </>
        )}
      </svg>
    </div>
  );
}
