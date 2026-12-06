import { resolve as resolvePath } from "node:path";
import { pathToFileURL } from "node:url";

const projectRoot = process.cwd();
const supportModule = pathToFileURL(
  resolvePath(projectRoot, "src/lib/email-password-management-test-support.mjs")
).href;

export async function resolve(specifier, context, nextResolve) {
  if (specifier === "server-only") {
    return {
      url: "data:text/javascript,export%20default%20undefined;",
      shortCircuit: true,
    };
  }

  if (
    specifier === "next/server" ||
    specifier === "@/lib/auth/authorization-server" ||
    specifier === "@/lib/supabase/admin"
  ) {
    return { url: supportModule, shortCircuit: true };
  }

  if (specifier.startsWith("@/")) {
    const sourcePath = resolvePath(
      projectRoot,
      "src",
      `${specifier.slice(2)}.ts`
    );
    return { url: pathToFileURL(sourcePath).href, shortCircuit: true };
  }

  return nextResolve(specifier, context);
}
