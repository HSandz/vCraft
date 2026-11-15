import { useState } from 'react';
import { Button } from './ui';
import styles from './ui.module.css';
export function ImagePicker({
  files,
  onChange,
  max = 10,
  disabled = false,
  progress,
}: {
  files: File[];
  onChange: (files: File[]) => void;
  max?: number;
  disabled?: boolean;
  progress?: number;
}) {
  const [error, setError] = useState('');
  return (
    <div className={styles.picker}>
      <label htmlFor="images">Ảnh minh chứng</label>
      <p>Chọn 1–{max} ảnh JPEG, PNG hoặc WebP; mỗi ảnh tối đa 8 MB.</p>
      <input
        id="images"
        type="file"
        accept="image/jpeg,image/png,image/webp"
        multiple
        disabled={disabled}
        onChange={(event) => {
          const incoming = Array.from(event.target.files ?? []);
          if (
            incoming.some(
              (f) =>
                !['image/jpeg', 'image/png', 'image/webp'].includes(f.type) ||
                f.size > 8 * 1024 * 1024,
            )
          )
            setError('Ảnh phải là JPEG, PNG hoặc WebP và không quá 8 MB.');
          else if (incoming.length + files.length > max) setError(`Chỉ chọn tối đa ${max} ảnh.`);
          else {
            setError('');
            onChange([...files, ...incoming]);
          }
          event.target.value = '';
        }}
      />
      {error && (
        <p role="alert" className={styles.fieldError}>
          {error}
        </p>
      )}
      <ul>
        {files.map((file, index) => (
          <li key={`${file.name}-${index}`}>
            <span>{file.name}</span>
            <Button
              tone="quiet"
              disabled={disabled}
              onClick={() => onChange(files.filter((_, i) => i !== index))}
            >
              Bỏ ảnh {index + 1}
            </Button>
          </li>
        ))}
      </ul>
      {progress !== undefined && (
        <div role="status">
          <progress value={progress} max={100} /> {progress}%
          {progress === 100 ? ' — Đang kiểm tra và tối ưu ảnh…' : ' — Đang tải ảnh…'}
        </div>
      )}
    </div>
  );
}
