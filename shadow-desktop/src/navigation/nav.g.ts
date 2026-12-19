// ============================================================
// Shadow 桌面端导航 —— 由 scripts/gen_nav.mjs 生成
// 请勿手改。改 agent-surface.json 后重新运行：
//     node scripts/gen_nav.mjs
//
// 对话为主：对话是唯一主干，能力收成一块，表达形态是对话的形态。
// ============================================================

import type { LucideIcon } from "lucide-react";
import {
  Activity,
  Box,
  Brain,
  Database,
  Eye,
  FileCode,
  FileText,
  GitBranch,
  LayoutGrid,
  MessageSquare,
  MessageSquareQuote,
  MousePointer,
  Plug,
  Puzzle,
  Radar,
  ScrollText,
  Settings,
  SlidersHorizontal,
  Sparkles,
  Users,
  Workflow,
  Wrench,
} from "lucide-react";

export interface NavItem {
  id: string;
  labelKey: string;
  route: string;
  icon: LucideIcon;
  /** 这一项**还管着**哪些路由（深链别名）—— 侧栏高亮要认它们。 */
  alsoRoutes: string[];
}

export interface NavSection {
  id: string;
  labelKey: string;
  collapsible: boolean;
  items: NavItem[];
}

export interface NavManifest {
  sections: NavSection[];
  footer: NavItem[];
  /** 对话形态 —— 由对话页的形态切换器进入，不是导航项 */
  conversationModes: NavItem[];
}

export const desktopNav: NavManifest = {
  sections: [
    {
      id: "converse",
      labelKey: "nav.section.converse",
      collapsible: false,
      items: [
        { id: "chat", labelKey: "surface.chat", route: "/chat", icon: MessageSquare, alsoRoutes: ["/voice","/conversation"] },
      ],
    },
    {
      id: "work",
      labelKey: "nav.section.work",
      collapsible: false,
      items: [
        { id: "tasks", labelKey: "surface.tasks", route: "/tasks", icon: LayoutGrid, alsoRoutes: [] },
        { id: "group", labelKey: "surface.group", route: "/group", icon: Users, alsoRoutes: [] },
      ],
    },
    {
      id: "capability",
      labelKey: "nav.section.capability",
      collapsible: true,
      items: [
        { id: "providers", labelKey: "surface.providers", route: "/providers", icon: Plug, alsoRoutes: [] },
        { id: "models", labelKey: "surface.models", route: "/models", icon: Box, alsoRoutes: [] },
        { id: "model-defaults", labelKey: "surface.modelSettings", route: "/models/defaults", icon: SlidersHorizontal, alsoRoutes: [] },
        { id: "motion-library", labelKey: "surface.motionLibrary", route: "/motion-library", icon: Activity, alsoRoutes: [] },
        { id: "mcp", labelKey: "surface.mcp", route: "/mcp", icon: Wrench, alsoRoutes: [] },
        { id: "skills", labelKey: "surface.skills", route: "/skills", icon: Sparkles, alsoRoutes: [] },
        { id: "memory", labelKey: "surface.memory", route: "/memory", icon: Database, alsoRoutes: [] },
        { id: "resources", labelKey: "surface.resources", route: "/resources", icon: FileText, alsoRoutes: [] },
        { id: "flows", labelKey: "surface.flows", route: "/flows", icon: Workflow, alsoRoutes: [] },
        { id: "prompt-settings", labelKey: "surface.promptSettings", route: "/prompt-settings", icon: MessageSquareQuote, alsoRoutes: [] },
        { id: "workflow-studio", labelKey: "surface.workflowStudio", route: "/workflow-studio", icon: GitBranch, alsoRoutes: [] },
        { id: "ontology", labelKey: "surface.ontology", route: "/ontology", icon: Puzzle, alsoRoutes: [] },
        { id: "ontology-browser", labelKey: "surface.ontologyBrowser", route: "/ontology-browser", icon: Database, alsoRoutes: [] },
      ],
    },
    {
      id: "more",
      labelKey: "nav.section.more",
      collapsible: true,
      items: [
        { id: "computer-use", labelKey: "surface.computerUse", route: "/computer-use", icon: MousePointer, alsoRoutes: [] },
        { id: "jdm-editor", labelKey: "surface.jdmEditor", route: "/jdm-editor", icon: FileCode, alsoRoutes: [] },
        { id: "previews", labelKey: "surface.previews", route: "/previews", icon: Eye, alsoRoutes: [] },
        { id: "trace", labelKey: "surface.trace", route: "/trace", icon: Activity, alsoRoutes: [] },
        { id: "logs", labelKey: "surface.logs", route: "/logs", icon: ScrollText, alsoRoutes: [] },
        { id: "discovery", labelKey: "surface.discovery", route: "/discovery", icon: Radar, alsoRoutes: [] },
        { id: "encephalon", labelKey: "surface.encephalon", route: "/encephalon", icon: Brain, alsoRoutes: [] },
      ],
    },
  ],
  footer: [
    { id: "settings", labelKey: "surface.settings", route: "/settings", icon: Settings, alsoRoutes: [] },
  ],
  conversationModes: [
    { id: "chat", labelKey: "surface.chat", route: "/chat", icon: MessageSquare, alsoRoutes: ["/voice","/conversation"] },
  ],
};
