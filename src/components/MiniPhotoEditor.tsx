import { useCallback, useRef, useState } from 'react';
import Cropper, { type Area } from 'react-easy-crop';
import {
  Camera,
  Check,
  ImagePlus,
  RotateCw,
  RotateCcw,
  Trash2,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { apiFetch } from '../lib/api';

async function getCroppedImageBlob(
  imageSrc: string,
  pixelCrop: Area,
  rotation = 0
): Promise<Blob> {
  const image = await new Promise<HTMLImageElement>((resolve, reject) => {
    const img = new Image();
    img.addEventListener('load', () => resolve(img));
    img.addEventListener('error', () => reject(new Error('Could not load selected image')));
    img.src = imageSrc;
  });

  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas unavailable');

  const rotRad = (rotation * Math.PI) / 180;
  const sin = Math.abs(Math.sin(rotRad));
  const cos = Math.abs(Math.cos(rotRad));
  const bBoxWidth = image.width * cos + image.height * sin;
  const bBoxHeight = image.width * sin + image.height * cos;

  const tempCanvas = document.createElement('canvas');
  tempCanvas.width = bBoxWidth;
  tempCanvas.height = bBoxHeight;
  const tempCtx = tempCanvas.getContext('2d')!;
  tempCtx.translate(bBoxWidth / 2, bBoxHeight / 2);
  tempCtx.rotate(rotRad);
  tempCtx.translate(-image.width / 2, -image.height / 2);
  tempCtx.drawImage(image, 0, 0);

  canvas.width = 512;
  canvas.height = 512;
  ctx.drawImage(
    tempCanvas,
    pixelCrop.x,
    pixelCrop.y,
    pixelCrop.width,
    pixelCrop.height,
    0,
    0,
    512,
    512
  );

  return new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (!blob) reject(new Error('Could not prepare cropped photo'));
        else resolve(blob);
      },
      'image/jpeg',
      0.92
    );
  });
}

export interface UploadedPhotoValue {
  photoId: string;
  profileUrl: string;
  thumbUrl: string;
}

