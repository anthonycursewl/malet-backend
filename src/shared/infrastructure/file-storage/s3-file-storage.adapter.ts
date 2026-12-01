import { Injectable, Logger } from '@nestjs/common';
import {
  S3Client,
  PutObjectCommand,
  DeleteObjectCommand,
} from '@aws-sdk/client-s3';
import { ConfigService } from '@nestjs/config';
import { FileStoragePort, UploadFileParams } from './file-storage.port';
import { v4 as uuidv4 } from 'uuid';

@Injectable()
export class S3FileStorageAdapter implements FileStoragePort {
  private s3Client: S3Client;
  private bucketName: string;
  private region: string;
  private endpoint: string | undefined;
  private publicUrl: string | undefined;
  private readonly logger = new Logger(S3FileStorageAdapter.name);

  constructor(private configService: ConfigService) {
    this.region = this.configService.get<string>('AWS_REGION') || 'auto';
    this.bucketName = this.configService.get<string>('AWS_S3_BUCKET_NAME');
    this.endpoint = this.configService.get<string>('AWS_ENDPOINT');
    this.publicUrl = this.configService.get<string>('AWS_PUBLIC_URL');

    const accessKeyId = this.configService.get<string>('AWS_ACCESS_KEY_ID');
    const secretAccessKey = this.configService.get<string>(
      'AWS_SECRET_ACCESS_KEY',
    );

    if (!accessKeyId || !secretAccessKey) {
      this.logger.warn(
        '⚠️ AWS_ACCESS_KEY_ID or AWS_SECRET_ACCESS_KEY is missing in environment variables.',
      );
    }

    this.s3Client = new S3Client({
      region: this.region,
      endpoint: this.endpoint,
      credentials: {
        accessKeyId: accessKeyId || '',
        secretAccessKey: secretAccessKey || '',
      },
    });
  }

  async uploadFile(params: UploadFileParams): Promise<string> {
    const { file, fileName, mimeType, folder = 'uploads' } = params;

    // Generar nombre único para el archivo
    const fileExtension = fileName.split('.').pop();
    const uniqueFileName = `${folder}/${uuidv4()}.${fileExtension}`;

    const command = new PutObjectCommand({
      Bucket: this.bucketName,
      Key: uniqueFileName,
      Body: file,
      ContentType: mimeType,
      // ACL: 'public-read', // Comentado: R2 no siempre soporta ACLs de la misma forma que AWS. Habilitar si es necesario.
    });

    await this.s3Client.send(command);

    // Retornar la URL pública del archivo
    if (this.publicUrl) {
      // Asegurar que no haya doble slash
      const baseUrl = this.publicUrl.endsWith('/')
        ? this.publicUrl.slice(0, -1)
        : this.publicUrl;
      return `${baseUrl}/${uniqueFileName}`;
    }

    // Fallback para AWS S3 estándar
    return `https://${this.bucketName}.s3.${this.region}.amazonaws.com/${uniqueFileName}`;
  }

  async deleteFile(fileUrl: string): Promise<void> {
    if (!fileUrl) return;

    try {
      // Solo se borran objetos de nuestro bucket/CDN. Una URL externa dentro
      // del Markdown no debe traducirse en un `DeleteObject` arbitrario.
      const prefixes: string[] = [];
      if (this.publicUrl) {
        prefixes.push(
          `${this.publicUrl.endsWith('/') ? this.publicUrl : `${this.publicUrl}/`}`,
        );
      }
      prefixes.push(
        `https://${this.bucketName}.s3.${this.region}.amazonaws.com/`,
      );

      const prefix = prefixes.find((value) => fileUrl.startsWith(value));
      if (!prefix) return;

      const key = fileUrl.slice(prefix.length);
      if (!key) return;

      const command = new DeleteObjectCommand({
        Bucket: this.bucketName,
        Key: key,
      });

      await this.s3Client.send(command);
    } catch (error) {
      this.logger.error(
        'Error deleting file from S3: ' +
          (error instanceof Error ? error.message : String(error)),
      );
    }
  }
}
