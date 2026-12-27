import { useId, useState, type ChangeEvent, type FormEvent } from 'react';
import { Disclosure } from '../../components/disclosure';
import { Drawer } from '../../components/drawer';
import { Link } from 'react-router';
import { Button, ConfirmDialog, Segmented, StatusPill } from '../../components/ui';
import { apiFetch, json } from '../../lib/api';
import { dateTime, unitName } from '../../lib/format';
import { notify } from '../../lib/notify';
import type { Page } from '../../lib/types';
import { Protected } from '../auth/pages';
import { ListPager, useListParams, useWorkspaceQuery } from '../workspace/data';
import { Command, Control, Feedback, useWrite } from '../workspace/forms';
import { DataTable } from '../workspace/data-table';
import { QueryContent, Workspace } from '../workspace/layout';
import styles from '../workspace/workspace.module.css';
import complaintStyles from './complaints.module.css';
import { allocationStatuses, type AdminComplaint, type Allocation, type Complaint } from './api';

const stateLabel = { open: 'Đang chờ BQL xử lý', closed: 'BQL đã phản hồi' } as const;

/** Một phản ánh kèm phản hồi của BQL (nếu có); dùng ở chi tiết đơn của khách mua và BQL. */
function ComplaintItem({ complaint }: { complaint: Complaint }) {
  return (
    <li className={styles.complaint}>
      <p>
        <StatusPill status={complaint.status} label={stateLabel[complaint.status]} /> · gửi{' '}
        {dateTime(complaint.createdAt)}
      </p>
      <p>{complaint.content}</p>
      {complaint.reply && (
        <p className={styles.reply}>
          <strong>Phản hồi của BQL</strong> · {dateTime(complaint.closedAt)}
          <br />
          {complaint.reply}
        </p>
      )}
    </li>
  );
}

/**
 * Phản ánh của từng phần phân bổ trong chi tiết đơn (QT-PB-17). Khách mua gửi được khi phần và đơn chưa hủy
 * và chưa có phản ánh đang mở; BQL chỉ đọc ở đây và xử lý ở màn "Phản ánh". Nhà vườn không dùng thành phần này.
 */
export function PartComplaints({
  part,
  role,
  canSend,
}: {
  part: Allocation;
  role: 'buyer' | 'admin';
  canSend: boolean;
}) {
  const complaints = part.complaints ?? [];
  const hasOpen = complaints.some(({ status }) => status === 'open');
  const sendable = canSend && part.status !== 'cancelled' && !hasOpen;
  if (!complaints.length && !sendable) return null;
  return (
    <section
      className={styles.complaints}
      aria-label={`Phản ánh về phần của ${part.artisan?.name}`}
    >
      {complaints.length > 0 && (
        <>
          <h4>Phản ánh gửi BQL</h4>
          <ul>
            {complaints.map((complaint) => (
              <ComplaintItem key={complaint.id} complaint={complaint} />
            ))}
          </ul>
        </>
      )}
      {role === 'admin' && hasOpen && (
        <Link to="/quan-tri/phan-anh-khach">Xử lý ở màn Phản ánh của khách</Link>
      )}
      {sendable && (
        <Disclosure summary="Gửi phản ánh về phần này">
          <Command
            endpoint={`/api/allocations/${part.id}/complaints`}
            label="Gửi phản ánh"
            reason="required"
            reasonField={{
              key: 'content',
              label: 'Nội dung phản ánh',
              min: 10,
              max: 1000,
              hint: 'Từ 10 đến 1.000 ký tự. Phản ánh chỉ gửi tới Ban quản lý; nhà vườn không thấy.',
            }}
            confirm="Phản ánh được gửi tới Ban quản lý và không rút lại được. Phản ánh không đổi trạng thái đơn hay phần này."
          />
        </Disclosure>
      )}
    </section>
  );
}

export function AdminComplaintsPage() {
  return (
    <Protected roles={['admin']}>
      <ComplaintList />
    </Protected>
  );
}

const views = [
  { value: 'open', label: 'Đang mở' },
  { value: 'closed', label: 'Đã xử lý' },
];

