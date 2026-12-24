import React from "react";
import ReactDOM from "react-dom/client";
import App from "./App";
import { AstryxThemeProvider } from "./components/AstryxThemeProvider";
import { ErrorBoundary } from "./components/error/ErrorBoundary";
import { PetSurface } from "./components/pet/PetSurface";
import { isPetWindow } from "./lib/petWindow";
import { installErrorLogBridge } from "./stores/errorLogStore";
import { usePetSettingsStore } from "./stores/petSettingsStore";
import { installGlobalErrorHandlers } from "./lib/errorTriggers";
import { installHttpErrorInterceptor } from "./lib/httpInterceptor";
import "./index.css";
import "./i18n";

installGlobalErrorHandlers();
installHttpErrorInterceptor();
installErrorLogBridge();

// ⚠️ **桌宠设置**（2026-12-25）—— 帧率要落到位：主窗与桌宠窗共用同一份设置，
//    ⇒ ⇒ 启动时问一次 Rust（真相源在那边）⇒ ⇒ 帧泵按设置的帧率跑。
void usePetSettingsStore.getState().load();

// ⚠️ **桌宠那一面不走主界面** —— 桌宠是**贴在桌面上**的小窗
//    ⇒ ⇒ 它**不要**主界面的主题层与底色（那会把一块矩形色块糊在桌面上）
//    ⇒ ⇒ 只画它自己那一块画布。
const petSurface = isPetWindow();

ReactDOM.createRoot(document.getElementById("root") as HTMLElement).render(
  petSurface ? (
    <ErrorBoundary>
      <PetSurface />
    </ErrorBoundary>
  ) : (
    <React.StrictMode>
      <ErrorBoundary>
        {/* astryx 主题层（B1）—— 明暗跟随 themeStore，只有一处真相源。 */}
        <AstryxThemeProvider>
          <App />
        </AstryxThemeProvider>
      </ErrorBoundary>
    </React.StrictMode>
  ),
);
