import { getCredentialDirectory, saveCredentials } from "@/lib/email-password-management-server";
import { NextResponse } from "next/server";

const noStoreHeaders = {
  "Cache-Control": "private, no-store",
  Vary: "Cookie",
};

export async function GET() {
  try {
    return await getCredentialDirectory();
  } catch {
    console.error("Credential management directory request failed.");
    return NextResponse.json(
      { error: "Unable to load parent and teacher records." },
      { status: 500, headers: noStoreHeaders }
    );
  }
}

export async function POST(request: Request) {
  try {
    return await saveCredentials(request);
  } catch {
    console.error("Credential management save request failed.");
    return NextResponse.json(
      { error: "Unable to save credentials." },
      { status: 500, headers: noStoreHeaders }
    );
  }
}
