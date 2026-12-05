/**
 * Generates a synthetic repository with a given number of files and lines per file.
 * Every file is full of error handling (try/catch, promise `.catch`, throws and log calls),
 * so every rule has work to do.
 */
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";

interface Template {
  path: (name: string) => string;
  head: (name: string, Name: string) => string;
  member: (index: number, Name: string) => string;
  tail: string;
}

const pascal = (value: string): string => value.charAt(0).toUpperCase() + value.slice(1);

const TEMPLATES: Template[] = [
  {
    path: (n) => `errors/${n}.errors.ts`,
    head: (_n, N) =>
      `export class ${N}Error extends Error {\n  readonly code: string;\n\n  constructor(code: string, message: string, options?: ErrorOptions) {\n    super(message, options);\n    this.code = code;\n  }\n}\n`,
    member: (i, N) =>
      `\nexport class ${N}Failure${i}Error extends ${N}Error {\n  constructor(id: string, cause: unknown) {\n    super("FAILURE_${i}", \`step ${i} failed for \${id}\`, { cause });\n  }\n}\n`,
    tail: "",
  },
  {
    path: (n) => `services/${n}.service.ts`,
    head: (n, N) =>
      `import { ${N}Error } from "../errors/${n}.errors.js";\n\ndeclare const logger: { error(message: string, error: unknown): void; warn(message: string, error: unknown): void };\ndeclare function load(id: string): Promise<string>;\n\nexport class ${N}Service {\n`,
    member: (i, N) =>
      `\n  async step${i}(id: string): Promise<string | null> {\n    try {\n      return await load(id);\n    } catch (error) {\n      if (error instanceof ${N}Error && error.code === "NOT_FOUND") {\n        logger.warn("step ${i}: not found", error);\n        return null;\n      }\n      throw new ${N}Error("STEP_${i}", "step ${i} failed", { cause: error });\n    }\n  }\n`,
    tail: "}\n",
  },
  {
    path: (n) => `clients/${n}.client.ts`,
    head: (_n, N) =>
      `declare const logger: { error(message: string, error: unknown): void };\ndeclare function request(path: string): Promise<unknown>;\n\nexport class ${N}Client {\n`,
    member: (i) =>
      `\n  fetch${i}(id: string): Promise<unknown> {\n    return request(\`/items/${i}/\${id}\`).catch((error: unknown) => {\n      logger.error("fetch ${i} failed", error);\n      throw error;\n    });\n  }\n`,
    tail: "}\n",
  },
  {
    path: (n) => `handlers/${n}.handler.ts`,
    head: () =>
      `declare const logger: { error(message: string, error: unknown): void };\ndeclare function run(step: number): void;\n\n`,
    member: (i) =>
      `export function handle${i}(): number {\n  try {\n    run(${i});\n    return 200;\n  } catch (error) {\n    if (error instanceof RangeError) return 400;\n    logger.error("handler ${i} failed", error);\n    throw error;\n  }\n}\n\n`,
    tail: "",
  },
];

function renderFile(template: Template, name: string, targetLines: number): string {
  const Name = pascal(name);
  let content = template.head(name, Name);
  let index = 0;
  while (content.split("\n").length + template.tail.split("\n").length - 1 < targetLines) {
    content += template.member(index++, Name);
  }
  return content + template.tail;
}

/** Writes `fileCount` files of about `linesPerFile` lines under `<root>/modules/<module>/src`. */
export function generateRepo(root: string, fileCount: number, linesPerFile: number): void {
  rmSync(root, { recursive: true, force: true });
  for (let file = 0; file < fileCount; file++) {
    const template = TEMPLATES[file % TEMPLATES.length]!;
    const entity = `entity${Math.floor(file / TEMPLATES.length)}`;
    const module = `module${Math.floor(file / (TEMPLATES.length * 20))}`;
    const path = join(root, "modules", module, "src", template.path(entity));
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path, renderFile(template, entity, linesPerFile));
  }
}
