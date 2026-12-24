import { Fragment, useEffect, useId, useRef, useState, type KeyboardEvent } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Link, NavLink, useParams } from 'react-router';
import { Disclosure } from '../../components/disclosure';
import { Icon } from '../../components/icons';
import { PhotoViewer } from '../../components/photo-lightbox';
import { errorSummary } from '../../lib/field-errors';
import { notify, errorMessage } from '../../lib/notify';
import { fold } from '../../lib/text';
import type { Media } from '../../lib/types';
import { FilePicker, SearchField } from '../../components/controls';
import { EmptyState } from '../../components/empty-state';
import { ActionLink, Button, Empty, Field } from '../../components/ui';
import { date, dateTime, dayTimeInVietnam } from '../../lib/format';
import { useSession } from '../auth/api';
import { Protected } from '../auth/pages';
import { formatNotificationDayLabel, formatRelativeTime } from '../notifications/grouping';
import { useMinWidth } from '../../lib/media-query';
import { useWorkspaceQuery } from '../workspace/data';
import { QueryContent, Workspace } from '../workspace/layout';
import {
  editMessage,
  getOlderMessages,
  inboxPath,
  inboxRoles,
  markConversationRead,
  recallMessage,
  sendMessage,
  uploadMessageImages,
  type Conversation,
  type Message,
  type Thread,
} from './api';
import styles from './messaging.module.css';

const contextLabel = {
  farm_inquiry: 'Hỏi nhà vườn',
  rfq_thread: 'Yêu cầu báo giá',
  order_thread: 'Đơn hàng',
  dispute_thread: 'Khiếu nại',
};

interface PendingMessage {
  tempId: string;
  body: string;
  createdAt: string;
  card?: { type: 'product' | 'batch' | 'bid'; id: string };
  images: File[];
  sentMessageId?: string;
  status: 'sending' | 'failed';
  error?: string;
}

export function InboxPage() {
  const { id } = useParams();
  return (
    <Protected roles={[...inboxRoles]}>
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
  // Máy tính đủ rộng: mở sẵn hội thoại mới nhất. Chỉ khi nó không còn tin chưa đọc, vì mở là đánh dấu đã đọc.
  const wide = useMinWidth(832);
  const newest = query.data?.items[0];
  const shown = id ?? (wide && newest?.unread === 0 ? newest.id : undefined);
  if (!id && query.data && !query.data.items.length)
    return <NoThreads role={user.role} hasFarm={Boolean(user.farm)} />;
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
                    <NavLink
                      to={'/hop-thu/' + thread.id}
                      end
                      data-shown={thread.id === shown || undefined}
                    >
                      <span className={styles.monogram} aria-hidden="true">
                        {nameOf(thread)?.trim().slice(0, 1).toLocaleUpperCase('vi')}
                      </span>
                      <span className={styles.threadTop}>
                        <strong>{nameOf(thread)}</strong>
                        {thread.lastMessageAt && (
                          <time dateTime={thread.lastMessageAt}>
                            {date(thread.lastMessageAt).slice(0, 5)}
                          </time>
                        )}
                      </span>
                      {thread.lastMessageAt && (
                        <span className={styles.threadSnippet}>
                          {thread.lastMessage === null
                            ? 'Tin đã thu hồi'
                            : thread.lastMessage || 'Đã gửi ảnh hoặc thẻ'}
                        </span>
                      )}
                      <span className={styles.threadSub}>
                        {contextLabel[thread.contextType]}
                        {thread.unread > 0 && (
                          <span className={styles.unreadBadge}>{thread.unread} chưa đọc</span>
                        )}
                      </span>
                    </NavLink>
                  </li>
                ))}
              </ul>
            </>
          )}
        </QueryContent>
      </aside>
      {shown ? (
        <ConversationPane key={shown} id={shown} userId={user.id} />
      ) : query.data?.items.length ? (
        <div className={styles.emptyPane}>
          <Empty title="Chọn hội thoại để đọc tin nhắn">
            Chọn một nhà vườn hoặc giao dịch trong danh sách.
          </Empty>
        </div>
      ) : null}
    </div>
  );
}

