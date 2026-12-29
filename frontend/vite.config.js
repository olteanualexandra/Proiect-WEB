import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  server: {
    // Cookie-ul de sesiune este same-origin: browserul vorbeste cu Vite, Vite cu API-ul.
    proxy: {
      '/api': 'http://localhost:3000'
    }
  }
});