function ComplaintList() {
  const { params, setParams, page } = useListParams();
  const status = params.get('trang-thai') === 'closed' ? 'closed' : 'open';
  const query = useWorkspaceQuery<Page<AdminComplaint>>(
    `/api/admin/complaints?${new URLSearchParams({ status, page: String(page) })}`,
  );
  // Lưu nháp phản hồi theo mã phản ánh để chuyển qua lại giữa các dòng không mất chữ đang gõ (OPS-13).
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const selected = query.data?.items.find((item) => item.id === selectedId) ?? null;

  const updateDraft = (id: string, value: string) =>
    setDrafts((prev) => ({ ...prev, [id]: value }));

  const clearDraft = (id: string) =>
    setDrafts((prev) => {
      const next = { ...prev };
      delete next[id];
      return next;
    });

  return (
    <Workspace title="Phản ánh của khách mua">
      <section
        className={`${styles.panel} ${complaintStyles.panel}`}
        aria-label="Phản ánh của khách mua"
      >
        <div className={styles.viewSwitch}>
          <Segmented
            label="Hiển thị"
            value={status}
            options={views}
            onChange={(value) => {
              setSelectedId(null);
              setParams(value === 'open' ? {} : { 'trang-thai': value });
            }}
          />
        </div>
        <QueryContent
          query={query}
          empty={(data) => !data.items.length}
          emptySize="page"
          emptyTitle={status === 'open' ? 'Không có phản ánh đang mở' : 'Chưa có phản ánh đã xử lý'}
          next={
            status === 'open'
              ? 'Khi khách mua gửi phản ánh về một phần đơn, phản ánh sẽ hiện ở đây.'
              : 'Phản ánh đã phản hồi sẽ được lưu ở đây.'
          }
        >
          {({ items }) => (
            <DataTable
              label="Phản ánh của khách mua"
              rows={items}
              rowKey={(item) => item.id}
              columns={[
                {
                  key: 'buyer',
                  header: 'Khách mua & đơn',
                  title: true,
                  cell: (item) => (
                    <div className={complaintStyles.cell}>
                      <strong>{item.buyerName}</strong>
                      <span className={styles.tableMeta}>
                        <Link
                          className={complaintStyles.orderLink}
                          to={`/quan-tri/don-hang/${item.orderId}`}
                        >
                          {item.orderCode}
                        </Link>{' '}
                        · {item.artisanName}
                      </span>
                    </div>
                  ),
                },
                {
                  key: 'content',
                  header: 'Nội dung phản ánh',
                  cell: (item) => {
                    const hasDraft = Boolean(drafts[item.id]?.trim());
                    return (
                      <div className={complaintStyles.content}>
                        <p className={complaintStyles.preview}>{item.content}</p>
                        {item.reply && (
                          <p className={complaintStyles.replyPreview}>
                            <strong>BQL:</strong> {item.reply}
                          </p>
                        )}
                        {item.status === 'open' && hasDraft && (
                          <span className={complaintStyles.draftTag}>Có bản nháp chưa gửi</span>
                        )}
                      </div>
                    );
                  },
                },
                {
                  key: 'state',
                  header: 'Trạng thái',
                  nowrap: true,
                  cell: (item) => (
                    <div className={complaintStyles.stateCell}>
                      <StatusPill status={item.status} label={stateLabel[item.status]} />
                      <span className={`${styles.tableMeta} ${complaintStyles.nowrap}`}>
                        {dateTime(item.closedAt ?? item.createdAt)}
                      </span>
                    </div>
                  ),
                },
              ]}
              rowActions={(item) => (
                <Button
                  type="button"
                  tone={item.status === 'open' ? 'secondary' : 'quiet'}
                  onClick={() => setSelectedId(item.id)}
                >
                  {item.status === 'open' ? 'Xử lý' : 'Xem chi tiết'}
                </Button>
              )}
            />
          )}
        </QueryContent>
        {query.data && (
          <ListPager
            page={page}
            total={query.data.total}
            onChange={(value) => {
              setSelectedId(null);
              setParams((old) => {
                const next = new URLSearchParams(old);
                next.set('trang', String(value));
                return next;
              });
            }}
          />
        )}
      </section>
      <ComplaintDrawer
        key={selected?.id}
        complaint={selected}
        draft={selected ? (drafts[selected.id] ?? '') : ''}
        onDraftChange={(value) => {
          if (selected) updateDraft(selected.id, value);
        }}
        onClose={() => setSelectedId(null)}
        onClosed={(id) => {
          clearDraft(id);
          setSelectedId(null);
        }}
      />
    </Workspace>
  );
}

