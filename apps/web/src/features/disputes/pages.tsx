import { Drawer } from '../../components/drawer';
import { DetailLayout } from '../workspace/detail-layout';
import { RetailDisputeList } from '../retail/disputes';
import { ThreadAction } from '../messaging/thread-action';
import { useId, useState, type ReactNode } from 'react';
import { Navigate, useLocation, useParams, useSearchParams } from 'react-router';
import { ActionLink, Button, Notice, StatusPill } from '../../components/ui';
import { ApiError } from '../../lib/api';
import { dateTime } from '../../lib/format';
import { notify } from '../../lib/notify';
import type { Media } from '../../lib/types';
import { COORDINATOR_ROLES, FINANCE_ROLES, useSession } from '../auth/api';
import { Protected } from '../auth/pages';
import { TwoFactor, useFactorStatus } from '../auth/two-factor';
import { useQueryClient } from '@tanstack/react-query';
import { revokeFactorSession } from '../payments/factor-gate';
import { isTwoFactorRequiredError } from '../payments/finance-rules';
import { OrderShipments } from '../logistics/pages';
import { EvidenceField, evidenceFiles, vnd } from '../payments/commercial';
import { uploadEvidence } from '../workspace/api';
import { useWorkspaceQuery } from '../workspace/data';
import { Command, Control, Feedback, useWrite } from '../workspace/forms';
import { ClaimQueue } from './claim-queue';
import { QueryContent, Workspace } from '../workspace/layout';
import { PageStatusHeader } from '../workspace/page-status';
import workspace from '../workspace/workspace.module.css';
import { ClaimDecision, ClaimSections } from './claim-sections';
import { createDispute, issueDisputeVerdict, respondToDispute, submitDispute } from './api';

const reasons: Record<string, string> = {
  damaged_in_transit: 'Hư hỏng khi vận chuyển',
  wilted_or_poor_quality: 'Hoa héo hoặc chất lượng kém',
  wrong_variety_or_spec: 'Sai giống hoặc quy cách',
  short_quantity: 'Thiếu số lượng',
  never_arrived: 'Hệ thống ghi đã giao nhưng tôi không nhận được hàng',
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
  buyerId: string;
  buyerName: string;
  createdAt: string;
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
  replacementDueAt: string | null;
  replacementStatus: 'planned' | 'in_transit' | 'delivered' | 'cancelled' | null;
  allocationId: string;
  shortRefundVnd: string | null;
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
/** Trạng thái chuyến quyết định việc còn phải giao. Một chuyến có thể xong sớm hơn hạn. */
const awaitingReplacement = (claim: Claim) =>
  claim.status === 'closed' &&
  claim.verdict === 'replacement' &&
  (claim.replacementStatus === 'planned' || claim.replacementStatus === 'in_transit') &&
  !!claim.replacementDueAt;

/** Tiền khách thực nhận lại: phán quyết, nhưng không thấp hơn tiền của số chưa giao. */
const refundTotal = (claim: Claim) => {
  if (claim.shortRefundVnd === null) return null;
  const decided = BigInt(claim.refundVnd ?? 0);
  const short = BigInt(claim.shortRefundVnd);
  return (decided > short ? decided : short).toString();
};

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
  const [open, setOpen] = useState(false);
  const formId = useId();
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
  if (submit.isSuccess && draftId)
    return <ActionLink to={`/khieu-nai/${draftId}`}>Theo dõi khiếu nại</ActionLink>;
  return (
    <>
      <Button type="button" tone="secondary" onClick={() => setOpen(true)}>
        Gửi khiếu nại trong thời hạn kiểm nhận
      </Button>
      <Drawer
        open={open}
        size="wide"
        title="Gửi khiếu nại"
        onClose={() => setOpen(false)}
        footer={
          <>
            {draftId && (
              <ActionLink tone="quiet" to={`/khieu-nai/${draftId}`}>
                Mở bản nháp
              </ActionLink>
            )}
            <Button form={formId} busy={submit.isPending} disabled={submit.isPending}>
              Gửi khiếu nại
            </Button>
          </>
        }
      >
        <form
          id={formId}
          onSubmit={(event) => submit.submit(event, new FormData(event.currentTarget))}
        >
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
        </form>
      </Drawer>
    </>
  );
}

