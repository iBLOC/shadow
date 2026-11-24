import { beforeEach, describe, expect, it, vi, afterEach } from 'vitest';

/**
 * 本体（ontology）客户端的端点契约测试。
 *
 * 这些断言锁的是**线上的真实契约**，不是我们自己想象的形状 —— 改之前先对着
 * `hippocampus-server/src/handlers_ontology.rs` 核一遍：
 *
 * - `POST /api/ontology/{tenant}/templates`  body `{ package: TemplatePackage }`
 *   ⇒ 回 `{ entity, created }`（201＝新建，200＝已存在且逐字相同）
 * - `GET  /api/ontology/{tenant}/templates`   ⇒ `TemplateSummary[]`
 * - `GET  /api/ontology/{tenant}/templates/{id}[?version=N]` ⇒ `TemplatePackage`
 * - `POST /api/ontology/{tenant}/templates/{id}/dry-run` body `{ tables }`
 *   ⇒ `DryRunReport`（**什么都不写**）
 * - `POST /api/ontology/{tenant}/templates/{id}/ingest` body `{ tables }`
 *   ⇒ `PackageIngestOutcome`（**这一发会真的写事实** ⇒ ⇒ 界面必须两段式确认**）
 *
 * ⚠️ 这一面走**端脑透传** ⇒ ⇒ URL 前缀是 `/hippocampus` ⇒ ⇒ 拼错前缀 ⇒ ⇒
 * 端脑回 404 ⇒ ⇒ 看起来像「本体面没实现」。
 */
const mockFetch = vi.fn();

beforeEach(() => {
  vi.stubGlobal('fetch', mockFetch);
  vi.clearAllMocks();
});
afterEach(() => {
  vi.unstubAllGlobals();
});

const jsonResponse = (data: unknown, status = 200) => ({
  ok: status >= 200 && status < 300,
  status,
  statusText: 'OK',
  json: () => Promise.resolve(data),
  text: () => Promise.resolve(JSON.stringify(data)),
});

/** 一份线上的模板包（camelCase；glossary 是对象）。 */
const wirePackage = {
  id: 'my_ontology',
  version: 1,
  ontology: {
    classes: [{ id: 'Thing', label: 'Thing' }],
    relationTypes: [],
    attributeTypes: [{ id: 'title', datatype: 'string' }],
  },
  tables: [
    {
      table: 'items',
      template: {
        class: 'Thing',
        keyColumn: 'id',
        attributes: [{ column: 'name', name: 'title' }],
        relations: [],
      },
    },
  ],
  glossary: { '口径': '同一口径' },
};

