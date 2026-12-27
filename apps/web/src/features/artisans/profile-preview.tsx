import { BrandImage } from '../../components/brand-image';
import { Seal } from '../../components/ornament';
import { StatusPill, VisitBadge } from '../../components/ui';
import type { Category } from '../../lib/types';
import type { OwnerProfile } from './manage-api';
import { getProfileStatusMeta } from './profile-status';
import styles from './profile-preview.module.css';

export interface ProfilePreviewDraft {
  name?: string;
  address?: string;
  mainCategoryId?: string;
  story?: string | null;
  foundedYear?: number | null;
  generations?: number | null;
  showPhone?: boolean;
}

/**
 * Xem trước thẻ và đầu trang hồ sơ công khai của nhà vườn khi chỉnh sửa (kế hoạch §6.2).
 * Dùng chung nguồn trạng thái với biểu ngữ đầu trang và các bước duyệt (FARM-05).
 */
export function PublicProfilePreview({
  profile,
  categories,
  draft,
}: {
  profile: OwnerProfile;
  categories: Category[];
  draft?: ProfilePreviewDraft;
}) {
  const isApproved = profile.status === 'active';
  const statusMeta = getProfileStatusMeta(profile.status);
  const name = draft?.name ?? profile.registration.name;
  const address = draft?.address ?? profile.registration.address;
  const categoryId = draft?.mainCategoryId ?? profile.registration.mainCategoryId ?? '';
  const categoryName = categories.find((c) => c.id === categoryId)?.name ?? 'Hoa Tây Tựu';
  const story = draft?.story !== undefined ? draft.story : profile.public.story;
  const foundedYear =
    draft?.foundedYear !== undefined ? draft.foundedYear : profile.public.foundedYear;
  const generations =
    draft?.generations !== undefined ? draft.generations : profile.public.generations;
  const showPhone = draft?.showPhone ?? profile.public.showPhone;
  const cover = profile.public.gardenPhotos[0] ?? null;
  const avatar = profile.public.avatar;

  return (
    <aside className={styles.preview} aria-label="Xem trước hồ sơ công khai">
      <div className={styles.topNote}>
        <span>Xem trước trên triển lãm</span>
        {isApproved ? (
          <Seal size="sm" label={statusMeta.previewBadge} />
        ) : (
          <StatusPill
            status={profile.status}
            tone={statusMeta.previewTone}
            label={statusMeta.previewBadge}
          />
        )}
      </div>

      <article className={styles.card}>
        <div className={styles.cover}>
          {cover ? (
            <img src={cover.medium || cover.thumb} alt={name || 'Ảnh vườn'} loading="lazy" />
          ) : (
            <BrandImage name="village-greenhouse" alt="" sizes="360px" />
          )}
        </div>

        <div className={styles.body}>
          <div className={styles.identity}>
            <div className={styles.avatar}>
              {avatar ? (
                <img src={avatar.thumb || avatar.medium} alt="" />
              ) : (
                <span>{(name || 'V').slice(0, 1).toUpperCase()}</span>
              )}
            </div>
            <div>
              <h3>{name || 'Tên nhà vườn'}</h3>
              <p className={styles.meta}>
                {categoryName}
                {address ? ` · ${address}` : ''}
              </p>
            </div>
          </div>

          <div className={styles.badges}>
            {profile.visit && <VisitBadge visit={profile.visit.status} />}
            {foundedYear && <span className={styles.chip}>Từ năm {foundedYear}</span>}
            {generations && <span className={styles.chip}>{generations} thế hệ</span>}
            {showPhone && profile.registration.phone && (
              <span className={styles.chip}>ĐT: {profile.registration.phone}</span>
            )}
          </div>

          <p className={styles.story}>
            {story?.trim() ||
              'Thêm câu chuyện trồng hoa của gia đình để khách mua hiểu hơn về vườn.'}
          </p>
        </div>
      </article>
    </aside>
  );
}
