'use client';

import React, { useState, useRef, useEffect, useCallback } from 'react';
import { Upload, Camera, RefreshCw, RotateCw, X, Building2, User as UserIcon, VideoOff } from 'lucide-react';
import toast from 'react-hot-toast';
import { PartyEntityType } from '../../lib/partyUtils';

interface PartyAvatarCardProps {
  entityType: PartyEntityType;
  photo: string | null;
  onChange: (photo: string | null) => void;
  variant?: 'compact' | 'card';
  disabled?: boolean;
}

export default function PartyAvatarCard({
  entityType,
  photo,
  onChange,
  variant = 'compact',
  disabled = false,
}: PartyAvatarCardProps) {
  const [showCamera, setShowCamera] = useState(false);
  const [cameraError, setCameraError] = useState('');
  const [facingMode, setFacingMode] = useState<'user' | 'environment'>('user');
  const [rotation, setRotation] = useState(0);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const streamRef = useRef<MediaStream | null>(null);

  const startCamera = useCallback(async (mode: 'user' | 'environment' = 'user') => {
    setCameraError('');
    setShowCamera(true);
    setFacingMode(mode);
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: mode }, audio: false });
      streamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        videoRef.current.play();
      }
    } catch (err: any) {
      setCameraError(err.name === 'NotAllowedError' ? 'Camera permission denied.' : 'Could not access camera.');
    }
  }, []);

  const stopCamera = useCallback(() => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    setShowCamera(false);
    setCameraError('');
  }, []);

  useEffect(() => () => stopCamera(), [stopCamera]);

  useEffect(() => {
    if (showCamera && streamRef.current && videoRef.current) {
      videoRef.current.srcObject = streamRef.current;
      videoRef.current.play();
    }
  }, [showCamera]);

  const capturePhoto = () => {
    if (!videoRef.current || !canvasRef.current) return;
    const video = videoRef.current;
    const canvas = canvasRef.current;
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
      const dataUrl = canvas.toDataURL('image/jpeg', 0.85);
      setRotation(0);
      onChange(dataUrl);
      stopCamera();
    }
  };

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      toast.error('Please select an image file');
      return;
    }
    if (file.size > 2 * 1024 * 1024) {
      toast.error('Image must be smaller than 2MB');
      return;
    }
    const reader = new FileReader();
    reader.onloadend = () => {
      setRotation(0);
      onChange(reader.result as string);
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  const rotatePhoto = () => {
    if (!photo) {
      toast('Upload or capture a photo first to rotate.');
      return;
    }
    setRotation((prev) => (prev + 90) % 360);
  };

  const label = entityType === 'supplier' ? 'Supplier Logo / Photo' : 'Customer Logo / Photo';
  const FallbackIcon = entityType === 'supplier' ? Building2 : UserIcon;

  if (variant === 'compact') {
    return (
      <div className={`flex items-center gap-4 shrink-0 ${disabled ? 'pointer-events-none opacity-80' : ''}`}>
        <canvas ref={canvasRef} className="hidden" />
        <input ref={fileInputRef} type="file" accept="image/*" className="hidden" onChange={handleFileUpload} />
        <div className="relative">
          {showCamera ? (
            <div className="w-20 h-20 rounded-2xl overflow-hidden border-2 border-[#1E3A8A] bg-slate-100 flex items-center justify-center">
              {cameraError ? (
                <div className="text-center p-1">
                  <VideoOff className="w-5 h-5 text-red-500 mx-auto" />
                  <p className="text-[8px] text-red-500 leading-tight mt-0.5">{cameraError}</p>
                </div>
              ) : (
                <video ref={videoRef} autoPlay playsInline muted className="w-full h-full object-cover" />
              )}
            </div>
          ) : (
            <div className="w-20 h-20 rounded-2xl bg-slate-100 border-2 border-dashed border-slate-300 flex items-center justify-center overflow-hidden text-slate-400">
              {photo ? (
                <img
                  src={photo}
                  alt={label}
                  style={{ transform: `rotate(${rotation}deg)` }}
                  className="w-full h-full object-cover transition-transform duration-300"
                />
              ) : (
                <FallbackIcon className="w-8 h-8" />
              )}
            </div>
          )}
        </div>
        <div className="space-y-1.5">
          <div className="text-xs font-semibold text-slate-700">{label}</div>
          {showCamera ? (
            <div className="flex items-center gap-1.5">
              {!cameraError && (
                <>
                  <button
                    type="button"
                    onClick={capturePhoto}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#1E3A8A] text-white text-xs font-semibold"
                  >
                    <Camera className="w-3.5 h-3.5" /> Capture
                  </button>
                  <button
                    type="button"
                    onClick={() => startCamera(facingMode === 'user' ? 'environment' : 'user')}
                    title="Flip Camera"
                    className="p-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700"
                  >
                    <RefreshCw className="w-3.5 h-3.5" />
                  </button>
                </>
              )}
              <button
                type="button"
                onClick={stopCamera}
                className="p-1.5 rounded-lg bg-red-50 text-red-600 hover:bg-red-100"
                title="Cancel camera"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          ) : (
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-medium transition"
              >
                <Upload className="w-3.5 h-3.5 text-emerald-600" /> Upload
              </button>
              <button
                type="button"
                onClick={() => startCamera()}
                title="Take Photo"
                className="p-1.5 rounded-lg bg-slate-100 hover:bg-blue-50 text-blue-600 transition"
              >
                <Camera className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => {
                  setRotation(0);
                  onChange(null);
                }}
                disabled={!photo}
                title="Reset Photo"
                className="p-1.5 rounded-lg bg-slate-100 hover:bg-red-50 text-slate-500 hover:text-red-600 disabled:opacity-40 transition"
              >
                <RefreshCw className="w-3.5 h-3.5" />
              </button>
            </div>
          )}
          <p className="text-[11px] text-slate-400">PNG, JPG up to 2MB</p>
        </div>
      </div>
    );
  }

  return (
    <div className={`bg-white rounded-2xl border border-slate-200 shadow-sm p-5 text-center ${disabled ? 'pointer-events-none opacity-85' : ''}`}>
      <canvas ref={canvasRef} className="hidden" />
      <input ref={fileInputRef} type="file" accept="image/*" className="hidden" onChange={handleFileUpload} />
      <div className="text-xs font-bold uppercase tracking-wider text-slate-400 mb-3 text-left">Profile Pic</div>

      <div className="relative mx-auto w-28 h-28 rounded-full border-4 border-indigo-100 bg-slate-50 flex items-center justify-center overflow-hidden shadow-inner">
        {showCamera ? (
          cameraError ? (
            <div className="text-center p-2">
              <VideoOff className="w-6 h-6 text-red-400 mx-auto mb-1" />
              <p className="text-[9px] text-red-500">{cameraError}</p>
            </div>
          ) : (
            <video ref={videoRef} autoPlay playsInline muted className="w-full h-full object-cover" />
          )
        ) : photo ? (
          <img
            src={photo}
            alt={label}
            style={{ transform: `rotate(${rotation}deg)` }}
            className="w-full h-full object-cover transition-transform duration-300"
          />
        ) : (
          <FallbackIcon className="w-11 h-11 text-orange-500" />
        )}
      </div>

      {showCamera ? (
        <div className="flex items-center justify-center gap-2 mt-4">
          {!cameraError && (
            <>
              <button
                type="button"
                onClick={capturePhoto}
                className="px-3 py-1.5 rounded-xl bg-[#1E3A8A] text-white text-xs font-semibold flex items-center gap-1"
              >
                <Camera className="w-3.5 h-3.5" /> Capture
              </button>
              <button
                type="button"
                onClick={() => startCamera(facingMode === 'user' ? 'environment' : 'user')}
                title="Flip Camera"
                className="p-2 rounded-xl border border-slate-200 text-slate-600 hover:bg-slate-50"
              >
                <RefreshCw className="w-3.5 h-3.5" />
              </button>
            </>
          )}
          <button
            type="button"
            onClick={stopCamera}
            className="p-2 rounded-xl border border-red-200 text-red-600 hover:bg-red-50"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      ) : (
        <div className="flex items-center justify-center gap-2 mt-4">
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            title="Upload Image"
            className="p-2 rounded-xl border border-slate-200 hover:border-emerald-300 hover:bg-emerald-50 text-emerald-600 transition"
          >
            <Upload className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => startCamera()}
            title="Take Photo"
            className="p-2 rounded-xl border border-slate-200 hover:border-blue-300 hover:bg-blue-50 text-blue-600 transition"
          >
            <Camera className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={rotatePhoto}
            title="Rotate Image"
            className="p-2 rounded-xl border border-slate-200 hover:border-amber-300 hover:bg-amber-50 text-amber-600 transition"
          >
            <RotateCw className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => {
              setRotation(0);
              onChange(null);
            }}
            disabled={!photo}
            title="Remove Image"
            className="p-2 rounded-xl border border-slate-200 hover:border-red-300 hover:bg-red-50 text-red-600 disabled:opacity-40 transition"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}
      <p className="text-[11px] text-slate-400 mt-2">Upload or take a photo (max 2MB)</p>
    </div>
  );
}
