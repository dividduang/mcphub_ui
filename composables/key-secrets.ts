/**
 * 一次性密钥的内存登记簿。
 *
 * 后端只留密钥的 sha256（auth_service.secret_digest），明文仅在创建响应里出现一次——
 * 关掉「密钥已创建」弹窗后就再也取不回来。所以这里能存住的，只有「本次会话里刚创建
 * 的那几把」。用途是让接入配置能自动填上真密钥，省得用户手抄。
 *
 * 只放内存：不写 localStorage、不进 URL、不打日志；刷新页面即失效。
 */
const secrets = new Map<string, string>();

/** 登记一把 Key 的明文。空 id / 空 secret 不记。 */
export function rememberKeySecret(keyId: string, secret: string): void {
  if (!keyId || !secret) return;
  secrets.set(keyId, secret);
}

/** 取一把 Key 的明文；不是本次会话创建的、或已丢失，都返回 undefined。 */
export function getKeySecret(keyId: string): string | undefined {
  return secrets.get(keyId);
}

/** 删掉一把 Key 的明文（撤销 / 删除时调用）。 */
export function forgetKeySecret(keyId: string): void {
  secrets.delete(keyId);
}
