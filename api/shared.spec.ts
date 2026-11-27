import type { HubKey, HubServer, HubTool } from './types';

import { afterEach, describe, expect, it, vi } from 'vitest';

import {
  buildToolOptions,
  enabledMeta,
  formatDateTime,
  formatExpiry,
  isExpired,
  keyStatusMeta,
  requestStatusMeta,
  scopeSplit,
  toolLabel,
  toolTitle,
} from './shared';

function tool(id: string, overrides: Partial<HubTool> = {}): HubTool {
  return {
    auto_approve: false,
    description: '',
    enabled: true,
    granted: true,
    id,
    input_schema: {},
    name: id.replaceAll('-', '_'),
    title: `工具 ${id}`,
    ...overrides,
  };
}

function server(
  name: string,
  tools: HubTool[],
  overrides: Partial<HubServer> = {},
): HubServer {
  return {
    description: '',
    enabled: true,
    endpoint: `https://example.test/${name}`,
    id: `srv-${name}`,
    name,
    slug: name,
    tools,
    ...overrides,
  };
}

function key(toolIds: string[], effective: string[]): HubKey {
  return {
    created_time: '2026-03-11T12:00:00Z',
    effective_tool_ids: effective,
    expire_time: null,
    id: 'key-0001',
    name: '我的 Key',
    owner: null,
    status: 'active',
    tool_ids: toolIds,
  };
}

afterEach(() => {
  vi.useRealTimers();
});

describe('formatDateTime', () => {
  it('空值与非法串都显示破折号，不显示 Invalid Date', () => {
    for (const empty of [null, undefined, ''] as const) {
      expect(formatDateTime(empty)).toBe('—');
    }
    expect(formatDateTime('not-a-date')).toBe('—');
    expect(formatDateTime('2026-13-45T99:99:99')).toBe('—');
  });

  it('合法时间带出年份与时刻（24 小时制）', () => {
    const text = formatDateTime('2026-03-11T12:00:00Z');
    expect(text).not.toBe('—');
    expect(text).toContain('2026');
    // 时分秒用冒号分隔，24 小时制不出现 AM/PM
    expect(text).toMatch(/\d{1,2}:\d{2}/);
    expect(text).not.toMatch(/AM|PM/i);
  });
});

describe('formatExpiry', () => {
  it('没有过期时间＝永久有效', () => {
    expect(formatExpiry(null)).toBe('永久有效');
    expect(formatExpiry(undefined)).toBe('永久有效');
    expect(formatExpiry('')).toBe('永久有效');
  });

  it('有过期时间时按时间格式展示', () => {
    const text = formatExpiry('2026-03-11T12:00:00Z');
    expect(text).not.toBe('永久有效');
    expect(text).not.toBe('—');
    expect(text).toContain('2026');
  });

  it('非法串按时间格式降级为破折号（不是永久有效）', () => {
    expect(formatExpiry('not-a-date')).toBe('—');
  });
});

describe('isExpired', () => {
  it('没有过期时间＝不过期', () => {
    expect(isExpired(null)).toBe(false);
    expect(isExpired('')).toBe(false);
    expect(isExpired(undefined as unknown as string)).toBe(false);
  });

  it('过去＝已过期，未来＝未过期', () => {
    expect(isExpired('2020-01-01T00:00:00Z')).toBe(true);
    expect(isExpired('2999-01-01T00:00:00Z')).toBe(false);
  });

  it('非法串不算过期（NaN 不参与比较）', () => {
    expect(isExpired('not-a-date')).toBe(false);
  });

  it('边界：恰好等于当前时刻算已过期（<= 而非 <）', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-03-11T12:00:00Z'));
    expect(isExpired('2026-03-11T12:00:00Z')).toBe(true);
    expect(isExpired('2026-03-11T12:00:00.001Z')).toBe(false);
    expect(isExpired('2026-03-11T11:59:59.999Z')).toBe(true);
  });
});

describe('toolLabel / toolTitle', () => {
  const servers = [
    server('服务甲', [tool('tool-alpha', { title: '标题甲' })]),
    server('服务乙', [tool('tool-beta', { title: '标题乙' })]),
  ];

  it('命中时给出「服务 / 标题」', () => {
    expect(toolLabel(servers, 'tool-alpha')).toBe('服务甲 / 标题甲');
    expect(toolLabel(servers, 'tool-beta')).toBe('服务乙 / 标题乙');
  });

  it('下架的工具回退到带 id 前 8 位的兜底文案', () => {
    expect(toolLabel(servers, 'abcdefghij')).toBe('已下架工具（abcdefgh…）');
    // 不足 8 位就原样截断
    expect(toolLabel(servers, 'abc')).toBe('已下架工具（abc…）');
    expect(toolLabel([], 'abcdefghij')).toBe('已下架工具（abcdefgh…）');
  });

  it('toolTitle 只给标题，下架时给纯文案', () => {
    expect(toolTitle(servers, 'tool-beta')).toBe('标题乙');
    expect(toolTitle(servers, 'abcdefghij')).toBe('已下架工具');
    expect(toolTitle([], 'x')).toBe('已下架工具');
  });

  it('同一个 id 出现在多个服务时以先出现的服务为准', () => {
    const duplicated = [
      server('服务丙', [tool('shared-id', { title: '先到' })]),
      server('服务丁', [tool('shared-id', { title: '后到' })]),
    ];
    expect(toolLabel(duplicated, 'shared-id')).toBe('服务丙 / 先到');
    expect(toolTitle(duplicated, 'shared-id')).toBe('先到');
  });
});

