/**
 * Interpolates {{variable}} placeholders in versioned AgreementTemplate content.
 */
export function renderAgreementTemplate(
  templateContent: string,
  variables: Record<string, string | number>
): string {
  let rendered = templateContent;
  for (const [key, value] of Object.entries(variables)) {
    const regex = new RegExp(`\\{\\{\\s*${key}\\s*\\}\\}`, 'gi');
    rendered = rendered.replace(regex, String(value));
  }
  return rendered;
}
