import { keepUnits } from '../../lib/text';

export interface LotNameParts {
  /** Loài và giống hoa, dùng làm tiêu đề: "Ly Sorbonne hồng". */
  title: string;
  /** Quy cách bán: "cắt cành 45 cm"; null nếu tên lô không có. */
  spec: string | null;
  /** Lứa: "Lứa tháng 10/2026"; null nếu tên lô không có. */
  cycle: string | null;
}

const FORM = /\s+(cắt cành|bó tại vườn|bó|chậu|cây giống)(?=\s|$)/u;
const CYCLE = /\s+lứa (tháng\s+\d{1,2}\/\d{4})$/u;

/**
 * Tách tên lô dạng "Ly Sorbonne hồng cắt cành 45 cm lứa tháng 10/2026" thành tiêu đề, quy cách và lứa
 * để hiển thị (TK-27). Dữ liệu `name` giữ nguyên; tên không theo mẫu này được dùng nguyên văn làm tiêu đề.
 */
export function lotNameParts(name: string): LotNameParts {
  let rest = name.trim();
  let cycle: string | null = null;
  const cycleMatch = CYCLE.exec(rest);
  if (cycleMatch) {
    cycle = `Lứa ${cycleMatch[1]!.replace(/\s+/g, ' ')}`;
    rest = rest.slice(0, cycleMatch.index);
  }
  const formMatch = FORM.exec(rest);
  if (!formMatch || formMatch.index === 0) {
    return { title: keepUnits(rest), spec: null, cycle: cycle && keepUnits(cycle) };
  }
  return {
    title: keepUnits(rest.slice(0, formMatch.index)),
    spec: keepUnits(rest.slice(formMatch.index).trim()),
    cycle: cycle && keepUnits(cycle),
  };
}
