import { NextRequest, NextResponse } from 'next/server';

export interface ParsedRequest {
  data: Record<string, any>;
  isFormSubmission: boolean;
}

/**
 * Issues HTTP 303 See Other so POST form submissions always redirect as GET.
 */
export function redirectSeeOther(path: string, req: NextRequest): NextResponse {
  return NextResponse.redirect(new URL(path, req.url), { status: 303 });
}

/**
 * Parses either JSON or HTML form bodies uniformly so API routes work
 * seamlessly from client fetch calls and native HTML <form> submissions.
 */
export async function parseRequestBody(req: NextRequest): Promise<ParsedRequest> {
  const contentType = req.headers.get('content-type') || '';

  if (contentType.includes('application/json')) {
    const data = await req.json();
    return { data, isFormSubmission: false };
  }

  if (
    contentType.includes('application/x-www-form-urlencoded') ||
    contentType.includes('multipart/form-data')
  ) {
    const formData = await req.formData();
    const data: Record<string, any> = {};
    for (const [key, value] of formData.entries()) {
      data[key] = typeof value === 'string' ? value : value.name;
    }
    return { data, isFormSubmission: true };
  }

  // Fallback attempt to parse JSON
  try {
    const text = await req.text();
    return { data: text ? JSON.parse(text) : {}, isFormSubmission: false };
  } catch {
    return { data: {}, isFormSubmission: false };
  }
}
