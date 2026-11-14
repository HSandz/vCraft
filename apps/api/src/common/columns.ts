import type { ValueTransformer } from 'typeorm';

/** NUMERIC của PostgreSQL về dạng chuỗi; chuyển lại thành số cho tọa độ. */
export const numeric: ValueTransformer = {
  to: (value: number | null | undefined) => value ?? null,
  from: (value: string | number | null) =>
    value === null || value === undefined ? null : Number(value),
};
