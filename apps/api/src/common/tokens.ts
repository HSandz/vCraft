/** Token tiêm phụ thuộc cho cấu hình ứng dụng. */
export const APP_CONFIG = Symbol('APP_CONFIG');

/** Token tiêm phụ thuộc cho bộ gửi thư (nodemailer hoặc bản thay thế trong kiểm thử); null khi chưa cấu hình SMTP. */
export const MAIL_TRANSPORT = Symbol('MAIL_TRANSPORT');

export const BACKGROUND_AUTOSTART = Symbol('background-autostart');
