import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router';
import { Icon, type IconName } from '../../components/icons';
import { dismissOnBackdrop } from '../../components/light-dismiss';
import { fold } from '../../lib/text';
import { farmAccess, roleHome, type User } from '../auth/api';
import { inboxRoles } from '../messaging/api';
import { roleLinks } from './navigation';
import styles from './command-search.module.css';

interface CommandItem {
  id: string;
  label: string;
  group: string;
  to: string;
  icon: IconName;
  keywords: string;
}

function buildCommands(user: User): CommandItem[] {
  // Thành viên có nhà vườn tìm được cả mục mua hàng lẫn mục Kênh nhà vườn.
  const links = [...roleLinks(user), ...(user.farm ? roleLinks(user, '/quan-ly') : [])];
  const items: CommandItem[] = links.flatMap((link) =>
    // Mục của Ban quản lý: tìm được từng trang con, kể cả theo tên mục chứa nó.
    (link.tabs ?? [{ to: link.to, label: link.label, keywords: '' }]).map((page) => ({
      id: `nav-${page.to}`,
      label: ('heading' in page && page.heading) || page.label,
      group: link.tabs ? link.label : (link.group ?? 'Điều hướng'),
      to: page.to,
      icon: link.icon,
      keywords: `${page.label} ${('heading' in page && page.heading) || ''} ${page.keywords ?? ''} ${link.label} ${link.group ?? ''} ${page.to}`,
    })),
  );

  // Ban quản lý không có các trang cá nhân trên thanh bên nhưng vẫn tìm được.
  if (links.some((link) => link.tabs)) {
    const personal = (to: string, label: string, icon: IconName) => ({
      id: `nav-${to}`,
      label,
      group: 'Cá nhân',
      to,
      icon,
      keywords: `${label} ${to}`,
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

  const seen = new Set<string>();
  return items.filter((item) => {
    if (seen.has(item.to + ':' + item.label)) return false;
    seen.add(item.to + ':' + item.label);
    return true;
  });
}

export function CommandSearch({ user, iconOnly = false }: { user: User; iconOnly?: boolean }) {
  const navigate = useNavigate();
  const dialogRef = useRef<HTMLDialogElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const titleId = useId();
  const listId = useId();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [activeIndex, setActiveIndex] = useState(0);

  const commands = useMemo(() => buildCommands(user), [user]);
  const filtered = useMemo(() => {
    const needle = fold(query);
    if (!needle) return commands.slice(0, 12);
    return commands.filter((item) => fold(item.keywords).includes(needle)).slice(0, 12);
  }, [commands, query]);

  const openModal = () => {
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

  const select = (item: CommandItem) => {
    setOpen(false);
    navigate(item.to);
  };

  const safeIndex = Math.min(activeIndex, Math.max(0, filtered.length - 1));

  return (
    <>
      <button
        type="button"
        className={`${styles.trigger} ${iconOnly ? styles.triggerIconOnly : ''}`.trim()}
        onClick={openModal}
        aria-label="Tìm nhanh mục làm việc (Ctrl K)"
      >
        <Icon name="search" />
        {!iconOnly && (
          <>
            <span className={styles.triggerText}>Tìm nhanh mục…</span>
            <kbd className={styles.kbd} aria-hidden="true">
              ⌘K
            </kbd>
          </>
        )}
      </button>

      <dialog
        data-instant=""
        ref={dialogRef}
        className={styles.dialog}
        closedby="any"
        aria-labelledby={titleId}
        onClick={dismissOnBackdrop}
        onClose={() => setOpen(false)}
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
            aria-expanded={open}
            aria-controls={listId}
            aria-activedescendant={
              filtered[safeIndex] ? `${listId}-${filtered[safeIndex]!.id}` : undefined
            }
            placeholder="Gõ tên màn hình hoặc thao tác (ví dụ: lô hoa, báo giá, ví)…"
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
            <li className={styles.empty}>Không tìm thấy mục phù hợp với “{query}”.</li>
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
      </dialog>
    </>
  );
}
