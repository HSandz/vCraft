import { FormLayout } from '../workspace/detail-layout';
import { BodyBlocks } from './news-parts';
import { type ReactNode, useId, useState } from 'react';
import { MODERATOR_ROLES } from '../auth/api';
import { useSearchParams } from 'react-router';
import { ActionLink, Button, StatusPill } from '../../components/ui';
import { date, dayTimeInVietnam } from '../../lib/format';
import { LIST_RETURN, listBack } from '../../lib/list-navigation';
import { notify } from '../../lib/notify';
import type { Page } from '../../lib/types';
import { Protected } from '../auth/pages';
import {
  ListFilters,
  ListPager,
  useListParams,
  useSyncedState,
  useWorkspaceQuery,
} from '../workspace/data';
import { Command, Control, Feedback, useWrite } from '../workspace/forms';
import { DataTable } from '../workspace/data-table';
import { QueryContent, Workspace } from '../workspace/layout';
import { MediaEditor } from '../workspace/media';
import styles from '../workspace/workspace.module.css';
import { adminNewsPath, newsCategories, saveAdminNews, type News } from './api';
import { ActionMenu } from '../workspace/action-menu';

const route = '/quan-tri/tin';
const endpoint = adminNewsPath;
const statuses = { draft: 'Nháp', published: 'Đã công bố', removed: 'Đã gỡ' };
const LIST_FILTER_KEYS = ['trang-thai', 'tim', 'chuyen-muc', 'trang'] as const;
type AdminNews = News & { status: keyof typeof statuses };

/** Giữ lại đúng các tham số lọc và trang của danh sách tin (loại bỏ `id`, `tao`, `ve`). */
export function adminNewsFilterSearch(params: URLSearchParams): string {
  const kept = new URLSearchParams();
  for (const key of LIST_FILTER_KEYS) {
    const value = params.get(key);
    if (value) kept.set(key, value);
  }
  const query = kept.toString();
  return query ? `?${query}` : '';
}

/** Đích quay về danh sách tin từ `?ve=`; từ chối URL lạ và bỏ mọi tham số màn con để không tạo vòng lặp. */
export function adminNewsBackTo(rawReturn: string | null | undefined): string {
  const safe = listBack(route, rawReturn);
  if (safe === route) return route;
  return route + adminNewsFilterSearch(new URLSearchParams(safe.slice(route.length + 1)));
}

/** Đường dẫn mở màn soạn hoặc chi tiết tin (`?tao=1` / `?id=…`) kèm `?ve=` giữ bộ lọc trang trước. */
export function adminNewsSubRoute(sub: { tao: '1' } | { id: string }, listSearch: string): string {
  const next = new URLSearchParams(sub);
  const safeSearch = adminNewsBackTo(listSearch).slice(route.length);
  if (safeSearch) next.set(LIST_RETURN, safeSearch);
  return `${route}?${next.toString()}`;
}

export function AdminNewsPage() {
  return (
    <Protected roles={[...MODERATOR_ROLES]}>
      <NewsWorkspace />
    </Protected>
  );
}

