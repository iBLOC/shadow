import { create } from 'zustand';
import { safeInvoke } from '../lib/tauriSafe';
import type { AcpAgentEntry, AcpDispatchOutcome } from '../types';

interface AcpState {
  /** 可派活的外部编码 agent（**stdio 子进程**形态 ⇒ 没有端口）。 */
  agents: AcpAgentEntry[];
  isLoading: boolean;
  error: string | null;
  lastOutcome: AcpDispatchOutcome | null;
  fetchAgents: () => Promise<void>;
  dispatchTask: (agentId: string, task: string) => Promise<AcpDispatchOutcome>;
}

export const useAcpStore = create<AcpState>()((set) => ({
  agents: [],
  isLoading: false,
  error: null,
  lastOutcome: null,
  fetchAgents: async () => {
    set({ isLoading: true, error: null });
    try {
      const agents = await safeInvoke<AcpAgentEntry[]>('acp_list_agents');
      set({ agents: agents ?? [], isLoading: false });
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Failed to fetch ACP agents';
      console.error('Failed to fetch ACP agents:', error);
      set({ isLoading: false, error: message });
    }
  },
  dispatchTask: async (agentId: string, task: string): Promise<AcpDispatchOutcome> => {
    set({ isLoading: true, error: null });
    try {
      const outcome = await safeInvoke<AcpDispatchOutcome>('acp_dispatch_task', {
        agentId,
        task,
      });
      if (!outcome) throw new Error('acp_dispatch_task returned null');
      set({ lastOutcome: outcome, isLoading: false });
      return outcome;
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Failed to dispatch task';
      console.error('Failed to dispatch ACP task:', error);
      set({ isLoading: false, error: message });
      throw error;
    }
  },
}));
