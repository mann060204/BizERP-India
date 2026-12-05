'use client';

import React, { useMemo, useState } from 'react';
import { Globe, MapPin, Crosshair, ZoomIn, RotateCcw } from 'lucide-react';
import { fmtINR } from '../../lib/report-export';

export interface AreaSalePoint {
  areaKey: string;
  areaLabel: string;
  city: string;
  state: string;
  country: string;
  invoiceCount: number;
  customerCount: number;
  totalSales: number;
  totalReceived: number;
  outstanding: number;
  sharePct: number;
  topProduct: string;
  avgOrderValue: number;
}

interface WorldSalesMapProps {
  areas: AreaSalePoint[];
  selectedAreaKey: string | null;
  onSelectArea: (area: AreaSalePoint | null) => void;
}

// [lon, lat] lookup across World countries, all Indian states/UTs, and major trade cities
const GEO_COORDS: Record<string, [number, number]> = {
  // Countries
  india: [78.96, 21.5],
  'united states': [-98.58, 39.83],
  usa: [-98.58, 39.83],
  'united kingdom': [-2.0, 54.0],
  uk: [-2.0, 54.0],
  uae: [54.37, 24.45],
  'united arab emirates': [54.37, 24.45],
  singapore: [103.82, 1.35],
  australia: [133.77, -25.27],
  canada: [-106.35, 56.13],
  germany: [10.45, 51.17],
  france: [2.21, 46.23],
  japan: [138.25, 36.2],
  china: [104.19, 35.86],
  'saudi arabia': [45.08, 23.89],
  qatar: [51.18, 25.35],
  oman: [55.97, 21.47],
  kuwait: [47.48, 29.31],
  bangladesh: [90.36, 23.68],
  nepal: [84.12, 28.39],
  'sri lanka': [80.77, 7.87],
  malaysia: [101.98, 4.21],
  thailand: [100.99, 15.87],
  indonesia: [113.92, -0.79],
  italy: [12.57, 41.87],
  spain: [-3.75, 40.46],
  netherlands: [5.29, 52.13],
  brazil: [-51.93, -14.24],
  'south africa': [22.94, -30.56],
  nigeria: [8.68, 9.08],
  kenya: [37.91, -0.02],

  // Indian States & UTs
  gujarat: [71.19, 22.26],
  maharashtra: [75.71, 19.75],
  delhi: [77.21, 28.61],
  'new delhi': [77.21, 28.61],
  karnataka: [75.71, 15.32],
  'tamil nadu': [78.66, 11.13],
  rajasthan: [74.22, 27.02],
  'uttar pradesh': [80.95, 26.85],
  telangana: [79.02, 18.11],
  'andhra pradesh': [79.74, 15.91],
  'west bengal': [87.85, 22.99],
  punjab: [75.34, 31.15],
  haryana: [76.09, 29.06],
  'madhya pradesh': [78.66, 22.97],
  kerala: [76.27, 10.85],
  bihar: [85.31, 25.1],
  odisha: [85.1, 20.95],
  assam: [92.94, 26.2],
  jharkhand: [85.28, 23.61],
  chhattisgarh: [81.87, 21.28],
  uttarakhand: [79.02, 30.07],
  'himachal pradesh': [77.17, 31.1],
  goa: [74.12, 15.3],
  chandigarh: [76.78, 30.73],
  puducherry: [79.81, 11.94],
  'jammu and kashmir': [75.34, 33.78],

  // Indian & Global Commercial Cities
  surat: [72.83, 21.17],
  ahmedabad: [72.57, 23.02],
  vadodara: [73.18, 22.31],
  baroda: [73.18, 22.31],
  rajkot: [70.8, 22.3],
  bhavnagar: [72.15, 21.76],
  jamnagar: [70.06, 22.47],
  vapi: [72.91, 20.39],
  bharuch: [72.99, 21.7],
  ankleshwar: [73.01, 21.63],
  navsari: [72.95, 20.95],
  valsad: [72.93, 20.61],
  anand: [72.93, 22.56],
  mehsana: [72.37, 23.59],
  morbi: [70.84, 22.82],
  mumbai: [72.88, 19.08],
  pune: [73.86, 18.52],
  nagpur: [79.09, 21.15],
  nashik: [73.79, 19.99],
  thane: [72.98, 19.22],
  bhiwandi: [73.06, 19.3],
  ichalkaranji: [74.46, 16.69],
  solapur: [75.91, 17.66],
  aurangabad: [75.34, 19.88],
  bengaluru: [77.59, 12.97],
  bangalore: [77.59, 12.97],
  mysuru: [76.64, 12.3],
  hubli: [75.12, 15.36],
  chennai: [80.27, 13.08],
  coimbatore: [76.96, 11.02],
  tiruppur: [77.34, 11.11],
  erode: [77.72, 11.34],
  madurai: [78.12, 9.93],
  salem: [78.15, 11.66],
  hyderabad: [78.49, 17.39],
  visakhapatnam: [83.22, 17.69],
  vijayawada: [80.65, 16.51],
  kolkata: [88.36, 22.57],
  howrah: [88.31, 22.59],
  jaipur: [75.79, 26.91],
  jodhpur: [73.02, 26.24],
  udaipur: [73.71, 24.59],
  bhilwara: [74.63, 25.35],
  kota: [75.86, 25.21],
  pali: [73.32, 25.77],
  indore: [75.86, 22.72],
  bhopal: [77.41, 23.26],
  lucknow: [80.95, 26.85],
  kanpur: [80.33, 26.45],
  varanasi: [82.97, 25.32],
  agra: [78.01, 27.18],
  noida: [77.39, 28.54],
  ghaziabad: [77.45, 28.67],
  gurugram: [77.03, 28.46],
  gurgaon: [77.03, 28.46],
  faridabad: [77.32, 28.41],
  panipat: [76.96, 29.39],
  ludhiana: [75.86, 30.9],
  amritsar: [74.87, 31.63],
  jalandhar: [75.58, 31.33],
  kochi: [76.27, 9.93],
  ernakulam: [76.3, 9.98],
  patna: [85.14, 25.59],
  ranchi: [85.31, 23.34],
  bhubaneswar: [85.82, 20.3],
  raipur: [81.63, 21.25],
  guwahati: [91.74, 26.14],
  dubai: [55.27, 25.2],
  'abu dhabi': [54.38, 24.45],
  london: [-0.13, 51.51],
  'new york': [-74.01, 40.71],
  'los angeles': [-118.24, 34.05],
  chicago: [-87.63, 41.88],
  toronto: [-79.38, 43.65],
  sydney: [151.21, -33.87],
  tokyo: [139.69, 35.69],
  riyadh: [46.68, 24.71],
  doha: [51.53, 25.29],
  dhaka: [90.41, 23.81],
  kathmandu: [85.32, 27.72],
  colombo: [79.86, 6.93],
};

