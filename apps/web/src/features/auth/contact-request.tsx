import { useState } from 'react';
import { Command } from '../workspace/forms';

export function ContactRequest({ topic }: { topic: 'privacy' | 'suspended_farm' }) {
  const [sent, setSent] = useState(false);
  const garden = topic === 'suspended_farm';
  if (sent)
    return (
      <p role="status">
        Đã chuyển yêu cầu cho Ban quản lý.{' '}
        {garden
          ? 'Vui lòng kiểm tra điện thoại và email đăng ký của chủ vườn.'
          : 'Vui lòng kiểm tra email đăng ký.'}
      </p>
    );
  return (
    <Command
      endpoint="/api/auth/me/contact-request"
      label="Nhờ Ban quản lý liên hệ"
      body={{ topic }}
      after={() => setSent(true)}
      confirm={
        garden
          ? 'Chuyển yêu cầu đến bộ phận xét duyệt. Ban quản lý có thể liên hệ qua số điện thoại hoặc email trên hồ sơ. Trạng thái vườn và các đơn đang mở vẫn giữ nguyên.'
          : 'Chuyển yêu cầu hỗ trợ dữ liệu cá nhân đến quản trị viên để liên hệ qua email đăng ký. Tài khoản và dữ liệu vẫn giữ nguyên.'
      }
      confirmText="Gửi yêu cầu"
    />
  );
}
