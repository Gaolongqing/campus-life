import { defineConfig } from 'vite';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const rootDir = dirname(fileURLToPath(import.meta.url));

/* 多页面入口：每个 HTML 只加载自己模块的 page.js */
const PAGES = [
  'index',
  'login',
  'register',
  'forgot',
  'publish',
  'post',
  'profile',
  'user',
  'discover',
  'admin'
];

export default defineConfig(function ({ command, isPreview }) {
  return {
    /* 开发环境从根路径启动；构建与本地预览使用 GitHub Pages 项目路径（https://<user>.github.io/campus-life/） */
    base: (command === 'build' || isPreview) ? '/campus-life/' : '/',
    publicDir: 'public',
    appType: 'mpa',
    server: {
      port: 5173,
      strictPort: false
    },
    preview: {
      port: 4173
    },
    build: {
      outDir: 'dist',
      emptyOutDir: true,
      rollupOptions: {
        input: Object.fromEntries(
          PAGES.map(function (name) {
            return [name, resolve(rootDir, name + '.html')];
          })
        )
      }
    }
  };
});