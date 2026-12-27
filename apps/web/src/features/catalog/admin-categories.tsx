import { useRef, useState } from 'react';
import { MODERATOR_ROLES } from '../auth/api';
import { Button, ConfirmDialog } from '../../components/ui';
import { notify } from '../../lib/notify';
import type { Category } from '../../lib/types';
import { Protected } from '../auth/pages';
import { saveCategory } from './api';
import { ActionMenu, MenuItem } from '../workspace/action-menu';
import { useWorkspaceQuery } from '../workspace/data';
import { Command, Control, Feedback, useWrite } from '../workspace/forms';
import { QueryContent, Workspace } from '../workspace/layout';
import styles from '../workspace/workspace.module.css';
import { Link } from 'react-router';
import { BrandImage, hasBrandImage } from '../../components/brand-image';
import { Icon } from '../../components/icons';
import local from './admin-categories.module.css';

const endpoint = '/api/admin/categories';

export function AdminCategoriesPage() {
  return (
    <Protected roles={[...MODERATOR_ROLES]}>
      <Categories />
    </Protected>
  );
}
function Categories() {
  const query = useWorkspaceQuery<Category[]>('/api/categories');
  const [adding, setAdding] = useState(false);
  const [renaming, setRenaming] = useState<Category>();
  return (
    <Workspace
      title="Phân loại hoa"
      actions={
        <Button type="button" onClick={() => setAdding(true)}>
          Thêm phân loại
        </Button>
      }
    >
      <section className={styles.panel}>
        <h2 data-list-title>Danh sách phân loại</h2>
        <QueryContent
          query={query}
          empty={(items) => !items.length}
          emptyTitle="Chưa có phân loại"
          next="Thêm phân loại để nhà vườn sử dụng khi khai báo sản phẩm."
        >
          {(items) => (
            <ul className={local.list} aria-label="Danh sách phân loại">
              {items.map((item) => {
                const still = `${item.slug}-still`;
                return (
                  <li key={item.id} className={local.row}>
                    <span className={local.picture} aria-hidden="true">
                      {hasBrandImage(still) ? (
                        <BrandImage name={still} alt="" sizes="48px" />
                      ) : (
                        <Icon name="flower" />
                      )}
                    </span>
                    <div className={local.info}>
                      <Link to={`/hoa?phan-loai=${encodeURIComponent(item.slug)}`}>
                        {item.name}
                      </Link>
                      <span className={local.mobileCount}>
                        {item.productCount.toLocaleString('vi-VN')} sản phẩm công khai
                      </span>
                    </div>
                    <span className={local.count}>
                      {item.productCount.toLocaleString('vi-VN')} sản phẩm
                    </span>
                    <ActionMenu compact context={item.name}>
                      <MenuItem icon="edit" onSelect={() => setRenaming(item)}>
                        Đổi tên {item.name}
                      </MenuItem>
                      <Command
                        endpoint={`${endpoint}/${item.id}`}
                        method="DELETE"
                        icon="trash"
                        label="Xóa phân loại"
                        danger
                        confirm="Phân loại bị xóa và không khôi phục được."
                      />
                    </ActionMenu>
                  </li>
                );
              })}
            </ul>
          )}
        </QueryContent>
      </section>
      <CategoryDrawer open={adding} onClose={() => setAdding(false)} />
      <CategoryDrawer
        key={renaming?.id}
        open={Boolean(renaming)}
        category={renaming}
        onClose={() => setRenaming(undefined)}
      />
    </Workspace>
  );
}

function CategoryDrawer({
  open,
  category,
  onClose,
}: {
  open: boolean;
  category?: Category;
  onClose: () => void;
}) {
  const form = useRef<HTMLFormElement>(null);
  const write = useWrite(
    (data: FormData) => saveCategory(category?.id, data.get('name')),
    () => {
      notify.success(category ? 'Đã đổi tên phân loại' : 'Đã thêm phân loại mới');
      onClose();
    },
  );
  if (!open) return null;
  return (
    <ConfirmDialog
      open
      title={category ? `Đổi tên ${category.name}` : 'Thêm phân loại mới'}
      confirmLabel={category ? 'Lưu tên phân loại' : 'Lưu phân loại'}
      busy={write.isPending}
      onClose={onClose}
      onConfirm={() => form.current?.requestSubmit()}
    >
      <form ref={form} onSubmit={(event) => write.submit(event, new FormData(event.currentTarget))}>
        <Control
          errors={write.fields}
          disabled={write.isPending}
          name="name"
          label="Tên phân loại"
          required
          minLength={2}
          maxLength={80}
          defaultValue={category?.name}
        />
        <Feedback error={write.error} />
      </form>
    </ConfirmDialog>
  );
}
