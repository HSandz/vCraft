import { Link } from 'react-router';
import { Icon } from '../../components/icons';
import { inboxRoles } from '../messaging/api';
import type { User } from '../auth/api';
import { CommandSearch } from './command-search';
import styles from './workspace.module.css';

export function WorkspaceTools({
  user,
  inboxUnread,
  compact = false,
}: {
  user: User;
  inboxUnread: number;
  compact?: boolean;
}) {
  const showInbox = user.status === 'active' && inboxRoles.some((role) => role === user.role);

  return (
    <>
      <CommandSearch user={user} iconOnly={compact} />
      {showInbox && (
        <Link
          to="/hop-thu"
          className={styles.topbarIconLink}
          aria-label={inboxUnread > 0 ? `Hộp thư (${inboxUnread} chưa đọc)` : 'Hộp thư'}
        >
          <Icon name="message" />
          {inboxUnread > 0 && (
            <span className={styles.topbarCount} aria-hidden="true">
              {inboxUnread > 99 ? '99+' : inboxUnread}
            </span>
          )}
        </Link>
      )}
    </>
  );
}
