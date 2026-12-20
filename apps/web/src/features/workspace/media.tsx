import { useRef, useState } from 'react';
import { Button, Empty, Photo } from '../../components/ui';
import { ApiError } from '../../lib/api';
import { notify } from '../../lib/notify';
import type { Media } from '../../lib/types';
import { uploadMedia } from './api';
import { WorkspaceFileInput } from './file-input';
import { Command, Feedback, useWrite } from './forms';
import styles from './workspace.module.css';

export function MediaEditor({
  label,
  ownerType,
  ownerId,
  images,
  maximum,
}: {
  label: string;
  ownerType: string;
  ownerId: string;
  images: Media[];
  maximum: number;
}) {
  const form = useRef<HTMLFormElement>(null);
  const [progress, setProgress] = useState<number>();
  const write = useWrite(
    async (data: FormData) => {
      const count = data
        .getAll('files')
        .filter((entry) => entry instanceof File && entry.size > 0).length;
      if (count > maximum - images.length) {
        throw new ApiError(422, {
          code: 'VALIDATION',
          message: 'Vượt số ảnh cho phép.',
          fields: { files: [`Tối đa ${maximum} ảnh.`] },
        });
      }
      data.set('ownerType', ownerType);
      data.set('ownerId', ownerId);
      setProgress(0);
      try {
        return await uploadMedia(data, setProgress);
      } finally {
        setProgress(undefined);
      }
    },
    (result) => {
      form.current?.reset();
      if (result.saved.length) notify.success(`Đã tải ${result.saved.length} ảnh.`);
    },
  );
  const available = images.length < maximum;
  return (
    <div>
      {images.length > 0 ? (
        <ul className={styles.list}>
          {images.map((image, i) => (
            <li key={image.id}>
              <div className={styles.mediaGrid}>
                <Photo media={image} alt={image.alt || `${label} ${i + 1}`} />
              </div>
              <Command
                endpoint={`/api/media/${image.id}`}
                method="DELETE"
                label={`Xóa ảnh ${i + 1}`}
                danger
                confirm="Ảnh bị xóa và không khôi phục được."
              />
            </li>
          ))}
        </ul>
      ) : (
        <Empty title="Chưa có ảnh">Thêm ảnh từ thiết bị của bạn.</Empty>
      )}
      {available && (
        <form
          ref={form}
          onSubmit={(event) => write.submit(event, new FormData(event.currentTarget))}
        >
          <WorkspaceFileInput
            label={label}
            errors={write.fields}
            disabled={write.isPending}
            required
            multiple={maximum > 1}
            hint={`Còn ${maximum - images.length} chỗ. JPEG, PNG hoặc WebP, tối đa 8 MB mỗi ảnh.`}
          />
          {progress !== undefined && (
            <p role="status">
              Đang tải <progress max={100} value={progress} /> {progress}%
            </p>
          )}
          <Feedback error={write.error} />
          {write.data?.failed.map((file) => (
            <p key={file.name} role="alert">
              {file.name} · {file.reason}
            </p>
          ))}
          <Button busy={write.isPending}>{write.isPending ? 'Đang tải ảnh…' : 'Thêm ảnh'}</Button>
        </form>
      )}
      {!available && (
        <Button
          type="button"
          tone="secondary"
          disabled
          disabledReason={`Đã đủ tối đa ${maximum} ảnh. Xóa bớt ảnh cũ nếu muốn thêm mới.`}
        >
          Thêm ảnh
        </Button>
      )}
    </div>
  );
}