describe('buildToolOptions', () => {
  const servers = [
    server('服务甲', [
      tool('tool-a', { description: '说明甲', title: '标题甲' }),
      tool('tool-b', { description: '说明乙', title: '标题乙' }),
    ]),
    server('服务乙', [tool('tool-c', { title: '标题丙' })]),
  ];

  it('按服务顺序、工具顺序展开，标签是「标题 (name)」', () => {
    const options = buildToolOptions(servers, () => true);
    expect(options.map((option) => option.id)).toEqual([
      'tool-a',
      'tool-b',
      'tool-c',
    ]);
    expect(options[0]).toEqual({
      description: '说明甲',
      id: 'tool-a',
      label: '标题甲 (tool_a)',
      server: '服务甲',
    });
    expect(options[2]?.server).toBe('服务乙');
  });

  it('eligible 回调按 (tool, server) 过滤', () => {
    const options = buildToolOptions(servers, (item, owner) => {
      return owner.name === '服务甲' && item.id !== 'tool-b';
    });
    expect(options.map((option) => option.id)).toEqual(['tool-a']);
  });

  it('没有合格工具时返回空数组', () => {
    expect(buildToolOptions(servers, () => false)).toEqual([]);
    expect(buildToolOptions([], () => true)).toEqual([]);
  });
});

describe('scopeSplit', () => {
  it('lost 是「已绑定但不在 effective 里」的差集', () => {
    expect(scopeSplit(key(['a', 'b', 'c'], ['a', 'b']))).toEqual({
      lost: ['c'],
      usable: 2,
    });
  });

  it('effective 为空时全部绑定工具都算丢失', () => {
    expect(scopeSplit(key(['a', 'b'], []))).toEqual({
      lost: ['a', 'b'],
      usable: 0,
    });
  });

  it('tool_ids 为空时没有丢失项', () => {
    expect(scopeSplit(key([], []))).toEqual({ lost: [], usable: 0 });
  });

  it('两者相等时没有丢失项', () => {
    expect(scopeSplit(key(['a', 'b'], ['a', 'b']))).toEqual({
      lost: [],
      usable: 2,
    });
  });

  it('effective 里有 tool_ids 没有的 id：不算丢失，但计入可用数', () => {
    // 不该发生（后端保证 effective ⊆ tool_ids），行为定义成：lost 只看绑定集合的差
    expect(scopeSplit(key(['a'], ['a', 'x']))).toEqual({
      lost: [],
      usable: 2,
    });
  });

  it('tool_ids 里有重复 id 时 lost 去重', () => {
    expect(scopeSplit(key(['a', 'a', 'b'], ['a']))).toEqual({
      lost: ['b'],
      usable: 1,
    });
  });
});

describe('状态元数据', () => {
  it('requestStatusMeta 覆盖全部申请状态', () => {
    expect(Object.keys(requestStatusMeta).toSorted()).toEqual([
      'approved',
      'partial',
      'pending',
      'rejected',
    ]);
    expect(requestStatusMeta.approved.tone).toBe('good');
    expect(requestStatusMeta.partial.tone).toBe('warn');
    expect(requestStatusMeta.pending.tone).toBe('warn');
    expect(requestStatusMeta.rejected.tone).toBe('bad');
  });

  it('keyStatusMeta 覆盖全部 Key 状态', () => {
    expect(Object.keys(keyStatusMeta).toSorted()).toEqual([
      'active',
      'disabled',
      'revoked',
    ]);
    expect(keyStatusMeta.active).toEqual({ label: '已启用', tone: 'good' });
    expect(keyStatusMeta.disabled).toEqual({ label: '已停用', tone: 'off' });
    expect(keyStatusMeta.revoked).toEqual({ label: '已撤销', tone: 'bad' });
  });

  it('enabledMeta 区分可用与已停用', () => {
    expect(enabledMeta(true)).toEqual({ label: '可用', tone: 'good' });
    expect(enabledMeta(false)).toEqual({ label: '已停用', tone: 'off' });
  });

});
