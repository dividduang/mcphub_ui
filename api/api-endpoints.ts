import type { ApiEndpoint } from './types';

/**
 * 平台 API 端点的纯函数：分组、搜索、勾选、禁用态、参数名。
 *
 * 组件只负责收集状态，规则都在这里做完——这些函数有单测，
 * 边界（空目录、同名端点、已授权还要不要再勾）不会散在模板里。
 */

/** 端点选择器的三种场景。 */
export type EndpointPickerMode =
  /** 申请：已授权的不再重复申请。 */
  | 'apply'
  /** 绑定 Key 范围：只有已授权的端点能绑。 */
  | 'bind'
  /** 直授：管理员给别人的授权，启用的端点都能选。 */
  | 'grant';

/** 关键词匹配：路径 / 摘要 / 描述。方法名不进搜索（写全称太长）。 */
export function endpointMatchesKeyword(
  endpoint: ApiEndpoint,
  keyword: string,
): boolean {
  const needle = keyword.trim().toLowerCase();
  if (!needle) return true;
  return `${endpoint.path} ${endpoint.summary} ${endpoint.description}`
    .toLowerCase()
    .includes(needle);
}

/** 关键词过滤端点列表。 */
export function filterEndpointsByKeyword(
  endpoints: ApiEndpoint[],
  keyword: string,
): ApiEndpoint[] {
  if (!keyword.trim()) return endpoints;
  return endpoints.filter((endpoint) =>
    endpointMatchesKeyword(endpoint, keyword),
  );
}

/**
 * 禁用原因：返回 undefined 表示可选。
 * 停用的端点一律不可选；已授权的端点在「申请」场景下不再重复申请。
 */
export function endpointSelectableReason(
  endpoint: ApiEndpoint,
  mode: EndpointPickerMode,
): string | undefined {
  if (!endpoint.enabled) return '已停用';
  if (mode === 'apply' && endpoint.granted) return '已授权';
  if (mode === 'bind' && !endpoint.granted) return '未授权';
  return undefined;
}

/** 全选本组：把本组里可选的端点并进已选（去重，保持原有顺序）。 */
export function selectAllInGroup(
  selected: string[],
  endpoints: ApiEndpoint[],
  mode: EndpointPickerMode,
): string[] {
  const ids = endpoints
    .filter((endpoint) => !endpointSelectableReason(endpoint, mode))
    .map((endpoint) => endpoint.id);
  return [...new Set([...selected, ...ids])];
}

/** 清空本组：把本组的端点从已选里剔掉，其余不动。 */
export function clearGroupFromSelection(
  selected: string[],
  endpoints: ApiEndpoint[],
): string[] {
  const ids = new Set(endpoints.map((endpoint) => endpoint.id));
  return selected.filter((id) => !ids.has(id));
}

/**
 * 参数名列表。
 * 后端把 OpenAPI 的 parameters（path/query）与 requestBody 合并进 input_schema，
 * 这里兼容两种常见形状：parameters 数组（取 name）或 properties 对象（取键）。
 */
export function endpointParamNames(
  inputSchema: Record<string, unknown> | undefined,
): string[] {
  if (!inputSchema) return [];
  const { parameters, properties } = inputSchema;
  if (Array.isArray(parameters)) {
    const names: string[] = [];
    for (const item of parameters) {
      if (item && typeof item === 'object' && 'name' in item) {
        const { name } = item;
        if (name !== null && name !== undefined) names.push(String(name));
      }
    }
    return names;
  }
  if (properties && typeof properties === 'object' && !Array.isArray(properties)) {
    return Object.keys(properties);
  }
  return [];
}

/** 端点的展示名：`METHOD /path`。 */
export function endpointLabel(endpoint: ApiEndpoint): string {
  return `${endpoint.method.toUpperCase()} ${endpoint.path}`;
}
