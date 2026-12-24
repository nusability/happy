import { defineConfig } from 'vite';
import { viteSingleFile } from 'vite-plugin-singlefile';

// One self-contained index.html: the prototype can be opened, sent or hosted anywhere as is.
export default defineConfig({ plugins: [viteSingleFile()] });
