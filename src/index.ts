/**
 * vite-plugin-jotai-debug-label
 *
 * Vite 插件：为 Jotai atom 自动补充 debugLabel，便于在 devtools 中按变量名识别状态。
 *
 * 功能：
 * 1. 在入口文件最早注入 `jotai-devtools`，确保默认 store 创建前完成挂钩。
 * 2. 为源码中的 Jotai atom（`atom()`、`atomWith*()` 等）自动补全 `debugLabel`。
 * 仅在开发模式下启用，避免影响生产构建输出。
 *
 * @example
 * ```ts
 * // vite.config.ts
 * import { defineConfig } from "vite"
 * import { jotaiDebugLabelPlugin } from "vite-plugin-jotai-debug-label"
 *
 * export default defineConfig({
 *   plugins: [jotaiDebugLabelPlugin()],
 * })
 * ```
 */

import type { Plugin } from "vite"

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
 * @returns Vite 插件实例
 */
export function jotaiDebugLabelPlugin(): Plugin {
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

      if (missingDebugLabels.length === 0) {
        return null
      }

      const injectedCode = `${code}\n\nif (import.meta.env.DEV) {\n${missingDebugLabels
        .map((atomName) => `  ${atomName}.debugLabel = '${atomName}'`)
        .join("\n")}\n}\n`

      return {
        code: injectedCode,
        map: null,
      }
    },
  }
}

export default jotaiDebugLabelPlugin
