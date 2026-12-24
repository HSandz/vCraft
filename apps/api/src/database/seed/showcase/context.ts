import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import type { INestApplication } from '@nestjs/common';
import sharp from 'sharp';
import { DataSource, In } from 'typeorm';
import type { FixedClock } from '../../../common/clock.js';
import { addDays, vnDate } from '../../../common/dates.js';
import { APP_CONFIG } from '../../../common/tokens.js';
import type { AppConfig } from '../../../config.js';
import { ArtisanProfile } from '../../../modules/artisans/artisan-profile.entity.js';
import { Account } from '../../../modules/auth/account.entity.js';
import type { AuthUser } from '../../../modules/auth/auth.types.js';
import { SavedAddress } from '../../../modules/auth/profile.entity.js';
import { FlowerCategory } from '../../../modules/catalog/catalog.entities.js';
import { ImageProcessor } from '../../../modules/media/image-processor.js';
import type { ProcessedImage } from '../../../modules/media/image-processor.js';
import { MediaService, type UploadedFile } from '../../../modules/media/media.service.js';
import { PaymentsService } from '../../../modules/payments/payments.service.js';
import { CATEGORY_NAMES } from '../base.js';
import { DemoImages } from '../generated-assets.js';
import { seedAuthUser } from '../seed-user.js';
import { slugify } from '../../../modules/artisans/profile-rules.js';
import { BUYERS, NEW_FARMS, SHOWCASE_BUYER, type BuyerKind } from './content.js';

export const DEMO_DOMAIN = '@demo.vbloom.example';
const ASSETS = fileURLToPath(new URL('../../../../seed-assets/generated/', import.meta.url));

export interface Farm {
  profile: ArtisanProfile;
  user: AuthUser;
}

export interface Buyer {
  user: AuthUser;
  address: SavedAddress;
  kind: BuyerKind;
  /** Không giao dịch nào của khách được xảy ra trước thời điểm mở tài khoản. */
  since: Date;
}

const ASSET_KEYS = [
  'cuc',
  'hong',
  'ly',
  'dong-tien',
  'thuoc-duoc',
  'cat-tuong',
  'lay-on',
  'hoa-mi',
  'violet',
  'loa-ken',
  'hoa-khac',
];
export const assetKey = (category: number) => ASSET_KEYS[category]!;

/** Bộ sinh số cố định theo hạt giống: chạy lại cho cùng một câu chuyện. */
export function rng(seed: number) {
  let state = seed;
  return (bound: number) => {
    state = (state * 1664525 + 1013904223) % 4294967296;
    return Math.floor((state / 4294967296) * bound);
  };
}

/** Dùng chung cho mọi phần của bộ trình diễn: dịch vụ, đồng hồ, ảnh nhỏ và các vườn, khách. */
export class ShowcaseContext {
  readonly db: DataSource;
  readonly now: Date;
  readonly today: string;
  readonly images: DemoImages;
  readonly farms: Farm[] = [];
  readonly buyers: Buyer[] = [];
  readonly operators = new Map<string, AuthUser>();
  readonly categories: FlowerCategory[] = [];
  /** Việc của nhà vườn phải xảy ra đúng ngày trong lịch sử, ví dụ đóng một lô đã bán hết. */
  readonly scheduled: { at: Date; label: string; run: () => Promise<unknown> }[] = [];
  private readonly decks = new Map<string, unknown[]>();
  private readonly photos = new Map<string, { file: UploadedFile; image: ProcessedImage }>();

  constructor(
    readonly app: INestApplication,
    readonly clock: FixedClock,
    readonly random: (bound: number) => number,
    readonly log: (message: string) => void,
  ) {
    this.db = app.get(DataSource);
    this.now = clock.now();
    this.today = vnDate(this.now);
    this.images = new DemoImages(app);
  }

  get manager() {
    return this.db.manager;
  }

  pick<T>(items: readonly T[]): T {
    return items[this.random(items.length)]!;
  }

  /** Rút lần lượt từ bộ đã xáo theo `key`: câu chữ của cùng một vườn chỉ lặp lại khi đã dùng hết. */
  deal<T>(key: string, items: readonly T[]): T {
    let deck = this.decks.get(key) as T[] | undefined;
    if (!deck?.length) {
      deck = [...items];
      for (let index = deck.length - 1; index > 0; index--) {
        const other = this.random(index + 1);
        [deck[index], deck[other]] = [deck[other]!, deck[index]!];
      }
      this.decks.set(key, deck);
    }
    return deck.pop()!;
  }

  /** Đúng với xác suất `percent` phần trăm. */
  chance(percent: number): boolean {
    return this.random(100) < percent;
  }

  day(daysAgo: number): string {
    return addDays(this.today, -daysAgo);
  }

  /** Đặt đồng hồ seed; không bao giờ vượt quá thời điểm chạy lệnh. */
  setClock(daysAgo: number, hour: number, minute = this.random(60)): void {
    const target = new Date(
      `${this.day(daysAgo)}T${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}:00+07:00`,
    );
    this.clock.set(target > this.now ? this.now : target);
  }

