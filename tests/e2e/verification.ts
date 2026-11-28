import { expect, type APIRequestContext } from '@playwright/test';

const mailpit = `http://127.0.0.1:${process.env.MAILPIT_HTTP_PORT || '8025'}`;

export async function verificationLink(request: APIRequestContext, email: string) {
  let id: string | undefined;
  await expect
    .poll(
      async () => {
        const result = await request.get(
          `${mailpit}/api/v1/search?query=${encodeURIComponent(`to:${email}`)}`,
        );
        const { messages } = (await result.json()) as {
          messages?: { ID: string; Subject: string }[];
        };
        id = messages?.find(({ Subject }) => Subject === 'Xác minh email tài khoản vBloom')?.ID;
        return id;
      },
      { timeout: 15_000 },
    )
    .toBeTruthy();
  const { Text } = (await (await request.get(`${mailpit}/api/v1/message/${id}`)).json()) as {
    Text: string;
  };
  return Text.match(/https?:\/\/\S+/)![0];
}

export async function verifyBuyer(request: APIRequestContext, email: string) {
  const url = new URL(await verificationLink(request, email));
  const token = new URLSearchParams(url.hash.slice(1)).get('token');
  const result = await request.post('/api/auth/verify-email/confirm', {
    headers: { 'X-vCraft-Request': '1' },
    data: { token },
  });
  expect(result.status()).toBe(204);
}
