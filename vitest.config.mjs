import { existsSync, readdirSync, readFileSync } from "node:fs"
import { basename, resolve } from "node:path"
import { defineConfig } from "vitest/config"

const [nodeMajor] = process.versions.node.split(".").map(Number)
// Node.js v25+ enables Web Storage by default and warns without
// --localstorage-file. Vitest 5 does not inherit root execArgv in
// file/directory projects, so pass --no-webstorage to each project.
const execArgv = nodeMajor >= 25 ? ["--no-webstorage"] : []

const rootDir = import.meta.dirname

const listSubdirs = (dir) =>
  readdirSync(dir, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => resolve(dir, entry.name))

const workspaceDirs = [
  ...listSubdirs(resolve(rootDir, "apps")),
  ...listSubdirs(resolve(rootDir, "packages")),
  ...listSubdirs(resolve(rootDir, "plugins")).flatMap(listSubdirs),
]

const projects = workspaceDirs.map((dir) => {
  const pkgPath = resolve(dir, "package.json")
  const name = existsSync(pkgPath)
    ? JSON.parse(readFileSync(pkgPath, "utf8")).name || basename(dir)
    : basename(dir)
  const viteConfig = resolve(dir, "vite.config.mjs")

  return {
    extends: existsSync(viteConfig) ? viteConfig : false,
    root: dir,
    test: {
      name,
      execArgv,
    },
  }
})

export default defineConfig({
  test: {
    projects,
  },
})
