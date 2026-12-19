import { vnd } from '../../lib/format';
import { useId } from 'react';
import { Field } from '../../components/ui';
import { FilePicker } from '../../components/controls';
import { PhotoLightbox } from '../../components/photo-lightbox';
import type { Media } from '../../lib/types';

export { vnd };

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
