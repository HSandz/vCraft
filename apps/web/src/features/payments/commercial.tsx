import { useId } from 'react';
import { Field } from '../../components/ui';
import { FilePicker } from '../../components/controls';
import { PhotoLightbox } from '../../components/photo-lightbox';
import { apiFetch } from '../../lib/api';
import type { Media } from '../../lib/types';
import { json } from '../workspace/forms';

export const post = <T,>(path: string, body?: unknown) => apiFetch<T>(path, json('POST', body));
export const vnd = (amount: string) => `${BigInt(amount).toLocaleString('vi-VN')} ₫`;

interface UploadResult {
  saved: Media[];
  failed: { name: string; reason: string }[];
}

export async function uploadEvidence(ownerType: string, ownerId: string, files: File[]) {
  if (!files.length) return;
  const form = new FormData();
  form.set('ownerType', ownerType);
  form.set('ownerId', ownerId);
  for (const file of files) form.append('files', file);
  const result = await apiFetch<UploadResult>('/api/media', { method: 'POST', body: form });
  if (result.failed.length)
    throw new Error(result.failed.map((item) => `${item.name}: ${item.reason}`).join(' · '));
}

export function evidenceFiles(values: FormData, name: string) {
  return values.getAll(name).filter((item): item is File => item instanceof File && item.size > 0);
}

export function EvidenceField({
  name,
  label,
  required = false,
  max = 1,
  cameraCapture = false,
}: {
  name: string;
  label: string;
  required?: boolean;
  max?: number;
  cameraCapture?: boolean;
}) {
  const id = useId();
  return (
    <Field
      name={id}
      label={label}
      hint={max > 1 ? `Tối đa ${max} ảnh JPG, PNG hoặc WebP.` : 'Chọn một ảnh JPG, PNG hoặc WebP.'}
    >
      <FilePicker
        id={id}
        name={name}
        accept="image/jpeg,image/png,image/webp"
        multiple={max > 1}
        cameraCapture={cameraCapture}
        required={required}
        aria-describedby={id + '-hint'}
      />
    </Field>
  );
}

export function EvidencePhotos({ photos, label }: { photos: Media[]; label: string }) {
  return <PhotoLightbox photos={photos} label={label} />;
}
