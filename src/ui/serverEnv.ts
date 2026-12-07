/** 当前页面所在环境：由 hostname 推导，切服重载后自动变化，不写死。 */
export type ServerEnv = 'test' | 'prod' | 'custom';

export function serverEnvOf(hostname: string): ServerEnv {
  const host = (hostname || '').toLowerCase();
  if (host === 'roco-toolbox.pages.dev') return 'prod';
  if (host === 'roco-toolbox-downloads.pages.dev') return 'prod';
  // 测试站 / 旧 internal 别名 / Pages 预览域（hash 子域）都算内测。
  // 用后缀判断，避免把测试站域名再写死一份进正式构建产物。
  if (host.endsWith('.roco-toolbox.pages.dev')) return 'test';
  return 'custom';
}
