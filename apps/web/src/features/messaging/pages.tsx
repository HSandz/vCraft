import { Fragment, useEffect, useId, useRef, useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Link, NavLink, useParams } from 'react-router';
import { Disclosure } from '../../components/disclosure';
import { Icon } from '../../components/icons';
import { fold } from '../../lib/text';
import { FilePicker, SearchField } from '../../components/controls';
import { Button, Empty, Field } from '../../components/ui';
import { apiFetch, apiUpload } from '../../lib/api';
import { date, dayTimeInVietnam } from '../../lib/format';
import type { Media } from '../../lib/types';
import { useSession } from '../auth/api';
import { Protected } from '../auth/pages';
import { useWorkspaceQuery } from '../workspace/data';
import { QueryContent, Workspace } from '../workspace/layout';
import { inboxPath, inboxRoles, type Thread } from './api';
import styles from './messaging.module.css';

interface Message {
  id: string;
  senderId: string;
  senderName: string;
  body: string;
  createdAt: string;
  editedAt: string | null;
  recalledAt: string | null;
  cardJson: { type: string; title: string; link: string; note?: string } | null;
  version: number;
  images: Media[];
  canEdit: boolean;
  canRecall: boolean;
  revisions?: { version: number; body: string }[];
}
interface Conversation {
  thread: Thread;
  messages: Message[];
  reads: { accountId: string; lastReadAt: string }[];
  before: string | null;
}
const contextLabel = {
  farm_inquiry: 'Hỏi nhà vườn',
  rfq_thread: 'Yêu cầu báo giá',
  order_thread: 'Đơn hàng',
  dispute_thread: 'Khiếu nại',
};
const post = <T,>(path: string, payload: unknown) =>
  apiFetch<T>(path, { method: 'POST', body: JSON.stringify(payload) });

export function InboxPage() {
  const { id } = useParams();
  return (
    <Protected roles={[...inboxRoles]} active>
      <Workspace
        title="Hộp thư"
        back={id ? { to: '/hop-thu', label: 'Danh sách hội thoại' } : undefined}
      >
        <Inbox id={id} />
      </Workspace>
    </Protected>
  );
}

function Inbox({ id }: { id?: string }) {
  const user = useSession().data!.user!;
  const query = useWorkspaceQuery<{ items: Thread[] }>(inboxPath);
  const [filter, setFilter] = useState('');
  const nameOf = (thread: Thread) =>
    user.id === thread.buyerId ? thread.farmName : thread.buyerName;
  const matches =
    query.data?.items.filter((thread) =>
      fold(`${nameOf(thread)} ${contextLabel[thread.contextType]}`).includes(fold(filter)),
    ) ?? [];
  return (
    <div className={styles.inbox} data-thread={id ? true : undefined}>
      <aside className={styles.threads} aria-label="Danh sách hội thoại">
        <QueryContent
          query={query}
          empty={(data) => !data.items.length}
          emptyTitle="Chưa có hội thoại"
          next={
            user.role === 'coordinator'
              ? 'Mở một khiếu nại để bắt đầu trao đổi với các bên.'
              : 'Hội thoại gắn với nhà vườn hoặc giao dịch sẽ xuất hiện ở đây.'
          }
        >
          {() => (
            <>
              <SearchField
                label="Tìm hội thoại"
                placeholder="Tên hoặc loại hội thoại"
                value={filter}
                onValue={setFilter}
              />
              {!matches.length && (
                <p role="status">Không tìm thấy hội thoại. Thử tên khác hoặc xóa từ khóa.</p>
              )}
              <ul>
                {matches.map((thread) => (
                  <li key={thread.id}>
                    <NavLink to={'/hop-thu/' + thread.id} end>
                      <span className={styles.monogram} aria-hidden="true">
                        {nameOf(thread)?.trim().slice(0, 1).toLocaleUpperCase('vi')}
                      </span>
                      <strong>{nameOf(thread)}</strong>
                      <span>
                        {contextLabel[thread.contextType]}
                        {thread.unread > 0 && ` · ${thread.unread} chưa đọc`}
                      </span>
                    </NavLink>
                  </li>
                ))}
              </ul>
            </>
          )}
        </QueryContent>
      </aside>
      {id ? (
        <ConversationPane key={id} id={id} userId={user.id} />
      ) : query.data?.items.length ? (
        <Empty title="Chọn hội thoại để đọc tin nhắn">
          Chọn một nhà vườn hoặc giao dịch trong danh sách.
        </Empty>
      ) : null}
    </div>
  );
}

