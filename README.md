# vite-plugin-jotai-debug-label

[![npm version](https://img.shields.io/npm/v/vite-plugin-jotai-debug-label)](https://npmx.dev/package/vite-plugin-jotai-debug-label)
[![npm downloads](https://img.shields.io/npm/dm/vite-plugin-jotai-debug-label)](https://npmx.dev/package/vite-plugin-jotai-debug-label)
[![npm license](https://img.shields.io/npm/l/vite-plugin-jotai-debug-label)](https://npmx.dev/package/vite-plugin-jotai-debug-label)

Vite 插件：为 Jotai atom 自动补充 `debugLabel`，便于在 React DevTools / Jotai DevTools 中按变量名识别状态。

## 功能

- 🏷️ **自动补全 debugLabel** — 源码中所有 `atom()`、`atomWith*()` 声明的变量，自动注入 `.debugLabel = '变量名Atom'`
- 🪝 **自动注入 devtools 挂钩** — 在入口文件最早导入 `jotai-devtools`，确保默认 store 被调试钩子接管
- 🧹 **仅开发模式生效** — `apply: 'serve'`，不影响生产构建输出
- ⚡ **零配置** — 引入即用，自动检测入口文件和 Jotai atom 声明

## 安装

```bash
pnpm add -D vite-plugin-jotai-debug-label
```

## 使用

```ts
// vite.config.ts
import { defineConfig } from "vite"
import { jotaiDebugLabelPlugin } from "vite-plugin-jotai-debug-label"

export default defineConfig({
  plugins: [
    jotaiDebugLabelPlugin(),
    // ... 其他插件
  ],
})
```

### 效果

源码：

```ts
export const countAtom = atom(0)
export const todosAtom = atomWithReducer([], todosReducer)
```

开发模式下自动转换为：

```ts
export const countAtom = atom(0)
export const todosAtom = atomWithReducer([], todosReducer)

if (import.meta.env.DEV) {
  countAtom.debugLabel = 'countAtom'
  todosAtom.debugLabel = 'todosAtom'
}
```

入口文件（如 `src/main.tsx`）自动注入：

```ts
import 'jotai-devtools'
// ...原有入口代码
```

## 前置依赖

- `jotai` — 需要安装并在项目中使用
- `jotai-devtools` — 建议安装（插件自动注入 import，但运行时需存在；不安装时仅 debugLabel 功能仍可用）

## License

MIT
