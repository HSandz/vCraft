import { VILLAGE_SOURCES, type VillageSource } from './village-content';

const SOURCE_MAP = new Map<number, VillageSource>(
  VILLAGE_SOURCES.map((source) => [source.id, source]),
);

const RAW_BRACKET_RE = /\[\d+\]/g;

/** Tra cứu nguồn trích dẫn thật theo mã số 1..N. */
export function sourceById(id: number): VillageSource | undefined {
  return SOURCE_MAP.get(id);
}

/** Mã neo DOM của mục nguồn ở cuối trang `/lang-hoa`. */
export function sourceAnchorId(sourceId: number): string {
  return `nguon-${sourceId}`;
}

/** Mã neo DOM duy nhất tại điểm trích dẫn để quay lại đúng đoạn sau khi đọc nguồn. */
export function citationAnchorId(refKey: string, sourceId: number): string {
  return `ref-${refKey}-${sourceId}`;
}

/** Phát hiện ký hiệu ngoặc vuông thô như `[1]` còn sót trong văn bản trình bày. */
export function findBracketCitations(text: string): string[] {
  return text.match(RAW_BRACKET_RE) ?? [];
}
