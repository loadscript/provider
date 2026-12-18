// React entry point for the @loadscript/provider monitor UI. The stylesheet is
// imported here (standalone app bundle); the App component itself carries no
// style imports so an embedder of the barrel can bring its own skin.
import React from 'react';
import ReactDOM from 'react-dom/client';
import './app.css';
import { App } from './App';

// Mount inside StrictMode so lifecycle mistakes are visible in development.
const root = ReactDOM.createRoot(document.getElementById('root')!);
root.render(
    <React.StrictMode>
        <App />
    </React.StrictMode>
);