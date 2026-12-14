import React from 'react';
import ReactDOM from 'react-dom/client';
import { App } from './App';
import { SpatialHost } from './components/SpatialHost';
import './styles.css';

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <SpatialHost>
      <App />
    </SpatialHost>
  </React.StrictMode>
);
