import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router';
import { Icon, type IconName } from '../../components/icons';
import { dismissOnBackdrop } from '../../components/light-dismiss';
import { fold } from '../../lib/text';
import { farmAccess, roleHome, type User } from '../auth/api';
import { inboxRoles } from '../messaging/api';
import { roleLinks } from './navigation';
import styles from './command-search.module.css';

export interface CommandItem {
  id: string;
  label: string;
  group: string;
  to: string;
  icon: IconName;
  keywords: string;
  /** Cụm ví dụ ngắn thân thiện với người dùng cho thanh gợi ý của đúng vai trò. */
  hint?: string;
}

const ROUTE_HINTS: Record<string, { hint: string; extra: string }> = {
  '/quan-tri/duyet-nha-vuon': {
    hint: 'duyệt vườn',
    extra: 'duyet vuon duyet nha vuon ho so vuon sua ho so',
  },
  '/quan-tri/dieu-phoi': {
    hint: 'điều phối',
    extra: 'dieu phoi bao gia phuong an chia don',
  },
  '/quan-tri/tai-chinh': {
    hint: 'bảng kê',
    extra: 'tai chinh bang ke bien lai rut tien hoan tien hoa don so giao dich',
  },
  '/quan-tri/don-hang': {
    hint: 'đơn sỉ',
    extra: 'don si don hang tre han',
  },
  '/quan-tri/don-ban-le': {
    hint: 'đơn bán lẻ',
    extra: 'don ban le ban le',
  },
  '/quan-tri/phan-anh': {
    hint: 'khiếu nại',
    extra: 'khieu nai don si phan anh hoa giai',
  },
  '/quan-tri/thong-ke': {
    hint: 'số liệu',
    extra: 'so lieu thong ke doanh so doanh thu bao cao',
  },
  '/quan-tri/tin': {
    hint: 'tin làng',
    extra: 'tin lang tin cong dong soan tin',
  },
  '/quan-tri/gia-hoa': {
    hint: 'bảng giá sỉ',
    extra: 'bang gia si niem yet gia hoa',
  },
  '/quan-tri/danh-gia': {
    hint: 'đánh giá',
    extra: 'kiem duyet danh gia binh luan',
  },
  '/quan-tri/loai-hoa': {
    hint: 'loại hoa',
    extra: 'loai hoa phan loai danh muc',
  },
  '/quan-tri/diem-chung': {
    hint: 'điểm chung',
    extra: 'diem chung ban do lang',
  },
  '/quan-tri/tai-khoan': {
    hint: 'tài khoản',
    extra: 'tai khoan nguoi dung phan quyen',
  },
  '/giao-hang': {
    hint: 'giao hàng',
    extra: 'giao hang chuyen giao don giao',
  },
  '/quan-ly/lo': {
    hint: 'lô hoa',
    extra: 'lo hoa nhat ky qr',
  },
  '/quan-ly/vi-tien': {
    hint: 'ví',
    extra: 'vi tien so du rut tien',
  },
  '/yeu-cau-bao-gia': {
    hint: 'báo giá',
    extra: 'yeu cau bao gia rfq',
  },
  '/don-mua': {
    hint: 'đơn mua lẻ',
    extra: 'don mua le mua hoa',
  },
  '/thong-bao': {
    hint: 'thông báo',
    extra: 'thong bao',
  },
  '/tai-khoan': {
    hint: 'tài khoản',
    extra: 'tai khoan bao mat',
  },
};

export const MAX_VISIBLE_COMMANDS = 12;

