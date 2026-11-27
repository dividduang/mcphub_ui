import type { ApiEndpoint } from './types';

import { describe, expect, it } from 'vitest';

import {
  clearGroupFromSelection,
  endpointLabel,
  endpointMatchesKeyword,
  endpointParamNames,
  endpointSelectableReason,
  filterEndpointsByKeyword,
  selectAllInGroup,
} from './api-endpoints';

function endpoint(
  id: string,
  overrides: Partial<ApiEndpoint> = {},
): ApiEndpoint {
  return {
    deprecated: false,
    description: '',
    enabled: true,
    granted: false,
    id,
    input_schema: {},
    method: 'get',
    path: `/api/v1/x/${id}`,
    summary: '',
    tag: '默认',
    ...overrides,
  };
}

describe('关键词搜索', () => {
  const endpoints = [
    endpoint('a', {
      description: '分页查成员',
      path: '/api/v1/sys/users',
      summary: '成员列表',
    }),
    endpoint('b', { path: '/api/v1/sys/menus', summary: '菜单树' }),
  ];

  it('匹配路径 / 摘要 / 描述', () => {
    expect(endpointMatchesKeyword(endpoints[0]!, 'users')).toBe(true);
    expect(endpointMatchesKeyword(endpoints[0]!, '成员')).toBe(true);
    expect(endpointMatchesKeyword(endpoints[0]!, '分页')).toBe(true);
    expect(endpointMatchesKeyword(endpoints[1]!, '菜单')).toBe(true);
  });

  it('不命中时为空，大小写与两端空白不敏感', () => {
    expect(endpointMatchesKeyword(endpoints[0]!, 'nope')).toBe(false);
    expect(endpointMatchesKeyword(endpoints[1]!, '  MENU ')).toBe(true);
  });

  it('空关键词保留全部', () => {
    expect(filterEndpointsByKeyword(endpoints, '')).toHaveLength(2);
    expect(filterEndpointsByKeyword(endpoints, '   ')).toHaveLength(2);
    expect(filterEndpointsByKeyword(endpoints, '菜单')).toHaveLength(1);
  });
});

describe('endpointSelectableReason', () => {
  it('停用的端点一律不可选', () => {
    expect(
      endpointSelectableReason(endpoint('a', { enabled: false }), 'apply'),
    ).toBe('已停用');
    expect(
      endpointSelectableReason(endpoint('a', { enabled: false }), 'bind'),
    ).toBe('已停用');
    expect(
      endpointSelectableReason(endpoint('a', { enabled: false }), 'grant'),
    ).toBe('已停用');
  });

  it('申请场景不重复申请已授权的端点', () => {
    expect(
      endpointSelectableReason(endpoint('a', { granted: true }), 'apply'),
    ).toBe('已授权');
    expect(
      endpointSelectableReason(endpoint('a', { granted: true }), 'bind'),
    ).toBeUndefined();
  });

  it('绑定场景只能绑已授权的端点', () => {
    expect(endpointSelectableReason(endpoint('a'), 'bind')).toBe('未授权');
    expect(endpointSelectableReason(endpoint('a'), 'apply')).toBeUndefined();
    expect(endpointSelectableReason(endpoint('a'), 'grant')).toBeUndefined();
  });
});

describe('全选 / 清空本组', () => {
  const group = [
    endpoint('a'),
    endpoint('b', { granted: true }),
    endpoint('c', { enabled: false }),
  ];

  it('全选只并入可选的端点，且去重', () => {
    expect(selectAllInGroup([], group, 'apply')).toEqual(['a']);
    expect(selectAllInGroup(['a'], group, 'apply')).toEqual(['a']);
    expect(selectAllInGroup(['x'], group, 'grant')).toEqual(['x', 'a', 'b']);
  });

  it('清空只剔掉本组的端点，其余保留', () => {
    expect(clearGroupFromSelection(['x', 'a', 'b'], group)).toEqual(['x']);
    expect(clearGroupFromSelection([], group)).toEqual([]);
  });
});

describe('endpointParamNames', () => {
  it('OpenAPI parameters 形状取 name', () => {
    expect(
      endpointParamNames({
        parameters: [{ name: 'page' }, { name: 'size' }, { in: 'query' }],
      }),
    ).toEqual(['page', 'size']);
  });

  it('JSON Schema properties 形状取键', () => {
    expect(endpointParamNames({ properties: { a: {}, b: {} } })).toEqual([
      'a',
      'b',
    ]);
  });

  it('认不出形状时是空数组', () => {
    expect(endpointParamNames(undefined)).toEqual([]);
    expect(endpointParamNames({})).toEqual([]);
    expect(endpointParamNames({ parameters: 'x' })).toEqual([]);
  });
});

describe('endpointLabel', () => {
  it('方法大写 + 路径', () => {
    expect(
      endpointLabel(endpoint('a', { method: 'post', path: '/api/v1/x' })),
    ).toBe('POST /api/v1/x');
  });
});
