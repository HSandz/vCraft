import { Injectable } from '@nestjs/common';

/** Đồng hồ hệ thống được tiêm vào để kiểm thử đặt được thời gian (KT-08). */
export abstract class Clock {
  abstract now(): Date;
}

@Injectable()
export class SystemClock extends Clock {
  now(): Date {
    return new Date();
  }
}

/** Đồng hồ có thể chỉnh, dùng trong kiểm thử và để kiểm chứng trạng thái phụ thuộc thời gian. */
export class FixedClock extends Clock {
  constructor(private current: Date) {
    super();
  }
  now(): Date {
    return new Date(this.current);
  }
  set(value: Date): void {
    this.current = value;
  }
  advance(ms: number): void {
    this.current = new Date(this.current.getTime() + ms);
  }
}
