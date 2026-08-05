# vite-plugin-jotai-debug-label

[![npm version](https://img.shields.io/npm/v/vite-plugin-jotai-debug-label)](https://npmx.dev/package/vite-plugin-jotai-debug-label)
[![npm downloads](https://img.shields.io/npm/dm/vite-plugin-jotai-debug-label)](https://npmx.dev/package/vite-plugin-jotai-debug-label)
[![npm license](https://img.shields.io/npm/l/vite-plugin-jotai-debug-label)](https://npmx.dev/package/vite-plugin-jotai-debug-label)

Vite 插件：为 Jotai atom 自动补充 `debugLabel`，便于在 React DevTools / Jotai DevTools 中按变量名识别状态。

## 功能

- 🏷️ **自动补全 debugLabel** — 源码中所有 `atom()`、`atomWith*()` 声明的变量，自动注入 `.debugLabel = '变量名Atom'`
- 🪝 **自动注入 devtools 挂钩** — 在入口文件最早导入 `jotai-devtools`，确保默认 store 被调试钩子接管
- 📌 **（可选）常驻订阅全部 atom** — `pinAllAtoms: true` 时开发期始终保持全部 atom 挂载，Jotai DevTools 的 Atoms 面板始终显示完整列表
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

### 选项

`jotaiDebugLabelPlugin(options)` 接受以下配置：

| 选项 | 类型 | 默认值 | 说明 |
| --- | --- | --- | --- |
| `pinAllAtoms` | `boolean` | `false` | 开发期常驻订阅全部应用 atom，使 Jotai DevTools 的 Atoms 面板始终显示完整列表 |

#### `pinAllAtoms`

Jotai DevTools 的 Atoms 面板基于 `store.getMountedAtoms()` 展示，只显示**当前被组件订阅（挂载）**的 atom。切换路由导致组件卸载后，对应 atom 会从列表中消失。

开启后，插件会为每个声明 atom 的文件注入常驻订阅代码（仅开发模式），让 atom 始终挂载：

```ts
// vite.config.ts
jotaiDebugLabelPlugin({ pinAllAtoms: true })
```

开发模式下自动转换为：

```ts
export const themeAtom = atomWithStorage("theme", "light")
export const countAtom = atom(0)

if (import.meta.env.DEV) {
  themeAtom.debugLabel = 'themeAtom'
  countAtom.debugLabel = 'countAtom'
}

if (import.meta.env.DEV) {
  void import("jotai/vanilla")
    .then(({ getDefaultStore }) => {
      const store = getDefaultStore()
      ;[themeAtom, countAtom].forEach((atom) => store.sub(atom, () => {}))
    })
    .catch(() => {})
}
```

新增 atom 无需任何额外配置——只要按惯例 `export const xxxAtom = ...` 声明，就会自动进入订阅列表。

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
