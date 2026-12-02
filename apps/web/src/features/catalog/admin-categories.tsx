import { MODERATOR_ROLES } from '../auth/api';
import { Disclosure } from '../../components/disclosure';
import { Button } from '../../components/ui';
import { apiFetch } from '../../lib/api';
import type { Category } from '../../lib/types';
import { Protected } from '../auth/pages';
import { ActionMenu } from '../workspace/action-menu';
import { useWorkspaceQuery } from '../workspace/data';
import { Command, Control, Feedback, json, useWrite } from '../workspace/forms';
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
  return (
    <Workspace title="Phân loại hoa">
      <section className={styles.panel}>
        <h2>Thêm phân loại</h2>
        <CategoryForm />
      </section>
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

function CategoryForm({ category }: { category?: Category }) {
  const write = useWrite((data: FormData) =>
    apiFetch(
      category ? `${endpoint}/${category.id}` : endpoint,
      json(category ? 'PATCH' : 'POST', { name: data.get('name') }),
    ),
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
      <Feedback error={write.error} success={write.isSuccess ? 'Đã lưu phân loại.' : undefined} />
      <Button busy={write.isPending}>
        {write.isPending ? 'Đang lưu…' : category ? 'Lưu tên phân loại' : 'Thêm phân loại'}
      </Button>
    </form>
  );
}