function ConversationPane({ id, userId }: { id: string; userId: string }) {
  const path = inboxPath + '/' + id;
  const queryClient = useQueryClient();
  const query = useWorkspaceQuery<Conversation>(path);
  const [history, setHistory] = useState<{ messages: Message[]; before: string | null }>();
  const [draft, setDraft] = useState('');
  const [images, setImages] = useState<File[]>([]);
  const [cardType, setCardType] = useState<'' | 'product' | 'batch' | 'bid'>('');
  const cards = useWorkspaceQuery<
    Record<'product' | 'batch' | 'bid', { id: string; label: string }[]>
  >(path + '/cards', Boolean(cardType));
  const imageInput = useRef<HTMLInputElement>(null);
  const [cardId, setCardId] = useState('');
  const [edit, setEdit] = useState<Message>();
  const [pendingImagesFor, setPendingImagesFor] = useState<string>();
  const textId = useId();
  const imagesId = useId();
  const lastMessage = query.data?.messages.at(-1);
  const lastId = lastMessage?.id;
  const lastSeen = query.data?.reads.find((read) => read.accountId === userId)?.lastReadAt;
  const readNeeded = Boolean(lastMessage && (!lastSeen || lastSeen < lastMessage.createdAt));
  const refresh = async () => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ['workspace', userId, inboxPath] }),
      query.refetch(),
    ]);
  };
  useEffect(() => {
    if (lastId && readNeeded) {
      void post(path + '/read', { messageId: lastId }).catch(() => undefined);
    }
  }, [path, lastId, readNeeded]);

  const upload = async (id: string) => {
    if (!images.length) return;
    const body = new FormData();
    body.append('ownerType', 'message-image');
    body.append('ownerId', id);
    for (const image of images) body.append('files', image);
    const result = await apiUpload<{ failed: { name: string; reason: string }[] }>(
      '/api/media',
      body,
      () => undefined,
    );
    if (result.failed.length) {
      const failed = new Set(result.failed.map((file) => file.name));
      setImages(images.filter((file) => failed.has(file.name)));
      throw new Error(result.failed.map((file) => file.reason).join(' '));
    }
  };
  const send = useMutation({
    mutationFn: async () => {
      if (edit) {
        await post(path + '/messages/' + edit.id + '/edit', { version: edit.version, body: draft });
      } else {
        const id =
          pendingImagesFor ??
          (
            await post<{ id: string }>(path + '/messages', {
              body: draft,
              ...(cardType ? { card: { type: cardType, id: cardId } } : {}),
            })
          ).id;
        if (images.length) {
          setPendingImagesFor(id);
          await upload(id);
        }
      }
    },
    onSuccess: () => {
      setDraft('');
      setImages([]);
      // Ô chọn ảnh là phần duy nhất của form không do React điều khiển; reset xóa cả tên tệp đang hiện.
      imageInput.current?.form?.reset();
      setEdit(undefined);
      setPendingImagesFor(undefined);
      setCardId('');
      setCardType('');
    },
    onSettled: refresh,
  });
  const recall = useMutation({
    mutationFn: (message: Message) =>
      post(path + '/messages/' + message.id + '/recall', { version: message.version }),
    onSuccess: async (_result, message) => {
      setHistory(
        (value) =>
          value && {
            ...value,
            messages: value.messages.map((item) =>
              item.id === message.id
                ? {
                    ...item,
                    body: 'Tin nhắn đã thu hồi',
                    recalledAt: new Date().toISOString(),
                    canEdit: false,
                    canRecall: false,
                    cardJson: null,
                    images: [],
                  }
                : item,
            ),
          },
      );
      await refresh();
    },
  });
  const more = useMutation({
    mutationFn: (before: string) => apiFetch<Conversation>(path + '?before=' + before),
    onSuccess: ({ messages, before }) =>
      setHistory((previous) => ({
        messages: [...messages, ...(previous?.messages ?? [])],
        before,
      })),
  });
  return (
    <div className={styles.conversation}>
      <QueryContent query={query}>
        {({ thread, messages, before, reads }) => {
          const cursor = history ? history.before : before;
          const all = [...(history?.messages ?? []), ...messages];
          const otherRead = reads.some(
            (read) =>
              read.accountId !== userId && read.lastReadAt >= (messages.at(-1)?.createdAt ?? ''),
          );
          return (
            <>
              <header>
                <h2>{thread.buyerId === userId ? thread.farmName : thread.buyerName}</h2>
                <p>{contextLabel[thread.contextType]}</p>
              </header>
              <div
                className={styles.transcript}
                role="region"
                aria-label="Nội dung hội thoại"
                tabIndex={0}
              >
                {cursor && (
                  <Button
                    type="button"
                    tone="secondary"
                    disabled={more.isPending}
                    onClick={() => more.mutate(cursor)}
                  >
                    Xem tin nhắn trước đó
                  </Button>
                )}
                {!all.length && <p>Hãy gửi tin nhắn đầu tiên.</p>}
                <ol className={styles.messages} aria-label="Tin nhắn" aria-live="polite">
                  {all.map((message, index) => {
                    const time = dayTimeInVietnam(message.createdAt);
                    const day = time.slice(0, 10);
                    const previousDay = dayTimeInVietnam(all[index - 1]?.createdAt).slice(0, 10);
                    return (
                      <Fragment key={message.id}>
                        {day !== previousDay && (
                          <li className={styles.day}>
                            <time dateTime={day}>{date(day)}</time>
                          </li>
                        )}
                        <li
                          className={`${styles.bubble} ${message.senderId === userId ? styles.mine : ''}`.trim()}
                        >
                          <div className={styles.messageMeta}>
                            <span>{message.senderName}</span>
                            <time dateTime={message.createdAt}>{time.slice(11)}</time>
                            {message.editedAt && <span>Đã sửa</span>}
                          </div>
                          <p>{message.body}</p>
                          {message.cardJson && (
                            <Link
                              className={styles.card}
                              to={
                                message.cardJson.type === 'bid' && thread.buyerId !== userId
                                  ? '/quan-ly/yeu-cau-nhan-duoc/' + thread.contextId
                                  : message.cardJson.link
                              }
                            >
                              {message.cardJson.title}
                              {message.cardJson.note && ` · ${message.cardJson.note}`}
                            </Link>
                          )}
                          {!!message.images.length && (
                            <div className={styles.photos}>
                              {message.images.map((image) => (
                                <a
                                  key={image.id}
                                  href={image.large}
                                  target="_blank"
                                  rel="noreferrer"
                                >
                                  <img src={image.thumb} alt={image.alt || 'Ảnh đính kèm'} />
                                </a>
                              ))}
                            </div>
                          )}
                          {!!message.revisions?.length && (
                            <Disclosure summary="Lịch sử chỉnh sửa">
                              {message.revisions.map((revision) => (
                                <p key={revision.version}>{revision.body}</p>
                              ))}
                            </Disclosure>
                          )}
                          <div className={styles.actions}>
                            {message.canEdit && (
                              <Button
                                type="button"
                                tone="secondary"
                                onClick={() => {
                                  setEdit(message);
                                  setDraft(message.body);
                                  // Ô chọn ảnh bị gỡ khi sửa và dựng lại ở trạng thái trống.
                                  setImages([]);
                                }}
                              >
                                Sửa
                              </Button>
                            )}
                            {message.canRecall && (
                              <Button
                                type="button"
                                tone="secondary"
                                disabled={recall.isPending}
                                onClick={() => recall.mutate(message)}
                              >
                                Thu hồi
                              </Button>
                            )}
                          </div>
                        </li>
                      </Fragment>
                    );
                  })}
                </ol>
                {lastMessage?.senderId === userId && otherRead && <p>Đã xem</p>}
              </div>
              <form
                className={styles.composer}
                method="post"
                onSubmit={(event) => {
                  event.preventDefault();
                  send.mutate();
                }}
              >
                <label htmlFor={textId}>{edit ? 'Sửa tin nhắn' : 'Tin nhắn'}</label>
                <textarea
                  id={textId}
                  name="body"
                  value={draft}
                  maxLength={4000}
                  required={!cardType && !pendingImagesFor}
                  disabled={send.isPending || !!pendingImagesFor}
                  onChange={(event) => setDraft(event.target.value)}
                />
                {!edit && (
                  <>
                    <details>
                      <summary>Đính kèm ảnh{images.length ? ` (${images.length})` : ''}</summary>
                      <Field name={imagesId} label="Ảnh đính kèm (tối đa 5)">
                        <FilePicker
                          id={imagesId}
                          name="images"
                          accept="image/*"
                          multiple
                          inputRef={imageInput}
                          onChange={(event) => {
                            const files = Array.from(event.target.files ?? []);
                            event.target.setCustomValidity(
                              files.length > 5 ? 'Chọn tối đa 5 ảnh.' : '',
                            );
                            setImages(files.slice(0, 5));
                          }}
                        />
                      </Field>
                    </details>
                    <Disclosure
                      summary={
                        <>
                          <Icon name="tag" /> Đính kèm thẻ
                        </>
                      }
                    >
                      <label>
                        Loại thẻ{' '}
                        <select
                          name="cardType"
                          value={cardType}
                          onChange={(event) => {
                            setCardType(event.target.value as typeof cardType);
                            setCardId('');
                          }}
                        >
                          <option value="">Chọn loại thẻ</option>
                          <option value="product">Sản phẩm</option>
                          <option value="batch">Lô hoa</option>
                          {thread.contextType === 'rfq_thread' && (
                            <option value="bid">Chào giá</option>
                          )}
                        </select>
                      </label>
                      {cardType && (
                        <QueryContent
                          query={cards}
                          empty={(items) => !items[cardType].length}
                          emptyTitle="Chưa có thẻ trong hội thoại"
                        >
                          {(items) => (
                            <label>
                              Chọn thẻ
                              <select
                                name="cardId"
                                value={cardId}
                                required
                                onChange={(event) => setCardId(event.target.value)}
                              >
                                <option value="">Chọn nội dung</option>
                                {items[cardType].map((entry) => (
                                  <option key={entry.id} value={entry.id}>
                                    {entry.label}
                                  </option>
                                ))}
                              </select>
                            </label>
                          )}
                        </QueryContent>
                      )}
                    </Disclosure>
                  </>
                )}
                <div className={styles.actions}>
                  <Button
                    type="submit"
                    disabled={send.isPending || (!!cardType && !cardId && !edit)}
                  >
                    {edit ? 'Lưu tin nhắn' : pendingImagesFor ? 'Thử gửi lại ảnh' : 'Gửi tin nhắn'}
                  </Button>
                  {edit && (
                    <Button
                      type="button"
                      tone="secondary"
                      onClick={() => {
                        setEdit(undefined);
                        setDraft('');
                      }}
                    >
                      Hủy chỉnh sửa
                    </Button>
                  )}
                </div>
                {(send.error || recall.error || more.error) && (
                  <p role="alert">{(send.error ?? recall.error ?? more.error)?.message}</p>
                )}
              </form>
            </>
          );
        }}
      </QueryContent>
    </div>
  );
}
