import { DATABASE_DIALECT, type DatabaseDialect } from '../../database/dialect/database-dialect.js';
import { MODERATOR_ROLES, hasRole } from '../auth/admin-roles.js';
import { Inject, Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import type { Repository, SelectQueryBuilder } from 'typeorm';
import { Clock } from '../../common/clock.js';
import { escapeLike } from '../../common/dto.js';
import { conflict, forbidden, invalid, notFound } from '../../common/http.js';
import { slugify } from '../artisans/profile-rules.js';
import type { AuthUser } from '../auth/auth.types.js';
import { MediaService } from '../media/media.service.js';
import type { MediaView } from '../media/media.service.js';
import { NewsPost } from './news.entity.js';
import type { NewsDto } from './community.dto.js';

export const NEWS_OWNER = 'news';

export const NEWS_CATEGORY_LABELS: Record<string, string> = {
  'gia-vat-tu': 'Giá vật tư',
  'lich-cup-dien-nuoc': 'Lịch cúp điện, nước',
  'chinh-sach-ho-tro': 'Chính sách hỗ trợ',
  'thoi-tiet-sau-benh': 'Thời tiết, sâu bệnh',
  'thong-bao-chung': 'Thông báo chung',
};

@Injectable()
export class CommunityService {
  constructor(
    @InjectRepository(NewsPost) private readonly posts: Repository<NewsPost>,
    private readonly media: MediaService,
    private readonly clock: Clock,
    @Inject(DATABASE_DIALECT) private readonly dialect: DatabaseDialect,
  ) {
    this.media.register({
      type: NEWS_OWNER,
      maxImages: 5,
      visibility: 'public',
      assertManage: async (user) => {
        if (!hasRole(user.role, MODERATOR_ROLES)) throw forbidden();
      },
    });
  }

  /**
   * QT-TT-02: tin Đã đăng phạm vi Công khai mọi người thấy; Nội bộ chỉ nhà vườn Hoạt động và BQL.
   * Tin Nháp và Đã gỡ chỉ BQL thấy, ở endpoint quản trị.
   */
  private visibleTo(
    qb: SelectQueryBuilder<NewsPost>,
    user?: AuthUser,
  ): SelectQueryBuilder<NewsPost> {
    qb.where("n.status = 'published'");
    const internalAllowed =
      user &&
      (hasRole(user.role, MODERATOR_ROLES) ||
        (user.role === 'member' && user.farm?.status === 'active'));
    if (!internalAllowed) qb.andWhere("n.scope = 'public'");
    return qb;
  }

  private formatView(post: NewsPost, images: MediaView[], withBody: boolean, now: Date) {
    return {
      id: post.id,
      slug: post.slug,
      title: post.title,
      category: post.category,
      categoryLabel: NEWS_CATEGORY_LABELS[post.category],
      scope: post.scope,
      status: post.status,
      pinned: post.pinned,
      effectiveFrom: post.effectiveFrom?.toISOString() ?? null,
      effectiveTo: post.effectiveTo?.toISOString() ?? null,
      // QT-TT-05: tin có thời gian áp dụng đã kết thúc mang nhãn "Đã hết hiệu lực" nhưng vẫn đọc được.
      expired: post.effectiveTo !== null && post.effectiveTo.getTime() < now.getTime(),
      publishedAt: post.publishedAt?.toISOString() ?? null,
      updatedAt: post.updatedAt.toISOString(),
      excerpt: post.body.length > 180 ? `${post.body.slice(0, 180).trim()}…` : post.body,
      ...(withBody ? { body: post.body } : {}),
      images,
    };
  }

  private async view(post: NewsPost, withBody: boolean) {
    const images = (await this.media.forOwners(NEWS_OWNER, [post.id])).get(post.id) ?? [];
    return this.formatView(post, images, withBody, this.clock.now());
  }

  private async viewList(rows: NewsPost[]) {
    if (rows.length === 0) return [];
    const now = this.clock.now();
    const images = await this.media.forOwners(
      NEWS_OWNER,
      rows.map((r) => r.id),
    );
    return rows.map((r) => this.formatView(r, images.get(r.id) ?? [], false, now));
  }

  async list(
    user: AuthUser | undefined,
    query: { category?: string; page: number; pageSize: number },
  ) {
    const qb = this.visibleTo(this.posts.createQueryBuilder('n'), user);
    if (query.category) qb.andWhere('n.category = :category', { category: query.category });
    // QT-TT-03: tin ghim trước, sau đó theo thời điểm đăng mới nhất.
    const [rows, total] = await qb
      .orderBy('n.pinned', 'DESC')
      .addOrderBy('n.publishedAt', 'DESC')
      .addOrderBy('n.id', 'DESC')
      .skip((query.page - 1) * query.pageSize)
      .take(query.pageSize)
      .getManyAndCount();
    return { total, items: await this.viewList(rows) };
  }

  async get(user: AuthUser | undefined, slug: string) {
    const post = await this.visibleTo(this.posts.createQueryBuilder('n'), user)
      .andWhere('n.slug = :slug', { slug })
      .getOne();
    if (!post)
      throw notFound('Không tìm thấy tin hoặc tin chỉ dành cho nhà vườn.', 'NEWS_NOT_FOUND');
    return this.view(post, true);
  }

  // ---------- BQL (ADM-02) ----------

  private validateWindow(dto: NewsDto): { from: Date | null; to: Date | null } {
    const from = dto.effectiveFrom ? new Date(dto.effectiveFrom) : null;
    const to = dto.effectiveTo ? new Date(dto.effectiveTo) : null;
    if (from && to && to.getTime() <= from.getTime()) {
      throw invalid({ effectiveTo: ['Thời điểm kết thúc phải sau thời điểm bắt đầu.'] });
    }
    return { from, to };
  }

  private async uniqueSlug(title: string): Promise<string> {
    const base = slugify(title) || 'tin';
    for (let n = 1; n < 100; n++) {
      const slug = n === 1 ? base : `${base}-${n}`;
      if (!(await this.posts.existsBy({ slug }))) return slug;
    }
    return `${base}-${Date.now().toString(36)}`;
  }

  async listAdmin(query: {
    status?: string;
    category?: string;
    q?: string;
    page: number;
    pageSize: number;
  }) {
    const qb = this.posts.createQueryBuilder('n');
    if (query.status) qb.andWhere('n.status = :status', { status: query.status });
    if (query.category) qb.andWhere('n.category = :category', { category: query.category });
    if (query.q) {
      qb.andWhere(this.dialect.accentInsensitiveLike('n.title', 'q'), {
        q: `%${escapeLike(query.q)}%`,
      });
    }
    const [rows, total] = await qb
      .orderBy('n.updatedAt', 'DESC')
      .addOrderBy('n.id', 'DESC')
      .skip((query.page - 1) * query.pageSize)
      .take(query.pageSize)
      .getManyAndCount();
    return { total, items: await this.viewList(rows) };
  }

  async getAdmin(id: string) {
    const post = await this.posts.findOneBy({ id });
    if (!post) throw notFound('Không tìm thấy tin.');
    return this.view(post, true);
  }

  async create(admin: AuthUser, dto: NewsDto) {
    const { from, to } = this.validateWindow(dto);
    const post = await this.posts.save(
      this.posts.create({
        slug: await this.uniqueSlug(dto.title),
        title: dto.title,
        category: dto.category,
        body: dto.body,
        scope: dto.scope,
        status: 'draft',
        effectiveFrom: from,
        effectiveTo: to,
        authorId: admin.id,
      }),
    );
    return this.view(post, true);
  }

  async update(id: string, dto: NewsDto) {
    const post = await this.posts.findOneBy({ id });
    if (!post) throw notFound('Không tìm thấy tin.');
    if (post.status === 'removed')
      throw conflict('Tin đã gỡ nên không sửa được.', 'CONFLICT', { status: post.status });
    const { from, to } = this.validateWindow(dto);
    Object.assign(post, {
      title: dto.title,
      category: dto.category,
      body: dto.body,
      scope: dto.scope,
      effectiveFrom: from,
      effectiveTo: to,
    });
    return this.view(await this.posts.save(post), true);
  }

  async publish(id: string) {
    const post = await this.posts.findOneBy({ id });
    if (!post) throw notFound('Không tìm thấy tin.');
    if (post.status !== 'draft') {
      throw conflict('Chỉ đăng được tin đang là bản nháp.', 'CONFLICT', { status: post.status });
    }
    post.status = 'published';
    post.publishedAt = this.clock.now();
    return this.view(await this.posts.save(post), true);
  }

  async pin(id: string, pinned: boolean) {
    const post = await this.posts.findOneBy({ id });
    if (!post) throw notFound('Không tìm thấy tin.');
    if (post.status !== 'published') {
      throw conflict('Chỉ ghim được tin đã đăng.', 'CONFLICT', { status: post.status });
    }
    post.pinned = pinned;
    return this.view(await this.posts.save(post), true);
  }

  async remove(id: string) {
    const post = await this.posts.findOneBy({ id });
    if (!post) throw notFound('Không tìm thấy tin.');
    if (post.status === 'removed')
      throw conflict('Tin đã được gỡ.', 'CONFLICT', { status: post.status });
    post.status = 'removed';
    post.pinned = false;
    return this.view(await this.posts.save(post), true);
  }
}