function deterministicJitter(seed: string): [number, number] {
  let h = 0;
  for (let i = 0; i < seed.length; i++) {
    h = (h * 31 + seed.charCodeAt(i)) >>> 0;
  }
  const dx = ((h % 100) / 100 - 0.5) * 1.4;
  const dy = ((((h >> 8) % 100) / 100) - 0.5) * 1.4;
  return [dx, dy];
}

function resolveCoords(city: string, state: string, country: string): { lon: number; lat: number; exact: boolean } {
  const c = city.trim().toLowerCase();
  const s = state.trim().toLowerCase();
  const k = country.trim().toLowerCase();

  if (GEO_COORDS[c]) return { lon: GEO_COORDS[c][0], lat: GEO_COORDS[c][1], exact: true };
  // Partial city match (e.g. "Surat City" -> "surat")
  for (const [key, coords] of Object.entries(GEO_COORDS)) {
    if (key.length > 3 && c.includes(key)) {
      return { lon: coords[0], lat: coords[1], exact: true };
    }
  }
  if (GEO_COORDS[s]) {
    const [dx, dy] = deterministicJitter(c || s);
    return { lon: GEO_COORDS[s][0] + dx, lat: GEO_COORDS[s][1] + dy, exact: false };
  }
  if (GEO_COORDS[k]) {
    const [dx, dy] = deterministicJitter(`${c}_${s}`);
    return { lon: GEO_COORDS[k][0] + dx * 2, lat: GEO_COORDS[k][1] + dy * 2, exact: false };
  }
  const [dx, dy] = deterministicJitter(`${c}_${s}_${k}`);
  return { lon: 78.96 + dx * 2, lat: 21.5 + dy * 2, exact: false };
}