  setHoursAgo(hours: number): void {
    this.clock.set(new Date(this.now.getTime() - hours * 3_600_000));
  }

  category(index: number): FlowerCategory {
    return this.categories.find(({ name }) => name === CATEGORY_NAMES[index])!;
  }

  categoryIndex(id: string): number {
    const name = this.categories.find((row) => row.id === id)?.name;
    return Math.max(0, CATEGORY_NAMES.indexOf(name ?? ''));
  }

  async account(key: string): Promise<AuthUser> {
    return seedAuthUser(
      this.manager,
      await this.manager.findOneByOrFail(Account, { email: `${key}${DEMO_DOMAIN}` }),
    );
  }

  farm(slug: string): Farm {
    const farm = this.farms.find(({ profile }) => profile.slug === slug);
    if (!farm) throw new Error(`Thiếu nhà vườn demo: ${slug}`);
    return farm;
  }

  newFarmSlug(index: number): string {
    return slugify(NEW_FARMS[index]!.name);
  }

  farmById(id: string): Farm {
    const farm = this.farms.find(({ profile }) => profile.id === id);
    if (!farm) throw new Error('Giao dịch trình diễn chạm tới nhà vườn ngoài bộ demo.');
    return farm;
  }

  operator(key: string): AuthUser {
    const user = this.operators.get(key);
    if (!user) throw new Error(`Thiếu tài khoản vận hành demo: ${key}`);
    return user;
  }

  /** Nạp lại vườn đang hoạt động và khách mua của bộ demo; vườn và khách thật không bao giờ được chọn. */
  async load(): Promise<void> {
    this.categories.splice(0, Infinity, ...(await this.manager.find(FlowerCategory)));
    const accounts = (await this.manager.find(Account, { order: { email: 'ASC' } })).filter(
      ({ email, status }) => email.endsWith(DEMO_DOMAIN) && status === 'active',
    );
    const byId = new Map(accounts.map((account) => [account.id, account]));
    const profiles = await this.manager.find(ArtisanProfile, {
      where: { status: 'active', publicReady: true, accountId: In([...byId.keys()]) },
      order: { slug: 'ASC' },
    });
    this.farms.splice(0);
    for (const profile of profiles)
      this.farms.push({
        profile,
        user: await seedAuthUser(this.manager, byId.get(profile.accountId)!),
      });
    for (const account of accounts)
      if (account.role !== 'member')
        this.operators.set(account.email.split('@')[0]!, await seedAuthUser(this.manager, account));
    this.buyers.splice(0);
    for (const seed of [SHOWCASE_BUYER, ...BUYERS]) {
      const account = accounts.find(({ email }) => email === `${seed.key}${DEMO_DOMAIN}`);
      if (!account) continue;
      const address = await this.manager.findOneBy(SavedAddress, {
        accountId: account.id,
        isDefault: true,
      });
      if (address)
        this.buyers.push({
          user: await seedAuthUser(this.manager, account),
          address,
          kind: seed.kind,
          since: account.createdAt,
        });
    }
  }

  async pay(user: AuthUser, paymentId: string): Promise<void> {
    await this.app.get(PaymentsService).simulate(user, paymentId);
  }

  /** Cổng trả trước dùng cho giao dịch đã xong; SePay chỉ có khi môi trường khai cấu hình. */
  onlineProvider(): 'vnpay' | 'momo' | 'vietqr' | 'sepay' {
    const sepay = Boolean(this.app.get<AppConfig>(APP_CONFIG).sepay);
    const roll = this.random(100);
    if (roll < 38) return 'vnpay';
    if (roll < 68) return 'momo';
    return roll < 86 || !sepay ? 'vietqr' : 'sepay';
  }

  /**
   * Ảnh chứng từ (bàn giao, minh chứng, đánh giá) của hàng trăm giao dịch: thu nhỏ trước một lần rồi dùng lại,
   * mỗi giao dịch vẫn có dòng ảnh riêng. Nhờ vậy cả bộ chỉ tốn khoảng 300 MB kho ảnh.
   */
  private async prepare(assetId: string, edge: number) {
    const key = `${assetId}@${edge}`;
    const cached = this.photos.get(key);
    if (cached) return cached;
    const asset = this.images.byId(assetId);
    const buffer = await sharp(readFileSync(ASSETS + asset.file))
      .resize({ width: edge, height: edge, fit: 'inside', withoutEnlargement: true })
      .jpeg({ quality: 78 })
      .toBuffer();
    const prepared = {
      file: { originalname: asset.file, mimetype: 'image/jpeg', size: buffer.length, buffer },
      image: await this.app.get(ImageProcessor).process(buffer),
    };
    this.photos.set(key, prepared);
    return prepared;
  }

  async attach(
    ownerType: string,
    ownerId: string,
    assetIds: readonly string[],
    alt: string,
    visibility: 'public' | 'private' = 'private',
  ): Promise<void> {
    // Ảnh đánh giá hiện trên trang sản phẩm nên giữ lớn hơn ảnh chứng từ nội bộ.
    const edge = ownerType === 'review' ? 640 : 440;
    const prepared = await Promise.all(assetIds.map((id) => this.prepare(id, edge)));
    await this.db.transaction((manager) =>
      this.app.get(MediaService).attach(manager, { type: ownerType, id: ownerId }, prepared, {
        visibility,
        uploaderId: null,
        alt,
      }),
    );
  }