function ComplaintDrawer({
  complaint,
  draft,
  onDraftChange,
  onClose,
  onClosed,
}: {
  complaint: AdminComplaint | null;
  draft: string;
  onDraftChange: (value: string) => void;
  onClose: () => void;
  onClosed: (id: string) => void;
}) {
  const formId = useId();
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);
  const write = useWrite(
    () => {
      if (!complaint) throw new Error('Không tìm thấy phản ánh.');
      return apiFetch<unknown>(
        `/api/admin/complaints/${complaint.id}/close`,
        json('POST', { reply: draft.trim(), version: complaint.version }),
      );
    },
    () => {
      notify.success('Đã đóng phản ánh và gửi phản hồi cho khách mua');
      setConfirmOpen(false);
      if (complaint) onClosed(complaint.id);
    },
  );

  const handleRequestClose = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const trimmed = draft.trim();
    if (trimmed.length < 3) {
      setLocalError('Phản hồi cho khách mua cần ít nhất 3 ký tự.');
      return;
    }
    if (trimmed.length > 1000) {
      setLocalError('Phản hồi không vượt quá 1.000 ký tự.');
      return;
    }
    setLocalError(null);
    setConfirmOpen(true);
  };

  return (
    <>
      <Drawer
        open={Boolean(complaint)}
        size="wide"
        title={complaint ? `Phản ánh · ${complaint.orderCode}` : 'Chi tiết phản ánh'}
        onClose={() => {
          setConfirmOpen(false);
          setLocalError(null);
          onClose();
        }}
        footer={
          complaint?.status === 'open' ? (
            <>
              <Button type="button" tone="quiet" onClick={onClose}>
                Đóng tạm (giữ nháp)
              </Button>
              <Button type="submit" form={formId} busy={write.isPending} disabled={write.isPending}>
                Đóng phản ánh
              </Button>
            </>
          ) : (
            <Button type="button" tone="secondary" onClick={onClose}>
              Đóng
            </Button>
          )
        }
      >
        {complaint && (
          <div className={complaintStyles.drawerBody}>
            <div className={complaintStyles.drawerMeta}>
              <StatusPill status={complaint.status} label={stateLabel[complaint.status]} />
              <span>Gửi lúc {dateTime(complaint.createdAt)}</span>
            </div>

            <dl className={complaintStyles.facts}>
              <div>
                <dt>Đơn hàng</dt>
                <dd>
                  <Link
                    className={complaintStyles.orderLink}
                    to={`/quan-tri/don-hang/${complaint.orderId}`}
                  >
                    {complaint.orderCode} · {complaint.orderTitle}
                  </Link>
                </dd>
              </div>
              <div>
                <dt>Khách mua</dt>
                <dd>
                  {complaint.buyerName}
                  {complaint.buyerPhone ? ` · ${complaint.buyerPhone}` : ''}
                </dd>
              </div>
              <div>
                <dt>Phần hàng</dt>
                <dd>
                  {complaint.artisanName} · {complaint.allocationQuantity.toLocaleString('vi-VN')}{' '}
                  {unitName[complaint.unit ?? '']}{' '}
                  {allocationStatuses[complaint.allocationStatus ?? '']
                    ? `(${allocationStatuses[complaint.allocationStatus ?? '']})`
                    : ''}
                </dd>
              </div>
            </dl>

            <section className={complaintStyles.block} aria-label="Nội dung khách gửi">
              <h3>Nội dung phản ánh</h3>
              <p className={complaintStyles.body}>{complaint.content}</p>
            </section>

            {complaint.reply && (
              <section className={complaintStyles.block} aria-label="Phản hồi đã gửi">
                <h3>
                  Phản hồi của BQL{' '}
                  {complaint.closedAt && <span>· {dateTime(complaint.closedAt)}</span>}
                </h3>
                <p className={complaintStyles.body}>{complaint.reply}</p>
              </section>
            )}

            {complaint.status === 'open' && (
              <form id={formId} className={complaintStyles.replyForm} onSubmit={handleRequestClose}>
                <Control
                  as="textarea"
                  name="reply"
                  label="Phản hồi cho khách mua"
                  rows={4}
                  minLength={3}
                  maxLength={1000}
                  required
                  hint="Từ 3 đến 1.000 ký tự. Khách mua đọc được phản hồi này; bản nháp được giữ khi bạn chuyển sang dòng khác."
                  value={draft}
                  onChange={(event: ChangeEvent<HTMLTextAreaElement>) => {
                    onDraftChange(event.target.value);
                    if (localError) setLocalError(null);
                  }}
                  errors={localError ? { reply: [localError] } : write.fields}
                />
                <Feedback error={write.error} />
              </form>
            )}
          </div>
        )}
      </Drawer>

      <ConfirmDialog
        open={confirmOpen && Boolean(complaint)}
        title="Xác nhận đóng phản ánh?"
        confirmLabel="Đóng phản ánh"
        busy={write.isPending}
        onClose={() => setConfirmOpen(false)}
        onConfirm={() => {
          write.mutate(undefined);
        }}
      >
        <p>
          Phản ánh của <strong>{complaint?.buyerName}</strong> (đơn{' '}
          <strong>{complaint?.orderCode}</strong>) sẽ được đóng kèm phản hồi bạn nhập và báo cho
          khách mua. Không mở lại được.
        </p>
        <Feedback error={write.error} />
      </ConfirmDialog>
    </>
  );
}
