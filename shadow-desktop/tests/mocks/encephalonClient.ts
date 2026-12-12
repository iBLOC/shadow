import { vi } from 'vitest';

// Global mock for encephalonClient to prevent actual HTTP requests in tests
export const mockEncephalonClient = {
  // Health & Status
  health: vi.fn().mockResolvedValue({ id: 'encephalon-test', status: 'ok' }),
  
  // Agents
  listAgents: vi.fn().mockResolvedValue({
    encephalon: { id: 'encephalon-test', instance_name: 'test', default_agent: 'temporal' },
    agents: [],
  }),
  scanExternalAgents: vi.fn().mockResolvedValue({ scanned_at: new Date().toISOString(), hosts: [], detected: [] }),
  syncExternalAgent: vi.fn().mockResolvedValue(undefined),
  searchAgents: vi.fn().mockResolvedValue({ results: [] }),
  
  // WASM
  listInstalledWasm: vi.fn().mockResolvedValue({ count: 0, entries: [] }),
  installWasm: vi.fn().mockResolvedValue({ name: 'test', version: '0.1.0' }),
  uninstallWasm: vi.fn().mockResolvedValue(undefined),
  
  // MCP
  listMcpServers: vi.fn().mockResolvedValue({ count: 0, servers: [] }),
  getMcpServer: vi.fn().mockResolvedValue(null),
  getMcpServerTools: vi.fn().mockResolvedValue([]),
  createMcpServer: vi.fn().mockResolvedValue({ id: 'test' }),
  deleteMcpServer: vi.fn().mockResolvedValue(undefined),
  startMcpServer: vi.fn().mockResolvedValue(undefined),
  stopMcpServer: vi.fn().mockResolvedValue(undefined),
  bindMcpAgent: vi.fn().mockResolvedValue(undefined),
  unbindMcpAgent: vi.fn().mockResolvedValue(undefined),
  getAgentMcpServers: vi.fn().mockResolvedValue([]),
  getAgentMcpTools: vi.fn().mockResolvedValue([]),
  
  // Conversations
  createConversation: vi.fn().mockResolvedValue({
    id: 'test-conv',
    agent: 'temporal',
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
    history: [],
  }),
  getConversation: vi.fn().mockResolvedValue({
    id: 'test-conv',
    agent: 'temporal',
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
    history: [],
  }),
  listConversations: vi.fn().mockResolvedValue([]),
  archiveConversation: vi.fn().mockResolvedValue({
    id: 'test-conv',
    agent: 'temporal',
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
    history: [],
    archived: true,
  }),
  unarchiveConversation: vi.fn().mockResolvedValue({
    id: 'test-conv',
    agent: 'temporal',
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
    history: [],
    archived: false,
  }),
  deleteConversation: vi.fn().mockResolvedValue({ deleted: true, id: 'test-conv' }),
  sendMessage: vi.fn().mockResolvedValue({
    conversation_id: 'test-conv',
    agent: 'temporal',
    reply: 'test reply',
    state: 'COMPLETED',
    timestamp: Date.now(),
  }),
  
  // Flows
  listFlows: vi.fn().mockResolvedValue([]),
  getFlow: vi.fn().mockResolvedValue(null),
  createFlow: vi.fn().mockResolvedValue({ id: 'test-flow' }),
  updateFlow: vi.fn().mockResolvedValue(undefined),
  deleteFlow: vi.fn().mockResolvedValue(undefined),
  runFlow: vi.fn().mockResolvedValue({ outputs: {} }),
  validateFlow: vi.fn().mockResolvedValue({ valid: true, errors: [] }),
  
  // Agent Description
  generateAgentDescription: vi.fn().mockResolvedValue('A test agent description'),
  
  // Configuration
  setBaseUrl: vi.fn(),
  setApiKey: vi.fn(),
  getBaseUrl: vi.fn().mockReturnValue('http://127.0.0.1:60080'),
};

vi.mock('../../src/lib/encephalonClient', () => ({
  composeSystemPrompt: (custom?: string) => (custom ?? '').trim(),
  encephalonClient: mockEncephalonClient,
  default: mockEncephalonClient,
}));

// Also mock the path relative to src/pages/
vi.mock('../../../src/lib/encephalonClient', () => ({
  composeSystemPrompt: (custom?: string) => (custom ?? '').trim(),
  encephalonClient: mockEncephalonClient,
  default: mockEncephalonClient,
}));

// Mock encephalonStore to use the correct port
vi.mock('../../src/stores/encephalonStore', () => ({
  useEncephalonStore: vi.fn((selector?: any) => {
    const state = {
      status: 'running',
      connection: { baseUrl: 'http://127.0.0.1:60080', apiKey: '' },
      encephalonId: 'encephalon-test',
      defaultAgent: 'temporal',
      lobes: [],
      flows: [],
      lastCheck: null,
      error: null,
      refreshStatus: vi.fn().mockResolvedValue(undefined),
      refreshLobes: vi.fn().mockResolvedValue(undefined),
      refreshFlows: vi.fn().mockResolvedValue(undefined),
      startEncephalon: vi.fn().mockResolvedValue(undefined),
      stopEncephalon: vi.fn().mockResolvedValue(undefined),
      setBaseUrl: vi.fn(),
      setApiKey: vi.fn(),
    };
    return selector ? selector(state) : state;
  }),
}));
