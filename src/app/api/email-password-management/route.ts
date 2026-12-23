import {
  getCredentialDirectory,
  saveCredentials,
} from "@/lib/email-password-management-server";
import { NextResponse } from "next/server";

const noStoreHeaders = {
  "Cache-Control": "private, no-store",
  Vary: "Cookie",
};

function serializeError(error: unknown) {
  if (error instanceof Error) {
    return {
      name: error.name,
      message: error.message,
      cause: error.cause,
    };
  }
  return { error };
}

export async function GET() {
  try {
    return await getCredentialDirectory();
  } catch (error) {
    console.error(
      "Credential management directory request failed.",
      serializeError(error)
    );
    return NextResponse.json(
      { error: "Unable to load parent and teacher records." },
      { status: 500, headers: noStoreHeaders }
    );
  }
}

export async function POST(request: Request) {
  try {
    return await saveCredentials(request);
  } catch (error) {
    console.error(
      "Credential management save request failed.",
      serializeError(error)
    );
    return NextResponse.json(
      { error: "Unable to save credentials." },
      { status: 500, headers: noStoreHeaders }
    );
  }
}