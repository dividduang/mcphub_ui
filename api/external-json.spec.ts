import type { ExternalFormState, HeaderRow } from './external-json';

import { describe, expect, it } from 'vitest';

import {
  jsonSyntaxError,
  NAME_RE,
  parseExternalJson,
  toJson,
} from './external-json';

function form(overrides: Partial<ExternalFormState> = {}): ExternalFormState {
  return {
    description: '店里的数据库，只读',
    name: 'example_mcp',
    transport: 'http',
    url: 'https://mcp.example.com/svc',
    ...overrides,
  };
}

function rows(...pairs: [string, string][]): HeaderRow[] {
  return pairs.map(([key, value]) => ({ key, value }));
}

describe('toJson', () => {
  it('按 mcpServers 标准形状输出，key 是名称', () => {
    const parsed = JSON.parse(
      toJson(form(), rows(['Authorization', 'Bearer sk-1'])),
    );
    expect(parsed).toEqual({
      mcpServers: {
        example_mcp: {
          headers: { Authorization: 'Bearer sk-1' },
          type: 'http',
          url: 'https://mcp.example.com/svc',
        },
      },
    });
  });

  it('名称为空时给占位 key', () => {
    const parsed = JSON.parse(toJson(form({ name: '' }), []));
    expect(Object.keys(parsed.mcpServers)).toEqual(['my-server']);
  });

  it('名称与 URL 两端空白会去掉，避免和 NAME_RE 打架', () => {
    const parsed = JSON.parse(toJson(form({ name: '  svc-1  ' }), []));
    expect(Object.keys(parsed.mcpServers)).toEqual(['svc-1']);
    expect(parsed.mcpServers['svc-1'].url).toBe(
      'https://mcp.example.com/svc',
    );
  });

  it('请求头名称去空白，名称为空的行丢弃，值原样保留', () => {
    const parsed = JSON.parse(
      toJson(
        form(),
        rows(['  X-Token  ', ' abc '], ['   ', '孤儿值'], ['X-Token', 'dup']),
      ),
    );
    // 同名请求头后者覆盖前者（对象字面量的自然行为）
    expect(parsed.mcpServers.example_mcp.headers).toEqual({
      'X-Token': 'dup',
    });
  });

  it('没有请求头时给出空对象', () => {
    const parsed = JSON.parse(toJson(form(), []));
    expect(parsed.mcpServers.example_mcp.headers).toEqual({});
  });
});

