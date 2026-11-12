import React from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';

const el = document.getElementById('root');
if (!el) throw new Error('No se encontró el elemento raíz');

createRoot(el).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);
