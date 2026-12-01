/** 界面和 /api/ai 共用错误码。原始错误信息用于诊断。 */
export type AiErrorCode =
  /** 没配 key、provider 不认识、baseUrl 缺失。改配置才能好 */
  | "CONFIG_MISSING"
  /** provider 返回 4xx（鉴权失败、模型名不存在、余额不足）。重试没有意义 */
  | "PROVIDER_REJECTED"
  /** 429 / 5xx / 网络不通。重试过了仍然不行 */
  | "PROVIDER_UNAVAILABLE"
  /** The model did not finish within the request's time budget. */
  | "PROVIDER_TIMEOUT"
  /** 传进来的 AiDecisionRequest 形状不对。只可能来自 HTTP 边界的外部输入 */
  | "BAD_REQUEST"
  /** 公开部署要求先登录 */
  | "AUTH_REQUIRED"
  /** 远程模型局必须先创建服务端对局 session */
  | "GAME_SESSION_REQUIRED"
  /** 账号没有可用对局额度 */
  | "QUOTA_EXHAUSTED"
  /** 单局模型调用次数已经达到上限 */
  | "AI_CALL_LIMIT";

export class AiError extends Error {
  constructor(
    message: string,
    readonly code: AiErrorCode,
    readonly context?: Record<string, unknown>,
  ) {
    super(message);
    this.name = "AiError";
  }
}
