import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { viteSingleFile } from 'vite-plugin-singlefile';

// The build is one self-contained HTML file so it can be embedded in the Python app.
export default defineConfig({ plugins: [react(), tailwindcss(), viteSingleFile()] });
