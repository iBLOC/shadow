/**
 * B0 尖峰 —— 用 astryx 组件搭一个「Shadow 桌面端外壳」的原型：
 *   · SideNav：四段（对话 / 任务与产出 / 能力 / 更多）＋ 折叠 ＋ 段标题
 *   · Chat 族：ChatLayout / ChatMessage / ChatMessageBubble / ChatComposer / ChatToolCalls
 * 目的只有一个：**证明 astryx 在我们这套工具链上真能构建、真能渲染**。
 */
import { useState } from 'react';
import { SideNav, SideNavSection, SideNavItem, SideNavHeading } from '@astryxdesign/core/SideNav';
import {
  ChatLayout,
  ChatMessage,
  ChatMessageBubble,
  ChatComposer,
  ChatToolCalls,
} from '@astryxdesign/core/Chat';
import { Card } from '@astryxdesign/core/Layout';
import { Button } from '@astryxdesign/core/Button';
import { Heading } from '@astryxdesign/core/Heading';
import { Text } from '@astryxdesign/core/Text';
import { MessageSquare, LayoutGrid, Box, Wrench, Settings } from 'lucide-react';

export function App() {
  const [value, setValue] = useState('');

  return (
    <div style={{ display: 'flex', height: '100vh' }}>
      <SideNav
        header={
          <SideNavHeading
            heading="Shadow"
            superheading="iBLOC"
            subheading="端脑已连接"
          />
        }
        footer={
          <SideNavSection title="账户">
            <SideNavItem label="设置" icon={Settings} href="/settings" />
          </SideNavSection>
        }
      >
        <SideNavSection title="对话与表达">
          <SideNavItem label="对话" icon={MessageSquare} href="/chat" isSelected />
        </SideNavSection>
        <SideNavSection title="任务与产出">
          <SideNavItem label="任务" icon={LayoutGrid} href="/tasks" />
        </SideNavSection>
        <SideNavSection title="能力与资源">
          <SideNavItem label="模型" icon={Box} href="/models" />
          <SideNavItem label="MCP" icon={Wrench} href="/mcp" />
        </SideNavSection>
      </SideNav>

      <main style={{ flex: 1, padding: 24, minWidth: 0 }}>
        <Heading level={1}>对话</Heading>
        <Text type="supporting">
          astryx 0.7.17 · Vite 8 · React 19 · Tailwind 4 —— 这一屏证明：组件能构建、能渲染。
        </Text>

        <div style={{ marginTop: 16, height: 480, border: '1px solid var(--color-border)' }}>
          <ChatLayout
            composer={
              <ChatComposer
                value={value}
                onChange={setValue}
                onSubmit={(v) => {
                  setValue('');
                  console.log('submit', v);
                }}
                placeholder="问点什么…"
                sendButton={
                  <Button variant="primary" label="发送" onClick={() => console.log('send', value)} />
                }
              />
            }
          >
            <ChatMessage sender="user">
              <ChatMessageBubble variant="filled">Shadow 现在是什么样子？</ChatMessageBubble>
            </ChatMessage>
            <ChatMessage sender="assistant" name="影">
              <ChatMessageBubble variant="ghost">
                骨架用 SideNav，话语用 Chat 族 —— 和桌面端现有结构逐项对得上。
              </ChatMessageBubble>
              <ChatToolCalls
                label="3 个工具调用"
                calls={[
                  { name: 'read', status: 'complete', target: 'agent-surface.json', duration: '12ms' },
                  { name: 'grep', status: 'complete', target: 'routes', duration: '4ms' },
                  { name: 'plan', status: 'running', target: 'migration' },
                ]}
              />
            </ChatMessage>
            <Card elevation="low" className="p-4 text-sm bg-surface border border-border rounded-md">
              <Text type="supporting">
                卡片原语：Card / Button / Heading / Text 都在。 —— 这一行还混了
                <code>Tailwind</code> 工具类（p-4 / text-sm / bg-surface / border-border /
                rounded-md），用来证明**astryx 的官方 Tailwind v4 桥接真的生效**。
              </Text>
            </Card>
          </ChatLayout>
        </div>
      </main>
    </div>
  );
}