describe('parseExternalJson', () => {
  it('取出名称、地址与请求头', () => {
    const result = parseExternalJson(
      JSON.stringify({
        mcpServers: {
          svc: {
            headers: { Authorization: 'Bearer sk-1' },
            type: 'http',
            url: 'https://example.test/mcp',
          },
        },
      }),
    );
    expect(result).toEqual({
      headers: [{ key: 'Authorization', value: 'Bearer sk-1' }],
      name: 'svc',
      ok: true,
      url: 'https://example.test/mcp',
    });
  });

  it('语法错返回 parse 原因和错误信息', () => {
    const result = parseExternalJson('{ "mcpServers": ');
    expect(result.ok).toBe(false);
    if (result.ok) throw new Error('unreachable');
    expect(result.reason).toBe('parse');
    expect(result.message).toContain('JSON 解析失败');
  });

  it('没有 mcpServers 条目返回 empty 原因', () => {
    for (const text of [
      '{}',
      '{"mcpServers": {}}',
      '{"mcpServers": []}',
      '{"mcpServers": "svc"}',
      '{"mcpServers": 3}',
      '[]',
    ]) {
      const result = parseExternalJson(text);
      expect(result.ok).toBe(false);
      if (result.ok) throw new Error('unreachable');
      expect(result.reason).toBe('empty');
      expect(result.message).toBe('JSON 里没有 mcpServers 条目');
    }
  });

  it('多个条目只取第一个', () => {
    const result = parseExternalJson(
      JSON.stringify({
        mcpServers: {
          first: { url: 'https://first.test/mcp' },
          second: { url: 'https://second.test/mcp' },
        },
      }),
    );
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('unreachable');
    expect(result.name).toBe('first');
    expect(result.url).toBe('https://first.test/mcp');
  });

  it('名称非法时拒绝，不写表单', () => {
    for (const name of ['有中文', 'has space', '斜杠/name', '-abc', 'abc-', '_x_', '.x', 'x.']) {
      const result = parseExternalJson(
        JSON.stringify({ mcpServers: { [name]: { url: 'https://x.test' } } }),
      );
      expect(result.ok).toBe(false);
      if (result.ok) throw new Error('unreachable');
      expect(result.reason).toBe('invalid-name');
      expect(result.message).toBe('标识只能用字母、数字、. _ -，首尾必须是字母或数字（最长 64）');
    }
  });

  it('名称合法（与后端 slug 规则对齐）：中间允许 . _ -', () => {
    const result = parseExternalJson(
      JSON.stringify({ mcpServers: { 'bad.name': { url: 'https://x.test/mcp' } } }),
    );
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('unreachable');
    expect(result.name).toBe('bad.name');
  });

  it('headers 不是对象时当作没有请求头', () => {
    for (const headers of [[], 'x', 3, null, true]) {
      const result = parseExternalJson(
        JSON.stringify({ mcpServers: { svc: { headers, url: 'https://x.test' } } }),
      );
      expect(result.ok).toBe(true);
      if (!result.ok) throw new Error('unreachable');
      expect(result.headers).toEqual([]);
    }
  });

  it('请求头的值不是字符串时转成字符串', () => {
    const result = parseExternalJson(
      JSON.stringify({
        mcpServers: {
          svc: {
            headers: { a: 42, b: true, c: null, d: { k: 1 }, e: ['x'] },
            url: 'https://x.test',
          },
        },
      }),
    );
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('unreachable');
    expect(result.headers).toEqual([
      { key: 'a', value: '42' },
      { key: 'b', value: 'true' },
      { key: 'c', value: '' },
      { key: 'd', value: '{"k":1}' },
      { key: 'e', value: '["x"]' },
    ]);
  });

  it('地址缺失时是空串，数字地址转字符串', () => {
    const missing = parseExternalJson(
      JSON.stringify({ mcpServers: { svc: { headers: {} } } }),
    );
    expect(missing.ok).toBe(true);
    if (!missing.ok) throw new Error('unreachable');
    expect(missing.url).toBe('');

    const numeric = parseExternalJson(
      JSON.stringify({ mcpServers: { svc: { url: 42 } } }),
    );
    expect(numeric.ok).toBe(true);
    if (!numeric.ok) throw new Error('unreachable');
    expect(numeric.url).toBe('42');
  });

  it('表单 → JSON → 表单 能原样回来', () => {
    const original = form({ name: 'svc-1' });
    const headerRows = rows(['Authorization', 'Bearer sk-1']);
    const result = parseExternalJson(toJson(original, headerRows));
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('unreachable');
    expect(result.name).toBe(original.name);
    expect(result.url).toBe(original.url);
    expect(result.headers).toEqual(headerRows);
  });
});

describe('NAME_RE', () => {
  it('只放行字母、数字、- _ .，且首尾必须是字母数字', () => {
    expect(NAME_RE.test('svc-1_A')).toBe(true);
    expect(NAME_RE.test('a.b')).toBe(true);
    expect(NAME_RE.test('')).toBe(false);
    expect(NAME_RE.test('有中文')).toBe(false);
    expect(NAME_RE.test('a b')).toBe(false);
    // 与后端 slug 规则对齐：这些以前能过前端、必撞后端 422
    expect(NAME_RE.test('-abc')).toBe(false);
    expect(NAME_RE.test('abc-')).toBe(false);
    expect(NAME_RE.test('_x_')).toBe(false);
    expect(NAME_RE.test('.x')).toBe(false);
  });
});

describe('jsonSyntaxError', () => {
  it('合法 JSON 没有提示', () => {
    expect(jsonSyntaxError('{"a":1}')).toBe('');
  });

  it('语法错给出提示，语义错不管', () => {
    expect(jsonSyntaxError('{')).toContain('JSON 解析失败');
    // mcpServers 是空的属于语义问题，不在输入框上报
    expect(jsonSyntaxError('{"mcpServers":{}}')).toBe('');
  });
});
