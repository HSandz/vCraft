import type { ProductForm, ProductUnit } from '../../modules/catalog/catalog.entities.js';

type Sale = { form: ProductForm; unit: ProductUnit; bundleSize: number | null };

export function uniqueDemoProductSpec(
  base: string,
  sale: Sale,
  used: Set<string>,
  variant: number,
) {
  for (let offset = 0; ; offset++) {
    const index = (variant % 4) + offset;
    const size = (sale.bundleSize ?? 10) + index * 5;
    const length = 45 + index * 5;
    const diameter = 14 + index * 2;
    const detail =
      sale.form === 'cut'
        ? sale.unit === 'bo'
          ? `bó ${size} cành`
          : `${length} cm`
        : sale.form === 'pot'
          ? `${diameter} cm`
          : sale.form === 'seedling'
            ? `bầu ${5 + index} cm`
            : `${size} cành`;
    const stem = sale.form === 'arrangement' ? base.replace(/ tại vườn$/u, '') : base;
    const name = `${stem.slice(0, 119 - detail.length)} ${detail}`;
    if (used.has(name)) continue;
    used.add(name);
    const specNote =
      sale.form === 'cut'
        ? sale.unit === 'bo'
          ? `Bó ${size} cành, nụ vừa hé`
          : `Cành dài ${length} cm, nụ vừa hé`
        : sale.form === 'pot'
          ? `Chậu đường kính ${diameter} cm, giao nguyên cây`
          : sale.form === 'seedling'
            ? `Cây con trong bầu đường kính ${5 + index} cm`
            : `${size} cành, bó tại vườn`;
    const bundleSize = sale.unit === 'bo' ? size : sale.bundleSize;
    return { name, specNote, bundleSize, size: sale.form === 'pot' ? diameter : size };
  }
}
