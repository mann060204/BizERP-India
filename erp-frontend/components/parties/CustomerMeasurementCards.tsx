'use client';

import React, { useState } from 'react';
import { Calendar, MapPin, Plus, Ruler, X } from 'lucide-react';

export interface CustomerMeasurement {
  id?: string;
  title: string;
  location?: string;
  date?: string;
  status?: string;
  theme?: string;
  windows?: string;
  fabric?: string;
  notes?: string;
}

export function RoomThumbnailSVG({ theme = 'living' }: { theme?: string }) {
  if (theme === 'living') {
    return (
      <svg viewBox="0 0 120 90" className="w-full h-full object-cover" xmlns="http://www.w3.org/2000/svg">
        <defs>
          <linearGradient id="jamcoWallL" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#F6EFE2" />
            <stop offset="100%" stopColor="#E5D5BA" />
          </linearGradient>
          <linearGradient id="jamcoDrapeL" x1="0" y1="0" x2="1" y2="0">
            <stop offset="0%" stopColor="#A57732" />
            <stop offset="50%" stopColor="#CFA04E" />
            <stop offset="100%" stopColor="#8C6122" />
          </linearGradient>
        </defs>
        <rect width="120" height="90" fill="url(#jamcoWallL)" />
        <rect x="30" y="10" width="60" height="62" fill="#FFFDF7" stroke="#D6C3A3" strokeWidth="1.5" />
        <line x1="60" y1="10" x2="60" y2="72" stroke="#E7DCC8" strokeWidth="1.5" />
        <line x1="30" y1="41" x2="90" y2="41" stroke="#E7DCC8" strokeWidth="1.5" />
        <rect x="14" y="8" width="92" height="3" rx="1.5" fill="#5D401E" />
        <path d="M16 11H44V74H16Z" fill="url(#jamcoDrapeL)" />
        <path d="M22 11V74M30 11V74M38 11V74" stroke="#7A521B" strokeOpacity="0.45" strokeWidth="1.4" />
        <path d="M76 11H104V74H76Z" fill="url(#jamcoDrapeL)" />
        <path d="M82 11V74M90 11V74M98 11V74" stroke="#7A521B" strokeOpacity="0.45" strokeWidth="1.4" />
        <rect x="0" y="72" width="120" height="18" fill="#C7AD85" />
        <rect x="10" y="64" width="38" height="14" rx="3" fill="#EAE0CE" stroke="#C5B396" />
        <circle cx="102" cy="56" r="5" fill="#FDE68A" />
        <rect x="101" y="61" width="2" height="11" fill="#785124" />
      </svg>
    );
  }
  return (
    <svg viewBox="0 0 120 90" className="w-full h-full object-cover" xmlns="http://www.w3.org/2000/svg">
      <defs>
        <linearGradient id="jamcoWallB" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#F7F1E5" />
          <stop offset="100%" stopColor="#E8DAC3" />
        </linearGradient>
        <linearGradient id="jamcoDrapeB" x1="0" y1="0" x2="1" y2="0">
          <stop offset="0%" stopColor="#B08954" />
          <stop offset="55%" stopColor="#D7B786" />
          <stop offset="100%" stopColor="#9B7542" />
        </linearGradient>
      </defs>
      <rect width="120" height="90" fill="url(#jamcoWallB)" />
      <line x1="48" y1="0" x2="48" y2="11" stroke="#B48635" strokeWidth="1.4" />
      <path d="M40 11 Q48 17 56 11" fill="none" stroke="#D4A244" strokeWidth="1.8" />
      <rect x="74" y="12" width="36" height="54" fill="#FFFDF8" />
      <path d="M68 11H84V68H68Z" fill="url(#jamcoDrapeB)" />
      <path d="M100 11H114V68H100Z" fill="url(#jamcoDrapeB)" />
      <rect x="65" y="9" width="52" height="2.6" rx="1.3" fill="#6E4F28" />
      <rect x="12" y="42" width="44" height="22" rx="3" fill="#B58E5B" />
      <rect x="16" y="48" width="16" height="8" rx="2" fill="#FFFDF9" />
      <rect x="36" y="48" width="16" height="8" rx="2" fill="#FFFDF9" />
      <path d="M6 56 H64 L72 78 H2 Z" fill="#EFE4D2" stroke="#CBB799" />
      <rect x="0" y="76" width="120" height="14" fill="#C4A981" />
    </svg>
  );
}

