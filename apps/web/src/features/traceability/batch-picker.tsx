import { useEffect, useState } from 'react';
import { date, unitName } from '../../lib/format';
import type { Page } from '../../lib/types';
import { ListPager, useWorkspaceQuery } from '../workspace/data';
import { QueryContent } from '../workspace/layout';
import { Control } from '../workspace/forms';
import { Button } from '../../components/ui';
import { myBatchesPath, type BatchSummary } from './manage-api';

type Filter = { categoryId: string; unit: string; deliverOn?: string };

export function useAvailableBatches({ categoryId, unit, deliverOn }: Filter, enabled = true) {
  const [page, setPage] = useState(1);
  const [term, setTerm] = useState('');
  const [q, setQuery] = useState('');
  useEffect(() => {
    if (term.trim() === q) return;
    const timer = setTimeout(() => {
      setPage(1);
      setQuery(term.trim());
    }, 350);
    return () => clearTimeout(timer);
  }, [term, q]);
  const params = new URLSearchParams({ status: 'available', categoryId, unit, page: String(page) });
  if (q) params.set('q', q);
  if (deliverOn) params.set('deliverOn', deliverOn);
  const query = useWorkspaceQuery<Page<BatchSummary>>(
    `${myBatchesPath}?${params}`,
    enabled && Boolean(categoryId && unit),
  );
  return { query, page, setPage, term, setTerm };
}

export function batchChoiceLabel(batch: BatchSummary) {
  const unit = unitName[batch.expectedUnit ?? batch.productUnit ?? ''] ?? '';
  return [
    batch.name,
    batch.code,
    batch.productName,
    batch.availableQty == null
      ? 'Chỉ truy xuất'
      : `Còn ${batch.availableQty.toLocaleString('vi-VN')} ${unit}`,
    batch.harvestedQty != null
      ? 'Đã thu'
      : batch.expectedHarvestOn
        ? `Dự kiến thu ${date(batch.expectedHarvestOn)}`
        : null,
    batch.saleEndsOn ? `Nhận đến ${date(batch.saleEndsOn)}` : null,
  ]
    .filter(Boolean)
    .join(' · ');
}

/** Chỉ tải khi người dùng cần chốt lô. Giữ lựa chọn khi tìm hoặc phân trang. */
export function BatchPicker({
  name,
  title,
  initial,
  initialLabel,
  filter,
  quantity,
  onChange,
}: {
  name: string;
  title: string;
  initial?: string | null;
  initialLabel?: string;
  filter: Filter;
  quantity?: number;
  onChange?: () => void;
}) {
  const [open, setOpen] = useState(false);
  const [selected, setSelected] = useState({
    id: initial ?? '',
    label: initialLabel ?? 'Lô đã chọn',
  });
  const { query, page, setPage, term, setTerm } = useAvailableBatches(filter, open);
  return (
    <div>
      <input name={name} type="hidden" value={selected.id} />
      {selected.id && <p>{selected.label}</p>}
      <Button type="button" tone="secondary" aria-expanded={open} onClick={() => setOpen(!open)}>
        {open ? 'Đóng danh sách lô' : selected.id ? 'Đổi lô' : 'Chọn lô (tùy chọn)'}
      </Button>
      {selected.id && (
        <Button
          type="button"
          tone="quiet"
          onClick={() => {
            setSelected({ id: '', label: '' });
            onChange?.();
          }}
        >
          Bỏ chọn
        </Button>
      )}
      {open && (
        <>
          <Control
            name={'search-' + name}
            type="search"
            maxLength={100}
            value={term}
            onChange={(e) => setTerm(e.target.value)}
            label={`Tìm lô cho ${title}`}
            placeholder="Mã lô, tên lứa hoặc sản phẩm"
          />
          <QueryContent
            query={query}
            empty={(data) => !data.items.length}
            emptyTitle="Chưa có lô phù hợp"
            next="Kiểm tra loại hoa, đơn vị, hạn nhận và ngày thu hoạch."
          >
            {({ items }) => (
              <fieldset>
                <legend>Lô cùng loại, tính theo {unitName[filter.unit]}</legend>
                {items.map((batch) => {
                  const label = batchChoiceLabel(batch);
                  const insufficient =
                    batch.availableQty == null || batch.availableQty < (quantity ?? 1);
                  return (
                    <label
                      key={batch.id}
                      style={{
                        display: 'flex',
                        alignItems: 'baseline',
                        gap: '.5rem',
                        paddingBlock: '.55rem',
                      }}
                    >
                      <input
                        type="radio"
                        name={'choice-' + name}
                        value={batch.id}
                        checked={batch.id === selected.id}
                        disabled={insufficient && batch.id !== initial}
                        onChange={() => {
                          setSelected({ id: batch.id, label });
                          onChange?.();
                          setOpen(false);
                        }}
                      />
                      <span>
                        {label}
                        {insufficient && batch.id !== initial ? ' · Không đủ để giữ dòng này' : ''}
                      </span>
                    </label>
                  );
                })}
              </fieldset>
            )}
          </QueryContent>
          {query.data && <ListPager page={page} total={query.data.total} onChange={setPage} />}
        </>
      )}
    </div>
  );
}
