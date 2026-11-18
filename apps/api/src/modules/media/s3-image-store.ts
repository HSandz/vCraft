import {
  DeleteObjectCommand,
  GetObjectCommand,
  PutObjectCommand,
  S3Client,
} from '@aws-sdk/client-s3';
import type { ObjectStorageConfig } from '../../config.js';
import { IMAGE_VARIANTS, ImageStore, imageKey, type ImageVariant } from './image-store.js';

export class S3ImageStore extends ImageStore {
  private readonly client: S3Client;

  constructor(private readonly config: ObjectStorageConfig) {
    super();
    this.client = new S3Client({
      endpoint: config.endpoint,
      region: config.region,
      credentials: { accessKeyId: config.accessKeyId, secretAccessKey: config.secretAccessKey },
      forcePathStyle: true,
      requestChecksumCalculation: 'WHEN_REQUIRED',
      responseChecksumValidation: 'WHEN_REQUIRED',
    });
  }

  async save(id: string, variant: ImageVariant, data: Buffer): Promise<void> {
    await this.client.send(
      new PutObjectCommand({
        Bucket: this.config.bucket,
        Key: imageKey(id, variant),
        Body: data,
        ContentType: 'image/webp',
      }),
    );
  }

  async read(id: string, variant: ImageVariant): Promise<Buffer | undefined> {
    try {
      const result = await this.client.send(
        new GetObjectCommand({ Bucket: this.config.bucket, Key: imageKey(id, variant) }),
      );
      if (!result.Body) throw new Error('Kho ảnh trả về phản hồi không có nội dung.');
      return Buffer.from(await result.Body.transformToByteArray());
    } catch (error) {
      if (error instanceof Error && error.name === 'NoSuchKey') return undefined;
      throw error;
    }
  }

  async remove(id: string): Promise<void> {
    await Promise.all(
      IMAGE_VARIANTS.map((variant) =>
        this.client.send(
          new DeleteObjectCommand({ Bucket: this.config.bucket, Key: imageKey(id, variant) }),
        ),
      ),
    );
  }
}
