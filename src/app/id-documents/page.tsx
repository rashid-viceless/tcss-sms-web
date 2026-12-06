import { connection } from "next/server";
import { redirect } from "next/navigation";
import IdDocumentWorkspace from "./IdDocumentWorkspace";
import { authorizeIdDocumentDesignReader } from "@/lib/id-documents-server";

export default async function IdDocumentsPage() {
  await connection();

  const authorization = await authorizeIdDocumentDesignReader();
  if (authorization.error) {
    redirect(authorization.status === 401 ? "/login" : "/");
  }

  return <IdDocumentWorkspace />;
}
