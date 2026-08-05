/**
 * vite-plugin-jotai-debug-label
 *
 * Vite 插件：为 Jotai atom 自动补充 debugLabel，便于在 devtools 中按变量名识别状态。
 *
 * 功能：
 * 1. 在入口文件最早注入 `jotai-devtools`，确保默认 store 创建前完成挂钩。
 * 2. 为源码中的 Jotai atom（`atom()`、`atomWith*()` 等）自动补全 `debugLabel`。
 * 3. （可选）`pinAllAtoms`：开发期常驻订阅全部 atom，使 jotai-devtools 的
 *    Atoms 面板始终显示完整列表，而不是只显示当前被组件订阅（挂载）的 atom。
 * 仅在开发模式下启用，避免影响生产构建输出。
 *
 * @example
 * ```ts
 * // vite.config.ts
 * import { defineConfig } from "vite"
 * import { jotaiDebugLabelPlugin } from "vite-plugin-jotai-debug-label"
 *
 * export default defineConfig({
 *   plugins: [jotaiDebugLabelPlugin({ pinAllAtoms: true })],
 * })
 * ```
 */

import type { Plugin } from "vite"

// ---------------------------------------------------------------------------
// 类型
// ---------------------------------------------------------------------------

export interface JotaiDebugLabelOptions {
  /**
   * 开发期常驻订阅全部应用 atom（挂在默认 store 上），使 jotai-devtools 的
   * Atoms 面板始终显示完整列表。默认 false。
   *
   * jotai-devtools 的 Atoms 面板基于 `store.getMountedAtoms()` 展示，只显示当前
   * 被组件订阅（挂载）的 atom；切换路由导致组件卸载后，对应 atom 会从列表消失。
   * 开启后，插件会为每个声明 atom 的文件注入订阅代码，让 atom 始终保持挂载。
   */
  pinAllAtoms?: boolean
}

// ---------------------------------------------------------------------------
// 常量
// ---------------------------------------------------------------------------

/** 匹配 Jotai atom 声明语句开头的正则（函数名之后到左括号之间允许任意嵌套泛型） */
const atomDeclarationStartPattern = /export\s+const\s+([A-Za-z_$][\w$]*Atom)\s*=\s*(?:atomWith\w+|atom)\s*/g

const jotaiDevtoolsImport = `import 'jotai-devtools'`

/**
 * 提取源码中的 Jotai atom 变量名。
 *
 * 先用起始正则定位声明，再手工跳过可选的泛型参数（统计 `<`/`>` 配对直到平衡，
 * 支持 `atomWithStorage<Record<number, ProductType>>(...)` 这类嵌套泛型）与空白，
 * 确认以 `(` 收尾才算完整声明。相比单一正则，泛型深度不再受限。
 */
function extractAtomNames(code: string): string[] {
  const names: string[] = []

  for (const match of code.matchAll(atomDeclarationStartPattern)) {
    const name = match[1]
    let i = (match.index ?? 0) + match[0].length

    // 跳过可选的泛型参数：配对尖括号直到平衡（支持跨行与嵌套）
    if (code[i] === "<") {
      let depth = 0
      for (; i < code.length; i++) {
        if (code[i] === "<") {
          depth++
        } else if (code[i] === ">") {
          depth--
          if (depth === 0) {
            i++
            break
          }
        }
      }
    }

    // 跳过空白（兼容参数跨行的写法）
    while (i < code.length && /\s/.test(code[i])) {
      i++
    }

    if (code[i] === "(") {
      names.push(name)
    }
  }

  return names
}

// ---------------------------------------------------------------------------
// 插件
// ---------------------------------------------------------------------------

/**
 * Vite 插件：为 Jotai atom 自动补充 debugLabel。
 *
 * @param options 插件选项，见 {@link JotaiDebugLabelOptions}
 * @returns Vite 插件实例
 */
export function jotaiDebugLabelPlugin(options: JotaiDebugLabelOptions = {}): Plugin {
  const entryFiles = new Set<string>()

  return {
    name: "vite-plugin-jotai-debug-label",
    enforce: "pre" as const,
    apply: "serve" as const,

    transformIndexHtml(html: string) {
      // 从 HTML 模块脚本中提取实际入口，避免和具体入口路径耦合。
      const moduleScriptPattern = /<script\s+[^>]*type=["']module["'][^>]*src=["']([^"']+)["'][^>]*><\/script>/g

      for (const match of html.matchAll(moduleScriptPattern)) {
        const scriptSrc = match[1]

        if (scriptSrc.startsWith("/src/")) {
          entryFiles.add(scriptSrc.slice(1))
        }
      }

      return html
    },

    transform(code: string, id: string) {
      // 在应用入口最早注入 devtools，确保默认 store 会被调试钩子接管。
      if (Array.from(entryFiles).some((entryFile) => id.endsWith(`/${entryFile}`)) && !code.includes(jotaiDevtoolsImport)) {
        return {
          code: `${jotaiDevtoolsImport}\n${code}`,
          map: null,
        }
      }

      if (!id.includes("/src/") || !/\.(ts|tsx)$/.test(id)) {
        return null
      }

      if (!/\bfrom\s+['"]jotai/.test(code)) {
        return null
      }

      const atomNames = extractAtomNames(code)

      if (atomNames.length === 0) {
        return null
      }

      const missingDebugLabels = atomNames.filter(
        (atomName) => !code.includes(`${atomName}.debugLabel`),
      )
      const shouldPinAllAtoms = options.pinAllAtoms === true

      if (missingDebugLabels.length === 0 && !shouldPinAllAtoms) {
        return null
      }

      let injectedCode = code

      if (missingDebugLabels.length > 0) {
        injectedCode += `\n\nif (import.meta.env.DEV) {\n${missingDebugLabels
          .map((atomName) => `  ${atomName}.debugLabel = '${atomName}'`)
          .join("\n")}\n}\n`
      }

      if (shouldPinAllAtoms) {
        // 常驻订阅本文件声明的 atom，使其在默认 store 中始终保持挂载，
        // jotai-devtools 的 Atoms 面板才能始终显示完整列表。
        injectedCode += `\nif (import.meta.env.DEV) {\n  void import("jotai/vanilla")\n    .then(({ getDefaultStore }) => {\n      const store = getDefaultStore()\n      ;[${atomNames.join(", ")}].forEach((atom) => store.sub(atom, () => {}))\n    })\n    .catch(() => {})\n}\n`
      }

      return {
        code: injectedCode,
        map: null,
      }
    },
  }
}

export default jotaiDebugLabelPlugin
