import React from 'react';
import ReactDOM from 'react-dom/client';
import './index.css';
import './shared/styles/tokens.css';
import { initializeTheme } from './shared/useTheme';
import App from './App';

initializeTheme();

const root = ReactDOM.createRoot(document.getElementById('root'));
root.render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);
