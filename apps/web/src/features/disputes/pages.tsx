import { RetailDisputeList } from '../retail/disputes';
import { ThreadAction } from '../messaging/thread-action';
import { useState, type ReactNode } from 'react';
import { Navigate, useLocation, useParams, useSearchParams } from 'react-router';
import { Disclosure } from '../../components/disclosure';
import { ActionLink, Button, StatusPill } from '../../components/ui';
import { ApiError } from '../../lib/api';
import { dateTime } from '../../lib/format';
import { notify } from '../../lib/notify';
import type { Media } from '../../lib/types';
import { COORDINATOR_ROLES, FINANCE_ROLES, useSession } from '../auth/api';
import { Protected } from '../auth/pages';
import { TwoFactor } from '../auth/two-factor';
import { OrderShipments } from '../logistics/pages';
import { EvidenceField, evidenceFiles, vnd } from '../payments/commercial';
import styles from '../payments/commercial.module.css';
import { uploadEvidence } from '../workspace/api';
import { useWorkspaceQuery } from '../workspace/data';
import { Command, Control, Feedback, useWrite } from '../workspace/forms';
import { DataTable } from '../workspace/data-table';
import { QueryContent, Workspace } from '../workspace/layout';
import { PageStatusHeader } from '../workspace/page-status';
import workspace from '../workspace/workspace.module.css';
import { ClaimSections } from './claim-sections';
import { createDispute, issueDisputeVerdict, respondToDispute, submitDispute } from './api';

const reasons: Record<string, string> = {
  damaged_in_transit: 'Hư hỏng khi vận chuyển',
  wilted_or_poor_quality: 'Hoa héo hoặc chất lượng kém',
  wrong_variety_or_spec: 'Sai giống hoặc quy cách',
  short_quantity: 'Thiếu số lượng',
  never_arrived: 'Chưa nhận được hàng',
};
const remedies: Record<string, string> = {
  partial_refund: 'Hoàn một phần',
  full_refund: 'Hoàn toàn bộ',
  replacement_delivery: 'Giao bù',
};
const verdicts = {
  partial_refund: 'Hoàn một phần',
  full_refund: 'Hoàn toàn bộ',
  replacement: 'Giao bù',
  rejected: 'Bác khiếu nại',
} as const;
const states: Record<string, string> = {
  draft: 'Bản nháp',
  awaiting_vendor_response: 'Chờ nhà vườn phản hồi',
  under_mediation: 'Đang hòa giải',
  resolved: 'Chờ xử lý quyết định',
  closed: 'Đã đóng',
};
interface Claim {
  id: string;
  orderId: string;
  orderCode: string;
  farmName: string;
  description: string;
  reason: string;
  requestedRemedy: string;
  requestedRefundVnd: string | null;
  subtotalVnd: string;
  status: string;
  vendorResponseDueAt: string | null;
  vendorResponse: string | null;
  verdict: keyof typeof verdicts | null;
  refundVnd: string | null;
  verdictNote: string | null;
  version: number;
}
interface ClaimDetail extends Claim {
  buyerPhotos: Media[];
  vendorPhotos: Media[];
  history: {
    id: string;
    actorRole: string | null;
    toStatus: string;
    createdAt: string;
    reason: string | null;
  }[];
}
const staffClaimRoles = [...new Set([...COORDINATOR_ROLES, ...FINANCE_ROLES])] as const;

/**
 * Một tài khoản thành viên có thể là khách mua ở khiếu nại này và là nhà vườn ở khiếu nại khác, nên
 * phía của người xem được xác định theo đường dẫn (`/quan-ly/...` là nhà vườn, `/khieu-nai` là khách
 * mua); backend vẫn kiểm tra danh tính thật cho từng thao tác.
 */
type Side = 'buyer' | 'farm' | 'staff';
const listPaths: Record<Side, string> = {
  buyer: '/khieu-nai',
  farm: '/quan-ly/khieu-nai',
  staff: '/quan-tri/phan-anh',
};
function useSide(): Side {
  const { pathname } = useLocation();
  if (pathname.startsWith('/quan-ly')) return 'farm';
  if (pathname.startsWith('/quan-tri')) return 'staff';
  return 'buyer';
}
function ClaimProtected({ children }: { children: ReactNode }) {
  const side = useSide();
  return side === 'farm' ? (
    <Protected roles={[...staffClaimRoles]} farm={{}}>
      {children}
    </Protected>
  ) : (
    <Protected roles={['member', ...staffClaimRoles]}>{children}</Protected>
  );
}

