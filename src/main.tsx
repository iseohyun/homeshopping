/**
 * @file main.tsx
 * @description React 앱 진입점: Common GUI 표준 CSS(tokens/shell/theme-icon) 및 앱 중앙 CSS(app.css)를 순서대로 로드하고 App을 마운트한다.
 */
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './styles/tokens.css';
import './styles/shell.css';
import './styles/theme-icon.css';
import './styles/app.css';
import App from './App';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>
);