/** Chưa có hội thoại nào: một trạng thái rỗng giữa trang, dẫn tới nơi bắt đầu trao đổi. */
function NoThreads({ role, hasFarm }: { role: string; hasFarm: boolean }) {
  const start =
    role === 'member'
      ? hasFarm
        ? { to: '/quan-ly/yeu-cau-nhan-duoc', label: 'Xem yêu cầu nhận được' }
        : { to: '/nha-vuon', label: 'Tìm nhà vườn' }
      : { to: '/quan-tri/phan-anh', label: 'Xem khiếu nại' };
  return (
    <EmptyState
      size="page"
      icon="message"
      title="Chưa có hội thoại"
      action={
        <ActionLink tone="secondary" to={start.to}>
          {start.label}
        </ActionLink>
      }
    >
      {role === 'member'
        ? 'Hội thoại gắn với nhà vườn hoặc giao dịch sẽ xuất hiện ở đây.'
        : 'Mở một khiếu nại để bắt đầu trao đổi với các bên.'}
    </EmptyState>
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
  const [openTray, setOpenTray] = useState<'none' | 'images' | 'card'>('none');
  const cards = useWorkspaceQuery<
    Record<'product' | 'batch' | 'bid', { id: string; label: string }[]>
  >(path + '/cards', Boolean(cardType));
  const imageInput = useRef<HTMLInputElement>(null);
  const transcriptRef = useRef<HTMLDivElement>(null);
  const [cardId, setCardId] = useState('');
  const [edit, setEdit] = useState<Message>();
  const [pending, setPending] = useState<PendingMessage[]>([]);
  const [viewer, setViewer] = useState<{ photos: Media[]; index: number } | null>(null);
  const textId = useId();
  const imagesId = useId();
  const lastMessage = query.data?.messages.at(-1);
  const lastId = lastMessage?.id;
  const lastSeen = query.data?.reads.find((read) => read.accountId === userId)?.lastReadAt;
  const readNeeded = Boolean(lastMessage && (!lastSeen || lastSeen < lastMessage.createdAt));

  const scrollToBottom = () => {
    requestAnimationFrame(() => {
      const el = transcriptRef.current;
      if (el) el.scrollTop = el.scrollHeight;
    });
  };

  useEffect(() => {
    scrollToBottom();
  }, [lastId, pending.length]);

  const refresh = async () => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ['workspace', userId, inboxPath] }),
      query.refetch(),
    ]);
  };
  useEffect(() => {
    if (lastId && readNeeded) {
      void markConversationRead(id, lastId).catch(() => undefined);
    }
  }, [id, lastId, readNeeded]);

  const editMutation = useMutation({
    mutationFn: async () => {
      if (!edit) return;
      await editMessage(id, edit.id, edit.version, draft);
    },
    onSuccess: () => {
      setDraft('');
      setEdit(undefined);
      notify.success('Đã sửa tin nhắn.');
    },
    onSettled: refresh,
  });

  const deliverPending = async (entry: PendingMessage) => {
    setPending((items) =>
      items.map((item) =>
        item.tempId === entry.tempId ? { ...item, status: 'sending', error: undefined } : item,
      ),
    );
    let messageId = entry.sentMessageId;
    try {
      if (!messageId) {
        const created = await sendMessage(id, entry.body, entry.card);
        messageId = created.id;
      }
      if (entry.images.length) {
        const result = await uploadMessageImages(messageId, entry.images);
        if (result.failed.length) {
          const failedNames = new Set(result.failed.map((file) => file.name));
          const remaining = entry.images.filter((file) => failedNames.has(file.name));
          const reason = result.failed.map((file) => file.reason).join(' ');
          setPending((items) =>
            items.map((item) =>
              item.tempId === entry.tempId
                ? {
                    ...item,
                    sentMessageId: messageId,
                    images: remaining,
                    status: 'failed',
                    error: reason,
                  }
                : item,
            ),
          );
          await refresh();
          return;
        }
      }
      setPending((items) => items.filter((item) => item.tempId !== entry.tempId));
      await refresh();
    } catch (error) {
      setPending((items) =>
        items.map((item) =>
          item.tempId === entry.tempId
            ? { ...item, sentMessageId: messageId, status: 'failed', error: errorMessage(error) }
            : item,
        ),
      );
    }
  };

  const handleSubmit = () => {
    if (edit) {
      if (!draft.trim() || editMutation.isPending) return;
      editMutation.mutate();
      return;
    }
    const card = cardType && cardId ? { type: cardType, id: cardId } : undefined;
    if (!draft.trim() && !card) return;
    if (cardType && !cardId) return;
    const entry: PendingMessage = {
      tempId: crypto.randomUUID(),
      body: draft,
      createdAt: new Date().toISOString(),
      card,
      images: [...images],
      status: 'sending',
    };
    setPending((items) => [...items, entry]);
    setDraft('');
    setImages([]);
    if (imageInput.current) imageInput.current.value = '';
    setCardId('');
    setCardType('');
    setOpenTray('none');
    void deliverPending(entry);
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) {
      event.preventDefault();
      handleSubmit();
    }
  };

  const recall = useMutation({
    mutationFn: (message: Message) => recallMessage(id, message.id, message.version),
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
      notify.success('Đã thu hồi tin nhắn.');
      await refresh();
    },
  });
  const more = useMutation({
    mutationFn: (before: string) => getOlderMessages(id, before),
    onSuccess: ({ messages, before }) =>
      setHistory((previous) => ({
        messages: [...messages, ...(previous?.messages ?? [])],
        before,
      })),
  });

  const canSend = edit
    ? Boolean(draft.trim()) && !editMutation.isPending
    : (Boolean(draft.trim()) || Boolean(cardType && cardId)) && !(cardType && !cardId);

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
          const peerName = thread.buyerId === userId ? thread.farmName : thread.buyerName;
          return (
            <>
              <header className={styles.threadHeader}>
                <div>
                  <h2>{peerName}</h2>
                  <p>{contextLabel[thread.contextType]}</p>
                </div>
              </header>
              <div
                ref={transcriptRef}
                className={styles.transcript}
                role="region"
                aria-label="Nội dung hội thoại"
                tabIndex={0}
              >
                {cursor && (
                  <div className={styles.olderWrap}>
                    <Button
                      type="button"
                      tone="secondary"
                      disabled={more.isPending}
                      onClick={() => more.mutate(cursor)}
                    >
                      Xem tin nhắn trước đó
                    </Button>
                  </div>
                )}
                {!all.length && !pending.length && (
                  <p className={styles.noMessages}>Hãy gửi tin nhắn đầu tiên.</p>
                )}
                <ol className={styles.messages} aria-label="Tin nhắn" aria-live="polite">
                  {all.map((message, index) => {
                    const time = dayTimeInVietnam(message.createdAt);
                    const day = time.slice(0, 10);
                    const previousDay = dayTimeInVietnam(all[index - 1]?.createdAt).slice(0, 10);
                    const isMine = message.senderId === userId;
                    return (
                      <Fragment key={message.id}>
                        {day !== previousDay && (
                          <li className={styles.day}>
                            <time dateTime={day}>{formatNotificationDayLabel(day)}</time>
                          </li>
                        )}
                        <li className={`${styles.bubble} ${isMine ? styles.mine : ''}`.trim()}>
                          <div className={styles.messageMeta}>
                            {!isMine && <span>{message.senderName}</span>}
                            <time dateTime={message.createdAt} title={dateTime(message.createdAt)}>
                              {formatRelativeTime(message.createdAt)}
                            </time>
                            {message.editedAt && <span>· Đã sửa</span>}
                          </div>
                          {message.body && <p className={styles.bubbleBody}>{message.body}</p>}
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
                              {message.images.map((image, photoIndex) => (
                                <button
                                  key={image.id}
                                  type="button"
                                  className={styles.photoThumb}
                                  aria-label={`Xem lớn ảnh đính kèm ${photoIndex + 1}`}
                                  onClick={() =>
                                    setViewer({ photos: message.images, index: photoIndex })
                                  }
                                >
                                  <img src={image.thumb} alt={image.alt || 'Ảnh đính kèm'} />
                                </button>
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
                          {(message.canEdit || message.canRecall) && (
                            <div className={styles.bubbleActions}>
                              {message.canEdit && (
                                <Button
                                  type="button"
                                  tone="quiet"
                                  onClick={() => {
                                    setEdit(message);
                                    setDraft(message.body);
                                    setImages([]);
                                    setOpenTray('none');
                                  }}
                                >
                                  Sửa
                                </Button>
                              )}
                              {message.canRecall && (
                                <Button
                                  type="button"
                                  tone="quiet"
                                  disabled={recall.isPending}
                                  onClick={() => recall.mutate(message)}
                                >
                                  Thu hồi
                                </Button>
                              )}
                            </div>
                          )}
                        </li>
                      </Fragment>
                    );
                  })}
                  {pending.map((item) => (
                    <li
                      key={item.tempId}
                      className={`${styles.bubble} ${styles.mine} ${
                        item.status === 'failed' ? styles.failedBubble : styles.pendingBubble
                      }`.trim()}
                    >
                      <div className={styles.messageMeta}>
                        <span>{item.status === 'sending' ? 'Đang gửi…' : 'Gửi thất bại'}</span>
                      </div>
                      {item.body && <p className={styles.bubbleBody}>{item.body}</p>}
                      {item.status === 'failed' && (
                        <div className={styles.statusRow}>
                          {item.error && <span>{item.error}</span>}
                          <Button
                            type="button"
                            tone="secondary"
                            onClick={() => void deliverPending(item)}
                          >
                            Thử lại
                          </Button>
                          <Button
                            type="button"
                            tone="quiet"
                            onClick={() =>
                              setPending((list) => list.filter((p) => p.tempId !== item.tempId))
                            }
                          >
                            Hủy
                          </Button>
                        </div>
                      )}
                    </li>
                  ))}
                </ol>
                {lastMessage?.senderId === userId && otherRead && !pending.length && (
                  <p className={styles.seenLine}>Đã xem</p>
                )}
              </div>
              <form
                className={styles.composer}
                method="post"
                onSubmit={(event) => {
                  event.preventDefault();
                  handleSubmit();
                }}
              >
                {edit && (
                  <div className={styles.editBanner}>
                    <span>Đang sửa tin nhắn</span>
                    <Button
                      type="button"
                      tone="quiet"
                      onClick={() => {
                        setEdit(undefined);
                        setDraft('');
                      }}
                    >
                      Hủy chỉnh sửa
                    </Button>
                  </div>
                )}
                {!edit && openTray === 'images' && (
                  <div className={styles.attachTray}>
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
                  </div>
                )}
                {!edit && openTray === 'card' && (
                  <div className={styles.attachTray}>
                    <label>
                      Loại thẻ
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
                  </div>
                )}
                <div className={styles.composerRow}>
                  {!edit && (
                    <div className={styles.iconTools}>
                      <button
                        type="button"
                        className={styles.iconTool}
                        aria-label="Đính kèm ảnh"
                        title="Đính kèm ảnh"
                        aria-expanded={openTray === 'images'}
                        onClick={() =>
                          setOpenTray((tray) => (tray === 'images' ? 'none' : 'images'))
                        }
                      >
                        <Icon name="camera" />
                        {images.length > 0 && (
                          <span className={styles.toolBadge}>{images.length}</span>
                        )}
                      </button>
                      <button
                        type="button"
                        className={styles.iconTool}
                        aria-label="Đính kèm thẻ"
                        title="Đính kèm thẻ"
                        aria-expanded={openTray === 'card'}
                        onClick={() => setOpenTray((tray) => (tray === 'card' ? 'none' : 'card'))}
                      >
                        <Icon name="tag" />
                        {cardId && <span className={styles.toolBadge}>1</span>}
                      </button>
                    </div>
                  )}
                  <div className={styles.inputWrap}>
                    <label htmlFor={textId} className={styles.srOnly}>
                      {edit ? 'Sửa tin nhắn' : 'Tin nhắn'}
                    </label>
                    <textarea
                      id={textId}
                      name="body"
                      rows={1}
                      className={styles.composerInput}
                      placeholder={edit ? 'Nhập nội dung mới…' : 'Nhập tin nhắn…'}
                      value={draft}
                      maxLength={4000}
                      required={!cardType}
                      disabled={editMutation.isPending}
                      onChange={(event) => setDraft(event.target.value)}
                      onKeyDown={handleKeyDown}
                    />
                  </div>
                  <Button type="submit" disabled={!canSend} busy={editMutation.isPending}>
                    <Icon name="send" />
                    <span className={styles.sendText}>
                      {edit ? 'Lưu tin nhắn' : 'Gửi tin nhắn'}
                    </span>
                  </Button>
                </div>
                <p className={styles.composerHint}>Enter để gửi · Shift+Enter xuống dòng</p>
                {(editMutation.error || recall.error || more.error) && (
                  <p role="alert">
                    {errorSummary((editMutation.error ?? recall.error ?? more.error)!)}
                  </p>
                )}
              </form>
              {viewer && (
                <PhotoViewer
                  photos={viewer.photos}
                  label="Ảnh đính kèm"
                  index={viewer.index}
                  onClose={() => setViewer(null)}
                />
              )}
            </>
          );
        }}
      </QueryContent>
    </div>
  );
}
