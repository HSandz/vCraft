import type { DataSource } from 'typeorm';
import { VillageLandmark } from '../../modules/village-map/landmark.entity.js';
import type { LandmarkKind } from '../../modules/village-map/landmark.entity.js';

/**
 * Điểm chung của làng cho bộ demo (QT-BD-10). Tọa độ và giờ là ước lượng quanh tâm làng hoa Tây Tựu,
 * KHÔNG phải vị trí khảo sát thực địa: các điểm mang cờ `isDemo` để giao diện ghi rõ cần kiểm chứng với
 * thực tế (QĐ-15). Chạy lại không tạo trùng (khớp theo tên và cờ demo).
 */
const DEMO_LANDMARKS: {
  name: string;
  kind: LandmarkKind;
  description: string;
  lat: number;
  lng: number;
  hours: string | null;
}[] = [
  {
    name: 'Chợ hoa đêm Tây Tựu',
    kind: 'market',
    description:
      'Chợ họp về đêm, nơi các nhà vườn đưa hoa cắt cành ra bán buôn cho người mua từ trong và ngoài làng.',
    lat: 21.0756,
    lng: 105.7372,
    hours: 'Khoảng 21:00 đến 05:00 sáng hôm sau',
  },
  {
    name: 'Đình làng Tây Tựu',
    kind: 'temple',
    description:
      'Ngôi đình của làng, nơi tổ chức lễ hội và các dịp sinh hoạt chung của người dân trồng hoa.',
    lat: 21.0652,
    lng: 105.7228,
    hours: null,
  },
  {
    name: 'Bãi đỗ xe khu vườn',
    kind: 'parking',
    description:
      'Bãi giữ xe cho khách tham quan và xe chở hoa, gần cụm vườn mở cửa đón khách ở trung tâm làng.',
    lat: 21.0712,
    lng: 105.7305,
    hours: 'Cả ngày',
  },
];

export async function seedLandmarks(
  dataSource: DataSource,
  log: (message: string) => void,
): Promise<number> {
  const repo = dataSource.getRepository(VillageLandmark);
  let created = 0;
  for (const item of DEMO_LANDMARKS) {
    if (await repo.existsBy({ name: item.name, isDemo: true })) continue;
    await repo.save(repo.create({ ...item, status: 'visible', isDemo: true, outsideArea: false }));
    created++;
  }
  log(`Điểm chung của làng (minh họa, cần kiểm chứng): thêm ${created}/${DEMO_LANDMARKS.length}.`);
  return created;
}