function NewsWorkspace() {
  const { params, setParams, page } = useListParams();
  const id = params.get('id');
  const create = params.get('tao') === '1';
  const status = params.get('trang-thai') ?? '';
  const search = params.get('tim') ?? '';
  const category = params.get('chuyen-muc') ?? '';
  const [categoryDraft, setCategoryDraft] = useSyncedState(category);
  const filter = new URLSearchParams({ page: String(page) });
  if (status) filter.set('status', status);
  if (search) filter.set('q', search);
  if (category) filter.set('category', category);
  const list = useWorkspaceQuery<Page<AdminNews>>(`${endpoint}?${filter}`, !id && !create);
  const item = useWorkspaceQuery<AdminNews>(`${endpoint}/${id ?? ''}`, Boolean(id));
  const listSearch = adminNewsFilterSearch(params);
  const backTo = adminNewsBackTo(params.get(LIST_RETURN));
  const createHref = adminNewsSubRoute({ tao: '1' }, listSearch);
  return (
    <Workspace
      title={
        create
          ? 'Soạn tin cộng đồng'
          : id
            ? (item.data?.title ?? 'Chi tiết tin')
            : 'Quản lý tin cộng đồng'
      }
      back={id || create ? { to: backTo, label: 'Danh sách tin' } : undefined}
      actions={id || create ? undefined : <ActionLink to={createHref}>Soạn tin</ActionLink>}
    >
      {create ? (
        <NewsForm backTo={backTo} />
      ) : id ? (
        <QueryContent query={item}>
          {(news) => <ArticleAdmin key={news.id} news={news} backTo={backTo} />}
        </QueryContent>
      ) : (
        <section className={styles.panel}>
          <h2 data-list-title>Danh sách tin</h2>
          <ListFilters
            statuses={statuses}
            initialStatus={status}
            search={search}
            searchPlaceholder="Tìm theo tiêu đề hoặc nội dung…"
            chips={[
              ...(search
                ? [
                    {
                      key: 'q',
                      label: `Từ khóa: ${search}`,
                      onRemove: () => {
                        const next = new URLSearchParams(params);
                        next.delete('tim');
                        next.delete('trang');
                        setParams(next);
                      },
                    },
                  ]
                : []),
              ...(status
                ? [
                    {
                      key: 'status',
                      label: `Trạng thái: ${statuses[status as keyof typeof statuses] ?? status}`,
                      onRemove: () => {
                        const next = new URLSearchParams(params);
                        next.delete('trang-thai');
                        next.delete('trang');
                        setParams(next);
                      },
                    },
                  ]
                : []),
              ...(category
                ? [
                    {
                      key: 'category',
                      label: `Chuyên mục: ${newsCategories[category as keyof typeof newsCategories] ?? category}`,
                      onRemove: () => {
                        const next = new URLSearchParams(params);
                        next.delete('chuyen-muc');
                        next.delete('trang');
                        setParams(next);
                      },
                    },
                  ]
                : []),
            ]}
            onClear={() => setParams(new URLSearchParams())}
            onFilter={(values, options) => {
              const next = new URLSearchParams();
              if (values.get('status')) next.set('trang-thai', String(values.get('status')));
              if (values.get('q')) next.set('tim', String(values.get('q')).trim());
              if (values.get('category')) next.set('chuyen-muc', String(values.get('category')));
              setParams(next, options);
            }}
          >
            <Control
              name="category"
              label="Chuyên mục"
              as="select"
              value={categoryDraft}
              onChange={(event) => setCategoryDraft(event.target.value)}
            >
              <option value="">Tất cả chuyên mục</option>
              {Object.entries(newsCategories).map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </Control>
          </ListFilters>
          <QueryContent
            query={list}
            empty={(data) => !data.items.length}
            emptyTitle="Không tìm thấy tin"
            next={<ActionLink to={createHref}>Soạn bản tin mới</ActionLink>}
          >
            {({ items }) => (
              <DataTable
                label="Danh sách tin cộng đồng"
                rows={items}
                rowKey={(item) => item.id}
                rowHref={(item) => adminNewsSubRoute({ id: item.id }, listSearch)}
                columns={[
                  {
                    key: 'title',
                    header: 'Tiêu đề',
                    title: true,
                    cell: (item) => (
                      <span>
                        {item.title} {item.pinned && <StatusPill status="active" label="Ghim" />}
                      </span>
                    ),
                  },
                  { key: 'category', header: 'Chuyên mục', cell: (item) => item.categoryLabel },
                  {
                    key: 'scope',
                    header: 'Phạm vi',
                    cell: (item) => (item.scope === 'internal' ? 'Nội bộ nhà vườn' : 'Công khai'),
                  },
                  {
                    key: 'status',
                    header: 'Trạng thái',
                    cell: (item) => (
                      <StatusPill status={item.status} label={statuses[item.status]} />
                    ),
                  },
                  {
                    key: 'published',
                    header: 'Ngày đăng',
                    cell: (item) => (item.publishedAt ? date(item.publishedAt) : 'Chưa đăng'),
                  },
                ]}
              />
            )}
          </QueryContent>
          {list.data && (
            <ListPager
              page={page}
              total={list.data.total}
              onChange={(number) => {
                const next = new URLSearchParams(params);
                next.set('trang', String(number));
                setParams(next);
              }}
            />
          )}
        </section>
      )}
    </Workspace>
  );
}
function ArticleAdmin({ news, backTo }: { news: AdminNews; backTo: string }) {
  const path = `${endpoint}/${news.id}`;
  const meta = (
    <p>
      {statuses[news.status]} · {news.scope === 'internal' ? 'Nội bộ nhà vườn' : 'Công khai'}
      {news.publishedAt ? ' · ' + date(news.publishedAt) : ''}
    </p>
  );
  if (news.status === 'removed')
    return (
      <section className={styles.panel}>
        <h2>Nội dung tin</h2>
        {meta}
        <p>{news.body}</p>
      </section>
    );
  return (
    <NewsForm
      news={news}
      backTo={backTo}
      meta={meta}
      aside={
        <>
          <section className={styles.panel}>
            <h2>Phát hành</h2>
            {news.status === 'draft' ? (
              <Command
                endpoint={path + '/publish'}
                label="Công bố tin"
                confirm="Tin được hiển thị công khai cho mọi người ngay sau khi công bố."
              />
            ) : (
              <>
                <div className={styles.actionRow}>
                  <ActionLink tone="quiet" to={`/tin-tuc/${news.slug}`}>
                    Mở bài đã công bố
                  </ActionLink>
                  <Command
                    endpoint={path + '/pin'}
                    label={news.pinned ? 'Bỏ ghim tin' : 'Ghim tin'}
                    body={{ pinned: !news.pinned }}
                  />
                  <ActionMenu>
                    <Command
                      endpoint={path + '/remove'}
                      icon="trash"
                      label="Gỡ tin"
                      danger
                      confirm="Tin bị gỡ khỏi trang công khai. Thao tác này không hoàn tác được."
                    />
                  </ActionMenu>
                </div>
              </>
            )}
          </section>
        </>
      }
    >
      <section className={styles.panel}>
        <h2>Ảnh bản tin</h2>
        <MediaEditor
          label="Ảnh bản tin"
          ownerType="news"
          ownerId={news.id}
          images={news.images}
          maximum={10}
        />
      </section>
    </NewsForm>
  );
}

function parseLocal(value: FormDataEntryValue | null) {
  return value ? new Date(String(value) + ':00+07:00').toISOString() : null;
}

function NewsForm({
  news,
  backTo,
  meta,
  aside,
  children,
}: {
  news?: AdminNews;
  backTo: string;
  meta?: ReactNode;
  /** Khối đặt dưới phần xem trước ở cột phải (phát hành). */
  aside?: ReactNode;
  /** Khối đặt dưới biểu mẫu ở cột chính (ảnh bản tin). */
  children?: ReactNode;
}) {
  const formId = useId();
  const [, setParams] = useSearchParams();
  const [preview, setPreview] = useState({
    title: news?.title ?? '',
    category: (news?.category ?? 'thong-bao-chung') as keyof typeof newsCategories,
    scope: news?.scope ?? 'public',
    body: news?.body ?? '',
  });
  const syncPreview = (form: HTMLFormElement) => {
    const data = new FormData(form);
    setPreview({
      title: String(data.get('title') ?? '').trim(),
      category: (String(data.get('category') ?? 'thong-bao-chung') ||
        'thong-bao-chung') as keyof typeof newsCategories,
      scope: String(data.get('scope') ?? 'public') as 'public' | 'internal',
      body: String(data.get('body') ?? '').trim(),
    });
  };
  const write = useWrite(
    (data: FormData) =>
      saveAdminNews<AdminNews>(news?.id, {
        title: data.get('title'),
        category: data.get('category'),
        body: data.get('body'),
        scope: data.get('scope'),
        effectiveFrom: parseLocal(data.get('effectiveFrom')),
        effectiveTo: parseLocal(data.get('effectiveTo')),
      }),
    (saved) => {
      notify.success(news ? 'Đã lưu bản tin' : 'Đã tạo bản tin mới');
      if (!news) {
        const next = new URLSearchParams({ id: saved.id });
        const returnSearch = backTo.slice(route.length);
        if (returnSearch) next.set(LIST_RETURN, returnSearch);
        setParams(next, { replace: true });
      }
    },
  );
  const input = { errors: write.fields, disabled: write.isPending };
  return (
    <FormLayout
      aside={
        <>
          <section className={styles.panel} aria-label="Xem trước thẻ tin cộng đồng">
            <p className={styles.meta}>
              Xem trước · {newsCategories[preview.category] ?? preview.category} ·{' '}
              {preview.scope === 'internal' ? 'Nội bộ nhà vườn' : 'Công khai'}
            </p>
            <h3>{preview.title || 'Tiêu đề bản tin'}</h3>
            {preview.body ? (
              <BodyBlocks body={preview.body} />
            ) : (
              <p>Nhập nội dung để xem trước bài viết.</p>
            )}
          </section>
          {aside}
        </>
      }
      actions={
        <>
          <ActionLink tone="quiet" to={backTo} state={{ returnToList: true }}>
            Hủy
          </ActionLink>
          <Button form={formId} disabled={write.isPending}>
            {write.isPending ? 'Đang lưu…' : news ? 'Lưu bản tin' : 'Lưu nháp'}
          </Button>
        </>
      }
    >
      <form
        id={formId}
        className={styles.panel}
        onInput={(event) => syncPreview(event.currentTarget)}
        onChange={(event) => syncPreview(event.currentTarget)}
        onSubmit={(event) => write.submit(event, new FormData(event.currentTarget))}
      >
        <h2>Nội dung tin</h2>
        {meta}
        <div className={styles.grid}>
          <div className={styles.full}>
            <Control
              {...input}
              name="title"
              label="Tiêu đề tin"
              required
              minLength={5}
              maxLength={150}
              defaultValue={news?.title}
            />
          </div>
          <Control
            {...input}
            name="category"
            label="Chuyên mục"
            as="select"
            required
            defaultValue={news?.category ?? 'thong-bao-chung'}
          >
            {Object.entries(newsCategories).map(([value, label]) => (
              <option value={value} key={value}>
                {label}
              </option>
            ))}
          </Control>
          <Control
            {...input}
            name="scope"
            label="Phạm vi xem"
            as="select"
            required
            defaultValue={news?.scope ?? 'public'}
          >
            <option value="public">Công khai</option>
            <option value="internal">Nội bộ nhà vườn</option>
          </Control>
          <Control
            {...input}
            type="datetime-local"
            name="effectiveFrom"
            label="Bắt đầu áp dụng"
            defaultValue={dayTimeInVietnam(news?.effectiveFrom)}
            hint="Giờ Việt Nam."
          />
          <Control
            {...input}
            type="datetime-local"
            name="effectiveTo"
            label="Kết thúc áp dụng"
            defaultValue={dayTimeInVietnam(news?.effectiveTo)}
          />
          <div className={styles.full}>
            <Control
              {...input}
              as="textarea"
              rows={10}
              name="body"
              label="Nội dung"
              required
              minLength={10}
              maxLength={20_000}
              defaultValue={news?.body}
            />
          </div>
        </div>
        <Feedback error={write.error} />
      </form>
      {children}
    </FormLayout>
  );
}
