import {
  Fragment,
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
} from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Link, NavLink, useParams, useSearchParams } from 'react-router';
import { Disclosure } from '../../components/disclosure';
import { Icon } from '../../components/icons';
import { PhotoViewer } from '../../components/photo-lightbox';
import { errorSummary } from '../../lib/field-errors';
import { notify, errorMessage } from '../../lib/notify';
import type { Media } from '../../lib/types';
import { FilePicker, SearchField } from '../../components/controls';
import { EmptyState } from '../../components/empty-state';
import { ActionLink, Button, ConfirmDialog, Field } from '../../components/ui';
import { dateTime } from '../../lib/format';
import { useSession, type User } from '../auth/api';
import { Protected } from '../auth/pages';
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
import {
  emptyInboxGuide,
  disputeLabels,
  formatThreadListTime,
  formatVnTime,
  groupMessagesByDayAndSender,
  initialsOf,
  shortContextCode,
  threadIdentityOf,
  threadMatchesFilter,
  threadSourceLink,
  type MessageRun,
} from './model';
import styles from './messaging.module.css';

interface PendingMessage {
  tempId: string;
  body: string;
  createdAt: string;
  card?: { type: 'product' | 'batch' | 'bid'; id: string };
  cardLabel?: string;
  images: File[];
  sentMessageId?: string;
  status: 'sending' | 'failed';
  error?: string;
}

const cardTypeLabel: Record<'product' | 'batch' | 'bid', string> = {
  product: 'Sản phẩm',
  batch: 'Lô hoa',
  bid: 'Chào giá',
};

