import { MODERATOR_ROLES } from '../auth/api';
import { Link, useSearchParams } from 'react-router';
import { ActionLink, Button, ListRow, StatusPill } from '../../components/ui';
import { apiFetch } from '../../lib/api';
import { date } from '../../lib/format';
import type { Page } from '../../lib/types';
import { Protected } from '../auth/pages';
import {
  ListFilters,
  ListPager,
  useListParams,
  useSyncedState,
  useWorkspaceQuery,
} from '../workspace/data';
import { Command, Control, Feedback, json, useWrite } from '../workspace/forms';
import { QueryContent, Workspace } from '../workspace/layout';
import { MediaEditor } from '../workspace/media';
import styles from '../workspace/workspace.module.css';
import { newsCategories, type News } from './api';

const route = '/quan-tri/tin';
const endpoint = '/api/admin/news';
const statuses = { draft: 'Nháp', published: 'Đã công bố', removed: 'Đã gỡ' };
type AdminNews = News & { status: keyof typeof statuses };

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
  return (
    <Workspace
      title={
        create
          ? 'Soạn tin cộng đồng'
          : id
            ? (item.data?.title ?? 'Chi tiết tin')
            : 'Quản lý tin cộng đồng'
      }
      actions={
        <ActionLink to={id || create ? route : route + '?tao=1'} quiet={!!(id || create)}>
          {id || create ? 'Danh sách tin' : 'Soạn tin'}
        </ActionLink>
      }
    >
      {create ? (
        <section className={styles.panel}>
          <h2>Nội dung tin</h2>
          <NewsForm />
        </section>
      ) : id ? (
        <QueryContent query={item}>
          {(news) => <ArticleAdmin key={news.id} news={news} />}
        </QueryContent>
      ) : (
        <section className={styles.panel}>
          <h2>Danh sách tin</h2>
          <ListFilters
            statuses={statuses}
            initialStatus={status}
            search={search}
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
            next={<Link to={route + '?tao=1'}>Soạn bản tin mới</Link>}
          >
            {({ items }) => (
              <ul className={styles.rowList}>
                {items.map((news) => (
                  <ListRow
                    key={news.id}
                    to={`${route}?id=${news.id}`}
                    title={news.title}
                    meta={
                      <>
                        {news.categoryLabel} ·{' '}
                        {news.scope === 'internal' ? 'Nội bộ nhà vườn' : 'Công khai'}
                      </>
                    }
                    statuses={
                      <>
                        <StatusPill status={news.status} label={statuses[news.status]} />
                        {news.pinned && <StatusPill status="your_turn" label="Đã ghim" />}
                      </>
                    }
                  />
                ))}
              </ul>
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
function ArticleAdmin({ news }: { news: AdminNews }) {
  const path = `${endpoint}/${news.id}`;
  return (
    <>
      <section className={styles.panel}>
        <h2>Nội dung tin</h2>
        <p>
          {statuses[news.status]} · {news.scope === 'internal' ? 'Nội bộ nhà vườn' : 'Công khai'}
          {news.publishedAt ? ' · ' + date(news.publishedAt) : ''}
        </p>
        {news.status === 'removed' ? <p>{news.body}</p> : <NewsForm news={news} />}
      </section>
      {news.status !== 'removed' && (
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
      )}
      {news.status !== 'removed' && (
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
              <Link to={`/tin-tuc/${news.slug}`}>Mở bài đã công bố</Link>
              <Command
                endpoint={path + '/pin'}
                label={news.pinned ? 'Bỏ ghim tin' : 'Ghim tin'}
                body={{ pinned: !news.pinned }}
              />
              <Command
                endpoint={path + '/remove'}
                label="Gỡ tin"
                danger
                confirm="Tin bị gỡ khỏi trang công khai. Thao tác này không hoàn tác được."
              />
            </>
          )}
        </section>
      )}
    </>
  );
}

function parseLocal(value: FormDataEntryValue | null) {
  return value ? new Date(String(value) + ':00+07:00').toISOString() : null;
}
function displayLocal(value?: string | null) {
  return value ? new Date(Date.parse(value) + 7 * 3_600_000).toISOString().slice(0, 16) : '';
}

function NewsForm({ news }: { news?: AdminNews }) {
  const [, setParams] = useSearchParams();
  const write = useWrite(
    (data: FormData) =>
      apiFetch<AdminNews>(
        news ? `${endpoint}/${news.id}` : endpoint,
        json(news ? 'PUT' : 'POST', {
          title: data.get('title'),
          category: data.get('category'),
          body: data.get('body'),
          scope: data.get('scope'),
          effectiveFrom: parseLocal(data.get('effectiveFrom')),
          effectiveTo: parseLocal(data.get('effectiveTo')),
        }),
      ),
    (saved) => {
      if (!news) setParams({ id: saved.id }, { replace: true });
    },
  );
  const input = { errors: write.fields, disabled: write.isPending };
  return (
    <form onSubmit={(event) => write.submit(event, new FormData(event.currentTarget))}>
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
          defaultValue={displayLocal(news?.effectiveFrom)}
          hint="Giờ Việt Nam."
        />
        <Control
          {...input}
          type="datetime-local"
          name="effectiveTo"
          label="Kết thúc áp dụng"
          defaultValue={displayLocal(news?.effectiveTo)}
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
      <Feedback error={write.error} success={write.isSuccess ? 'Đã lưu bản tin.' : undefined} />
      <Button disabled={write.isPending}>
        {write.isPending ? 'Đang lưu…' : news ? 'Lưu bản tin' : 'Lưu nháp'}
      </Button>
    </form>
  );
}