export function buildCommands(user: User): CommandItem[] {
  // Thành viên có nhà vườn tìm được cả mục mua hàng lẫn mục Kênh nhà vườn.
  const links = [...roleLinks(user), ...(user.farm ? roleLinks(user, '/quan-ly') : [])];
  const items: CommandItem[] = links.flatMap((link) =>
    // Mục của Ban quản lý: tìm được từng trang con, kể cả theo tên mục chứa nó.
    (link.tabs ?? [{ to: link.to, label: link.label, keywords: '' }]).map((page) => {
      const meta = ROUTE_HINTS[page.to];
      return {
        id: `nav-${page.to}`,
        label: ('heading' in page && page.heading) || page.label,
        group: link.tabs ? link.label : (link.group ?? 'Điều hướng'),
        to: page.to,
        icon: link.icon,
        hint: meta?.hint,
        keywords: `${page.label} ${('heading' in page && page.heading) || ''} ${page.keywords ?? ''} ${meta?.extra ?? ''} ${link.label} ${link.group ?? ''} ${page.to}`,
      };
    }),
  );

  // Ban quản lý không có các trang cá nhân trên thanh bên nhưng vẫn tìm được.
  if (links.some((link) => link.tabs)) {
    const personal = (to: string, label: string, icon: IconName) => ({
      id: `nav-${to}`,
      label,
      group: 'Cá nhân',
      to,
      icon,
      hint: ROUTE_HINTS[to]?.hint,
      keywords: `${label} ${ROUTE_HINTS[to]?.extra ?? ''} ${to}`,
    });
    if (inboxRoles.some((role) => role === user.role))
      items.push(personal('/hop-thu', 'Hộp thư', 'message'));
    items.push(
      personal('/thong-bao', 'Thông báo', 'bell'),
      personal('/tai-khoan', 'Tài khoản của tôi', 'user'),
    );
  }

  if (user.role === 'member') {
    items.push(
      {
        id: 'quick-rfq-new',
        label: 'Tạo yêu cầu báo giá mới',
        group: 'Thao tác nhanh',
        to: '/yeu-cau-bao-gia/tao',
        icon: 'plus',
        keywords: 'tao yeu cau bao gia rfq moi',
      },
      {
        id: 'quick-cart',
        label: 'Mở giỏ hàng',
        group: 'Thao tác nhanh',
        to: '/gio-hang',
        icon: 'shoppingBag',
        keywords: 'gio hang mua le dat hoa',
      },
    );
  }
  if (farmAccess(user)) {
    items.push(
      {
        id: 'quick-batch-new',
        label: 'Tạo lô hoa và ghi nhật ký',
        group: 'Thao tác nhanh',
        to: '/quan-ly/lo?tao=1',
        icon: 'qrCode',
        keywords: 'tao lo hoa nhat ky qr moi',
      },
      {
        id: 'quick-product-new',
        label: 'Thêm sản phẩm hoa',
        group: 'Thao tác nhanh',
        to: '/quan-ly/san-pham?tao=1',
        icon: 'flower',
        keywords: 'them san pham hoa moi',
      },
    );
  }

  items.push(
    {
      id: 'quick-home',
      label: 'Về trang chủ của tôi',
      group: 'Hệ thống',
      to: roleHome(user),
      icon: 'layoutGrid',
      keywords: 'tong quan trang chu khong gian',
    },
    {
      id: 'quick-public',
      label: 'Xem trang công khai vBloom',
      group: 'Hệ thống',
      to: '/',
      icon: 'sprout',
      keywords: 'trang cong khai lang hoa tay tuu',
    },
  );

  // Gộp trùng theo đích `to` để tránh lặp mục (ví dụ Tổng quan và Về trang chủ cùng trỏ về /quan-tri).
  const byPath = new Map<string, CommandItem>();
  for (const item of items) {
    const existing = byPath.get(item.to);
    if (existing) {
      existing.keywords = `${existing.keywords} ${item.label} ${item.keywords}`;
    } else {
      byPath.set(item.to, { ...item });
    }
  }
  return [...byPath.values()];
}

/** Tạo ví dụ gợi ý lấy trực tiếp từ các mục người dùng hiện tại có quyền mở (OPS-10). */
export function buildCommandExamples(commands: readonly CommandItem[], limit = 3): string[] {
  const picked: string[] = [];
  const seen = new Set<string>();
  const add = (term: string) => {
    const key = fold(term);
    if (!key || seen.has(key)) return;
    if (!commands.some((item) => fold(item.keywords).includes(key))) return;
    seen.add(key);
    picked.push(term);
  };
  for (const item of commands) {
    if (picked.length >= limit) break;
    if (item.hint) add(item.hint);
  }
  for (const item of commands) {
    if (picked.length >= limit) break;
    if (item.group !== 'Hệ thống') add(item.label.toLocaleLowerCase('vi'));
  }
  return picked;
}

export function filterCommands(
  commands: readonly CommandItem[],
  query: string,
  limit = MAX_VISIBLE_COMMANDS,
): { items: CommandItem[]; total: number } {
  const needle = fold(query);
  const matched = needle
    ? commands.filter((item) => fold(item.keywords).includes(needle))
    : [...commands];
  return { items: matched.slice(0, limit), total: matched.length };
}