export function MiniPhotoEditor({
  existingPhotoUrl,
  personId,
  onSaved,
  onRemoved,
}: {
  existingPhotoUrl?: string | null;
  personId?: string | null;
  onSaved: (photo: UploadedPhotoValue) => void;
  onRemoved?: () => void;
}) {
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [imageSrc, setImageSrc] = useState<string | null>(null);
  const [crop, setCrop] = useState({ x: 0, y: 0 });
  const [zoom, setZoom] = useState(1);
  const [rotation, setRotation] = useState(0);
  const [croppedAreaPixels, setCroppedAreaPixels] = useState<Area | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [step, setStep] = useState<'idle' | 'adjust' | 'preview' | 'done'>(
    existingPhotoUrl ? 'done' : 'idle'
  );
  const [savedUrl, setSavedUrl] = useState<string | null>(existingPhotoUrl || null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const onCropComplete = useCallback((_croppedArea: Area, areaPixels: Area) => {
    setCroppedAreaPixels(areaPixels);
  }, []);

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setError(null);
    const file = e.target.files?.[0];
    if (!file) return;

    if (!file.type.startsWith('image/')) {
      setError('Please choose a photo file (such as JPG or PNG).');
      return;
    }
    if (file.size > 15 * 1024 * 1024) {
      setError('That photo is a little too large (over 15 MB). Please choose a smaller photo.');
      return;
    }

    const reader = new FileReader();
    reader.onload = () => {
      setSelectedFile(file);
      setImageSrc(String(reader.result));
      setCrop({ x: 0, y: 0 });
      setZoom(1);
      setRotation(0);
      setStep('adjust');
    };
    reader.readAsDataURL(file);
  };

  const handleResetCrop = () => {
    setCrop({ x: 0, y: 0 });
    setZoom(1);
    setRotation(0);
  };

  const handlePreview = async () => {
    if (!imageSrc || !croppedAreaPixels) return;
    setError(null);
    try {
      const blob = await getCroppedImageBlob(imageSrc, croppedAreaPixels, rotation);
      if (previewUrl) URL.revokeObjectURL(previewUrl);
      setPreviewUrl(URL.createObjectURL(blob));
      setStep('preview');
    } catch {
      setError('Could not prepare the photo preview. Please try another photo.');
    }
  };

  const handleSave = async () => {
    if (!imageSrc || !croppedAreaPixels || !selectedFile) return;
    setSaving(true);
    setError(null);

    try {
      const croppedBlob = await getCroppedImageBlob(imageSrc, croppedAreaPixels, rotation);
      const formData = new FormData();
      formData.append('cropped', croppedBlob, 'profile.jpg');
      formData.append('original', selectedFile, selectedFile.name);
      if (personId) formData.append('personId', personId);

      const res = await apiFetch<{
        photo: { id: string; profileUrl: string; thumbUrl: string };
      }>('/api/uploads/photo', {
        method: 'POST',
        body: formData,
      });

      setSavedUrl(res.photo.profileUrl);
      setStep('done');
      onSaved({
        photoId: res.photo.id,
        profileUrl: res.photo.profileUrl,
        thumbUrl: res.photo.thumbUrl,
      });
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'We could not save your photo. Please check your connection and try again.'
      );
    } finally {
      setSaving(false);
    }
  };

  const handleRemove = () => {
    setSavedUrl(null);
    setImageSrc(null);
    setSelectedFile(null);
    setStep('idle');
    onRemoved?.();
  };

  return (
    <div className="surface-card rounded-2xl p-4 sm:p-5 space-y-4">
      <input
        ref={fileInputRef}
        type="file"
        accept="image/jpeg,image/png,image/webp,image/gif"
        onChange={handleFileChange}
        className="hidden"
        aria-label="Choose a photograph from your device"
      />

      {error && (
        <div
          role="alert"
          className="rounded-xl border border-red-300 bg-red-50 dark:bg-red-950/40 dark:border-red-800 px-4 py-3 text-sm text-red-800 dark:text-red-200"
        >
          {error}
        </div>
      )}

      {step === 'idle' && (
        <div className="flex flex-col items-center text-center py-6 px-4 rounded-xl border-2 border-dashed border-[var(--border-warm)] bg-[var(--bg-canvas)]">
          <Camera className="w-10 h-10 text-[var(--accent-forest)] mb-3" />
          <p className="font-semibold text-base mb-1">Add a Family Photograph</p>
          <p className="text-sm text-[var(--text-secondary)] max-w-md mb-4">
            Choose a photo from your phone or computer. You will be able to zoom, turn, and centre the face before saving.
          </p>
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="btn-primary px-6 py-3 rounded-xl font-semibold inline-flex items-center gap-2 text-base cursor-pointer"
          >
            <ImagePlus className="w-5 h-5" />
            Choose Photo
          </button>
        </div>
      )}

      {step === 'adjust' && imageSrc && (
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <h4 className="font-semibold text-base">Adjust Photo — Drag to centre the face</h4>
            <button
              type="button"
              onClick={handleResetCrop}
              className="text-sm px-3 py-1.5 rounded-lg border border-[var(--border-warm)] hover:bg-[var(--bg-muted)] inline-flex items-center gap-1.5"
            >
              <RotateCcw className="w-4 h-4" />
              Reset
            </button>
          </div>

          <div className="relative w-full h-72 sm:h-80 rounded-xl overflow-hidden bg-black/90">
            <Cropper
              image={imageSrc}
              crop={crop}
              zoom={zoom}
              rotation={rotation}
              aspect={1}
              cropShape="round"
              showGrid={false}
              onCropChange={setCrop}
              onZoomChange={setZoom}
              onRotationChange={setRotation}
              onCropComplete={onCropComplete}
            />
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
            <div className="flex items-center gap-2 flex-1 min-w-[220px]">
              <button
                type="button"
                aria-label="Zoom out"
                onClick={() => setZoom((z) => Math.max(1, Number((z - 0.2).toFixed(2))))}
                className="p-2.5 rounded-xl border border-[var(--border-warm)] hover:bg-[var(--bg-muted)]"
              >
                <ZoomOut className="w-5 h-5" />
              </button>
              <input
                type="range"
                aria-label="Zoom photo"
                min={1}
                max={3}
                step={0.05}
                value={zoom}
                onChange={(e) => setZoom(Number(e.target.value))}
                className="flex-1 accent-[#1B3B2B]"
              />
              <button
                type="button"
                aria-label="Zoom in"
                onClick={() => setZoom((z) => Math.min(3, Number((z + 0.2).toFixed(2))))}
                className="p-2.5 rounded-xl border border-[var(--border-warm)] hover:bg-[var(--bg-muted)]"
              >
                <ZoomIn className="w-5 h-5" />
              </button>
            </div>

            <button
              type="button"
              onClick={() => setRotation((r) => (r + 90) % 360)}
              className="px-4 py-2.5 rounded-xl border border-[var(--border-warm)] hover:bg-[var(--bg-muted)] inline-flex items-center gap-2 font-medium"
            >
              <RotateCw className="w-4 h-4" />
              Turn 90°
            </button>
          </div>

          <div className="flex flex-wrap gap-3 justify-end pt-2">
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="px-4 py-2.5 rounded-xl border border-[var(--border-warm)] hover:bg-[var(--bg-muted)] font-medium"
            >
              Try Another Photo
            </button>
            <button
              type="button"
              onClick={handlePreview}
              className="btn-primary px-6 py-2.5 rounded-xl font-semibold inline-flex items-center gap-2 cursor-pointer"
            >
              Preview Photo
            </button>
          </div>
        </div>
      )}

      {step === 'preview' && previewUrl && (
        <div className="flex flex-col items-center text-center space-y-4 py-3">
          <p className="font-semibold text-base">Does this profile picture look right?</p>
          <img
            src={previewUrl}
            alt="Final profile picture preview"
            className="w-36 h-36 rounded-full object-cover border-4 border-[var(--accent-gold)] shadow-md"
          />
          <div className="flex flex-wrap justify-center gap-3">
            <button
              type="button"
              onClick={() => setStep('adjust')}
              disabled={saving}
              className="px-4 py-2.5 rounded-xl border border-[var(--border-warm)] hover:bg-[var(--bg-muted)] font-medium"
            >
              Adjust Photo
            </button>
            <button
              type="button"
              onClick={handleSave}
              disabled={saving}
              className="btn-primary px-6 py-2.5 rounded-xl font-semibold inline-flex items-center gap-2 cursor-pointer disabled:opacity-60"
            >
              <Check className="w-5 h-5" />
              {saving ? 'Saving Photo...' : 'Save Photo'}
            </button>
          </div>
        </div>
      )}

      {step === 'done' && savedUrl && (
        <div className="flex flex-col sm:flex-row items-center gap-4 justify-between">
          <div className="flex items-center gap-4">
            <img
              src={savedUrl}
              alt="Saved profile photograph"
              className="w-20 h-20 rounded-full object-cover border-2 border-[var(--accent-forest)]"
            />
            <div>
              <p className="font-semibold text-base">Photograph Ready</p>
              <p className="text-sm text-[var(--text-secondary)]">
                Original image preserved safely; square portrait saved.
              </p>
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="px-4 py-2 rounded-xl border border-[var(--border-warm)] hover:bg-[var(--bg-muted)] text-sm font-medium"
            >
              Try Another Photo
            </button>
            {onRemoved && (
              <button
                type="button"
                onClick={handleRemove}
                className="px-3 py-2 rounded-xl border border-red-300 text-red-700 dark:text-red-300 hover:bg-red-50 dark:hover:bg-red-950/30 text-sm inline-flex items-center gap-1"
              >
                <Trash2 className="w-4 h-4" />
                Remove
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