function useFarmStaff() {
  const side = useSide();
  const user = useSession().data?.user;
  return side === 'farm' && user?.farm?.isOwner === false;
}
function StaffLimits({ detail = false }: { detail?: boolean }) {
  return (
    <Notice tone="info" title="Quyền của nhân viên vườn">
      Bạn được xem khiếu nại bán lẻ. Chỉ chủ vườn được phản hồi hoặc xem hồ sơ đơn sỉ.
      {detail && (
        <ActionLink tone="secondary" to="/quan-ly/khieu-nai">
          Xem khiếu nại bán lẻ
        </ActionLink>
      )}
    </Notice>
  );
}
export function DisputesPage() {
  const staff = useFarmStaff();
  return (
    <ClaimProtected>
      <Workspace title="Khiếu nại">
        {staff ? <StaffLimits /> : <DisputesList />}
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
  const side = useSide();
  const query = useWorkspaceQuery<Claim[]>(
    side === 'staff' ? '/api/disputes' : '/api/disputes?as=' + side,
  );
  const prefix = listPaths[side];
  return (
    <section className={workspace.panel}>
      <h2 data-list-title={side === 'staff' ? true : undefined}>Khiếu nại theo phần hàng</h2>
      <QueryContent query={query}>
        {(claims) => (
          <ClaimQueue
            label="Khiếu nại theo phần hàng"
            prefix={prefix}
            side={side}
            states={states}
            rows={claims.map((claim) => ({
              ...claim,
              code: claim.orderCode,
              issue: reasons[claim.reason] ?? 'Xem chi tiết',
              replacementDueAt: awaitingReplacement(claim) ? claim.replacementDueAt : null,
            }))}
          />
        )}
      </QueryContent>
    </section>
  );
}

export function DisputePage() {
  const staff = useFarmStaff();
  return (
    <ClaimProtected>
      {staff ? (
        <Workspace title="Khiếu nại đơn sỉ">
          <StaffLimits detail />
        </Workspace>
      ) : (
        <DisputeWorkspace />
      )}
    </ClaimProtected>
  );
}
function DisputeWorkspace() {
  const { id = '' } = useParams();
  const query = useWorkspaceQuery<ClaimDetail>(`/api/disputes/${id}`);
  const side = useSide();
  const user = useSession().data?.user;
  if (query.data && user?.role === 'member') {
    const actual = query.data.buyerId === user.id ? 'buyer' : 'farm';
    if (actual !== side) return <Navigate replace to={listPaths[actual] + '/' + id} />;
  }
  return (
    <Workspace
      title="Khiếu nại đơn sỉ"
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
  const refund = refundTotal(claim);
  const canDecide = coordinator && claim.status === 'under_mediation' && refund !== null;
  const canSettle = finance && claim.status === 'resolved' && refund !== null;
  const action = canSubmit
    ? { target: 'gui-khieu-nai', label: 'Thêm minh chứng' }
    : canRespond
      ? { target: 'phan-hoi', label: 'Phản hồi khiếu nại' }
      : canDecide
        ? { target: 'quyet-dinh', label: 'Đến phần quyết định' }
        : canSettle
          ? { target: 'quyet-toan', label: 'Đến phần quyết toán' }
          : undefined;
  return (
    <DetailLayout
      asideFirst
      asideEnd={
        !!claim.history.length && (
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
        )
      }
      aside={
        <>
          <PageStatusHeader
            status={<StatusPill status={claim.status} label={states[claim.status]} />}
            factsSummary={
              claim.status === 'awaiting_vendor_response' || claim.status === 'draft'
                ? 'Thông tin đơn ' + claim.orderCode
                : undefined
            }
            facts={[
              { label: 'Mã đơn', value: claim.orderCode },
              { label: 'Khách mua', value: claim.buyerName },
              { label: 'Nhà vườn', value: claim.farmName },
              { label: 'Ngày mở hồ sơ', value: dateTime(claim.createdAt) },
              { label: 'Giá trị phần hàng', value: vnd(claim.subtotalVnd) },
              ...(nextRole[claim.status]
                ? [{ label: 'Bên xử lý tiếp', value: nextRole[claim.status] }]
                : []),
              ...(awaitingReplacement(claim)
                ? [{ label: 'Hạn giao bù', value: dateTime(claim.replacementDueAt!) }]
                : []),
              ...(claim.replacementStatus === 'delivered'
                ? [{ label: 'Giao bù', value: 'Đã giao' }]
                : []),
              ...(claim.status === 'under_mediation' && claim.replacementDueAt
                ? [{ label: 'Giao bù', value: 'Đã quá hạn, khiếu nại được mở lại' }]
                : []),
            ]}
            deadline={
              claim.vendorResponseDueAt && claim.status === 'awaiting_vendor_response'
                ? { label: 'Hạn phản hồi', at: claim.vendorResponseDueAt }
                : undefined
            }
            action={
              action && (
                <ActionLink tone="secondary" to={`#${action.target}`}>
                  {action.label}
                </ActionLink>
              )
            }
          />
          <ClaimDecision
            panel={workspace.panel}
            items={
              claim.verdict
                ? [
                    { label: 'Quyết định', value: verdicts[claim.verdict] },
                    {
                      label: 'Hoàn tiền',
                      value: claim.refundVnd && refund !== null ? vnd(refund) : null,
                    },
                    { label: 'Ghi chú', value: claim.verdictNote, wide: true },
                  ]
                : []
            }
          />
        </>
      }
    >
      {refund === null && (
        <Notice tone="warning" title="Cần đối chiếu phần giao thiếu">
          Chứng từ cũ chưa xác định số đã giao của từng mặt hàng. Ban điều phối và tài chính cần
          kiểm tra trước khi xác định tiền hoàn.
        </Notice>
      )}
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
            <ActionLink
              tone="secondary"
              to={`${orderLink}/${claim.orderId}#phan-${claim.allocationId}`}
            >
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
            confirm={
              claim.verdict === 'replacement'
                ? 'Tạo chuyến giao bù, nhà vườn có 48 giờ để giao; tiền vẫn được giữ ký quỹ. Quá hạn thì chuyến bị hủy và khiếu nại được mở lại.'
                : `Hoàn ${vnd(refund)} cho khách mua. Phần còn lại của ${vnd(claim.subtotalVnd)} được giải ngân cho nhà vườn sau phí sàn. Không hoàn tác được.`
            }
          />
        </section>
      )}
    </DetailLayout>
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
      <h2>Hoàn thiện khiếu nại</h2>
      {claim.buyerPhotos.length > 0 && (
        <p>Đã lưu {claim.buyerPhotos.length} ảnh minh chứng trong hồ sơ.</p>
      )}
      {claim.buyerPhotos.length < 6 && (
        <EvidenceField
          name="photos"
          label={claim.buyerPhotos.length ? 'Thêm ảnh minh chứng' : 'Ảnh minh chứng'}
          max={6 - claim.buyerPhotos.length}
          required={!claim.buyerPhotos.length}
        />
      )}
      <p>Sau khi gửi, bạn không thể sửa hồ sơ. Nhà vườn có 24 giờ để phản hồi.</p>
      <Feedback error={submit.error} />
      <Button busy={submit.isPending}>Gửi khiếu nại</Button>
    </form>
  );
}
function Respond({ claim }: { claim: ClaimDetail }) {
  const [action, setAction] = useState('contest');
  const client = useQueryClient();
  const factor = useFactorStatus();
  const send = useWrite(async (values: FormData) => {
    if (action === 'contest')
      await uploadEvidence('dispute-vendor', claim.id, evidenceFiles(values, 'photos'));
    try {
      return await respondToDispute(claim.id, {
        version: claim.version,
        action,
        response: values.get('response'),
      });
    } catch (error) {
      if (isTwoFactorRequiredError(error)) revokeFactorSession(client);
      throw error;
    }
  });
  const expired = isTwoFactorRequiredError(send.error);
  const needsVerification =
    action === 'accept' && !factor.data?.verified && (factor.data?.enabled || expired);
  return (
    <section id="phan-hoi" className={`${workspace.panel} ${workspace.announce}`} tabIndex={-1}>
      <h2>Phản hồi của nhà vườn</h2>
      <form
        id="phan-hoi-vuon"
        onSubmit={(event) => {
          if (needsVerification) {
            event.preventDefault();
            return;
          }
          send.submit(event, new FormData(event.currentTarget));
        }}
      >
        <Control
          name="action"
          label="Cách xử lý"
          as="select"
          errors={send.fields}
          value={action}
          disabled={send.isPending}
          onChange={(event) => {
            send.reset();
            setAction(event.target.value);
          }}
        >
          <option value="contest">Phản hồi kèm ảnh đối chứng</option>
          {claim.shortRefundVnd !== null && (
            <option value="accept">Chấp nhận yêu cầu của khách</option>
          )}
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
        {!expired && <Feedback error={send.error} />}
      </form>
      {needsVerification ? (
        <>
          <p role={expired ? 'alert' : undefined}>
            {expired && 'Phiên xác thực đã hết hạn. '}Xác thực hai bước để chấp nhận yêu cầu. Kiểm
            tra lại nội dung rồi bấm Gửi phản hồi.
          </p>
          <TwoFactor inline />
        </>
      ) : (
        <Button form="phan-hoi-vuon" type="submit" busy={send.isPending}>
          Gửi phản hồi
        </Button>
      )}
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
      {claim.replacementDueAt && <p>Lần giao bù đã quá hạn, chỉ còn hoàn tiền hoặc bác.</p>}
      {claim.shortRefundVnd !== null && claim.shortRefundVnd !== '0' && (
        <p>
          Phần này đã chốt giao thiếu: khách được hoàn ít nhất {vnd(claim.shortRefundVnd)} dù quyết
          định thế nào.
        </p>
      )}
      <form onSubmit={(event) => issue.submit(event, new FormData(event.currentTarget))}>
        <Control
          name="verdict"
          label="Kết quả"
          as="select"
          errors={issue.fields}
          value={verdict}
          onChange={(event) => setVerdict(event.target.value)}
        >
          {Object.entries(verdicts)
            .filter(([value]) => value !== 'replacement' || !claim.replacementDueAt)
            .map(([value, label]) => (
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