export function AddMeasurementModal({
  defaultLocation,
  onClose,
  onSave,
}: {
  defaultLocation: string;
  onClose: () => void;
  onSave: (m: CustomerMeasurement) => Promise<void> | void;
}) {
  const [title, setTitle] = useState('');
  const [location, setLocation] = useState(defaultLocation || 'Surat');
  const [status, setStatus] = useState('Installed');
  const [windows, setWindows] = useState('');
  const [fabric, setFabric] = useState('');
  const [notes, setNotes] = useState('');
  const [saving, setSaving] = useState(false);

  const handleSubmit = async () => {
    if (!title.trim()) return;
    setSaving(true);
    try {
      await onSave({
        id: `MSR-${Math.floor(410 + Math.random() * 580)}`,
        title: title.trim(),
        location: location.trim() || 'Surat',
        date: new Date().toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }),
        status,
        windows: windows.trim() || 'Standard Window Set',
        fabric: fabric.trim() || 'Custom Home Decor Fabric',
        notes: notes.trim() || 'Measured on-site.',
        theme: title.toLowerCase().includes('bed') ? 'bedroom' : 'living',
      });
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 bg-[#0F1D3A]/55 backdrop-blur-[2px] z-50 flex items-center justify-center p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="bg-white rounded-2xl shadow-2xl border border-[#DCE4F0] w-full max-w-lg overflow-hidden">
        <div className="bg-[#192E55] px-5 py-4 flex items-center justify-between text-white">
          <h3 className="font-bold text-base">Add New Room Measurement</h3>
          <button type="button" onClick={onClose} className="text-white/80 hover:text-white">
            <X className="w-5 h-5" />
          </button>
        </div>
        <div className="p-5 space-y-4">
          <div>
            <label className="block text-xs font-bold text-[#334155] mb-1.5">Project / Room Name *</label>
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g. Living Room Drapery"
              className="w-full px-3.5 py-2.5 text-sm border border-[#CBD5E1] rounded-xl focus:outline-none focus:border-[#1D56C1]"
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-bold text-[#334155] mb-1.5">Site Location</label>
              <input
                type="text"
                value={location}
                onChange={(e) => setLocation(e.target.value)}
                className="w-full px-3 py-2.5 text-sm border border-[#CBD5E1] rounded-xl focus:outline-none focus:border-[#1D56C1]"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-[#334155] mb-1.5">Status</label>
              <select
                value={status}
                onChange={(e) => setStatus(e.target.value)}
                className="w-full px-3 py-2.5 text-sm border border-[#CBD5E1] rounded-xl focus:outline-none focus:border-[#1D56C1]"
              >
                <option value="Installed">Installed</option>
                <option value="Completed">Completed</option>
                <option value="Measured">Measured</option>
              </select>
            </div>
          </div>
          <div>
            <label className="block text-xs font-bold text-[#334155] mb-1.5">Dimensions / Windows</label>
            <input
              type="text"
              value={windows}
              onChange={(e) => setWindows(e.target.value)}
              placeholder='e.g. 3 Main Windows (96" x 108")'
              className="w-full px-3.5 py-2.5 text-sm border border-[#CBD5E1] rounded-xl focus:outline-none focus:border-[#1D56C1]"
            />
          </div>
          <div>
            <label className="block text-xs font-bold text-[#334155] mb-1.5">Fabric & Hardware</label>
            <input
              type="text"
              value={fabric}
              onChange={(e) => setFabric(e.target.value)}
              placeholder="e.g. Champagne Velvet + S-Fold Track"
              className="w-full px-3.5 py-2.5 text-sm border border-[#CBD5E1] rounded-xl focus:outline-none focus:border-[#1D56C1]"
            />
          </div>
          <div>
            <label className="block text-xs font-bold text-[#334155] mb-1.5">Technician Notes</label>
            <textarea
              rows={2}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Track alignment, pleat style, motor power side..."
              className="w-full px-3.5 py-2 text-sm border border-[#CBD5E1] rounded-xl focus:outline-none focus:border-[#1D56C1]"
            />
          </div>
          <div className="flex justify-end gap-2.5 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-xl border border-[#CBD5E1] text-sm font-semibold text-[#334155]"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={!title.trim() || saving}
              onClick={handleSubmit}
              className="px-5 py-2 rounded-xl bg-[#0E3D8C] hover:bg-[#0A2F6E] text-white text-sm font-semibold disabled:opacity-50"
            >
              {saving ? 'Saving...' : 'Save Measurement'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

export function ViewMeasurementModal({
  measurement,
  onClose,
}: {
  measurement: CustomerMeasurement;
  onClose: () => void;
}) {
  return (
    <div
      className="fixed inset-0 bg-[#0F1D3A]/55 backdrop-blur-[2px] z-50 flex items-center justify-center p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="bg-white rounded-2xl shadow-2xl border border-[#DCE4F0] w-full max-w-lg overflow-hidden">
        <div className="bg-[#192E55] px-5 py-4 flex items-center justify-between text-white">
          <div>
            <h3 className="font-bold text-base">{measurement.title}</h3>
            <p className="text-xs text-blue-200">
              {measurement.id || 'MSR'} &bull; {measurement.location || 'Site'}
            </p>
          </div>
          <button type="button" onClick={onClose} className="text-white/80 hover:text-white">
            <X className="w-5 h-5" />
          </button>
        </div>
        <div className="p-5 space-y-4">
          <div className="h-40 rounded-xl overflow-hidden border border-[#DCE4F0]">
            <RoomThumbnailSVG theme={measurement.theme} />
          </div>
          <div className="grid grid-cols-2 gap-3 text-sm">
            <div className="p-3 rounded-xl bg-[#F4F7FC]">
              <div className="text-xs text-[#64748B] font-semibold">Date Recorded</div>
              <div className="font-bold text-[#0F1D3A] mt-0.5">{measurement.date || '—'}</div>
            </div>
            <div className="p-3 rounded-xl bg-[#F4F7FC]">
              <div className="text-xs text-[#64748B] font-semibold">Project Status</div>
              <div className="font-bold text-[#146C34] mt-0.5">{measurement.status || 'Measured'}</div>
            </div>
          </div>
          <div className="space-y-2 text-sm border-t border-[#E8EEF7] pt-3">
            <div>
              <span className="font-semibold text-[#475569]">Dimensions:</span>{' '}
              <span className="font-bold text-[#0F1D3A]">{measurement.windows || '—'}</span>
            </div>
            <div>
              <span className="font-semibold text-[#475569]">Fabric &amp; Track:</span>{' '}
              <span className="font-bold text-[#0F1D3A]">{measurement.fabric || '—'}</span>
            </div>
            <div>
              <span className="font-semibold text-[#475569]">Technician Notes:</span>{' '}
              <span className="text-[#334155]">{measurement.notes || '—'}</span>
            </div>
          </div>
          <div className="flex justify-end pt-2">
            <button
              type="button"
              onClick={onClose}
              className="px-5 py-2 rounded-xl bg-[#0E3D8C] text-white text-sm font-semibold"
            >
              Close
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

export function MeasurementHistorySidebarCard({
  isNew,
  measurements,
  onAddMeasurement,
  onViewMeasurement,
  onViewAll,
}: {
  isNew: boolean;
  measurements: CustomerMeasurement[];
  onAddMeasurement: () => void;
  onViewMeasurement: (m: CustomerMeasurement) => void;
  onViewAll: () => void;
}) {
  return (
    <div className="bg-white border border-[#DCE4F0] rounded-2xl shadow-sm overflow-hidden">
      <div className="bg-[#192E55] px-5 py-3.5 flex items-center justify-between">
        <h3 className="text-[15.5px] font-bold text-white tracking-tight">Customer Measurement History</h3>
      </div>

      <div className="p-4">
        <div className="flex justify-end mb-3.5">
          <button
            type="button"
            disabled={isNew}
            onClick={onAddMeasurement}
            className="inline-flex items-center gap-1.5 px-4 py-2 bg-[#192E55] hover:bg-[#112242] text-white text-xs font-semibold rounded-lg shadow-sm transition-all disabled:opacity-50 disabled:cursor-not-allowed"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Add Measurement</span>
          </button>
        </div>

        {measurements.length === 0 ? (
          <div className="py-8 px-4 text-center border border-dashed border-[#CBD5E1] rounded-xl bg-[#F8FAFD]">
            <Ruler className="w-9 h-9 text-[#94A3B8] mx-auto mb-2.5" />
            <div className="text-sm font-bold text-[#334155]">No measurements yet</div>
            <p className="text-xs text-[#64748B] mt-1">
              {isNew ? 'Save customer profile to add measurements.' : 'Add room measurements or link an Estimation.'}
            </p>
          </div>
        ) : (
          <>
            <div className="space-y-3">
              {measurements.slice(0, 3).map((m, idx) => (
                <div
                  key={m.id || idx}
                  className="border border-[#E2E8F0] rounded-xl p-3 bg-[#FCFDFE] hover:border-[#BFD4F5] transition-all flex gap-3 items-start"
                >
                  <div className="w-[82px] h-[74px] rounded-lg overflow-hidden border border-[#DCE4F0] shrink-0">
                    <RoomThumbnailSVG theme={m.theme} />
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="flex items-start justify-between gap-1.5">
                      <h4 className="text-[13.5px] font-bold text-[#0F1D3A] truncate">{m.title}</h4>
                      <span
                        className={`px-2.5 py-0.5 rounded-full text-[11px] font-semibold shrink-0 ${
                          m.status === 'Installed'
                            ? 'bg-[#CCF5DC] text-[#146C34]'
                            : 'bg-[#E2EEFF] text-[#1D4ED8]'
                        }`}
                      >
                        {m.status || 'Measured'}
                      </span>
                    </div>
                    <div className="text-[11.5px] text-[#475569] mt-1 flex items-center gap-1">
                      <MapPin className="w-3 h-3 text-[#64748B] shrink-0" />
                      <span className="truncate">{m.location || 'Surat'}</span>
                    </div>
                    <div className="flex items-center justify-between gap-2 mt-2">
                      <span className="text-[11px] text-[#475569] flex items-center gap-1 whitespace-nowrap">
                        <Calendar className="w-3 h-3 text-[#64748B]" />
                        {m.date || '—'}
                      </span>
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => onViewMeasurement(m)}
                          className="px-2.5 py-1 text-[11px] font-semibold text-[#192E55] bg-white hover:bg-[#EFF5FF] border border-[#CBD5E1] rounded-md transition-colors"
                        >
                          View
                        </button>
                        <button
                          type="button"
                          onClick={() => onViewMeasurement(m)}
                          className="px-2.5 py-1 text-[11px] font-semibold text-[#192E55] bg-white hover:bg-[#EFF5FF] border border-[#CBD5E1] rounded-md transition-colors"
                        >
                          Details
                        </button>
                      </div>
                    </div>
                  </div>
                </div>
              ))}
            </div>
            <div className="mt-4 pt-2 text-center">
              <button
                type="button"
                onClick={onViewAll}
                className="inline-flex items-center gap-1.5 text-xs font-bold text-[#192E55] hover:text-[#0E3D8C] underline underline-offset-4 transition-colors"
              >
                <span>View All Measurements &rarr;</span>
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
