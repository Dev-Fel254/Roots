import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const projectRoot = path.resolve(__dirname, '..', '..', '..');

dotenv.config({ path: path.join(projectRoot, '.env') });

const postgresUrl =
  process.env.DATABASE_URL ||
  process.env.POSTGRES_URL ||
  process.env.POSTGRES_PRISMA_URL ||
  '';

export const env = {
  port: Number(process.env.PORT || 4000),
  nodeEnv: process.env.NODE_ENV || 'development',
  isProd: process.env.NODE_ENV === 'production',
  isVercel: Boolean(process.env.VERCEL),
  sessionSecret:
    process.env.SESSION_SECRET || 'roots-and-branches-dev-session-secret-change-in-prod',
  familyAccessCode: process.env.FAMILY_ACCESS_CODE || 'ROOTS-FAMILY-2026',
  postgresUrl: postgresUrl.startsWith('postgres') ? postgresUrl : '',
  blobToken: process.env.BLOB_READ_WRITE_TOKEN || '',
  blobStoreId: process.env.BLOB_STORE_ID || '',
  databasePath: path.resolve(
    projectRoot,
    process.env.DATABASE_PATH || './data/roots_and_branches.db'
  ),
  uploadDir: path.resolve(projectRoot, process.env.UPLOAD_DIR || './uploads'),
  maxUploadBytes: Number(process.env.MAX_UPLOAD_MB || 15) * 1024 * 1024,
  clientOrigin: process.env.CLIENT_ORIGIN || 'http://localhost:5173',
  projectRoot,
};
