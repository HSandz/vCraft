import { useId } from 'react';
import { Field, Photo } from '../../components/ui';
import { TextField } from '../../components/controls';
import { apiFetch } from '../../lib/api';
import type { Media } from '../../lib/types';
import { json } from '../workspace/forms';
import styles from './commercial.module.css';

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
}: {
  name: string;
  label: string;
  required?: boolean;
  max?: number;
}) {
  const id = useId();
  return (
    <Field
      name={id}
      label={label}
      hint={max > 1 ? `Tối đa ${max} ảnh JPG, PNG hoặc WebP.` : 'Chọn một ảnh JPG, PNG hoặc WebP.'}
    >
      <TextField
        id={id}
        name={name}
        type="file"
        accept="image/jpeg,image/png,image/webp"
        multiple={max > 1}
        required={required}
        aria-describedby={id + '-hint'}
      />
    </Field>
  );
}

export function EvidencePhotos({ photos, label }: { photos: Media[]; label: string }) {
  return (
    photos.length > 0 && (
      <div className={styles.evidence}>
        {photos.map((photo, index) => (
          <a href={photo.large} key={photo.id} target="_blank" rel="noreferrer">
            <Photo media={photo} alt={`${label} ${index + 1}`} />
          </a>
        ))}
      </div>
    )
  );
}