export function OpenDispute({ orderId, allocationId }: { orderId: string; allocationId: string }) {
  const [remedy, setRemedy] = useState('partial_refund');
  const [draftId, setDraftId] = useState<string>();
  const submit = useWrite(
    async (values: FormData) => {
      const claim = await createDispute<Claim>(orderId, allocationId, {
        reason: values.get('reason'),
        requestedRemedy: values.get('requestedRemedy'),
        description: values.get('description'),
        ...(remedy === 'partial_refund'
          ? { requestedRefundVnd: String(values.get('requestedRefundVnd')).trim() }
          : {}),
      }).catch((error: unknown) => {
        if (error instanceof ApiError && error.details.code === 'DISPUTE_EXISTS')
          return error.details.current as Pick<Claim, 'id' | 'status'>;
        throw error;
      });
      setDraftId(claim.id);
      if (claim.status !== 'draft') return claim;
      await uploadEvidence('dispute-buyer', claim.id, evidenceFiles(values, 'photos'));
      return submitDispute<Claim>(claim.id, 1);
    },
    () => notify.success('Đã gửi khiếu nại'),
  );
  return (
    <Disclosure summary="Gửi khiếu nại trong thời hạn kiểm nhận">
      {submit.isSuccess && draftId ? (
        <ActionLink to={`/khieu-nai/${draftId}`}>Theo dõi khiếu nại</ActionLink>
      ) : (
        <form onSubmit={(event) => submit.submit(event, new FormData(event.currentTarget))}>
          <Control name="reason" label="Lý do khiếu nại" as="select" errors={submit.fields}>
            {Object.entries(reasons).map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </Control>
          <Control
            name="requestedRemedy"
            label="Phương án mong muốn"
            as="select"
            errors={submit.fields}
            value={remedy}
            onChange={(event) => setRemedy(event.target.value)}
          >
            {Object.entries(remedies).map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </Control>
          {remedy === 'partial_refund' && (
            <Control
              name="requestedRefundVnd"
              label="Số tiền yêu cầu hoàn (đồng)"
              inputMode="numeric"
              errors={submit.fields}
              required
            />
          )}
          <Control
            name="description"
            label="Mô tả sự việc"
            as="textarea"
            minLength={10}
            maxLength={2000}
            errors={submit.fields}
            required
          />
          <EvidenceField name="photos" label="Ảnh minh chứng" max={6} required={!draftId} />
          <Feedback error={submit.error} />
          <div className={styles.row}>
            <Button busy={submit.isPending} disabled={submit.isPending}>
              Gửi khiếu nại
            </Button>
            {draftId && (
              <ActionLink tone="quiet" to={`/khieu-nai/${draftId}`}>
                Mở bản nháp
              </ActionLink>
            )}
          </div>
        </form>
      )}
    </Disclosure>
  );
}

export function DisputesPage() {
  return (
    <ClaimProtected>
      <Workspace title="Khiếu nại">
        <DisputesList />
        <RetailDisputeList />
      </Workspace>
    </ClaimProtected>
  );
}

/** Khiếu nại đơn sỉ của Ban quản lý (`/quan-tri/phan-anh`). */
export function AdminDisputesPage() {
  const [params] = useSearchParams();
  // Liên kết cũ tới màn gộp có `trang-thai` là bộ lọc phản ánh của khách, nay ở trang riêng.
  if (params.has('trang-thai'))
    return <Navigate to={`/quan-tri/phan-anh-khach?${params}`} replace />;
  return (
    <Protected roles={[...staffClaimRoles]}>
      <Workspace title="Khiếu nại đơn sỉ">
        <DisputesList />
      </Workspace>
    </Protected>
  );
}

export function DisputesList() {
  const query = useWorkspaceQuery<Claim[]>('/api/disputes');
  const side = useSide();
  const prefix = listPaths[side];
  return (
    <section className={workspace.panel}>
      <h2>Khiếu nại theo phần hàng</h2>
      <QueryContent query={query}>
        {(claims) => (
          <DataTable
            label="Khiếu nại theo phần hàng"
            rows={claims}
            rowKey={(item) => item.id}
            rowHref={(item) => `${prefix}/${item.id}`}
            emptyTitle="Chưa có khiếu nại"
            emptyIcon="flag"
            emptyText="Khiếu nại được tạo từ phần hàng cần kiểm nhận trong chi tiết đơn."
            columns={[
              {
                key: 'code',
                header: 'Mã đơn',
                title: true,
                nowrap: true,
                cell: (item) => item.orderCode,
              },
              { key: 'farm', header: 'Nhà vườn', cell: (item) => item.farmName },
              { key: 'reason', header: 'Vấn đề', cell: (item) => reasons[item.reason] },
              {
                key: 'state',
                header: 'Trạng thái',
                cell: (item) => <StatusPill status={item.status} label={states[item.status]} />,
              },
            ]}
          />
        )}
      </QueryContent>
    </section>
  );
}

export function DisputePage() {
  return (
    <ClaimProtected>
      <DisputeWorkspace />
    </ClaimProtected>
  );
}
function DisputeWorkspace() {
  const { id = '' } = useParams();
  const query = useWorkspaceQuery<ClaimDetail>(`/api/disputes/${id}`);
  const side = useSide();
  return (
    <Workspace
      title={query.data ? `Khiếu nại · ${query.data.orderCode}` : 'Chi tiết khiếu nại'}
      back={{ to: listPaths[side], label: 'Danh sách khiếu nại' }}
    >
      <QueryContent query={query}>{(claim) => <ClaimContent claim={claim} />}</QueryContent>
    </Workspace>
  );
}

function ClaimContent({ claim }: { claim: ClaimDetail }) {
  const side = useSide();
  const role = useSession().data?.user?.role;
  const dispute = `/api/disputes/${claim.id}`;
  const coordinator = (COORDINATOR_ROLES as readonly (string | undefined)[]).includes(role);
  const finance = (FINANCE_ROLES as readonly (string | undefined)[]).includes(role);
  const orderLink =
    side === 'buyer' ? '/don-hang' : side === 'farm' ? '/quan-ly/phan-viec' : '/quan-tri/don-hang';
  const nextRole: Record<string, string> = {
    draft: 'Khách mua',
    awaiting_vendor_response: 'Nhà vườn',
    under_mediation: 'Ban điều phối',
    resolved: 'Bộ phận tài chính',
  };
  const canSubmit = side === 'buyer' && role === 'member' && claim.status === 'draft';
  const canRespond =
    side === 'farm' && role === 'member' && claim.status === 'awaiting_vendor_response';
  const canDecide = coordinator && claim.status === 'under_mediation';
  const canSettle = finance && claim.status === 'resolved';
  const action = canSubmit
    ? { target: 'gui-khieu-nai', label: 'Thêm minh chứng' }
    : canRespond
      ? { target: 'phan-hoi', label: 'Phản hồi khiếu nại' }
      : canDecide
        ? { target: 'quyet-dinh', label: 'Ghi quyết định' }
        : canSettle
          ? { target: 'quyet-toan', label: 'Quyết toán khiếu nại' }
          : undefined;
  return (
    <div className={styles.stack}>
      <PageStatusHeader
        status={<StatusPill status={claim.status} label={states[claim.status]} />}
        facts={[
          { label: 'Nhà vườn', value: claim.farmName },
          { label: 'Giá trị phần hàng', value: vnd(claim.subtotalVnd) },
          ...(nextRole[claim.status]
            ? [{ label: 'Bên xử lý tiếp', value: nextRole[claim.status] }]
            : []),
          {
            label: 'Minh chứng',
            value: (
              <a href="#minh-chung">
                Xem ảnh ({claim.buyerPhotos.length + claim.vendorPhotos.length})
              </a>
            ),
          },
        ]}
        deadline={
          claim.vendorResponseDueAt && claim.status === 'awaiting_vendor_response'
            ? { label: 'Hạn phản hồi', at: claim.vendorResponseDueAt }
            : undefined
        }
        action={action && <ActionLink to={`#${action.target}`}>{action.label}</ActionLink>}
      />
      <ClaimSections
        panel={workspace.panel}
        heading="Nội dung khiếu nại"
        actions={
          <>
            {claim.status !== 'draft' && (
              <ThreadAction
                label={side === 'farm' ? 'Nhắn tin với khách mua' : 'Mở hội thoại khiếu nại'}
                context={{ contextType: 'dispute_thread', contextId: claim.id }}
              />
            )}
            <ActionLink tone="quiet" to={`${orderLink}/${claim.orderId}`}>
              Xem đơn hàng
            </ActionLink>
          </>
        }
        facts={[
          { label: 'Lý do', value: reasons[claim.reason] ?? claim.reason },
          { label: 'Hướng xử lý đề nghị', value: remedies[claim.requestedRemedy] },
          {
            label: 'Số tiền đề nghị',
            value: claim.requestedRefundVnd ? vnd(claim.requestedRefundVnd) : null,
          },
        ]}
        description={claim.description}
        buyerPhotos={claim.buyerPhotos}
        vendorPhotos={claim.vendorPhotos}
        vendorResponse={claim.vendorResponse}
        decision={
          claim.verdict
            ? [
                { label: 'Quyết định', value: verdicts[claim.verdict] },
                { label: 'Hoàn tiền', value: claim.refundVnd ? vnd(claim.refundVnd) : null },
                { label: 'Ghi chú', value: claim.verdictNote, wide: true },
              ]
            : []
        }
      />
      {coordinator && <OrderShipments orderId={claim.orderId} />}
      {canSubmit && <ReviewDraft claim={claim} />}
      {canRespond && <Respond claim={claim} />}
      {canDecide && <Verdict claim={claim} />}
      {canSettle && (
        <section
          id="quyet-toan"
          className={`${workspace.panel} ${workspace.announce}`}
          tabIndex={-1}
        >
          <TwoFactor inline />
          <Command
            endpoint={dispute + '/settle'}
            body={{ version: claim.version }}
            label="Thực hiện quyết toán"
            confirm="Ghi bút toán hoàn tiền và giải ngân theo quyết định hòa giải."
          />
        </section>
      )}
      {!!claim.history.length && (
        <section className={workspace.panel}>
          <h2>Lịch sử xử lý</h2>
          <ol className={workspace.timeline}>
            {claim.history.map((event) => (
              <li key={event.id}>
                <strong>{states[event.toStatus] ?? event.toStatus}</strong>
                <time dateTime={event.createdAt}>{dateTime(event.createdAt)}</time>
                {event.reason && <div>{event.reason}</div>}
              </li>
            ))}
          </ol>
        </section>
      )}
    </div>
  );
}
function ReviewDraft({ claim }: { claim: ClaimDetail }) {
  const submit = useWrite(async (values: FormData) => {
    await uploadEvidence('dispute-buyer', claim.id, evidenceFiles(values, 'photos'));
    return submitDispute(claim.id, claim.version);
  });
  return (
    <form
      id="gui-khieu-nai"
      tabIndex={-1}
      className={`${workspace.panel} ${workspace.announce}`}
      onSubmit={(event) => submit.submit(event, new FormData(event.currentTarget))}
    >
      <EvidenceField
        name="photos"
        label="Ảnh minh chứng"
        max={6}
        required={!claim.buyerPhotos.length}
      />
      <Feedback error={submit.error} />
      <Button disabled={submit.isPending}>Gửi bản nháp</Button>
    </form>
  );
}
function Respond({ claim }: { claim: ClaimDetail }) {
  const [action, setAction] = useState('contest');
  const send = useWrite(async (values: FormData) => {
    if (action === 'contest')
      await uploadEvidence('dispute-vendor', claim.id, evidenceFiles(values, 'photos'));
    return respondToDispute(claim.id, {
      version: claim.version,
      action,
      response: values.get('response'),
    });
  });
  return (
    <section id="phan-hoi" className={`${workspace.panel} ${workspace.announce}`} tabIndex={-1}>
      <h2>Phản hồi của nhà vườn</h2>
      <form onSubmit={(event) => send.submit(event, new FormData(event.currentTarget))}>
        <Control
          name="action"
          label="Cách xử lý"
          as="select"
          errors={send.fields}
          value={action}
          onChange={(event) => setAction(event.target.value)}
        >
          <option value="contest">Phản hồi kèm ảnh đối chứng</option>
          <option value="accept">Chấp nhận yêu cầu của khách</option>
        </Control>
        <Control
          name="response"
          label="Nội dung phản hồi"
          as="textarea"
          minLength={3}
          maxLength={2000}
          errors={send.fields}
          required
        />
        {action === 'contest' && (
          <EvidenceField
            name="photos"
            label="Ảnh đối chứng"
            max={6}
            required={!claim.vendorPhotos.length && !send.error}
          />
        )}
        <Feedback error={send.error} />
        <Button disabled={send.isPending}>Gửi phản hồi</Button>
      </form>
    </section>
  );
}
function Verdict({ claim }: { claim: ClaimDetail }) {
  const [verdict, setVerdict] = useState('partial_refund');
  const issue = useWrite((values: FormData) =>
    issueDisputeVerdict(claim.id, {
      version: claim.version,
      verdict,
      note: values.get('note'),
      ...(verdict === 'partial_refund'
        ? { refundVnd: String(values.get('refundVnd')).trim() }
        : {}),
    }),
  );
  return (
    <section id="quyet-dinh" className={`${workspace.panel} ${workspace.announce}`} tabIndex={-1}>
      <h2>Quyết định hòa giải</h2>
      <form onSubmit={(event) => issue.submit(event, new FormData(event.currentTarget))}>
        <Control
          name="verdict"
          label="Kết quả"
          as="select"
          errors={issue.fields}
          value={verdict}
          onChange={(event) => setVerdict(event.target.value)}
        >
          {Object.entries(verdicts).map(([value, label]) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </Control>
        {verdict === 'partial_refund' && (
          <Control
            name="refundVnd"
            label="Số tiền hoàn (đồng)"
            inputMode="numeric"
            defaultValue={claim.requestedRefundVnd}
            errors={issue.fields}
            required
          />
        )}
        <Control
          name="note"
          label="Lý do quyết định"
          as="textarea"
          minLength={3}
          maxLength={2000}
          errors={issue.fields}
          required
        />
        <Feedback error={issue.error} />
        <Button disabled={issue.isPending}>Ban hành quyết định</Button>
      </form>
    </section>
  );
}
