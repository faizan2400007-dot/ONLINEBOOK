import { createClient } from '@supabase/supabase-js';
import fs from 'node:fs/promises';
import path from 'node:path';
import { createHash } from 'node:crypto';

const url = process.env.SUPABASE_URL;
const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
const outRoot = path.resolve(process.env.BACKUP_DIR || 'supabase-backup');
if (!url || !key) throw new Error('Set SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY locally. Never commit or share them.');
const supabase = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
const buckets = ['chat-media', 'music'];
const PAGE_SIZE = 1000;
const manifest = { createdAt: new Date().toISOString(), projectUrl: url, buckets: {} };

function safeObjectPath(objectPath) {
  const parts = objectPath.split('/');
  if (!objectPath || parts.some((part) => !part || part === '.' || part === '..' || part.includes('\\'))) {
    throw new Error(`Unsafe Storage object path returned by API: ${JSON.stringify(objectPath)}`);
  }
  return parts;
}

async function listAll(bucket, prefix = '') {
  const all = [];
  for (let offset = 0; ; offset += PAGE_SIZE) {
    const { data, error } = await supabase.storage.from(bucket).list(prefix, {
      limit: PAGE_SIZE,
      offset,
      sortBy: { column: 'name', order: 'asc' },
    });
    if (error) throw new Error(`List failed for ${bucket}/${prefix}: ${error.message}`);
    const page = data ?? [];
    all.push(...page);
    if (page.length < PAGE_SIZE) break;
  }
  return all;
}

async function walk(bucket, prefix = '') {
  const entries = await listAll(bucket, prefix);
  for (const item of entries) {
    const objectPath = prefix ? `${prefix}/${item.name}` : item.name;
    if (item.id == null) {
      await walk(bucket, objectPath);
      continue;
    }

    const parts = safeObjectPath(objectPath);
    const { data: blob, error } = await supabase.storage.from(bucket).download(objectPath);
    if (error) throw new Error(`Download failed for ${bucket}/${objectPath}: ${error.message}`);
    const bytes = Buffer.from(await blob.arrayBuffer());
    const dest = path.join(outRoot, 'storage', bucket, ...parts);
    await fs.mkdir(path.dirname(dest), { recursive: true });
    await fs.writeFile(dest, bytes, { flag: 'wx' });

    const sha256 = createHash('sha256').update(bytes).digest('hex');
    manifest.buckets[bucket].objects.push({
      path: objectPath,
      bytes: bytes.length,
      contentType: blob.type || item.metadata?.mimetype || null,
      updatedAt: item.updated_at || null,
      lastAccessedAt: item.last_accessed_at || null,
      eTag: item.metadata?.eTag || item.metadata?.etag || null,
      sha256,
    });
    manifest.buckets[bucket].totalBytes += bytes.length;
    console.log(`Saved ${bucket}/${objectPath} (${bytes.length} bytes)`);
  }
}

await fs.mkdir(outRoot, { recursive: true });
for (const bucket of buckets) {
  manifest.buckets[bucket] = { objects: [], totalBytes: 0 };
  const { data, error } = await supabase.storage.getBucket(bucket);
  if (error) throw new Error(`Cannot inspect bucket ${bucket}: ${error.message}`);
  if (!data) throw new Error(`Bucket not found: ${bucket}`);
  await walk(bucket);
}

const manifestPath = path.join(outRoot, 'storage-manifest.json');
await fs.writeFile(manifestPath, JSON.stringify(manifest, null, 2), { flag: 'wx' });
console.log(`Storage export complete: ${manifestPath}`);
for (const [bucket, info] of Object.entries(manifest.buckets)) {
  console.log(`${bucket}: ${info.objects.length} objects, ${info.totalBytes} bytes`);
}
