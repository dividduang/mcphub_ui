/**
 * 外部 MCP 服务登记的「表单 ↔ JSON」互转。
 *
 * 纯函数：表单状态、请求头行、JSON 文本三者之间的转换都在这里做完，
 * 组件只负责收集状态。边界（多条 mcpServers、非法名称、headers 不是对象、
 * 值不是字符串）在这里定一次，别散在模板里。
 */

/** 表单里的一行请求头。 */
export interface HeaderRow {
  key: string;
  value: string;
}

/** 表单状态。 */
export interface ExternalFormState {
  description: string;
  name: string;
  transport: string;
  url: string;
}

/**
 * 打开登记 / 编辑弹窗时喂给表单的初始值。
 * 换对象即视为「重置」——表单组件据此清空上一次留下的输入。
 */
export interface ExternalSeed {
  description: string;
  headerNames: string[];
  name: string;
  transport: string;
  url: string;
}

/** 表单校验通过后交给接口的形状。 */
export interface ExternalPayload {
  description: string;
  headers: Record<string, string>;
  name: string;
  transport: string;
  url: string;
}

/**
 * 名称正则：与后端 slug 规则逐字对齐（external_service._SLUG_RE / schema.hub 的
 * CreateExternalServer.slug）——首尾必须字母数字，中间允许 . _ -，最长 64。
 * 前端放行更松的字符只会让用户撞后端 422。
 */
export const NAME_RE = /^[A-Za-z0-9](?:[A-Za-z0-9._-]*[A-Za-z0-9])?$/;

/** 名称最大长度：后端 slug 列 VARCHAR(64)。 */
export const NAME_MAX_LENGTH = 64;

/** 请求头名称正则：HTTP 头名只允许字母、数字和 -。 */
export const HEADER_NAME_RE = /^[A-Za-z0-9-]+$/;

export type ExternalJsonReason = 'empty' | 'invalid-name' | 'parse';

export interface ExternalJsonFailure {
  message: string;
  ok: false;
  reason: ExternalJsonReason;
}

export interface ExternalJsonSuccess {
  headers: HeaderRow[];
  name: string;
  ok: true;
  url: string;
}

export type ExternalJsonResult = ExternalJsonFailure | ExternalJsonSuccess;

/**
 * 标量转字符串。
 * null / undefined 当作空串（字段缺失），对象与数组按 JSON 展开
 * （免得在表单里出现 "[object Object]"）。
 */
function scalarToString(value: unknown): string {
  if (value === null || value === undefined) return '';
  if (typeof value === 'string') return value;
  if (typeof value === 'number' || typeof value === 'boolean') {
    return String(value);
  }
  return JSON.stringify(value) ?? '';
}

/** headers 不是普通对象时当作没有请求头。 */
function readHeaders(headers: unknown): HeaderRow[] {
  if (
    !headers ||
    typeof headers !== 'object' ||
    Array.isArray(headers)
  ) {
    return [];
  }
  return Object.entries(headers).map(([key, value]) => ({
    key,
    value: scalarToString(value),
  }));
}

/**
 * 表单 → JSON：mcpServers 的标准形状，key 就是名称。
 * 名称为空时给个占位 key，让用户先看到整体形状再去改。
 */
export function toJson(
  form: ExternalFormState,
  headerRows: HeaderRow[],
): string {
  return JSON.stringify(
    {
      mcpServers: {
        [form.name.trim() || 'my-server']: {
          type: form.transport,
          url: form.url.trim(),
          headers: Object.fromEntries(
            headerRows
              .filter((row) => row.key.trim())
              .map((row) => [row.key.trim(), row.value]),
          ),
        },
      },
    },
    null,
    2,
  );
}

/**
 * JSON → 表单。
 *
 * - 语法错：reason = 'parse'
 * - 没有 mcpServers 条目（含 mcpServers 不是对象、或对象为空）：reason = 'empty'
 * - 名称不合法：reason = 'invalid-name'，不写表单
 * - mcpServers 有多个条目时只取第一个：登记的是「一个」外部服务
 */
export function parseExternalJson(text: string): ExternalJsonResult {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch (error) {
    return {
      message: `JSON 解析失败：${(error as Error).message}`,
      ok: false,
      reason: 'parse',
    };
  }

  const servers = (parsed as null | undefined | { mcpServers?: unknown })
    ?.mcpServers;
  if (
    !servers ||
    typeof servers !== 'object' ||
    Array.isArray(servers)
  ) {
    return {
      message: 'JSON 里没有 mcpServers 条目',
      ok: false,
      reason: 'empty',
    };
  }

  const entries = Object.entries(servers);
  if (entries.length === 0) {
    return {
      message: 'JSON 里没有 mcpServers 条目',
      ok: false,
      reason: 'empty',
    };
  }

  const [name, config] = entries[0] as [string, Record<string, unknown>];
  if (!NAME_RE.test(name)) {
    return {
      message: '标识只能用字母、数字、. _ -，首尾必须是字母或数字（最长 64）',
      ok: false,
      reason: 'invalid-name',
    };
  }

  return {
    headers: readHeaders(config?.headers),
    name,
    ok: true,
    url: scalarToString(config?.url),
  };
}

/** JSON 模式的实时提示：只报语法错，语义错（名称非法等）在同步时提示。 */
export function jsonSyntaxError(text: string): string {
  try {
    JSON.parse(text);
    return '';
  } catch (error) {
    return `JSON 解析失败：${(error as Error).message}`;
  }
}
