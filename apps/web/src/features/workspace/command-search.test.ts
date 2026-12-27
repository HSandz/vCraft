import { describe, expect, it } from 'vitest';
import type { Role, User } from '../auth/api';
import { buildCommandExamples, buildCommands, filterCommands } from './command-search';

const makeUser = (role: Role, farm: User['farm'] = null): User =>
  ({
    id: 'u1',
    email: 'test@demo.example',
    fullName: 'Test',
    role,
    status: 'active',
    farm,
  }) as User;

describe('command-search (OPS-10)', () => {
  it('mọi ví dụ gợi ý đều khớp ít nhất một mục mở được của đúng vai trò', () => {
    const roles: Role[] = [
      'super_admin',
      'admin',
      'moderator',
      'coordinator',
      'finance_admin',
      'shipper',
      'member',
    ];
    for (const role of roles) {
      const commands = buildCommands(makeUser(role));
      const examples = buildCommandExamples(commands);
      expect(examples.length).toBeGreaterThan(0);
      for (const term of examples) {
        expect(filterCommands(commands, term).total).toBeGreaterThan(0);
      }
    }
    // Quản trị hệ thống và người giao không bị gợi ý "ví" vốn chỉ có ở nhà vườn.
    expect(buildCommandExamples(buildCommands(makeUser('super_admin')))).not.toContain('ví');
    expect(buildCommandExamples(buildCommands(makeUser('shipper')))).not.toContain('ví');
  });

  it('gộp trùng mục cùng đích và tìm được bằng từ khóa quen thuộc có dấu/không dấu', () => {
    const adminCommands = buildCommands(makeUser('super_admin'));
    const paths = adminCommands.map((item) => item.to);
    expect(new Set(paths).size).toBe(paths.length);

    expect(filterCommands(adminCommands, 'duyet vuon').items.map((i) => i.to)).toContain(
      '/quan-tri/duyet-nha-vuon',
    );
    expect(filterCommands(adminCommands, 'duyệt vườn').items.map((i) => i.to)).toContain(
      '/quan-tri/duyet-nha-vuon',
    );
    expect(filterCommands(adminCommands, 'bang ke').items.map((i) => i.to)).toContain(
      '/quan-tri/tai-chinh',
    );

    const limited = filterCommands(adminCommands, '', 12);
    expect(limited.items).toHaveLength(12);
    expect(limited.total).toBeGreaterThan(12);
  });
});
