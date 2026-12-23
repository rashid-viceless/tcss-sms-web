import { NextResponse } from "next/server";

function normalizePkPhone(raw: string): string {
  const digits = raw.replace(/\D/g, "");
  if (digits.startsWith("92")) return digits;
  if (digits.startsWith("0")) return `92${digits.slice(1)}`;
  return digits;
}

export async function POST(req: Request) {
  try {
    const body = await req.json();
    const phone = normalizePkPhone(String(body.whatsapp_number || ""));

    if (!phone || phone.length < 11) {
      return NextResponse.json(
        { ok: false, error: "Invalid WhatsApp number" },
        { status: 400 }
      );
    }

    const phoneNumberId = process.env.WHATSAPP_PHONE_NUMBER_ID;
    const accessToken = process.env.WHATSAPP_ACCESS_TOKEN;
    const templateName =
      process.env.WHATSAPP_REGISTRATION_TEMPLATE || "registration_confirmation";
    const templateLang = process.env.WHATSAPP_TEMPLATE_LANG || "en";

    if (!phoneNumberId || !accessToken) {
      return NextResponse.json(
        { ok: false, error: "WhatsApp env variables not configured" },
        { status: 500 }
      );
    }

    const res = await fetch(
      `https://graph.facebook.com/v21.0/${phoneNumberId}/messages`,
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${accessToken}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          messaging_product: "whatsapp",
          to: phone,
          type: "template",
          template: {
            name: templateName,
            language: { code: templateLang },
            components: [
              {
                type: "body",
                parameters: [
                  { type: "text", text: String(body.student_name || "") },
                  { type: "text", text: String(body.class_name || "") },
                  { type: "text", text: String(body.slip_number || "") },
                  { type: "text", text: String(body.amount || "") },
                ],
              },
            ],
          },
        }),
      }
    );

    const data = await res.json();
    if (!res.ok) {
      return NextResponse.json({ ok: false, data }, { status: 502 });
    }

    return NextResponse.json({ ok: true, data });
  } catch (err) {
    return NextResponse.json(
      {
        ok: false,
        error: err instanceof Error ? err.message : "WhatsApp notification failed",
      },
      { status: 500 }
    );
  }
}