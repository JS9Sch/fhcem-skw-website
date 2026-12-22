import { DurableObject } from 'cloudflare:workers';

// One object per signed random session ID; there is no public HTTP endpoint.
export class PreviewSession extends DurableObject {
  async create(expires) {
    if (!Number.isSafeInteger(expires) || expires <= Math.floor(Date.now() / 1000)) {
      throw new Error('Invalid session expiry');
    }
    await this.ctx.storage.put('expires', expires);
    await this.ctx.storage.setAlarm(expires * 1000);
  }

  async active(expires) {
    return expires > Math.floor(Date.now() / 1000) &&
      await this.ctx.storage.get('expires') === expires;
  }

  async revoke() {
    // Await durable deletion before the Worker reports logout success.
    await this.ctx.storage.deleteAll();
    await this.ctx.storage.deleteAlarm();
  }

  // One extra object, named in src/cms.js, keeps the last published content. It is separate
  // from D1, so the public pages stay current while D1 cannot be read.
  async keepCopy(text) { await this.ctx.storage.put('copy', text); }
  async readCopy() { return await this.ctx.storage.get('copy') ?? null; }

  async alarm() {
    await this.ctx.storage.deleteAll();
  }
}
