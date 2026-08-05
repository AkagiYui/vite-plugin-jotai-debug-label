import { describe, expect, it } from "vitest"

import { jotaiDebugLabelPlugin, type JotaiDebugLabelOptions } from "../src/index"

/** 构造一个已注册入口的插件实例，便于直接调用 transform */
function makePlugin(entrySrc = "/src/main.tsx", options?: JotaiDebugLabelOptions) {
  const plugin = jotaiDebugLabelPlugin(options) as ReturnType<typeof jotaiDebugLabelPlugin> & {
    transformIndexHtml: (html: string) => string
    transform: (code: string, id: string) => { code: string; map: null } | null
  }
  plugin.transformIndexHtml(`<html><body><script type="module" src="${entrySrc}"></script></body></html>`)
  return plugin
}

/** 调用 transform 并断言注入结果，返回注入块 */
function injectedLabel(plugin: ReturnType<typeof makePlugin>, code: string, id: string): string | null {
  const result = plugin.transform(code, id)
  if (!result) return null
  const match = result.code.match(/if \(import\.meta\.env\.DEV\) \{([\s\S]*?)\n\}/)
  return match ? match[1] : null
}

describe("jotaiDebugLabelPlugin", () => {
  it("为基础 atom() 注入 debugLabel", () => {
    const plugin = makePlugin()
    const labels = injectedLabel(plugin, 'import { atom } from "jotai"\nexport const countAtom = atom(0)', "/src/stores/count.ts")
    expect(labels).toContain("countAtom.debugLabel = 'countAtom'")
  })

  it("为单层泛型 atom 注入 debugLabel", () => {
    const plugin = makePlugin()
    const labels = injectedLabel(
      plugin,
      'import { atomWithStorage } from "jotai/utils"\nexport const themeAtom = atomWithStorage<string>("theme", "light")',
      "/src/stores/ui.ts",
    )
    expect(labels).toContain("themeAtom.debugLabel = 'themeAtom'")
  })

  it("为嵌套泛型 atom 注入 debugLabel（回归：Record<number, ...>）", () => {
    const plugin = makePlugin()
    const labels = injectedLabel(
      plugin,
      'import { atomWithStorage } from "jotai/utils"\nexport const workOrderProductMapAtom = atomWithStorage<Record<number, ProductType>>("key", {})',
      "/src/stores/ui.ts",
    )
    expect(labels).toContain("workOrderProductMapAtom.debugLabel = 'workOrderProductMapAtom'")
  })

  it("为深层嵌套 + 跨行泛型 atom 注入 debugLabel", () => {
    const plugin = makePlugin()
    const code = [
      'import { atomWithStorage } from "jotai/utils"',
      "export const deepAtom = atomWithStorage<",
      "  Map<string, Array<Record<number, [string, boolean]>>>",
      '>("deep", new Map())',
    ].join("\n")
    const labels = injectedLabel(plugin, code, "/src/stores/nimbus.ts")
    expect(labels).toContain("deepAtom.debugLabel = 'deepAtom'")
  })

  it("同时为多个 atom 注入各自 debugLabel", () => {
    const plugin = makePlugin()
    const code = [
      'import { atomWithStorage } from "jotai/utils"',
      'export const aAtom = atomWithStorage<Record<number, string>>("a", {})',
      'export const bAtom = atomWithStorage<string>("b", "")',
    ].join("\n")
    const labels = injectedLabel(plugin, code, "/src/stores/nimbus.ts")
    expect(labels).toContain("aAtom.debugLabel = 'aAtom'")
    expect(labels).toContain("bAtom.debugLabel = 'bAtom'")
  })

  it("不处理非 atom 声明", () => {
    const plugin = makePlugin()
    const result = plugin.transform('import { atom } from "jotai"\nexport const helper = () => atom(0)', "/src/stores/helper.ts")
    expect(result).toBeNull()
  })

  it("已存在 debugLabel 时不重复注入", () => {
    const plugin = makePlugin()
    const code = 'import { atom } from "jotai"\nexport const fooAtom = atom(0)\nfooAtom.debugLabel = "fooAtom"'
    expect(plugin.transform(code, "/src/stores/foo.ts")).toBeNull()
  })

  it("跳过非 /src/ 文件", () => {
    const plugin = makePlugin()
    expect(plugin.transform('import { atom } from "jotai"\nexport const fooAtom = atom(0)', "/node_modules/pkg/index.ts")).toBeNull()
  })

  it("跳过未导入 jotai 的文件", () => {
    const plugin = makePlugin()
    expect(plugin.transform("export const fooAtom = somethingElse(0)", "/src/stores/foo.ts")).toBeNull()
  })

  it("在入口文件最早注入 jotai-devtools 导入", () => {
    const plugin = makePlugin()
    const result = plugin.transform("import { createRoot } from 'react-dom/client'", "/src/main.tsx")
    expect(result).not.toBeNull()
    expect(result!.code.startsWith("import 'jotai-devtools'")).toBe(true)
  })

  it("入口文件已有 jotai-devtools 导入时不重复注入", () => {
    const plugin = makePlugin()
    const code = "import 'jotai-devtools'\nimport { createRoot } from 'react-dom/client'"
    expect(plugin.transform(code, "/src/main.tsx")).toBeNull()
  })

  describe("pinAllAtoms", () => {
    const code = [
      'import { atomWithStorage } from "jotai/utils"',
      'export const aAtom = atomWithStorage<Record<number, string>>("a", {})',
      'export const bAtom = atomWithStorage<string>("b", "")',
    ].join("\n")

    it("开启后为声明 atom 注入 store.sub 常驻订阅代码", () => {
      const plugin = makePlugin("/src/main.tsx", { pinAllAtoms: true })
      const result = plugin.transform(code, "/src/stores/nimbus.ts")
      expect(result).not.toBeNull()
      expect(result!.code).toContain('import("jotai/vanilla")')
      expect(result!.code).toContain("getDefaultStore()")
      expect(result!.code).toContain("store.sub(atom, () => {})")
    })

    it("所有声明 atom 都会进入订阅列表", () => {
      const plugin = makePlugin("/src/main.tsx", { pinAllAtoms: true })
      const result = plugin.transform(code, "/src/stores/nimbus.ts")
      const m = result!.code.match(/;\[([\s\S]*?)\]\.forEach/)
      expect(m).not.toBeNull()
      const names = m![1].split(",").map((s) => s.trim())
      expect(names).toEqual(["aAtom", "bAtom"])
    })

    it("默认（未开启）不注入订阅代码", () => {
      const plugin = makePlugin()
      const result = plugin.transform(code, "/src/stores/nimbus.ts")
      expect(result).not.toBeNull() // debugLabel 注入仍生效
      expect(result!.code).not.toContain("jotai/vanilla")
      expect(result!.code).not.toContain("store.sub")
    })

    it("不处理非 atom 文件（无订阅注入）", () => {
      const plugin = makePlugin("/src/main.tsx", { pinAllAtoms: true })
      expect(plugin.transform("export const helper = () => 1", "/src/stores/helper.ts")).toBeNull()
    })
  })
})
