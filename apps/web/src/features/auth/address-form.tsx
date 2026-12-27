import { lazy, Suspense, useEffect, useId, useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Combobox, type ComboOption } from '../../components/combobox';
import { Icon } from '../../components/icons';
import { Button, Loading } from '../../components/ui';
import { Control, Feedback, useWrite } from '../workspace/forms';
import { saveAddress, type SavedAddress } from './api';
import { formatFullAddress, hasCoordinates } from './address-format';
import {
  findProvinceByName,
  findWardByName,
  loadProvinces,
  loadWards,
  provinceCenter,
  type ProvinceItem,
  type WardItem,
} from './vn-locations';
import styles from './address-form.module.css';

const EMPTY_PROVINCES: readonly ProvinceItem[] = [];
const EMPTY_WARDS: readonly WardItem[] = [];

const DeliveryMapPicker = lazy(() =>
  import('./delivery-map-picker').then((mod) => ({ default: mod.DeliveryMapPicker })),
);

const LABEL_PRESETS = ['Nhà riêng', 'Cửa hàng', 'Văn phòng'] as const;

export function AddressForm({
  item,
  onSaved,
  onCancel,
  onDelete,
  deleting = false,
  onDirtyChange,
  formId,
  onBusy,
  forceDefault = false,
  submitLabel,
}: {
  item?: SavedAddress;
  onSaved: (address: SavedAddress) => void;
  onCancel?: () => void;
  onDelete?: () => void;
  deleting?: boolean;
  /** Biểu mẫu nằm trong ngăn kéo hoặc hộp thoại: nút lưu nằm ở footer, nối qua `formId`. */
  formId?: string;
  onBusy?: (busy: boolean) => void;
  onDirtyChange?: (dirty: boolean) => void;
  /** Mặc định đánh dấu địa chỉ mặc định (dùng cho form thêm địa chỉ đầu tiên trên trang thanh toán). */
  forceDefault?: boolean;
  submitLabel?: string;
}) {
  const sectionId = useId();
  const [label, setLabel] = useState(item?.label ?? (forceDefault ? 'Nhà riêng' : ''));
  const [recipientName, setRecipientName] = useState(item?.recipientName ?? '');
  const [recipientPhone, setRecipientPhone] = useState(item?.recipientPhone ?? '');
  const [detailAddress, setDetailAddress] = useState(item?.address ?? '');
  const [isDefault, setIsDefault] = useState(item?.isDefault ?? forceDefault);

  const [selectedProvinceId, setSelectedProvinceId] = useState('');
  const [selectedWardName, setSelectedWardName] = useState(item?.province ? item.ward : '');
  const [provinceTouched, setProvinceTouched] = useState(false);

  const [coords, setCoords] = useState<{ lat: number; lng: number } | null>(() =>
    hasCoordinates(item) ? { lat: item.lat, lng: item.lng } : null,
  );
  const [mapOpen, setMapOpen] = useState(() => hasCoordinates(item));

  const provincesQuery = useQuery({
    queryKey: ['vn-provinces'],
    queryFn: loadProvinces,
    staleTime: Infinity,
  });
  const provinces = provincesQuery.data ?? EMPTY_PROVINCES;
  const initialProvince = item?.province ?? '';
  const initialWard = item?.ward ?? '';

  // Khớp sẵn tỉnh/thành khi sửa địa chỉ đã có `province`.
  const matchedInitialProvince =
    initialProvince && provinces.length > 0
      ? findProvinceByName(provinces, initialProvince)
      : undefined;

  const effectiveProvinceId = provinceTouched
    ? selectedProvinceId
    : selectedProvinceId || matchedInitialProvince?.id || '';

  const selectedProvince = provinces.find((p) => p.id === effectiveProvinceId);

  const wardsQuery = useQuery({
    queryKey: ['vn-wards', effectiveProvinceId],
    queryFn: () => loadWards(effectiveProvinceId),
    enabled: Boolean(effectiveProvinceId),
    staleTime: Infinity,
  });
  const wards = wardsQuery.data ?? EMPTY_WARDS;

  // Nếu sửa địa chỉ đã lưu `province` và `ward` dạng rút gọn, tự khớp với tên đầy đủ trong danh sách phường/xã.
  const matchedInitialWard =
    !provinceTouched && initialProvince && initialWard && wards.length > 0
      ? findWardByName(wards, initialWard)
      : undefined;

  const effectiveWardName = selectedWardName || matchedInitialWard?.name || '';

  // Địa chỉ cũ (từ dữ liệu trước khi đổi sang 2 cấp Tỉnh/Thành → Phường/Xã) vẫn giữ được nếu người dùng chỉ sửa tên/SĐT.
  const isLegacyAddress = Boolean(item && !item.province && item.district);
  const keepLegacyRegion = isLegacyAddress && !effectiveProvinceId;

  const provinceOptions: ComboOption[] = useMemo(
    () => provinces.map((p) => ({ value: p.id, label: p.name })),
    [provinces],
  );
  const wardOptions: ComboOption[] = useMemo(
    () => wards.map((w) => ({ value: w.name, label: w.name })),
    [wards],
  );

  const previewText = formatFullAddress({
    address: detailAddress.trim(),
    ward: keepLegacyRegion ? (item?.ward ?? '') : effectiveWardName,
    district: keepLegacyRegion ? (item?.district ?? '') : '',
    province: keepLegacyRegion ? '' : (selectedProvince?.name ?? ''),
  });

  const write = useWrite(() => {
    const province = keepLegacyRegion ? '' : (selectedProvince?.name ?? '');
    const ward = keepLegacyRegion ? (item?.ward ?? '') : effectiveWardName;
    const district = keepLegacyRegion ? (item?.district ?? '') : '';
    return saveAddress(item?.id, {
      label,
      recipientName,
      recipientPhone,
      address: detailAddress,
      province,
      ward,
      district,
      lat: coords?.lat ?? null,
      lng: coords?.lng ?? null,
      isDefault,
    });
  }, onSaved);
  useEffect(() => onBusy?.(write.isPending), [write.isPending, onBusy]);

  const markDirty = () => onDirtyChange?.(true);

  return (
    <form id={formId} className={styles.form} onSubmit={(event) => write.submit(event, undefined)}>
      <fieldset className={styles.section} aria-labelledby={`${sectionId}-recipient`}>
        <legend id={`${sectionId}-recipient`} className={styles.sectionTitle}>
          Thông tin người nhận
        </legend>

        <div className={styles.labelRow}>
          <Control
            name="label"
            label="Tên gợi nhớ"
            placeholder="Ví dụ: Nhà riêng, Cửa hàng hoa, Văn phòng"
            required
            maxLength={80}
            value={label}
            onChange={(event) => {
              setLabel(event.target.value);
              markDirty();
            }}
            errors={write.fields}
          />
          <div className={styles.presets} role="group" aria-label="Gợi ý tên địa chỉ">
            {LABEL_PRESETS.map((preset) => (
              <button
                key={preset}
                type="button"
                className={styles.presetChip}
                data-active={label.trim() === preset || undefined}
                onClick={() => {
                  setLabel(preset);
                  markDirty();
                }}
              >
                {preset}
              </button>
            ))}
          </div>
        </div>

        <div className={styles.twoCol}>
          <Control
            name="recipientName"
            label="Tên người nhận"
            placeholder="Họ và tên người nhận hoa"
            autoComplete="shipping name"
            required
            minLength={2}
            maxLength={120}
            value={recipientName}
            onChange={(event) => {
              setRecipientName(event.target.value);
              markDirty();
            }}
            errors={write.fields}
          />
          <Control
            name="recipientPhone"
            label="Số điện thoại người nhận"
            placeholder="0912 345 678"
            type="tel"
            autoComplete="shipping tel"
            required
            value={recipientPhone}
            onChange={(event) => {
              setRecipientPhone(event.target.value);
              markDirty();
            }}
            errors={write.fields}
          />
        </div>
      </fieldset>

      <fieldset className={styles.section} aria-labelledby={`${sectionId}-location`}>
        <legend id={`${sectionId}-location`} className={styles.sectionTitle}>
          Khu vực &amp; địa chỉ chi tiết
        </legend>
        <p className={styles.sectionHint}>
          Chọn Tỉnh / Thành phố trước, sau đó chọn Phường / Xã và nhập số nhà, tên đường.
        </p>

        {keepLegacyRegion && item && (
          <p className={styles.legacyNote} role="status">
            Đang lưu theo khu vực cũ: <strong>{item.ward}</strong>, <strong>{item.district}</strong>
            . Bạn có thể giữ nguyên hoặc chọn lại Tỉnh / Thành phố và Phường / Xã mới bên dưới.
          </p>
        )}

        <div className={styles.twoCol}>
          <div className={styles.selectField}>
            <Combobox
              key={`province-${provinces.length > 0 ? 'ready' : 'loading'}-${matchedInitialProvince?.id ?? ''}`}
              name="province"
              label="Tỉnh / Thành phố"
              options={provinceOptions}
              value={effectiveProvinceId}
              limit={50}
              autoComplete="shipping address-level1"
              placeholder={
                provincesQuery.isPending
                  ? 'Đang tải danh sách…'
                  : 'Chọn hoặc gõ tên Tỉnh / Thành phố'
              }
              required={!keepLegacyRegion}
              disabled={provincesQuery.isPending}
              errors={write.fields}
              onValueChange={(nextId) => {
                setProvinceTouched(true);
                setSelectedProvinceId(nextId);
                setSelectedWardName('');
                markDirty();
              }}
            />
          </div>

          <div className={styles.selectField}>
            <Combobox
              key={`ward-${effectiveProvinceId || 'none'}-${matchedInitialWard?.id ?? ''}`}
              name="ward"
              label="Phường / Xã"
              options={wardOptions}
              value={effectiveWardName}
              limit={250}
              autoComplete="shipping address-level3"
              placeholder={
                !effectiveProvinceId
                  ? 'Chọn Tỉnh / Thành phố trước'
                  : wardsQuery.isPending
                    ? 'Đang tải Phường / Xã…'
                    : 'Chọn hoặc gõ tên Phường / Xã'
              }
              hint={
                !effectiveProvinceId && !keepLegacyRegion
                  ? 'Danh sách Phường / Xã sẽ hiện sau khi chọn Tỉnh / Thành phố.'
                  : undefined
              }
              required={!keepLegacyRegion}
              disabled={!effectiveProvinceId || wardsQuery.isPending}
              errors={write.fields}
              onValueChange={(nextWard) => {
                setSelectedWardName(nextWard);
                markDirty();
              }}
            />
          </div>
        </div>

        <Control
          name="address"
          label="Địa chỉ chi tiết (số nhà, ngõ, tên đường)"
          placeholder="Ví dụ: Số 18, ngõ 72, đường Cầu Giấy (hoặc tòa nhà, tầng, căn hộ)"
          autoComplete="shipping address-line1"
          required
          minLength={5}
          maxLength={255}
          value={detailAddress}
          onChange={(event) => {
            setDetailAddress(event.target.value);
            markDirty();
          }}
          errors={write.fields}
        />

        {previewText && (
          <div className={styles.preview} aria-live="polite">
            <Icon name="mapPin" />
            <div>
              <span className={styles.previewLabel}>Địa chỉ nhận hoa</span>
              <strong className={styles.previewValue}>{previewText}</strong>
            </div>
          </div>
        )}
      </fieldset>

      <section className={styles.mapCard} aria-labelledby={`${sectionId}-map`}>
        <div className={styles.mapHeader}>
          <div className={styles.mapHeading}>
            <span className={styles.mapIcon} aria-hidden="true">
              <Icon name="mapPin" />
            </span>
            <div>
              <div className={styles.mapTitleRow}>
                <h3 id={`${sectionId}-map`}>Tọa độ trên bản đồ</h3>
                <span className={styles.optionalTag}>Không bắt buộc</span>
              </div>
              <p className={styles.mapSubtitle}>
                {coords
                  ? `Đã ghim tọa độ ${coords.lat.toFixed(5)}, ${coords.lng.toFixed(5)}`
                  : 'Ghim vị trí chính xác để người giao tìm đúng cổng hoặc ngõ dễ hơn.'}
              </p>
            </div>
          </div>
          <div className={styles.mapHeaderActions}>
            {coords && !mapOpen && (
              <Button
                type="button"
                tone="dangerQuiet"
                onClick={() => {
                  setCoords(null);
                  markDirty();
                }}
              >
                Bỏ ghim
              </Button>
            )}
            <Button
              type="button"
              tone="secondary"
              aria-expanded={mapOpen}
              aria-controls={`${sectionId}-map-panel`}
              onClick={() => setMapOpen((open) => !open)}
            >
              {mapOpen ? 'Thu gọn bản đồ' : coords ? 'Đổi vị trí ghim' : 'Chọn trên bản đồ'}
            </Button>
          </div>
        </div>

        {mapOpen && (
          <div id={`${sectionId}-map-panel`} className={styles.mapPanel}>
            <Suspense fallback={<Loading label="Đang tải bản đồ chọn tọa độ…" />}>
              <DeliveryMapPicker
                lat={coords?.lat ?? null}
                lng={coords?.lng ?? null}
                center={provinceCenter(effectiveProvinceId)}
                onChange={(next) => {
                  setCoords(next);
                  markDirty();
                }}
              />
            </Suspense>
          </div>
        )}
      </section>

      {!forceDefault && (
        <label className={styles.defaultToggle}>
          <input
            type="checkbox"
            name="isDefault"
            checked={isDefault}
            onChange={(event) => {
              setIsDefault(event.target.checked);
              markDirty();
            }}
          />
          <span>Dùng làm địa chỉ giao hàng mặc định</span>
        </label>
      )}

      <Feedback error={write.error} />

      {!formId && (
        <div className={styles.actions}>
          <Button type="submit" busy={write.isPending} disabled={deleting}>
            {submitLabel ?? 'Lưu địa chỉ'}
          </Button>
          {onCancel && (
            <Button type="button" tone="quiet" onClick={onCancel}>
              Hủy
            </Button>
          )}
          {onDelete && (
            <Button
              type="button"
              tone="dangerQuiet"
              onClick={onDelete}
              busy={deleting}
              disabled={write.isPending}
            >
              Xóa địa chỉ
            </Button>
          )}
        </div>
      )}
    </form>
  );
}