// Equirectangular projection onto 1000 x 500 world SVG
const toXY = (lon: number, lat: number): [number, number] => [
  ((lon + 180) / 360) * 1000,
  ((90 - lat) / 180) * 500,
];

// Clean, well-proportioned Natural-Earth-style continent vector polygons (1000x500 equirectangular)
const CONTINENT_PATHS: { name: string; d: string }[] = [
  {
    name: 'North America',
    d: 'M 65 82 L 105 58 L 165 44 L 228 40 L 295 48 L 328 74 L 305 98 L 285 112 L 298 136 L 268 158 L 254 185 L 235 198 L 228 214 L 246 226 L 234 235 L 210 218 L 188 188 L 154 166 L 136 130 L 92 102 Z',
  },
  {
    name: 'Greenland',
    d: 'M 332 32 L 388 26 L 418 46 L 384 74 L 342 66 Z',
  },
  {
    name: 'South America',
    d: 'M 255 224 L 296 226 L 344 252 L 388 276 L 394 308 L 368 352 L 336 392 L 312 436 L 294 452 L 282 422 L 274 358 L 260 302 L 246 254 Z',
  },
  {
    name: 'Europe',
    d: 'M 468 118 L 484 86 L 516 62 L 566 56 L 604 68 L 608 106 L 584 128 L 552 138 L 528 144 L 502 150 L 474 148 Z',
  },
  {
    name: 'UK & Ireland',
    d: 'M 476 106 L 492 98 L 496 122 L 478 124 Z',
  },
  {
    name: 'Africa',
    d: 'M 460 162 L 518 156 L 574 166 L 606 196 L 638 228 L 622 268 L 592 318 L 568 356 L 542 358 L 516 322 L 504 274 L 468 250 L 444 222 L 448 188 Z',
  },
  {
    name: 'Madagascar',
    d: 'M 624 304 L 636 298 L 634 334 L 620 338 Z',
  },
  {
    name: 'Middle East & Asia',
    d: 'M 596 112 L 622 72 L 694 52 L 792 48 L 892 64 L 948 82 L 908 108 L 876 138 L 856 172 L 824 202 L 794 218 L 768 206 L 748 228 L 724 248 L 702 224 L 676 192 L 642 204 L 614 196 L 598 164 Z',
  },
  {
    name: 'India (Highlighted Subcontinent)',
    d: 'M 690 156 L 716 154 L 740 168 L 744 190 L 722 228 L 708 226 L 694 192 L 682 178 Z',
  },
  {
    name: 'Sri Lanka',
    d: 'M 722 230 L 728 232 L 727 242 L 721 240 Z',
  },
  {
    name: 'Japan',
    d: 'M 884 128 L 902 114 L 906 144 L 888 158 Z',
  },
  {
    name: 'SE Asia Archipelago',
    d: 'M 780 236 L 814 238 L 838 256 L 802 264 L 774 252 Z M 844 242 L 866 238 L 870 260 L 848 262 Z',
  },
  {
    name: 'Australia & NZ',
    d: 'M 812 314 L 868 300 L 906 318 L 916 356 L 882 384 L 826 376 L 802 350 Z M 934 374 L 952 362 L 954 390 L 936 398 Z',
  },
];

type ZoomPreset = 'world' | 'india' | 'focus';

