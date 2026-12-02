export function redactPrivateValues(value: string, env = process.env): string {
  const privateValues = [
    env['CODEX_PROVIDER_API_KEY'],
    env['CODEX_PROVIDER_BASE_URL'],
    env['GITHUB_TOKEN'],
    env['GH_TOKEN'],
  ].flatMap((item) => (item?.trim() ? [item.trim()] : []));
  const base = env['CODEX_PROVIDER_BASE_URL'];
  if (base && URL.canParse(base)) privateValues.push(new URL(base).host);
  let result = value;
  for (const item of privateValues.sort((a, b) => b.length - a.length)) {
    result = result.replaceAll(item, '[REDACTED]');
  }
  return result;
}
