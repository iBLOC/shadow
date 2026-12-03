import { useTranslation } from 'react-i18next';
import { Database } from 'lucide-react';

import { OntologyBrowserSection } from '../components/business/OntologyBrowserSection';

/**
 * **本体浏览器** —— 本体结构 ＋ 数据 ＋ SQL 的**通用**查看面。
 *
 * ⚠️ **这一页不持有任何状态**：三面（结构／数据／查询）都在
 * [OntologyBrowserSection] 里 ⇒ ⇒ 「新建本体」编辑器那一页嵌的是
 * **同一个组件** ⇒ ⇒ 两处永远说同一件事。
 */
export function OntologyBrowserPage() {
  const { t } = useTranslation();
  return (
    <div className="mx-auto flex w-full max-w-5xl flex-col gap-6 p-6">
      <header className="flex flex-col gap-1">
        <h1 className="flex items-center gap-2 text-xl font-semibold">
          <Database className="h-5 w-5" />
          {t('ontology.browser.title')}
        </h1>
        <p className="text-sm text-muted-foreground">
          {t('ontology.browser.subtitle')}
        </p>
      </header>
      <OntologyBrowserSection />
    </div>
  );
}
