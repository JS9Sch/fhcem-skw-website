// Runs first in `npm run deploy`, on GitHub and here: can this token use the R2 bucket named in
// wrangler.jsonc? If not, it stops with the reason before anything is changed, so the live
// version stays as it is. Read-only; prints no credentials.
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

export async function checkBucket({ token, account, bucket, fetcher = globalThis.fetch }) {
  if (!token || !account) return 'CLOUDFLARE_API_TOKEN and CLOUDFLARE_ACCOUNT_ID are not set.';
  let r, d;
  try { r = await fetcher(`https://api.cloudflare.com/client/v4/accounts/${account}/r2/buckets/${bucket}`, { headers: { Authorization: 'Bearer ' + token } }); d = await r.json(); } catch { return 'Cloudflare could not be reached. Try again.'; }
  if (r.ok && d.success) return null;
  const code = d.errors?.[0]?.code;
  if (code === 10042) return 'R2 is not turned on. In the Cloudflare dashboard open R2 and enable it.';
  if (code === 10006 || r.status === 404) return `The R2 bucket "${bucket}" does not exist. Create it: npx wrangler r2 bucket create ${bucket} --location apac`;
  if (code === 10000 || r.status === 401 || r.status === 403) return 'The Cloudflare token has no R2 permission. Add "Account → Workers R2 Storage → Edit" to it (the same token is a GitHub Actions secret).';
  return `Cloudflare answered ${r.status}${code ? ` (code ${code})` : ''} for the R2 bucket.`;
}
export const bucketName = text => /"bucket_name":\s*"([^"]+)"/.exec(text)?.[1];
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const bucket = bucketName(readFileSync(new URL('../wrangler.jsonc', import.meta.url), 'utf8'));
  const problem = await checkBucket({ token: process.env.CLOUDFLARE_API_TOKEN, account: process.env.CLOUDFLARE_ACCOUNT_ID, bucket });
  if (problem) { console.error('Not deployed. ' + problem); process.exit(1); }
  console.log(`R2 bucket "${bucket}" is ready.`);
}
