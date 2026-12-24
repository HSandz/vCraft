import { useEffect, useMemo, useRef, useState } from 'react';
import { FilePicker } from '../../components/controls';
import { Icon } from '../../components/icons';
import { PhotoViewer } from '../../components/photo-lightbox';
import { Button, Photo } from '../../components/ui';
import { ApiError } from '../../lib/api';
import { notify } from '../../lib/notify';
import type { Media } from '../../lib/types';
import { uploadMedia } from './api';
import { WorkspaceFileInput } from './file-input';
import { Command, Feedback, useWrite } from './forms';
import styles from './media.module.css';

/** Ô chọn ảnh cho biểu mẫu chưa có bản ghi: cùng lưới ô vuông, ảnh chờ gửi cùng biểu mẫu. */
export function PhotoTiles({
  label,
  files,
  onChange,
  max,
  disabled,
  progress,
}: {
  label: string;
  files: File[];
  onChange: (files: File[]) => void;
  max: number;
  disabled?: boolean;
  progress?: number;
}) {
  const [error, setError] = useState('');
  const urls = useMemo(() => files.map((file) => URL.createObjectURL(file)), [files]);
  useEffect(() => () => urls.forEach((url) => URL.revokeObjectURL(url)), [urls]);
  const add = (incoming: File[]) => {
    if (!incoming.length) return;
    if (
      incoming.some(
        (file) =>
          !['image/jpeg', 'image/png', 'image/webp'].includes(file.type) ||
          file.size > 8 * 1024 * 1024,
      )
    )
      setError('Ảnh phải là JPEG, PNG hoặc WebP và không quá 8 MB.');
    else if (incoming.length + files.length > max) setError(`Chỉ chọn tối đa ${max} ảnh.`);
    else {
      setError('');
      onChange([...files, ...incoming]);
    }
  };
  return (
    <div>
      <ul className={styles.grid}>
        {files.map((file, index) => (
          <li key={`${file.name}-${index}`} className={styles.tile}>
            <span className={styles.view}>
              <img src={urls[index]} alt={file.name} />
            </span>
            <div className={styles.remove}>
              <Button
                type="button"
                tone="quiet"
                disabled={disabled}
                onClick={() => onChange(files.filter((_, i) => i !== index))}
              >
                Bỏ ảnh {index + 1}
              </Button>
            </div>
          </li>
        ))}
        {files.length < max && (
          <li className={styles.add}>
            <FilePicker
              aria-label={label}
              accept="image/jpeg,image/png,image/webp"
              multiple
              disabled={disabled}
              onChange={(event) => {
                add(Array.from(event.currentTarget.files ?? []));
                event.currentTarget.value = '';
              }}
            />
            <span className={styles.placeholder} aria-hidden="true">
              <Icon name="upload" />
            </span>
          </li>
        )}
      </ul>
      <p className={styles.hint}>Chọn 1–{max} ảnh JPEG, PNG hoặc WebP; mỗi ảnh tối đa 8 MB.</p>
      {error && <p role="alert">{error}</p>}
      {progress !== undefined && (
        <p role="status">
          <progress value={progress} max={100} /> {progress}%
          {progress === 100 ? ' — Đang kiểm tra và tối ưu ảnh…' : ' — Đang tải ảnh…'}
        </p>
      )}
    </div>
  );
}

/** Lưới ảnh vuông: bấm để xem lớn, nút xóa ở góc, ô cuối là ô thêm ảnh. */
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
  const [viewing, setViewing] = useState<number | null>(null);
  // Ảnh vừa chọn, hiện xem trước trong ô trước khi tải lên.
  const [picked, setPicked] = useState<string[]>([]);
  useEffect(() => () => picked.forEach((url) => URL.revokeObjectURL(url)), [picked]);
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
      setPicked([]);
      if (result.saved.length) notify.success(`Đã tải ${result.saved.length} ảnh.`);
    },
  );
  const available = images.length < maximum;
  const hint = `Còn ${maximum - images.length} chỗ. JPEG, PNG hoặc WebP, tối đa 8 MB mỗi ảnh.`;
  return (
    <div>
      <ul className={styles.grid}>
        {images.map((image, i) => (
          <li key={image.id} className={styles.tile}>
            <button
              type="button"
              className={styles.view}
              aria-label={`Xem ${label.toLocaleLowerCase('vi')} ${i + 1}`}
              onClick={() => setViewing(i)}
            >
              <Photo media={image} alt={image.alt || `${label} ${i + 1}`} />
            </button>
            <div className={styles.remove}>
              <Command
                endpoint={`/api/media/${image.id}`}
                method="DELETE"
                label={`Xóa ảnh ${i + 1}`}
                danger
                confirm="Ảnh bị xóa và không khôi phục được."
              />
            </div>
          </li>
        ))}
        {available && (
          <li className={styles.add} data-picked={picked.length > 0 || undefined}>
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
                hint={hint}
                onChange={(event) =>
                  setPicked(
                    Array.from(event.currentTarget.files ?? [], (file) =>
                      URL.createObjectURL(file),
                    ),
                  )
                }
              />
              {picked.length > 0 ? (
                <span className={styles.preview} aria-hidden="true">
                  <img src={picked[0]} alt="" />
                  {picked.length > 1 && <span>+{picked.length - 1}</span>}
                </span>
              ) : (
                <span className={styles.placeholder} aria-hidden="true">
                  <Icon name="upload" />
                </span>
              )}
              {progress !== undefined && (
                <p role="status">
                  Đang tải <progress max={100} value={progress} /> {progress}%
                </p>
              )}
              {picked.length > 0 && (
                <Button busy={write.isPending}>
                  {write.isPending ? 'Đang tải ảnh…' : 'Thêm ảnh'}
                </Button>
              )}
            </form>
          </li>
        )}
      </ul>
      <p className={styles.hint} aria-hidden="true">
        {available ? hint : `Đã đủ ${maximum} ảnh. Xóa bớt ảnh cũ nếu muốn thêm mới.`}
      </p>
      <Feedback error={write.error} />
      {write.data?.failed.map((file) => (
        <p key={file.name} role="alert">
          {file.name}: {file.reason}
        </p>
      ))}
      <PhotoViewer photos={images} label={label} index={viewing} onClose={() => setViewing(null)} />
    </div>
  );
}