  /**
   * Yêu cầu gửi chung mời mọi vườn hợp loại hoa. Vườn của thành viên thật không nhận yêu cầu và thông báo của
   * bộ trình diễn.
   */
  async keepOutRealFarms(requestId: string): Promise<void> {
    await this.db.query(
      `DELETE FROM quotation_invitations i USING artisan_profiles f, accounts a
        WHERE i."requestId" = $1 AND f.id = i."artisanId" AND a.id = f."accountId" AND a.email NOT LIKE $2`,
      [requestId, `%${DEMO_DOMAIN}`],
    );
  }

  /** Số ổn định theo chuỗi, dùng để xáo thứ tự mà không phụ thuộc thứ tự CSDL trả về. */
  hash(text: string): number {
    let value = 7;
    for (const char of text) value = (value * 31 + char.charCodeAt(0)) >>> 0;
    return value;
  }

  private art(category: number, kind: string): string {
    return `${ASSET_KEYS[category]}-${kind}`;
  }

  deliveryPhotos(category: number): string[] {
    return this.pick([
      ['review-morning-delivery'],
      [this.art(category, 'stage-packing'), 'review-morning-delivery'],
      ['stage-dispatch', this.art(category, 'arrangement')],
      ['review-crate-cuc', 'stage-dispatch'],
    ]).map((id) => (this.images.optional(id) ? id : 'stage-packing'));
  }

  evidencePhotos(category: number): string[] {
    return this.pick([
      ['review-unpack-cattuong', this.art(category, 'flower-02')],
      [this.art(category, 'hands'), 'review-crate-cuc'],
      [this.art(category, 'flower-02')],
    ]);
  }

  vendorPhotos(category: number): string[] {
    const packing = this.art(category, 'stage-packing');
    return [this.images.optional(packing) ? packing : 'stage-packing', 'stage-bundling'];
  }

  reviewPhotos(kind: 'wholesale' | 'retail' | 'tour', category: number): string[] {
    const own = (name: string) => this.art(category, name);
    if (kind === 'tour')
      return this.pick([
        [own('garden'), own('hands')],
        ['tour-dawn-cut-activity', own('lifestyle')],
        ['tour-photo-activity'],
        [own('lifestyle')],
      ]);
    if (kind === 'retail')
      return this.pick([
        [own('flower-01')],
        [own('lifestyle')],
        [own('arrangement'), own('flower-01')],
        [own('hands')],
      ]);
    return this.pick([
      ['review-wedding-arch'],
      ['review-buckets-hong', own('arrangement')],
      [own('hands'), 'review-event-ly'],
      ['review-shop-dongtien'],
      [own('flower-01'), 'review-crate-cuc'],
    ]);
  }

  /** Ảnh biên lai minh họa: ghi rõ là dữ liệu demo, không có số tài khoản thật. */
  async attachReceipt(ownerType: string, ownerId: string, amount: string, reference: string) {
    const money = `${BigInt(amount).toLocaleString('vi-VN')} VND`;
    const line = (y: number, label: string, value: string) =>
      `<text x="60" y="${y}" font-size="26" fill="#6b6660">${label}</text><text x="60" y="${y + 42}" font-size="32" fill="#26221e">${value}</text>`;
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="720" height="960" font-family="sans-serif"><rect width="720" height="960" fill="#f4f0e8"/><rect x="30" y="30" width="660" height="900" rx="24" fill="#fff"/><text x="60" y="120" font-size="38" font-weight="700" fill="#2f5d3a">Chuyển khoản thành công</text><text x="60" y="210" font-size="58" font-weight="700" fill="#26221e">${money}</text>${line(300, 'Nội dung', reference)}${line(420, 'Tài khoản nhận', 'Ban quản lý làng hoa (minh họa)')}${line(540, 'Thời gian', this.clock.now().toLocaleString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh' }))}<text x="60" y="860" font-size="24" fill="#8a8178">Biên lai minh họa của dữ liệu demo</text></svg>`;
    const buffer = await sharp(Buffer.from(svg)).jpeg({ quality: 82 }).toBuffer();
    const image = await this.app.get(ImageProcessor).process(buffer);
    await this.db.transaction((manager) =>
      this.app.get(MediaService).attach(
        manager,
        { type: ownerType, id: ownerId },
        [
          {
            file: {
              originalname: 'bien-lai.jpg',
              mimetype: 'image/jpeg',
              size: buffer.length,
              buffer,
            },
            image,
          },
        ],
        { visibility: 'private', uploaderId: null, alt: 'Biên lai chuyển khoản minh họa' },
      ),
    );
  }

  /** Tệp gốc cho các luồng bắt buộc nhận ảnh tải lên (nộp hồ sơ vườn, mốc nhật ký, biên lai). */
  async file(assetId: string): Promise<UploadedFile> {
    return (await this.prepare(assetId, 720)).file;
  }
}
