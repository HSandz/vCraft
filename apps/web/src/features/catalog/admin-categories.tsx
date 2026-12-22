import { useState } from 'react';
import { MODERATOR_ROLES } from '../auth/api';
import { Disclosure } from '../../components/disclosure';
import { Button } from '../../components/ui';
import { notify } from '../../lib/notify';
import type { Category } from '../../lib/types';
import { Protected } from '../auth/pages';
import { saveCategory } from './api';
import { ActionMenu } from '../workspace/action-menu';
import { useWorkspaceQuery } from '../workspace/data';
import { Command, Control, Feedback, useWrite } from '../workspace/forms';
import { DataTable } from '../workspace/data-table';
import { QueryContent, Workspace } from '../workspace/layout';
import styles from '../workspace/workspace.module.css';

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
  return (
    <Workspace
      title="Phân loại hoa"
      actions={
        <Button type="button" onClick={() => setAdding(true)} disabled={adding}>
          Thêm phân loại
        </Button>
      }
    >
      {adding && (
        <section className={styles.panel} aria-label="Thêm phân loại hoa">
          <h2>Thêm phân loại mới</h2>
          <CategoryForm onDone={() => setAdding(false)} onCancel={() => setAdding(false)} />
        </section>
      )}
      <section className={styles.panel}>
        <h2>Danh sách phân loại</h2>
        <QueryContent
          query={query}
          empty={(items) => !items.length}
          emptyTitle="Chưa có phân loại"
          next="Thêm phân loại để nhà vườn sử dụng khi khai báo sản phẩm."
        >
          {(items) => (
            <DataTable
              label="Danh sách phân loại"
              rows={items}
              rowKey={(item) => item.id}
              columns={[
                { key: 'name', header: 'Tên phân loại', title: true, cell: (item) => item.name },
                {
                  key: 'products',
                  header: 'Sản phẩm công khai',
                  numeric: true,
                  cell: (item) => item.productCount,
                },
              ]}
              rowActions={(item) => (
                <ActionMenu compact context={item.name}>
                  <Disclosure summary={`Đổi tên ${item.name}`}>
                    <CategoryForm category={item} />
                  </Disclosure>
                  <Command
                    endpoint={`${endpoint}/${item.id}`}
                    method="DELETE"
                    label="Xóa phân loại"
                    danger
                    confirm="Phân loại bị xóa và không khôi phục được."
                  />
                </ActionMenu>
              )}
            />
          )}
        </QueryContent>
      </section>
    </Workspace>
  );
}

function CategoryForm({
  category,
  onDone,
  onCancel,
}: {
  category?: Category;
  onDone?: () => void;
  onCancel?: () => void;
}) {
  const write = useWrite(
    (data: FormData) => saveCategory(category?.id, data.get('name')),
    () => {
      notify.success(category ? 'Đã đổi tên phân loại' : 'Đã thêm phân loại mới');
      onDone?.();
    },
  );
  return (
    <form onSubmit={(event) => write.submit(event, new FormData(event.currentTarget))}>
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
      <div className={styles.actions}>
        <Button busy={write.isPending}>
          {write.isPending ? 'Đang lưu…' : category ? 'Lưu tên phân loại' : 'Lưu phân loại'}
        </Button>
        {onCancel && (
          <Button type="button" tone="quiet" onClick={onCancel}>
            Đóng
          </Button>
        )}
      </div>
    </form>
  );
}