export function CommandSearch({ user, iconOnly = false }: { user: User; iconOnly?: boolean }) {
  const navigate = useNavigate();
  const dialogRef = useRef<HTMLDialogElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const returnFocusRef = useRef<HTMLElement | null>(null);
  const navigatedRef = useRef(false);
  const isApple = /Mac|iPhone|iPad|iPod/.test(navigator.platform);
  const searchLabel = 'Tìm nhanh mục làm việc';
  const shortcut = isApple ? '⌘K' : 'Ctrl+K';
  const titleId = useId();
  const listId = useId();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [activeIndex, setActiveIndex] = useState(0);

  const commands = useMemo(() => buildCommands(user), [user]);
  const examples = useMemo(() => buildCommandExamples(commands, 3), [commands]);
  const placeholder = examples.length
    ? `Tìm mục hoặc thao tác (ví dụ: ${examples.join(', ')})…`
    : 'Tìm mục hoặc thao tác trong không gian làm việc…';

  const { items: filtered, total: totalMatches } = useMemo(
    () => filterCommands(commands, query, MAX_VISIBLE_COMMANDS),
    [commands, query],
  );

  const openModal = () => {
    returnFocusRef.current =
      document.activeElement instanceof HTMLElement ? document.activeElement : null;
    navigatedRef.current = false;
    setQuery('');
    setActiveIndex(0);
    setOpen(true);
  };

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        if (dialogRef.current?.open) {
          dialogRef.current.close();
        } else {
          openModal();
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (open) {
      if (!dialog.open) dialog.showModal();
      requestAnimationFrame(() => inputRef.current?.focus());
    } else if (dialog.open) {
      dialog.close();
    }
  }, [open]);

  const handleDialogClose = () => {
    setOpen(false);
    if (!navigatedRef.current && returnFocusRef.current?.isConnected) {
      returnFocusRef.current.focus();
    }
    navigatedRef.current = false;
  };

  const select = (item: CommandItem) => {
    navigatedRef.current = true;
    setOpen(false);
    navigate(item.to);
  };

  const safeIndex = Math.min(activeIndex, Math.max(0, filtered.length - 1));
  const hiddenCount = Math.max(0, totalMatches - filtered.length);

  const trigger = (
    <button
      type="button"
      className={`${styles.trigger} ${iconOnly ? styles.triggerIconOnly : ''}`.trim()}
      onClick={openModal}
      aria-label={searchLabel}
      aria-keyshortcuts={isApple ? 'Meta+K' : 'Control+K'}
      aria-description={`Phím tắt ${shortcut}`}
      title={iconOnly ? `${searchLabel} (${shortcut})` : undefined}
    >
      <Icon name="search" />
      {!iconOnly && <span className={styles.triggerText}>{searchLabel}</span>}
    </button>
  );

  return (
    <>
      {iconOnly ? (
        trigger
      ) : (
        <span className={styles.shortcutWrap}>
          {trigger}
          <kbd className={styles.kbd} aria-hidden="true">
            {shortcut}
          </kbd>
        </span>
      )}

      <dialog
        data-instant=""
        ref={dialogRef}
        className={styles.dialog}
        closedby="any"
        aria-labelledby={titleId}
        onClick={dismissOnBackdrop}
        onClose={handleDialogClose}
      >
        <div className={styles.head}>
          <h2 id={titleId} className={styles.title}>
            Tìm nhanh trong không gian làm việc
          </h2>
          <button
            type="button"
            className={styles.close}
            aria-label="Đóng tìm nhanh"
            onClick={() => setOpen(false)}
          >
            <Icon name="close" />
          </button>
        </div>

        <div className={styles.searchBox}>
          <span className={styles.searchIcon} aria-hidden="true">
            <Icon name="search" />
          </span>
          <input
            ref={inputRef}
            type="search"
            role="combobox"
            aria-label="Tìm mục làm việc"
            aria-expanded={open}
            aria-controls={listId}
            aria-activedescendant={
              filtered[safeIndex] ? `${listId}-${filtered[safeIndex]!.id}` : undefined
            }
            placeholder={placeholder}
            value={query}
            onChange={(event) => {
              setQuery(event.target.value);
              setActiveIndex(0);
            }}
            onKeyDown={(event) => {
              if (!filtered.length) return;
              if (event.key === 'ArrowDown') {
                event.preventDefault();
                setActiveIndex((idx) => (idx + 1) % filtered.length);
              } else if (event.key === 'ArrowUp') {
                event.preventDefault();
                setActiveIndex((idx) => (idx - 1 + filtered.length) % filtered.length);
              } else if (event.key === 'Enter') {
                event.preventDefault();
                const chosen = filtered[safeIndex];
                if (chosen) select(chosen);
              }
            }}
          />
        </div>

        <ul id={listId} role="listbox" aria-label="Kết quả tìm nhanh" className={styles.results}>
          {filtered.length === 0 ? (
            <li className={styles.empty}>
              Không tìm thấy mục phù hợp với “{query}”.
              {examples.length > 0 && <span> Thử tìm theo tên mục như {examples.join(', ')}.</span>}
            </li>
          ) : (
            filtered.map((item, idx) => {
              const selected = idx === safeIndex;
              return (
                <li
                  key={item.id}
                  id={`${listId}-${item.id}`}
                  role="option"
                  aria-selected={selected}
                  className={selected ? styles.itemActive : styles.item}
                >
                  <button type="button" onClick={() => select(item)}>
                    <span className={styles.itemIcon} aria-hidden="true">
                      <Icon name={item.icon} />
                    </span>
                    <span className={styles.itemLabel}>{item.label}</span>
                    <span className={styles.itemGroup}>{item.group}</span>
                  </button>
                </li>
              );
            })
          )}
        </ul>
        {hiddenCount > 0 && (
          <p className={styles.hintFooter} role="status" aria-live="polite">
            Đang hiện {filtered.length}/{totalMatches} mục. Gõ tên màn hình
            {examples[0] ? ` (ví dụ “${examples[0]}”)` : ''} để tìm nhanh hơn.
          </p>
        )}
      </dialog>
    </>
  );
}