describe('ontologyClient', () => {
  beforeEach(() => {
    vi.resetModules();
    localStorage.clear();
  });

  it('列表走 GET /hippocampus/api/ontology/{tenant}/templates', async () => {
    mockFetch.mockResolvedValue(jsonResponse([{ id: 'my_ontology', version: 1, tables: 1, classes: 1, glossary: 1 }]));
    const { ontologyClient } = await import('../ontologyClient');
    ontologyClient.setTenantId('t1');

    const list = await ontologyClient.listTemplates();

    const [url] = mockFetch.mock.calls[0];
    expect(url).toContain('/hippocampus/api/ontology/t1/templates');
    expect(list[0].id).toBe('my_ontology');
  });

  it('保存走 POST 同端点，body 是 { package }', async () => {
    mockFetch.mockResolvedValue(jsonResponse({ entity: '模板:my_ontology@1', created: true }, 201));
    const { ontologyClient } = await import('../ontologyClient');
    ontologyClient.setTenantId('t1');

    const outcome = await ontologyClient.saveTemplate(wirePackage as never);

    const [url, init] = mockFetch.mock.calls[0];
    expect(url).toContain('/hippocampus/api/ontology/t1/templates');
    expect(init.method).toBe('POST');
    expect(JSON.parse(init.body as string)).toEqual({ package: wirePackage });
    expect(outcome.created).toBe(true);
  });

  it('试运行走 .../dry-run，body 是 { tables }', async () => {
    mockFetch.mockResolvedValue(
      jsonResponse({
        templateId: 'my_ontology',
        version: 1,
        tables: [],
        totalWouldAdd: 3,
        totalWouldSkipDuplicates: 0,
        totalWouldSkipOutranked: 0,
        unresolvedRelations: [],
      })
    );
    const { ontologyClient } = await import('../ontologyClient');
    ontologyClient.setTenantId('t1');

    const report = await ontologyClient.dryRunTemplate('my_ontology', [
      { name: 'items', headers: ['id', 'name'], rows: [['1', 'a']] },
    ]);

    const [url, init] = mockFetch.mock.calls[0];
    expect(url).toContain('/hippocampus/api/ontology/t1/templates/my_ontology/dry-run');
    expect(JSON.parse(init.body as string)).toEqual({
      tables: [{ name: 'items', headers: ['id', 'name'], rows: [['1', 'a']] }],
    });
    expect(report.totalWouldAdd).toBe(3);
  });

  it('摄取走 .../ingest，body 是 { tables } —— 这一发会真的写事实', async () => {
    mockFetch.mockResolvedValue(
      jsonResponse({
        templateId: 'my_ontology',
        version: 1,
        schemaEntries: 2,
        tables: [
          {
            report: {
              entities: 1,
              triples: 2,
              classAssertions: 1,
              attributes: 1,
              relations: 0,
              skippedRows: 0,
              skippedEmpty: 0,
              relationTargets: [],
              observedDatatypes: { title: 'string' },
            },
            added: 2,
            duplicatesSkipped: 0,
            outrankedSkipped: 0,
            superseded: [],
            schema: { classes: [], relationTypes: [], attributeTypes: [] },
          },
        ],
      })
    );
    const { ontologyClient } = await import('../ontologyClient');
    ontologyClient.setTenantId('t1');

    const outcome = await ontologyClient.ingestTemplatePackage('my_ontology', [
      { name: 'items', headers: ['id', 'name'], rows: [['1', 'a']] },
    ]);

    const [url, init] = mockFetch.mock.calls[0];
    expect(url).toContain('/hippocampus/api/ontology/t1/templates/my_ontology/ingest');
    expect(init.method).toBe('POST');
    expect(JSON.parse(init.body as string)).toEqual({
      tables: [{ name: 'items', headers: ['id', 'name'], rows: [['1', 'a']] }],
    });
    expect(outcome.schemaEntries).toBe(2);
    expect(outcome.tables[0].added).toBe(2);
    expect(outcome.tables[0].report.triples).toBe(2);
  });

  it('从表格推断走端脑自己的面（**不带** /hippocampus 前缀）', async () => {
    mockFetch.mockResolvedValue(
      jsonResponse({
        result: {
          templateId: 'my_ontology',
          version: 1,
          wrote: false,
          package: wirePackage,
        },
      })
    );
    const { ontologyClient } = await import('../ontologyClient');
    ontologyClient.setTenantId('t1');

    const pkg = await ontologyClient.inferTemplatePackage({
      name: 'rows.xlsx',
      mediaType:
        'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      base64: 'UEsDBA==',
    });

    const [url, init] = mockFetch.mock.calls[0];
    expect(url).toContain('/api/telencephalon/data/task');
    // ⚠️ `/hippocampus` 是**海马体**那一面的前缀 ⇒ ⇒ 打端脑自己的面带上它
    // ⇒ ⇒ 404 ⇒ ⇒ 看着像「这条路没实现」。
    expect(url).not.toContain('/hippocampus');
    expect(init.method).toBe('POST');
    const body = JSON.parse(init.body as string);
    expect(body.inferOnly).toBe(true);
    expect(body.dataBase64).toBe('UEsDBA==');
    expect(body.fileName).toBe('rows.xlsx');
    expect(body.tenant).toBe('t1');
    expect(pkg.id).toBe('my_ontology');
  });

  it('直接摄取走端脑那条路，body 带 defaultMap（**不建模板包**）', async () => {
    // ⚠️ 「模板包不是必要的，没有模板包也应该支持用户任意格式的表格」⇒ ⇒
    // 这一格**不要求**先有模板包 ⇒ ⇒ 服务端按写死的规则推导映射 ⇒ ⇒
    // body 里带的是 `defaultMap` ⇒ ⇒ **不是** `inferOnly`（那一路不写事实）。
    mockFetch.mockResolvedValue(
      jsonResponse({
        result: {
          templateId: 'rows',
          version: 1,
          wrote: true,
          package: {
            id: 'rows',
            version: 1,
            tables: [
              {
                table: 'Sheet1',
                template: {
                  class: 'Sheet1',
                  keyColumn: '编号',
                  attributes: [{ column: '名称', name: '名称' }],
                  relations: [],
                },
              },
            ],
            glossary: {},
          },
          direct: [
            {
              report: {
                entities: 1,
                triples: 2,
                classAssertions: 1,
                attributes: 1,
                relations: 0,
                skippedRows: 0,
                skippedEmpty: 0,
              },
              added: 2,
              duplicatesSkipped: 0,
              outrankedSkipped: 0,
            },
          ],
        },
      })
    );
    const { ontologyClient } = await import('../ontologyClient');
    ontologyClient.setTenantId('t1');

    const outcome = await ontologyClient.ingestSpreadsheetDirect({
      name: 'rows.xlsx',
      mediaType:
        'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      base64: 'UEsDBA==',
    });

    const [url, init] = mockFetch.mock.calls[0];
    expect(url).toContain('/api/telencephalon/data/task');
    expect(url).not.toContain('/hippocampus');
    const body = JSON.parse(init.body as string);
    expect(body.defaultMap).toBe(true);
    expect(body.inferOnly).toBeUndefined();
    expect(body.tenant).toBe('t1');
    // ⚠️ 回执里带**逐表的账** ＋ **推导出来的映射**（界面照抄给人看）。
    expect(outcome.tables[0].added).toBe(2);
    expect(outcome.package?.tables[0].template.class).toBe('Sheet1');
    expect(outcome.package?.tables[0].template.keyColumn).toBe('编号');
  });

  it('直接摄取：回执里没有 direct ⇒ ⇒ 当场报错（不悄悄给一份空账）', async () => {
    mockFetch.mockResolvedValue(jsonResponse({ result: { wrote: true } }));
    const { ontologyClient } = await import('../ontologyClient');
    ontologyClient.setTenantId('t1');

    await expect(
      ontologyClient.ingestSpreadsheetDirect({
        name: 'rows.xlsx',
        mediaType: 'application/octet-stream',
        base64: 'UEsDBA==',
      })
    ).rejects.toThrow(/没有回直接摄取的账/);
  });

  it('回执里没有包 ⇒ ⇒ 当场报错（不悄悄给一份空模板）', async () => {
    mockFetch.mockResolvedValue(jsonResponse({ result: { wrote: false } }));
    const { ontologyClient } = await import('../ontologyClient');
    ontologyClient.setTenantId('t1');

    await expect(
      ontologyClient.inferTemplatePackage({
        name: 'rows.xlsx',
        mediaType: 'application/octet-stream',
        base64: 'UEsDBA==',
      })
    ).rejects.toThrow(/没有回推断出来的模板包/);
  });

  it('没有租户就当场报错 —— 不编一个 default', async () => {
    const { ontologyClient } = await import('../ontologyClient');
    ontologyClient.setTenantId(null);

    await expect(ontologyClient.listTemplates()).rejects.toThrow(/租户/);
    expect(mockFetch).not.toHaveBeenCalled();
  });

  it('服务端回的不是 JSON 时，把那句话原样说出来', async () => {
    mockFetch.mockResolvedValue({
      ok: true,
      status: 200,
      statusText: 'OK',
      json: () => Promise.reject(new Error('boom')),
      text: () => Promise.resolve('Storage error: lance scan stream'),
    });
    const { ontologyClient } = await import('../ontologyClient');
    ontologyClient.setTenantId('t1');

    await expect(ontologyClient.listTemplates()).rejects.toThrow(/Storage error/);
  });
});
