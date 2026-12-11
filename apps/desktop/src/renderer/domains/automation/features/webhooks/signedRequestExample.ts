/**
 * A shell command that sends one signed request to a webhook. The secret is left for the reader to fill in, so a
 * copied example never carries it.
 */
export function signedRequestExample(url: string): string {
  return [
    "secret='<webhook secret>'",
    `body='{"type":"build.failed","branch":"main"}'`,
    `signature=$(printf '%s' "$body" | openssl dgst -sha256 -hmac "$secret" | sed 's/^.* //')`,
    `curl -X POST '${url}' \\`,
    "  -H 'Content-Type: application/json' \\",
    `  -H "X-Yishan-Signature-256: sha256=$signature" \\`,
    `  -H "X-Yishan-Delivery: $(uuidgen)" \\`,
    `  --data-binary "$body"`,
  ].join("\n");
}
