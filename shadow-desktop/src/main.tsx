import React from "react";
import ReactDOM from "react-dom/client";
import App from "./App";
import { AstryxThemeProvider } from "./components/AstryxThemeProvider";
import { ErrorBoundary } from "./components/error/ErrorBoundary";
import { installErrorLogBridge } from "./stores/errorLogStore";
import { installGlobalErrorHandlers } from "./lib/errorTriggers";
import { installHttpErrorInterceptor } from "./lib/httpInterceptor";
import "./index.css";
/* ⚠️ **菜单表面（右键菜单 / 子菜单浮出层）的浮层档阴影** —— 独立文件，
   不进 index.css（那条正被另一条在途改动碰着）⇒ ⇒ 规则见 styles/menu-surface.css。 */
import "./styles/menu-surface.css";
import "./i18n";

installGlobalErrorHandlers();
installHttpErrorInterceptor();
installErrorLogBridge();

ReactDOM.createRoot(document.getElementById("root") as HTMLElement).render(
  <React.StrictMode>
    <ErrorBoundary>
      {/* astryx 主题层（B1）—— 明暗跟随 themeStore，只有一处真相源。 */}
      <AstryxThemeProvider>
        <App />
      </AstryxThemeProvider>
    </ErrorBoundary>
  </React.StrictMode>,
);
