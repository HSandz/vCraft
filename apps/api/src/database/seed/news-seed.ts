import type { INestApplication } from '@nestjs/common';
import { DataSource, In, Like } from 'typeorm';
import { Account } from '../../modules/auth/account.entity.js';
import { slugify } from '../../modules/artisans/profile-rules.js';
import { NewsPost } from '../../modules/community/news.entity.js';
import { ImageStore } from '../../modules/media/image-store.js';
import { MediaFile } from '../../modules/media/media.entity.js';
import { ApplicationMetadata } from '../metadata.entity.js';
import type { DemoImages } from './generated-assets.js';
import { NEWS_STORIES, newsContext } from './news-stories.js';

const HOUR_MS = 3_600_000;
/** Marker cũ (bản trước TK-26) và mới của tin seed; giá trị là id bài. */
const OLD_MARKER = 'seed:news:';
const MARKER = 'seed:news2:';

/**
 * Nạp tin tức demo (TK-25, TK-26): 46 bài trong bốn tháng gần nhất, có cửa sổ hiệu lực quanh hôm nay.
 * Chỉ động vào bài seed (có marker, hoặc là bài mở đầu của bản seed nền); bài do quản trị viên tạo
 * tay không bị xóa. Chạy lại cập nhật đúng bài cũ theo `key` nên giữ nguyên UUID và slug.
 */
export async function seedNews(
  app: INestApplication,
  images: DemoImages,
  now: Date,
  today: string,
  originalSlugs: string[],
): Promise<number> {
  const database = app.get(DataSource);
  const news = database.getRepository(NewsPost);
  const metadata = database.getRepository(ApplicationMetadata);
  const admin = await database.getRepository(Account).findOneByOrFail({ role: 'admin' });
  const context = newsContext(today);

  const covers = NEWS_STORIES.map((story) => story.image);
  if (new Set(covers).size !== covers.length) throw new Error('Ảnh bìa tin bị lặp.');
  for (const story of NEWS_STORIES) {
    const lead = story.body(context).split('\n\n')[0]!;
    if (lead.length > 178) throw new Error(`Đoạn đầu của "${story.key}" dài ${lead.length} ký tự.`);
  }

  const existing = new Map<string, NewsPost>();
  for (const marker of await metadata.findBy({ key: Like(`${MARKER}%`) })) {
    const post = await news.findOneBy({ id: marker.value });
    if (post) existing.set(marker.key.slice(MARKER.length), post);
  }

  const used = new Set<string>();
  for (const story of NEWS_STORIES) {
    const title = story.title(context);
    const window = story.window?.(context) ?? null;
    let post = existing.get(story.key);
    if (!post) {
      // Giữ UUID và slug của bài mở đầu cũ có cùng tiêu đề để đường dẫn đã chia sẻ còn dùng được.
      post = (await news.findOneBy({ title, authorId: admin.id })) ?? undefined;
    }
    if (!post) {
      let slug = slugify(title).slice(0, 160);
      const base = slug;
      for (let n = 2; await news.existsBy({ slug }); n++) slug = `${base}-${n}`;
      post = news.create({ slug, authorId: admin.id });
    }
    Object.assign(post, {
      title,
      category: story.category,
      body: story.body(context),
      scope: 'public',
      status: 'published',
      pinned: Boolean(story.pinned),
      effectiveFrom: window?.from ?? null,
      effectiveTo: window?.to ?? null,
      // Giờ đăng rải trong ngày để thứ tự trong cùng ngày ổn định.
      publishedAt: new Date(
        now.getTime() - story.daysAgo * 24 * HOUR_MS - (story.daysAgo === 0 ? 0 : 3 * HOUR_MS),
      ),
    });
    await database.transaction(async (manager) => {
      await manager.save(NewsPost, post);
      await manager.save(ApplicationMetadata, { key: `${MARKER}${story.key}`, value: post!.id });
    });
    used.add(post.id);
    await images.replace('news', post.id, [images.forNews(story.image)]);
  }

  // Xóa bài seed cũ không còn trong bộ mới (kèm ảnh và marker).
  const oldMarkers = await metadata.findBy({ key: Like(`${OLD_MARKER}%`) });
  const oldIds = oldMarkers.map((m) => m.value);
  const bySlug = originalSlugs.length
    ? await news.findBy({ slug: In(originalSlugs), authorId: admin.id })
    : [];
  const stale = [...(oldIds.length ? await news.findBy({ id: In(oldIds) }) : []), ...bySlug].filter(
    (post, index, all) => !used.has(post.id) && all.findIndex((p) => p.id === post.id) === index,
  );
  for (const post of stale) {
    const files = await database
      .getRepository(MediaFile)
      .findBy({ ownerType: 'news', ownerId: post.id });
    await database.transaction(async (manager) => {
      await manager.delete(MediaFile, { ownerType: 'news', ownerId: post.id });
      await manager.delete(NewsPost, { id: post.id });
      await manager.delete(ApplicationMetadata, {
        key: In([
          `ai:news:${post.id}`,
          ...oldMarkers.filter((m) => m.value === post.id).map((m) => m.key),
        ]),
      });
    });
    await Promise.all(files.map(({ id }) => app.get(ImageStore).remove(id)));
  }
  await metadata.delete({ key: Like(`${OLD_MARKER}%`) });
  return NEWS_STORIES.length;
}
