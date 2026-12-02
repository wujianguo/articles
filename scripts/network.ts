import { lookup } from 'node:dns/promises';
import { isIP } from 'node:net';
import { InputError } from './errors';

export function publicAddress(address: string): boolean {
  if (isIP(address) !== 4) return false;
  const [a = 0, b = 0] = address.split('.').map(Number);
  return !(
    a === 0 ||
    a === 10 ||
    a === 127 ||
    a >= 224 ||
    (a === 169 && b === 254) ||
    (a === 172 && b >= 16 && b <= 31) ||
    (a === 192 && b === 168) ||
    (a === 100 && b >= 64 && b <= 127) ||
    (a === 198 && (b === 18 || b === 19))
  );
}

export async function download(
  input: string,
  limit: number,
): Promise<{ bytes: Buffer; type: string; url: string }> {
  let url = new URL(input);
  for (let redirect = 0; redirect < 6; redirect++) {
    if (
      !['https:', 'http:'].includes(url.protocol) ||
      url.username ||
      url.password ||
      (url.port && !['80', '443'].includes(url.port))
    )
      throw new InputError(
        'Only public HTTP(S) source/media URLs without credentials are supported.',
      );
    const addresses = await lookup(url.hostname, { family: 4, all: true });
    if (
      !addresses.length ||
      addresses.some(({ address }) => !publicAddress(address))
    )
      throw new InputError('Source/media address is not public.');
    const response = await fetch(url, {
      redirect: 'manual',
      signal: AbortSignal.timeout(60000),
    });
    if (response.status >= 300 && response.status < 400) {
      const location = response.headers.get('location');
      await response.body?.cancel();
      if (!location)
        throw new InputError('Source/media redirect has no destination.');
      url = new URL(location, url);
      continue;
    }
    if (!response.ok)
      throw new InputError(
        `Source/media fetch failed (HTTP ${response.status}).`,
      );
    if (Number(response.headers.get('content-length')) > limit) {
      await response.body?.cancel();
      throw new InputError('Source/media exceeds size limit.');
    }
    if (!response.body) throw new InputError('Empty source/media response.');
    const reader = response.body.getReader();
    const parts: Uint8Array[] = [];
    let length = 0;
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      length += value.length;
      if (length > limit) {
        await reader.cancel();
        throw new InputError('Source/media exceeds size limit.');
      }
      parts.push(value);
    }
    return {
      bytes: Buffer.concat(parts),
      type: response.headers.get('content-type')?.split(';')[0]?.trim() ?? '',
      url: url.href,
    };
  }
  throw new InputError('Too many source/media redirects.');
}
