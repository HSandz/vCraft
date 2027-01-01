import { useState } from 'react';
import { Drawer } from '../../components/drawer';
import { Button } from '../../components/ui';
import styles from './pages.module.css';

export function RegistrationNotice() {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button
        type="button"
        className={styles.readPolicy}
        aria-haspopup="dialog"
        onClick={() => setOpen(true)}
      >
        Đọc cách xử lý dữ liệu và điều khoản vận hành
      </button>
      <Drawer
        open={open}
        onClose={() => setOpen(false)}
        title="Dữ liệu cá nhân và điều khoản vận hành"
        footer={
          <Button type="button" onClick={() => setOpen(false)}>
            Quay lại đăng ký
          </Button>
        }
      >
        <div className={styles.policy}>
          <h3>Dữ liệu dùng để làm gì?</h3>
          <p>
            vBloom dùng họ tên và email để tạo tài khoản, xác minh danh tính, khôi phục quyền truy
            cập và gửi thông báo. Mật khẩu được lưu dưới dạng băm.
          </p>
          <p>
            Khi mua hoa hoặc đặt lịch, thông tin liên hệ, địa chỉ, giao dịch và chứng từ giúp vườn,
            người giao và Ban quản lý thực hiện đơn, đối soát và giải quyết sự cố. Chỉ cung cấp
            thông tin cần thiết cho giao dịch. Không gửi mật khẩu hoặc mã xác thực cho người khác.
          </p>
          <h3>Khi sử dụng vBloom</h3>
          <p>
            Cung cấp thông tin đúng, bảo vệ tài khoản và chỉ đăng nội dung bạn có quyền chia sẻ. Hồ
            sơ vườn được duyệt, nhật ký đã công bố và đánh giá được hiển thị công khai. Tin nhắn
            giao dịch được lưu để đối chiếu khi có tranh chấp.
          </p>
          <p>
            Kiểm tra quy cách, giá, phí giao, thời gian giao hoặc lịch hẹn và điều kiện hủy trước
            khi xác nhận. Báo thiếu hàng hoặc sự cố trong thời hạn ghi trên đơn. Sau thời hạn kiểm
            nhận, hệ thống có thể tự tất toán.
          </p>
          <h3>Quyền kiểm soát và liên hệ</h3>
          <p>
            Sau khi đăng nhập, mở Tài khoản, chọn Quyền riêng tư để tải dữ liệu, nhờ Ban quản lý
            liên hệ qua email đăng ký hoặc yêu cầu ẩn danh. Bạn có thể sửa thông tin trong hồ sơ tài
            khoản.
          </p>
          <p>
            Cần xử lý xong các giao dịch, khiếu nại và nghĩa vụ tài chính trước khi ẩn danh. Dữ liệu
            đã ghi trên chứng từ giao dịch được giữ để đối soát.
          </p>
        </div>
      </Drawer>
    </>
  );
}
