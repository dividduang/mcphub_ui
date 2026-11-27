import type {
  ApiKeyRow,
  HubKey,
  HubServer,
  HubTool,
  KeyStatus,
  RequestStatus,
  ToolOption,
} from './types';

/**
 * 状态只用「一个 6px 方块 + 等宽文字」表达，不用彩色 pill。
 * tone 决定方块颜色：语义色只保留 good / warn / bad / off 四种。
 */
export type Tone = 'bad' | 'good' | 'off' | 'warn';

export const requestStatusMeta: Record<
  RequestStatus,
  { label: string; tone: Tone }
> = {
  approved: { label: '已授予', tone: 'good' },
  partial: { label: '部分授予', tone: 'warn' },
  pending: { label: '待处理', tone: 'warn' },
  rejected: { label: '已拒绝', tone: 'bad' },
};

export const keyStatusMeta: Record<KeyStatus, { label: string; tone: Tone }> = {
  active: { label: '已启用', tone: 'good' },
  disabled: { label: '已停用', tone: 'off' },
  revoked: { label: '已撤销', tone: 'bad' },
};

/** 服务 / 工具可用性。 */
export const enabledMeta = (enabled: boolean) =>
  enabled
    ? { label: '可用', tone: 'good' as Tone }
    : { label: '已停用', tone: 'off' as Tone };

/** 二元开关的读数：同一个形状，标签由调用方给（自动通过 / 需审批、已授权 / 未授权）。 */
export const flagMeta = (
  on: boolean,
  onLabel: string,
  offLabel: string,
): { label: string; tone: Tone } =>
  on ? { label: onLabel, tone: 'good' } : { label: offLabel, tone: 'off' };

/** 全站唯一的时间格式，tabular-nums 由使用方负责。 */
export function formatDateTime(value: null | string | undefined) {
  if (!value) return '—';
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return '—';
  return date.toLocaleString('zh-CN', { hour12: false });
}

export function formatExpiry(value: null | string | undefined) {
  return value ? formatDateTime(value) : '永久有效';
}

export function isExpired(value: null | string) {
  return !!value && new Date(value).getTime() <= Date.now();
}

/** 工具的展示名：`服务名 / 工具标题`；行已不在目录里时给一个可读的降级文案。 */
export function toolLabel(servers: HubServer[], id: string) {
  for (const server of servers) {
    const tool = server.tools.find((item) => item.id === id);
    if (tool) return `${server.name} / ${tool.title}`;
  }
  return `已下架工具（${id.slice(0, 8)}…）`;
}

export function toolTitle(servers: HubServer[], id: string) {
  for (const server of servers) {
    const tool = server.tools.find((item) => item.id === id);
    if (tool) return tool.title;
  }
  return '已下架工具';
}

/**
 * 工具选择器的选项：遍历目录里的本地工具行，按 eligible 过滤。
 * eligible 由调用方决定——申请时是「未授权且启用」，授权时是「未授权」，
 * 已授权 / 已停用 / 服务停用的工具不进列表（原因由调用方写进 reason）。
 */
export function buildToolOptions(
  servers: HubServer[],
  eligible: (tool: HubTool, server: HubServer) => boolean,
): ToolOption[] {
  return servers.flatMap((server) =>
    server.tools
      .filter((tool) => eligible(tool, server))
      .map((tool) => ({
        description: tool.description,
        id: tool.id,
        label: `${tool.title} (${tool.name})`,
        server: server.name,
      })),
  );
}

/** Key 的实际可用范围 = 绑定 ∩ 已授权 ∩ 启用。三者的差集就是要展示给用户看的东西。 */
export function scopeSplit(key: HubKey): { lost: string[]; usable: number } {
  const bound = new Set(key.tool_ids);
  const effective = new Set(key.effective_tool_ids);
  return {
    lost: [...bound].filter((id) => !effective.has(id)),
    usable: key.effective_tool_ids.length,
  };
}

/** 平台 API 的 Key：范围数的是端点，语义与工具侧一样。 */
export function apiScopeSplit(key: ApiKeyRow): {
  lost: string[];
  usable: number;
} {
  const bound = new Set(key.endpoint_ids);
  const effective = new Set(key.effective_endpoint_ids);
  return {
    lost: [...bound].filter((id) => !effective.has(id)),
    usable: key.effective_endpoint_ids.length,
  };
}