export default function WorldSalesMap({ areas, selectedAreaKey, onSelectArea }: WorldSalesMapProps) {
  const [zoomPreset, setZoomPreset] = useState<ZoomPreset>('world');
  const [locateQuery, setLocateQuery] = useState('');
  const [hoveredKey, setHoveredKey] = useState<string | null>(null);

  const plotted = useMemo(() => {
    const maxSales = Math.max(1, ...areas.map((a) => a.totalSales || 0));
    return areas.map((area) => {
      const coords = resolveCoords(area.city, area.state, area.country);
      const [x, y] = toXY(coords.lon, coords.lat);
      const intensity = (area.totalSales || 0) / maxSales;
      const radiusBase = zoomPreset === 'world' ? 5.5 : zoomPreset === 'india' ? 1.8 : 1.4;
      const radiusScale = zoomPreset === 'world' ? 14 : zoomPreset === 'india' ? 3.8 : 2.8;
      const r = radiusBase + Math.sqrt(intensity) * radiusScale;
      return { ...area, lon: coords.lon, lat: coords.lat, x, y, r, intensity, exact: coords.exact };
    });
  }, [areas, zoomPreset]);

  const selectedPoint = useMemo(
    () => plotted.find((p) => p.areaKey === selectedAreaKey) || null,
    [plotted, selectedAreaKey]
  );

  const activeHover = useMemo(
    () => plotted.find((p) => p.areaKey === hoveredKey) || selectedPoint,
    [plotted, hoveredKey, selectedPoint]
  );

  const locateMatches = useMemo(() => {
    const q = locateQuery.trim().toLowerCase();
    if (!q) return plotted.slice(0, 6);
    return plotted.filter(
      (p) =>
        p.areaLabel.toLowerCase().includes(q) ||
        p.city.toLowerCase().includes(q) ||
        p.state.toLowerCase().includes(q) ||
        p.country.toLowerCase().includes(q)
    );
  }, [plotted, locateQuery]);

  const viewBox = useMemo(() => {
    if (zoomPreset === 'india') {
      return '665 138 118 112';
    }
    if (zoomPreset === 'focus' && selectedPoint) {
      const w = 140;
      const h = 95;
      const vx = Math.max(0, Math.min(1000 - w, selectedPoint.x - w / 2));
      const vy = Math.max(10, Math.min(500 - h, selectedPoint.y - h / 2));
      return `${vx.toFixed(1)} ${vy.toFixed(1)} ${w} ${h}`;
    }
    return '20 18 960 455';
  }, [zoomPreset, selectedPoint]);

  const handleLocatePick = (pt: typeof plotted[number]) => {
    onSelectArea(pt);
    setLocateQuery(pt.areaLabel);
    setZoomPreset('focus');
  };

  return (
    <div className="bg-white border border-slate-200 rounded-xl shadow-sm overflow-hidden">
      {/* Map Controls Strip */}
      <div className="px-4 py-3 border-b border-slate-100 flex flex-wrap items-center justify-between gap-3 bg-slate-50/70">
        <div className="flex items-center gap-2">
          <div className="w-7 h-7 rounded-lg bg-indigo-50 border border-indigo-200 flex items-center justify-center text-indigo-600">
            <Globe className="w-4 h-4" />
          </div>
          <div>
            <h3 className="text-xs font-bold uppercase tracking-wider text-slate-800">
              Global Area Sales Locator Map
            </h3>
            <p className="text-[11px] text-slate-500">
              Click any marker or search below to locate an area and inspect regional sales
            </p>
          </div>
        </div>

        <div className="print:hidden flex flex-wrap items-center gap-2">
          {/* Quick Area Locator */}
          <div className="relative">
            <Crosshair className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={locateQuery}
              onChange={(e) => setLocateQuery(e.target.value)}
              placeholder="Locate city, state, country..."
              className="pl-8 pr-3 py-1.5 text-xs bg-white border border-slate-200 rounded-lg w-52 focus:outline-none focus:border-indigo-400"
            />
          </div>

          <div className="inline-flex bg-slate-100 rounded-lg p-0.5 border border-slate-200">
            <button
              type="button"
              onClick={() => setZoomPreset('world')}
              className={`px-2.5 py-1 rounded-md text-xs font-semibold transition ${
                zoomPreset === 'world' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              World View
            </button>
            <button
              type="button"
              onClick={() => setZoomPreset('india')}
              className={`px-2.5 py-1 rounded-md text-xs font-semibold transition ${
                zoomPreset === 'india' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              India Focus
            </button>
            {selectedPoint && (
              <button
                type="button"
                onClick={() => setZoomPreset('focus')}
                className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-xs font-semibold transition ${
                  zoomPreset === 'focus' ? 'bg-white text-indigo-700 shadow-sm' : 'text-indigo-600 hover:text-indigo-800'
                }`}
              >
                <ZoomIn className="w-3 h-3" /> Focus
              </button>
            )}
          </div>

          {selectedPoint && (
            <button
              type="button"
              onClick={() => {
                onSelectArea(null);
                setLocateQuery('');
                setZoomPreset('world');
              }}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white text-xs font-semibold text-slate-600 hover:bg-slate-50"
            >
              <RotateCcw className="w-3 h-3" /> Reset
            </button>
          )}
        </div>
      </div>

      {/* Quick Locate Chips */}
      {locateMatches.length > 0 && (
        <div className="print:hidden px-4 py-2 border-b border-slate-100 bg-white flex flex-wrap items-center gap-1.5">
          <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 mr-1">
            Locate:
          </span>
          {locateMatches.slice(0, 8).map((pt) => {
            const isSel = pt.areaKey === selectedAreaKey;
            return (
              <button
                key={pt.areaKey}
                type="button"
                onClick={() => handleLocatePick(pt)}
                className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-medium border transition ${
                  isSel
                    ? 'bg-indigo-600 text-white border-indigo-600'
                    : 'bg-slate-50 text-slate-700 border-slate-200 hover:border-indigo-300 hover:text-indigo-700'
                }`}
              >
                <MapPin className="w-2.5 h-2.5" />
                {pt.areaLabel}
                <span className={`text-[10px] ${isSel ? 'text-indigo-100' : 'text-slate-400'}`}>
                  {fmtINR(pt.totalSales)}
                </span>
              </button>
            );
          })}
        </div>
      )}

      {/* Map Canvas */}
      <div className="relative bg-gradient-to-b from-slate-50 via-sky-50/40 to-slate-100/70">
        <svg
          viewBox={viewBox}
          className="w-full h-[360px] sm:h-[420px] select-none transition-all duration-300"
          role="img"
          aria-label="World Sales Map"
        >
          {/* Graticule grid */}
          <g stroke="#e2e8f0" strokeWidth={zoomPreset === 'world' ? 0.5 : 0.15} strokeDasharray="3 3">
            {[100, 200, 300, 400].map((y) => (
              <line key={`lat-${y}`} x1={0} y1={y} x2={1000} y2={y} />
            ))}
            {[125, 250, 375, 500, 625, 750, 875].map((x) => (
              <line key={`lon-${x}`} x1={x} y1={0} x2={x} y2={500} />
            ))}
          </g>

          {/* Equator subtle line */}
          <line x1={0} y1={250} x2={1000} y2={250} stroke="#cbd5e1" strokeWidth={zoomPreset === 'world' ? 0.7 : 0.2} />

          {/* Continents */}
          <g>
            {CONTINENT_PATHS.map((c) => {
              const isIndia = c.name.startsWith('India');
              return (
                <path
                  key={c.name}
                  d={c.d}
                  fill={isIndia ? '#eef2ff' : '#e2e8f0'}
                  stroke={isIndia ? '#a5b4fc' : '#cbd5e1'}
                  strokeWidth={zoomPreset === 'world' ? 0.9 : 0.35}
                  strokeLinejoin="round"
                />
              );
            })}
          </g>

          {/* Sales Markers */}
          <g>
            {plotted.map((pt) => {
              const isSelected = pt.areaKey === selectedAreaKey;
              const isHovered = pt.areaKey === hoveredKey;
              const fill = isSelected
                ? '#f97316'
                : pt.intensity > 0.65
                ? '#4f46e5'
                : pt.intensity > 0.3
                ? '#0ea5e9'
                : '#10b981';

              return (
                <g
                  key={pt.areaKey}
                  className="cursor-pointer"
                  onMouseEnter={() => setHoveredKey(pt.areaKey)}
                  onMouseLeave={() => setHoveredKey(null)}
                  onClick={() => {
                    onSelectArea(isSelected ? null : pt);
                  }}
                >
                  {/* Outer halo */}
                  <circle
                    cx={pt.x}
                    cy={pt.y}
                    r={pt.r * (isSelected || isHovered ? 1.85 : 1.45)}
                    fill={fill}
                    fillOpacity={isSelected ? 0.25 : 0.16}
                  />
                  {/* Core bubble */}
                  <circle
                    cx={pt.x}
                    cy={pt.y}
                    r={pt.r}
                    fill={fill}
                    fillOpacity={0.9}
                    stroke="#ffffff"
                    strokeWidth={zoomPreset === 'world' ? 1.4 : 0.45}
                  />
                  {/* Label for top or active points */}
                  {(isSelected || isHovered || pt.intensity > 0.55 || zoomPreset !== 'world') && (
                    <text
                      x={pt.x}
                      y={pt.y - pt.r - (zoomPreset === 'world' ? 4 : 1.4)}
                      textAnchor="middle"
                      fontSize={zoomPreset === 'world' ? 9 : 2.9}
                      fontWeight={isSelected ? 700 : 600}
                      fill={isSelected ? '#c2410c' : '#1e293b'}
                      className="pointer-events-none"
                    >
                      {pt.city}
                    </text>
                  )}
                </g>
              );
            })}
          </g>
        </svg>

        {/* Live Floating Info Badge */}
        {activeHover && (
          <div className="absolute bottom-3 left-3 bg-white/95 backdrop-blur border border-slate-200 rounded-xl px-3.5 py-2.5 shadow-md text-xs max-w-xs">
            <div className="flex items-center justify-between gap-4">
              <span className="font-bold text-slate-900">{activeHover.areaLabel}</span>
              <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-indigo-50 text-indigo-700">
                {activeHover.sharePct.toFixed(1)}% share
              </span>
            </div>
            <p className="text-[11px] text-slate-400 mt-0.5">
              {activeHover.country} • Lat {activeHover.lat.toFixed(2)}°, Lon {activeHover.lon.toFixed(2)}°
            </p>
            <div className="grid grid-cols-3 gap-2 mt-2 pt-2 border-t border-slate-100">
              <div>
                <p className="text-[10px] text-slate-400">Sales</p>
                <p className="font-bold text-slate-900">{fmtINR(activeHover.totalSales)}</p>
              </div>
              <div>
                <p className="text-[10px] text-slate-400">Invoices</p>
                <p className="font-bold text-indigo-700">{activeHover.invoiceCount}</p>
              </div>
              <div>
                <p className="text-[10px] text-slate-400">Customers</p>
                <p className="font-bold text-emerald-700">{activeHover.customerCount}</p>
              </div>
            </div>
          </div>
        )}

        {/* Map Legend */}
        <div className="absolute bottom-3 right-3 bg-white/90 backdrop-blur border border-slate-200 rounded-lg px-3 py-1.5 shadow-sm flex items-center gap-3 text-[11px] text-slate-600">
          <span className="inline-flex items-center gap-1"><span className="w-2.5 h-2.5 rounded-full bg-indigo-600" /> High Sales</span>
          <span className="inline-flex items-center gap-1"><span className="w-2.5 h-2.5 rounded-full bg-sky-500" /> Medium</span>
          <span className="inline-flex items-center gap-1"><span className="w-2.5 h-2.5 rounded-full bg-emerald-500" /> Emerging</span>
          <span className="inline-flex items-center gap-1"><span className="w-2.5 h-2.5 rounded-full bg-orange-500" /> Selected</span>
        </div>
      </div>
    </div>
  );
}