function useCompactComposerSheet() {
  const [compact, setCompact] = useState(() =>
    typeof window !== 'undefined'
      ? window.matchMedia('(max-width: 831px), (max-height: 700px)').matches
      : false,
  );
  useEffect(() => {
    const mq = window.matchMedia('(max-width: 831px), (max-height: 700px)');
    const onChange = () => setCompact(mq.matches);
    onChange();
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);
  return compact;
}

export function InboxPage() {
  const { id } = useParams();
  return (
    <Protected roles={[...inboxRoles]}>
      {/* Máy tính có sẵn danh sách cạnh hội thoại nên không lặp link quay lại; điện thoại có nút quay lại gọn ngay đầu hội thoại. */}
      <Workspace title="Hộp thư">
        <Inbox id={id} />
      </Workspace>
    </Protected>
  );
}

function Inbox({ id }: { id?: string }) {
  const user = useSession().data!.user!;
  const query = useWorkspaceQuery<{ items: Thread[]; unread?: number }>(inboxPath);
  const [filter, setFilter] = useState('');
  const [params, setParams] = useSearchParams();
  const mode = params.get('loc') ?? 'all';
  const suffix = mode === 'all' ? '' : '?loc=' + encodeURIComponent(mode);
  const changeMode = (value: string) =>
    setParams(value === 'all' ? {} : { loc: value }, { replace: true, preventScrollReset: true });
  const searchWrapRef = useRef<HTMLDivElement>(null);

  const items = useMemo(() => query.data?.items ?? [], [query.data?.items]);
  const isStaffUser = user.role !== 'member';
  const userFarmId = user.farm?.id;
  const hasMixedSides = useMemo(() => {
    if (isStaffUser) return true;
    let asBuyer = false;
    let asFarm = false;
    for (const thread of items) {
      if (thread.buyerId === user.id) asBuyer = true;
      if (userFarmId && thread.artisanId === userFarmId) asFarm = true;
    }
    return asBuyer && asFarm;
  }, [isStaffUser, items, user.id, userFarmId]);

  const matches = useMemo(
    () => items.filter((thread) => threadMatchesFilter(thread, filter, mode)),
    [items, filter, mode],
  );

  // Máy tính đủ rộng: mở sẵn hội thoại mới nhất. Chỉ khi nó không còn tin chưa đọc, vì mở là đánh dấu đã đọc.
  const wide = useMinWidth(832);
  const newest = items[0];
  const shown = id ?? (wide && newest?.unread === 0 ? newest.id : undefined);

  if (!id && query.data && !items.length) {
    return <NoThreads user={user} />;
  }

  return (
    <div className={styles.inbox} data-thread={id ? true : undefined}>
      <aside className={styles.threads} aria-label="Danh sách hội thoại">
        <QueryContent
          query={query}
          empty={(data) => !data.items.length}
          emptyTitle="Chưa có hội thoại"
          next={emptyInboxGuide(user).description}
        >
          {() => (
            <>
              <div ref={searchWrapRef} className={styles.searchBox}>
                <SearchField
                  label="Tìm hội thoại"
                  placeholder="Tìm hội thoại…"
                  value={filter}
                  onValue={setFilter}
                />
                <div className={styles.threadFilters} role="group" aria-label="Lọc hội thoại">
                  {(
                    [
                      ['all', 'Tất cả'],
                      ['chua-doc', 'Chưa đọc'],
                      ['tranh-chap', 'Đang tranh chấp'],
                    ] as const
                  ).map(([key, label]) => (
                    <button
                      key={key}
                      type="button"
                      aria-pressed={mode === key}
                      onClick={() => changeMode(key)}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>
              {!matches.length ? (
                <div className={styles.searchEmpty} role="status">
                  <span className={styles.searchEmptyIcon} aria-hidden="true">
                    <Icon name="search" />
                  </span>
                  <p>
                    {filter.trim()
                      ? `Không tìm thấy hội thoại khớp với “${filter.trim()}”.`
                      : mode === 'chua-doc'
                        ? 'Không còn hội thoại chưa đọc.'
                        : 'Không có hội thoại đang tranh chấp.'}
                  </p>
                  <Button
                    type="button"
                    tone="secondary"
                    onClick={() => {
                      setFilter('');
                      if (!filter.trim()) changeMode('all');
                      searchWrapRef.current?.querySelector('input')?.focus();
                    }}
                  >
                    {filter.trim() ? 'Xóa từ khóa' : 'Xem tất cả hội thoại'}
                  </Button>
                </div>
              ) : (
                <ul className={styles.threadList}>
                  {matches.map((thread) => {
                    const {
                      name: primaryName,
                      other,
                      tone,
                      context,
                    } = threadIdentityOf(thread, user);
                    const secondaryParty = hasMixedSides ? other : null;
                    const code = shortContextCode(thread);
                    const isActive = thread.id === shown;

                    return (
                      <li key={thread.id}>
                        <NavLink
                          to={'/hop-thu/' + thread.id + suffix}
                          end
                          className={styles.threadLink}
                          data-shown={isActive || undefined}
                        >
                          <span
                            className={`${styles.avatar} ${styles[`avatar_${tone}`]}`}
                            aria-hidden="true"
                          >
                            {initialsOf(primaryName)}
                          </span>
                          <span className={styles.threadBody}>
                            <span className={styles.threadTop}>
                              <strong className={styles.threadName}>{primaryName}</strong>
                              {thread.lastMessageAt && (
                                <time
                                  className={styles.threadTime}
                                  dateTime={thread.lastMessageAt}
                                  title={dateTime(thread.lastMessageAt)}
                                >
                                  {formatThreadListTime(thread.lastMessageAt)}
                                </time>
                              )}
                            </span>
                            {secondaryParty && (
                              <span className={styles.threadFarm}>{secondaryParty}</span>
                            )}
                            <span className={styles.threadMeta}>
                              <span className={styles.threadContext}>
                                {context}
                                {code ? ` · ${code}` : ''}
                              </span>
                              {thread.unread > 0 && (
                                <span className={styles.unreadBadge}>
                                  {thread.unread}
                                  <span className={styles.srOnly}> tin chưa đọc</span>
                                </span>
                              )}
                            </span>
                            {thread.disputeStatus && (
                              <span className={styles.threadSnippet}>
                                {disputeLabels[thread.disputeStatus]}
                              </span>
                            )}
                            {!secondaryParty && thread.lastMessageAt && (
                              <span className={styles.threadSnippet}>
                                {thread.lastMessage === null
                                  ? 'Tin đã thu hồi'
                                  : thread.lastMessage || 'Đã gửi ảnh hoặc thẻ'}
                              </span>
                            )}
                          </span>
                        </NavLink>
                      </li>
                    );
                  })}
                </ul>
              )}
            </>
          )}
        </QueryContent>
      </aside>
      {shown ? (
        <ConversationPane key={shown} id={shown} user={user} suffix={suffix} />
      ) : wide && matches[0] ? (
        <ThreadPreview thread={matches[0]} user={user} showBoth={hasMixedSides} suffix={suffix} />
      ) : null}
    </div>
  );
}

/** Chỉ dùng dữ liệu danh sách. Mở luồng trước khi bấm sẽ đánh dấu đã đọc. */
function ThreadPreview({
  thread,
  user,
  showBoth,
  suffix,
}: {
  thread: Thread;
  user: User;
  showBoth: boolean;
  suffix: string;
}) {
  const { name, other, tone, context } = threadIdentityOf(thread, user);
  const code = shortContextCode(thread);
  return (
    <div className={styles.emptyPane}>
      <div className={styles.preview}>
        <span className={`${styles.avatar} ${styles[`avatar_${tone}`]}`} aria-hidden="true">
          {initialsOf(name)}
        </span>
        <h2>{name}</h2>
        {showBoth && <p>{other}</p>}
        <p>
          {code || context}
          {thread.unread > 0 && <strong>{thread.unread} tin chưa đọc</strong>}
        </p>
        <ActionLink to={`/hop-thu/${thread.id}${suffix}`}>
          Mở hội thoại
          <Icon name="arrowRight" />
        </ActionLink>
      </div>
    </div>
  );
}

/** Chưa có hội thoại nào: trạng thái rỗng theo đúng vai trò và tình trạng hồ sơ vườn. */
function NoThreads({ user }: { user: User }) {
  const guide = emptyInboxGuide(user);
  return (
    <EmptyState
      size="page"
      icon="message"
      title={guide.title}
      action={
        <ActionLink tone="secondary" to={guide.to}>
          {guide.label}
        </ActionLink>
      }
    >
      {guide.description}
    </EmptyState>
  );
}

function ConversationPane({ id, user, suffix }: { id: string; user: User; suffix: string }) {
  const userId = user.id;
  const path = inboxPath + '/' + id;
  const queryClient = useQueryClient();
  const query = useWorkspaceQuery<Conversation>(path);
  const [history, setHistory] = useState<{ messages: Message[]; before: string | null }>();
  const [draft, setDraft] = useState('');
  const [images, setImages] = useState<File[]>([]);
  const [cardType, setCardType] = useState<'' | 'product' | 'batch' | 'bid'>('');
  const [cardId, setCardId] = useState('');
  const [cardLabel, setCardLabel] = useState('');
  const [openTray, setOpenTray] = useState<'none' | 'images' | 'card'>('none');
  const [edit, setEdit] = useState<Message>();
  const [pending, setPending] = useState<PendingMessage[]>([]);
  const [viewer, setViewer] = useState<{ photos: Media[]; index: number } | null>(null);
  const [revealedTimes, setRevealedTimes] = useState<Record<string, boolean>>({});
  const [openMenuId, setOpenMenuId] = useState<string | null>(null);
  const [recallTarget, setRecallTarget] = useState<Message | null>(null);

  const compactSheet = useCompactComposerSheet();
  const cards = useWorkspaceQuery<
    Record<'product' | 'batch' | 'bid', { id: string; label: string }[]>
  >(path + '/cards', Boolean(cardType));

  const imageInput = useRef<HTMLInputElement>(null);
  const transcriptRef = useRef<HTMLDivElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const attachDialogRef = useRef<HTMLDialogElement>(null);
  const lastCompositionEndRef = useRef<number | null>(null);
  const isAtBottomRef = useRef(true);
  const initialScrollDoneRef = useRef(false);
  const prevPendingCountRef = useRef(0);
  const savedComposerState = useRef<{
    scrollTop: number;
    wasAtBottom: boolean;
    selectionStart: number;
    selectionEnd: number;
  } | null>(null);
  const menuTriggerRefs = useRef<Record<string, HTMLButtonElement | null>>({});

  const textId = useId();
  const hintId = useId();
  const imagesId = useId();
  const attachTitleId = useId();

  const lastMessage = query.data?.messages.at(-1);
  const lastId = lastMessage?.id;
  const lastSeen = query.data?.reads.find((read) => read.accountId === userId)?.lastReadAt;
  const readNeeded = Boolean(lastMessage && (!lastSeen || lastSeen < lastMessage.createdAt));

  const isTranscriptNearBottom = (el: HTMLElement) =>
    el.scrollHeight - el.scrollTop - el.clientHeight <= 24;

  const scrollToBottom = useCallback(() => {
    requestAnimationFrame(() => {
      const el = transcriptRef.current;
      if (el) {
        el.scrollTop = el.scrollHeight;
        isAtBottomRef.current = true;
      }
    });
  }, []);

  useEffect(() => {
    const sentNewPending = pending.length > prevPendingCountRef.current;
    prevPendingCountRef.current = pending.length;
    if (!query.isSuccess) return;
    if (!initialScrollDoneRef.current) {
      initialScrollDoneRef.current = true;
      scrollToBottom();
      return;
    }
    if (sentNewPending || isAtBottomRef.current) {
      scrollToBottom();
    }
  }, [query.isSuccess, lastId, pending.length, scrollToBottom]);

  // Khi khung tin thu hẹp chiều cao (ô nhập nở nhiều dòng, hiện thẻ đính kèm, khay mở…), chỉ giữ bám đáy nếu người dùng đang ở cuối; đang đọc tin cũ thì giữ nguyên vị trí cuộn.
  useEffect(() => {
    const transcriptEl = transcriptRef.current;
    if (!transcriptEl || typeof ResizeObserver === 'undefined') return;
    let prevHeight = transcriptEl.clientHeight;
    const observer = new ResizeObserver(() => {
      const nextHeight = transcriptEl.clientHeight;
      const shrunk = nextHeight < prevHeight;
      prevHeight = nextHeight;
      if (shrunk && isAtBottomRef.current) {
        transcriptEl.scrollTop = transcriptEl.scrollHeight;
      }
    });
    observer.observe(transcriptEl);
    return () => observer.disconnect();
  }, [id, query.isSuccess]);

  // Dự phòng tự nở chiều cao ô nhập theo trần CSS khi trình duyệt chưa hỗ trợ `field-sizing: content`.
  useLayoutEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    if (typeof CSS !== 'undefined' && CSS.supports?.('field-sizing', 'content')) return;
    el.style.height = 'auto';
    const computedMax = parseFloat(getComputedStyle(el).maxBlockSize);
    const maxPx = Number.isFinite(computedMax) && computedMax > 0 ? computedMax : 112;
    el.style.height = `${Math.min(el.scrollHeight, maxPx)}px`;
  }, [draft]);

  // Đồng bộ hộp thoại đính kèm trên màn hẹp/thấp: mở bằng showModal(), đóng giữ nguyên cuộn và con trỏ.
  useEffect(() => {
    const dialog = attachDialogRef.current;
    if (!dialog) return;
    if (compactSheet && openTray !== 'none') {
      if (!dialog.open) dialog.showModal();
    } else if (dialog.open) {
      dialog.close();
    }
  }, [compactSheet, openTray]);

  const openAttachmentPicker = (tab: 'images' | 'card') => {
    if (openTray === tab) {
      closeAttachmentPicker();
      return;
    }
    const ta = textareaRef.current;
    const tr = transcriptRef.current;
    savedComposerState.current = {
      scrollTop: tr?.scrollTop ?? 0,
      wasAtBottom: tr ? isTranscriptNearBottom(tr) : isAtBottomRef.current,
      selectionStart: ta?.selectionStart ?? draft.length,
      selectionEnd: ta?.selectionEnd ?? draft.length,
    };
    setOpenTray(tab);
  };

  const closeAttachmentPicker = useCallback(() => {
    setOpenTray('none');
    const saved = savedComposerState.current;
    requestAnimationFrame(() => {
      const tr = transcriptRef.current;
      if (saved && tr) {
        if (saved.wasAtBottom) {
          tr.scrollTop = tr.scrollHeight;
          isAtBottomRef.current = true;
        } else {
          tr.scrollTop = saved.scrollTop;
          isAtBottomRef.current = isTranscriptNearBottom(tr);
        }
      }
      const ta = textareaRef.current;
      if (ta) {
        ta.focus({ preventScroll: true });
        if (saved) {
          try {
            ta.setSelectionRange(saved.selectionStart, saved.selectionEnd);
          } catch {
            // Bỏ qua nếu ô nhập không ở trạng thái chọn được.
          }
        }
      }
    });
  }, []);

  // Đóng menu thao tác tin nhắn khi bấm ra ngoài hoặc nhấn Escape.
  useEffect(() => {
    if (!openMenuId) return;
    const onPointerDown = (event: PointerEvent) => {
      const target = event.target as HTMLElement | null;
      if (target?.closest('[data-msg-menu-wrap]')) return;
      setOpenMenuId(null);
    };
    const onKeyDown = (event: globalThis.KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        const trigger = menuTriggerRefs.current[openMenuId];
        setOpenMenuId(null);
        trigger?.focus();
      }
    };
    document.addEventListener('pointerdown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [openMenuId]);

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
      cardLabel: card ? cardLabel : undefined,
      images: [...images],
      status: 'sending',
    };
    setPending((items) => [...items, entry]);
    setDraft('');
    setImages([]);
    if (imageInput.current) imageInput.current.value = '';
    setCardId('');
    setCardLabel('');
    setCardType('');
    setOpenTray('none');
    void deliverPending(entry);
  };

  // Xử lý Enter an toàn cho bộ gõ tiếng Việt/IME (kiểm tra isComposing, keyCode 229 và cửa sổ 50ms sau compositionend).
  const handleKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key === 'Enter' && !event.shiftKey) {
      if (
        event.nativeEvent.isComposing ||
        event.keyCode === 229 ||
        (lastCompositionEndRef.current !== null &&
          Math.abs(event.timeStamp - lastCompositionEndRef.current) < 50)
      ) {
        return;
      }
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
      setRecallTarget(null);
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

  const toggleMessageTime = (messageId: string) => {
    setRevealedTimes((prev) => ({ ...prev, [messageId]: !prev[messageId] }));
  };

  const canSend = edit
    ? Boolean(draft.trim()) && !editMutation.isPending
    : (Boolean(draft.trim()) || Boolean(cardType && cardId)) && !(cardType && !cardId);

  const attachCount = images.length + (cardId ? 1 : 0);

  const renderAttachmentFields = (thread: Thread) => (
    <>
      {openTray === 'images' && (
        <div className={styles.attachPanelBody}>
          <Field name={imagesId} label="Ảnh đính kèm (tối đa 5)">
            <FilePicker
              id={imagesId}
              name="images"
              accept="image/*"
              multiple
              inputRef={imageInput}
              onChange={(event) => {
                const files = Array.from(event.target.files ?? []);
                event.target.setCustomValidity(files.length > 5 ? 'Chọn tối đa 5 ảnh.' : '');
                setImages(files.slice(0, 5));
              }}
            />
          </Field>
          {images.length > 0 && (
            <ul className={styles.pickedList}>
              {images.map((file, idx) => (
                <li key={`${file.name}-${idx}`}>
                  <span>{file.name}</span>
                  <button
                    type="button"
                    className={styles.chipRemove}
                    aria-label={`Bỏ ảnh ${file.name}`}
                    onClick={() => setImages((prev) => prev.filter((_, i) => i !== idx))}
                  >
                    <Icon name="close" />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
      {openTray === 'card' && (
        <div className={styles.attachPanelBody}>
          <label className={styles.attachField}>
            <span>Loại thẻ</span>
            <select
              name="cardType"
              value={cardType}
              onChange={(event) => {
                setCardType(event.target.value as typeof cardType);
                setCardId('');
                setCardLabel('');
              }}
            >
              <option value="">Chọn loại thẻ</option>
              <option value="product">Sản phẩm</option>
              <option value="batch">Lô hoa</option>
              {thread.contextType === 'rfq_thread' && <option value="bid">Chào giá</option>}
            </select>
          </label>
          {cardType && (
            <QueryContent
              query={cards}
              empty={(items) => !items[cardType].length}
              emptyTitle="Chưa có thẻ trong hội thoại"
            >
              {(items) => (
                <label className={styles.attachField}>
                  <span>Chọn thẻ</span>
                  <select
                    name="cardId"
                    value={cardId}
                    required
                    onChange={(event) => {
                      const nextId = event.target.value;
                      setCardId(nextId);
                      const found = items[cardType].find((entry) => entry.id === nextId);
                      setCardLabel(found?.label ?? '');
                    }}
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
    </>
  );

  return (
    <div className={styles.conversation}>
      <QueryContent query={query}>
        {({ thread, messages, before, reads }) => {
          const cursor = history ? history.before : before;
          const all = [...(history?.messages ?? []), ...messages];
          const daySections = groupMessagesByDayAndSender(all, thread, userId);
          const otherRead = reads.some(
            (read) =>
              read.accountId !== userId && read.lastReadAt >= (messages.at(-1)?.createdAt ?? ''),
          );
          const code = shortContextCode(thread);
          const sourceLink = threadSourceLink(thread, user);
          const {
            title: headerTitle,
            subtitle: headerSubline,
            context,
          } = threadIdentityOf(thread, user);

          const renderBubbleContent = (message: Message, run: MessageRun, isMulti: boolean) => {
            const hasActions = message.canEdit || message.canRecall;
            const isMenuOpen = openMenuId === message.id;
            const showIndividualTime = isMulti && Boolean(revealedTimes[message.id]);
            const isSelf = run.identity.party === 'self';

            return (
              <div key={message.id} className={styles.bubbleRow} data-mine={isSelf || undefined}>
                <div
                  className={`${styles.bubble} ${styles[`party_${run.identity.party}`]} ${
                    message.recalledAt ? styles.recalledBubble : ''
                  }`.trim()}
                  onClick={(event) => {
                    if (!isMulti) return;
                    if ((event.target as HTMLElement).closest('a, button, summary')) return;
                    toggleMessageTime(message.id);
                  }}
                >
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
                      <Icon name="tag" />
                      <span>
                        {message.cardJson.title}
                        {message.cardJson.note && ` · ${message.cardJson.note}`}
                      </span>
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
                          onClick={() => setViewer({ photos: message.images, index: photoIndex })}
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
                  {(showIndividualTime || message.editedAt) && (
                    <div className={styles.inlineMeta}>
                      {showIndividualTime && (
                        <time dateTime={message.createdAt} title={dateTime(message.createdAt)}>
                          {formatVnTime(message.createdAt)}
                        </time>
                      )}
                      {message.editedAt && <span>Đã sửa</span>}
                    </div>
                  )}
                </div>

                {hasActions && (
                  <div className={styles.msgMenuWrap} data-msg-menu-wrap>
                    <button
                      ref={(el) => {
                        menuTriggerRefs.current[message.id] = el;
                      }}
                      type="button"
                      className={styles.msgMenuTrigger}
                      aria-label="Thao tác tin nhắn"
                      aria-haspopup="menu"
                      aria-expanded={isMenuOpen}
                      onClick={() =>
                        setOpenMenuId((current) => (current === message.id ? null : message.id))
                      }
                      onKeyDown={(event) => {
                        if (event.key === 'ArrowDown' && !isMenuOpen) {
                          event.preventDefault();
                          setOpenMenuId(message.id);
                        }
                      }}
                    >
                      <Icon name="more" />
                    </button>
                    {isMenuOpen && (
                      <MessageActionMenu
                        canEdit={message.canEdit}
                        canRecall={message.canRecall}
                        triggerEl={menuTriggerRefs.current[message.id] ?? null}
                        transcriptEl={transcriptRef.current}
                        onEdit={() => {
                          setOpenMenuId(null);
                          setEdit(message);
                          setDraft(message.body);
                          setImages([]);
                          setOpenTray('none');
                          requestAnimationFrame(() => textareaRef.current?.focus());
                        }}
                        onRecall={() => {
                          setOpenMenuId(null);
                          setRecallTarget(message);
                        }}
                        onClose={() => {
                          setOpenMenuId(null);
                          menuTriggerRefs.current[message.id]?.focus();
                        }}
                      />
                    )}
                  </div>
                )}

                {isMulti && !hasActions && (
                  <button
                    type="button"
                    className={styles.timePeekBtn}
                    aria-label={
                      showIndividualTime
                        ? 'Ẩn giờ tin nhắn này'
                        : `Xem giờ gửi (${formatVnTime(message.createdAt)})`
                    }
                    aria-pressed={showIndividualTime}
                    onClick={() => toggleMessageTime(message.id)}
                  >
                    <Icon name="clock" />
                  </button>
                )}
              </div>
            );
          };

          return (
            <>
              <header className={styles.threadHeader}>
                <Link
                  to={'/hop-thu' + suffix}
                  state={{ returnToList: true }}
                  className={styles.mobileBack}
                  aria-label="Quay lại danh sách hội thoại"
                >
                  <Icon name="arrowLeft" />
                </Link>
                <div className={styles.threadHeaderInfo}>
                  <p className={styles.threadOverline}>
                    <span>{context}</span>
                    {code && <span className={styles.overlineCode}>{code}</span>}
                    {thread.disputeStatus && <span>{disputeLabels[thread.disputeStatus]}</span>}
                  </p>
                  <h2 title={headerTitle}>{headerTitle}</h2>
                  {headerSubline && <p className={styles.threadParties}>{headerSubline}</p>}
                </div>
                {sourceLink && (
                  <Link
                    to={sourceLink.to}
                    className={styles.sourceLink}
                    aria-label={sourceLink.label}
                  >
                    <span className={styles.sourceLinkText}>{sourceLink.label}</span>
                    <svg
                      viewBox="0 0 24 24"
                      width="17"
                      height="17"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="1.75"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      aria-hidden="true"
                    >
                      <path d="M7 17 17 7M9 7h8v8" />
                    </svg>
                  </Link>
                )}
              </header>

              <div
                ref={transcriptRef}
                className={styles.transcript}
                role="region"
                aria-label="Nội dung hội thoại"
                tabIndex={0}
                onScroll={(event) => {
                  isAtBottomRef.current = isTranscriptNearBottom(event.currentTarget);
                }}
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
                  {daySections.map((section) => (
                    <Fragment key={section.dayKey}>
                      <li className={styles.day}>
                        <time dateTime={section.dayKey}>{section.dayLabel}</time>
                      </li>
                      {section.runs.map((run) => {
                        const isMulti = run.messages.length > 1;
                        if (run.identity.party === 'mediator') {
                          return (
                            <li key={run.key} className={styles.mediatorRun}>
                              <div className={styles.mediatorHeader}>
                                <span className={styles.mediatorIcon} aria-hidden="true">
                                  <Icon name="shieldCheck" />
                                </span>
                                <strong className={styles.senderName}>
                                  {run.identity.displayName}
                                </strong>
                                <span className={styles.mediatorRole}>
                                  · {run.identity.roleLabel}
                                </span>
                                <time
                                  className={styles.runTime}
                                  dateTime={run.lastCreatedAt}
                                  title={dateTime(run.lastCreatedAt)}
                                >
                                  {run.lastTime}
                                </time>
                              </div>
                              <div className={styles.mediatorBodyList}>
                                {run.messages.map((message) =>
                                  renderBubbleContent(message, run, isMulti),
                                )}
                              </div>
                            </li>
                          );
                        }

                        if (run.identity.party === 'self') {
                          return (
                            <li key={run.key} className={styles.selfRun}>
                              <div className={styles.bubbleStack}>
                                {run.messages.map((message) =>
                                  renderBubbleContent(message, run, isMulti),
                                )}
                              </div>
                              <div className={styles.selfFoot}>
                                <time
                                  className={styles.runTime}
                                  dateTime={run.lastCreatedAt}
                                  title={dateTime(run.lastCreatedAt)}
                                >
                                  {run.lastTime}
                                </time>
                              </div>
                            </li>
                          );
                        }

                        const avatarClass =
                          run.identity.party === 'farm' ? styles.avatar_leaf : styles.avatar_lilac;

                        return (
                          <li key={run.key} className={styles.peerRun}>
                            <span
                              className={`${styles.runAvatar} ${avatarClass}`}
                              aria-hidden="true"
                            >
                              {run.identity.initials}
                            </span>
                            <div className={styles.peerContent}>
                              <div className={styles.peerHeader}>
                                <strong className={styles.senderName}>
                                  {run.identity.displayName}
                                </strong>
                                <span
                                  className={`${styles.roleTag} ${
                                    run.identity.party === 'farm'
                                      ? styles.roleTagFarm
                                      : styles.roleTagBuyer
                                  }`}
                                >
                                  {run.identity.roleLabel}
                                </span>
                                {!isMulti && (
                                  <time
                                    className={styles.runTime}
                                    dateTime={run.lastCreatedAt}
                                    title={dateTime(run.lastCreatedAt)}
                                  >
                                    {run.lastTime}
                                  </time>
                                )}
                              </div>
                              <div className={styles.bubbleStack}>
                                {run.messages.map((message) =>
                                  renderBubbleContent(message, run, isMulti),
                                )}
                              </div>
                              {isMulti && (
                                <time
                                  className={styles.groupFootTime}
                                  dateTime={run.lastCreatedAt}
                                  title={dateTime(run.lastCreatedAt)}
                                >
                                  {run.lastTime}
                                </time>
                              )}
                            </div>
                          </li>
                        );
                      })}
                    </Fragment>
                  ))}
                  {pending.map((item) => (
                    <li key={item.tempId} className={styles.selfRun}>
                      <div
                        className={`${styles.bubble} ${styles.party_self} ${
                          item.status === 'failed' ? styles.failedBubble : styles.pendingBubble
                        }`}
                      >
                        <div className={styles.pendingState}>
                          <span>{item.status === 'sending' ? 'Đang gửi…' : 'Gửi thất bại'}</span>
                        </div>
                        {item.body && <p className={styles.bubbleBody}>{item.body}</p>}
                        {item.cardLabel && <p className={styles.pendingCard}>{item.cardLabel}</p>}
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
                      </div>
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

                {!edit && (images.length > 0 || (cardType && cardId)) && (
                  <div className={styles.previewStrip} aria-label="Đính kèm đang chọn">
                    {images.length > 0 && (
                      <span className={styles.previewChip}>
                        <Icon name="camera" />
                        <span>
                          {images.length === 1 ? images[0]!.name : `${images.length} ảnh đính kèm`}
                        </span>
                        <button
                          type="button"
                          className={styles.chipRemove}
                          aria-label="Bỏ ảnh đính kèm"
                          onClick={() => {
                            setImages([]);
                            if (imageInput.current) imageInput.current.value = '';
                          }}
                        >
                          <Icon name="close" />
                        </button>
                      </span>
                    )}
                    {cardType && cardId && (
                      <span className={styles.previewChip}>
                        <Icon name="tag" />
                        <span>
                          {cardTypeLabel[cardType]}: {cardLabel || 'Đã chọn'}
                        </span>
                        <button
                          type="button"
                          className={styles.chipRemove}
                          aria-label="Bỏ thẻ đính kèm"
                          onClick={() => {
                            setCardId('');
                            setCardLabel('');
                            setCardType('');
                          }}
                        >
                          <Icon name="close" />
                        </button>
                      </span>
                    )}
                  </div>
                )}

                {!edit && !compactSheet && openTray !== 'none' && (
                  <div key={openTray} className={styles.attachTray}>
                    <div className={styles.attachTrayHead}>
                      <strong>{openTray === 'images' ? 'Đính kèm ảnh' : 'Đính kèm thẻ'}</strong>
                      <button
                        type="button"
                        className={styles.sheetClose}
                        aria-label="Đóng khay đính kèm"
                        onClick={closeAttachmentPicker}
                      >
                        <Icon name="close" />
                      </button>
                    </div>
                    {renderAttachmentFields(thread)}
                  </div>
                )}

                <div className={styles.composerBar}>
                  {!edit && (
                    <div className={styles.iconTools}>
                      <button
                        type="button"
                        className={`${styles.iconTool} ${styles.compactPlusBtn}`}
                        aria-label="Đính kèm ảnh hoặc thẻ"
                        title="Đính kèm ảnh hoặc thẻ"
                        aria-haspopup="dialog"
                        aria-expanded={openTray !== 'none'}
                        onClick={() =>
                          openAttachmentPicker(openTray === 'none' ? 'card' : openTray)
                        }
                      >
                        <Icon name="plus" />
                        {attachCount > 0 && <span className={styles.toolBadge}>{attachCount}</span>}
                      </button>
                      <button
                        type="button"
                        className={`${styles.iconTool} ${styles.wideToolBtn}`}
                        aria-label="Đính kèm ảnh"
                        title="Đính kèm ảnh"
                        aria-expanded={openTray === 'images'}
                        onClick={() => openAttachmentPicker('images')}
                      >
                        <Icon name="camera" />
                        {images.length > 0 && (
                          <span className={styles.toolBadge}>{images.length}</span>
                        )}
                      </button>
                      <button
                        type="button"
                        className={`${styles.iconTool} ${styles.wideToolBtn}`}
                        aria-label="Đính kèm thẻ"
                        title="Đính kèm thẻ"
                        aria-expanded={openTray === 'card'}
                        onClick={() => openAttachmentPicker('card')}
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
                    <span id={hintId} className={styles.srOnly}>
                      Nhấn Enter để gửi tin nhắn, Shift cộng Enter để xuống dòng.
                    </span>
                    <textarea
                      ref={textareaRef}
                      id={textId}
                      name="body"
                      rows={1}
                      className={styles.composerInput}
                      placeholder={
                        edit
                          ? 'Nhập nội dung mới…'
                          : thread.contextType === 'dispute_thread'
                            ? 'Nhắn trong hồ sơ…'
                            : 'Nhập tin nhắn…'
                      }
                      aria-describedby={hintId}
                      value={draft}
                      maxLength={4000}
                      required={!cardType}
                      disabled={editMutation.isPending}
                      onChange={(event) => setDraft(event.target.value)}
                      onCompositionEnd={(event) => {
                        lastCompositionEndRef.current = event.timeStamp;
                      }}
                      onKeyDown={handleKeyDown}
                    />
                  </div>
                  <button
                    type="submit"
                    className={styles.sendButton}
                    disabled={!canSend}
                    aria-busy={editMutation.isPending || undefined}
                  >
                    <Icon name="send" />
                    <span className={styles.sendText}>
                      {edit ? 'Lưu tin nhắn' : 'Gửi tin nhắn'}
                    </span>
                  </button>
                </div>

                {(editMutation.error || recall.error || more.error) && (
                  <p className={styles.errorLine} role="alert">
                    {errorSummary((editMutation.error ?? recall.error ?? more.error)!)}
                  </p>
                )}
              </form>

              <dialog
                ref={attachDialogRef}
                className={styles.attachSheet}
                aria-labelledby={attachTitleId}
                onCancel={(event) => {
                  event.preventDefault();
                  closeAttachmentPicker();
                }}
                onClick={(event) => {
                  if (event.target === event.currentTarget) closeAttachmentPicker();
                }}
              >
                <div className={styles.attachSheetInner}>
                  <div className={styles.sheetHandle} aria-hidden="true" />
                  <div className={styles.sheetHeader}>
                    <h3 id={attachTitleId}>Đính kèm vào tin nhắn</h3>
                    <button
                      type="button"
                      className={styles.sheetClose}
                      aria-label="Đóng"
                      onClick={closeAttachmentPicker}
                    >
                      <Icon name="close" />
                    </button>
                  </div>
                  <div className={styles.sheetTabs} role="tablist" aria-label="Loại đính kèm">
                    <button
                      type="button"
                      role="tab"
                      aria-selected={openTray === 'card'}
                      className={styles.sheetTab}
                      onClick={() => setOpenTray('card')}
                    >
                      <Icon name="tag" />
                      <span>Thẻ hoa / lô</span>
                    </button>
                    <button
                      type="button"
                      role="tab"
                      aria-selected={openTray === 'images'}
                      className={styles.sheetTab}
                      onClick={() => setOpenTray('images')}
                    >
                      <Icon name="camera" />
                      <span>Ảnh ({images.length}/5)</span>
                    </button>
                  </div>
                  {renderAttachmentFields(thread)}
                  <div className={styles.sheetFooter}>
                    <Button type="button" tone="primary" onClick={closeAttachmentPicker}>
                      Xong
                    </Button>
                  </div>
                </div>
              </dialog>

              <ConfirmDialog
                open={Boolean(recallTarget)}
                title="Thu hồi tin nhắn này?"
                confirmLabel="Thu hồi tin nhắn"
                closeLabel="Quay lại"
                danger
                busy={recall.isPending}
                onConfirm={() => {
                  if (recallTarget) recall.mutate(recallTarget);
                }}
                onClose={() => {
                  const returnId = recallTarget?.id;
                  setRecallTarget(null);
                  if (returnId) {
                    requestAnimationFrame(() => menuTriggerRefs.current[returnId]?.focus());
                  }
                }}
              >
                <p>
                  Tin nhắn sau khi thu hồi sẽ không thể hoàn tác và các bên khác sẽ không còn thấy
                  nội dung này.
                </p>
                {recallTarget && (
                  <blockquote className={styles.recallPreview}>
                    {recallTarget.body ||
                      recallTarget.cardJson?.title ||
                      (recallTarget.images.length
                        ? `${recallTarget.images.length} ảnh đính kèm`
                        : 'Tin nhắn đính kèm')}
                  </blockquote>
                )}
              </ConfirmDialog>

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

function MessageActionMenu({
  canEdit,
  canRecall,
  triggerEl,
  transcriptEl,
  onEdit,
  onRecall,
  onClose,
}: {
  canEdit: boolean;
  canRecall: boolean;
  triggerEl: HTMLButtonElement | null;
  transcriptEl: HTMLDivElement | null;
  onEdit: () => void;
  onRecall: () => void;
  onClose: () => void;
}) {
  const menuRef = useRef<HTMLDivElement>(null);
  const [placement, setPlacement] = useState<'left' | 'top' | 'bottom'>('top');
  const [shiftX, setShiftX] = useState(0);

  useLayoutEffect(() => {
    const menu = menuRef.current;
    if (!menu || !triggerEl || !transcriptEl) return;
    const tRect = triggerEl.getBoundingClientRect();
    const boxRect = transcriptEl.getBoundingClientRect();
    const mRect = menu.getBoundingClientRect();
    const spaceLeft = tRect.left - boxRect.left;
    const spaceAbove = tRect.top - boxRect.top;
    const spaceBelow = boxRect.bottom - tRect.bottom;

    const next: 'left' | 'top' | 'bottom' =
      spaceLeft >= mRect.width + 10
        ? 'left'
        : spaceAbove >= mRect.height + 6
          ? 'top'
          : spaceBelow >= mRect.height + 6
            ? 'bottom'
            : spaceAbove >= spaceBelow
              ? 'top'
              : 'bottom';
    setPlacement(next);

    if (next !== 'left') {
      const projectedLeft = tRect.left;
      const projectedRight = projectedLeft + mRect.width;
      const maxRight = boxRect.right - 8;
      const minLeft = boxRect.left + 8;
      if (projectedRight > maxRight) {
        setShiftX(Math.max(minLeft - projectedLeft, maxRight - projectedRight));
      } else if (projectedLeft < minLeft) {
        setShiftX(minLeft - projectedLeft);
      } else {
        setShiftX(0);
      }
    } else {
      setShiftX(0);
    }
  }, [triggerEl, transcriptEl]);

  useEffect(() => {
    const first = menuRef.current?.querySelector<HTMLButtonElement>('button');
    first?.focus();
  }, []);

  const handleKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const buttons = Array.from(
      menuRef.current?.querySelectorAll<HTMLButtonElement>('button') ?? [],
    );
    if (!buttons.length) return;
    const current = buttons.indexOf(document.activeElement as HTMLButtonElement);
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      buttons[(current + 1) % buttons.length]?.focus();
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      buttons[(current - 1 + buttons.length) % buttons.length]?.focus();
    } else if (event.key === 'Home') {
      event.preventDefault();
      buttons[0]?.focus();
    } else if (event.key === 'End') {
      event.preventDefault();
      buttons.at(-1)?.focus();
    } else if (event.key === 'Tab') {
      onClose();
    }
  };

  return (
    <div
      ref={menuRef}
      role="menu"
      aria-label="Thao tác tin nhắn"
      className={styles.msgMenu}
      data-placement={placement}
      style={shiftX ? { transform: `translateX(${shiftX}px)` } : undefined}
      onKeyDown={handleKeyDown}
    >
      {canEdit && (
        <button type="button" role="menuitem" className={styles.msgMenuItem} onClick={onEdit}>
          <Icon name="edit" />
          <span>Sửa tin nhắn</span>
        </button>
      )}
      {canRecall && (
        <button
          type="button"
          role="menuitem"
          className={`${styles.msgMenuItem} ${styles.msgMenuDanger}`}
          onClick={onRecall}
        >
          <Icon name="trash" />
          <span>Thu hồi tin nhắn</span>
        </button>
      )}
    </div>
  );
}
