import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import nodemailer from "nodemailer";
import { createPasswordResetEmail, createVerificationEmail } from "../lib/verification-email.js";

test("verification email contains the correct code and inline project images", async () => {
  const email = createVerificationEmail("player@example.test", "012345", "sender@example.test");
  assert.equal(email.from.name, "Mân Đàn.FC");
  assert.equal(email.to, "player@example.test");
  assert.match(email.text, /012345/);
  assert.match(email.text, /10 phút/);
  assert.match(email.html, /012345/);
  assert.match(email.html, /10 phút/);
  assert.deepEqual(email.attachments.map(({ cid }) => cid), ["logo@mandan", "waterfall@mandan", "heading@mandan"]);
  for (const attachment of email.attachments) {
    assert.ok(email.html.includes(`cid:${attachment.cid}`));
  }
  assert.match((await readFile(email.attachments[1].path)).subarray(0, 6).toString(), /^GIF8[79]a$/);
  assert.match((await readFile(email.attachments[2].path)).subarray(0, 6).toString(), /^GIF8[79]a$/);
  assert.match(email.html, /alt="Xác thực tài khoản của bạn"/);

  // Stream transport builds a real MIME message without sending email.
  const transport = nodemailer.createTransport({ streamTransport: true, buffer: true });
  const composed = await transport.sendMail(email);
  const mime = composed.message.toString();
  assert.match(mime, /Content-Type: multipart\/alternative/i);
  assert.match(mime, /Content-Type: multipart\/related/i);
  assert.match(mime, /Content-ID: <logo@mandan>/i);
  assert.match(mime, /Content-ID: <waterfall@mandan>/i);
  assert.match(mime, /Content-ID: <heading@mandan>/i);
  assert.match(mime, /Content-Type: image\/gif/i);
  assert.equal(composed.envelope.to[0], "player@example.test");
});

test("verification email rejects an invalid code", () => {
  assert.throws(() => createVerificationEmail("player@example.test", "<b>wrong</b>", "sender@example.test"));
});

test("password reset email keeps animated waterfall and rejects XSS code", async () => {
  const email = createPasswordResetEmail("player@example.test", "654321", "sender@example.test");
  assert.equal(email.subject, "Mã khôi phục mật khẩu Mân Đàn.FC");
  assert.match(email.text, /654321/);
  assert.match(email.html, /654321/);
  assert.deepEqual(email.attachments.map(({ cid }) => cid), ["logo@mandan", "waterfall@mandan"]);
  assert.equal(email.html.includes("cid:waterfall@mandan"), true);
  assert.equal(email.html.includes("heading@mandan"), false);
  const transport = nodemailer.createTransport({ streamTransport: true, buffer: true });
  const composed = await transport.sendMail(email);
  assert.match(composed.message.toString(), /Content-ID: <logo@mandan>/i);
  assert.match(composed.message.toString(), /Content-ID: <waterfall@mandan>/i);
  assert.throws(() => createPasswordResetEmail("player@example.test", "<script>1</script>", "sender@example.test"));
});

test("management and admin password reset emails use crimson palette with animated waterfall", async () => {
  const ownerMail = createPasswordResetEmail("owner@example.test", "112233", "sender@example.test", {
    management: true,
    role: "owner",
  });
  assert.equal(ownerMail.from.name, "Mân Đàn.FC Quản lý");
  assert.match(ownerMail.subject, /chủ sân/i);
  assert.match(ownerMail.html, /CHỦ SÂN · QUẢN LÝ/);
  assert.match(ownerMail.html, /#4c0519/i);
  assert.match(ownerMail.html, /#be123c/i);
  assert.deepEqual(ownerMail.attachments.map(({ cid }) => cid), ["logo@mandan", "waterfall@mandan"]);
  assert.equal(ownerMail.html.includes("cid:waterfall@mandan"), true);

  const adminMail = createPasswordResetEmail("admin@example.test", "998877", "sender@example.test", {
    management: true,
    role: "admin",
  });
  assert.match(adminMail.subject, /quản trị viên/i);
  assert.match(adminMail.html, /QUẢN TRỊ VIÊN/);
  assert.match(adminMail.html, /MÃ BẢO MẬT QUẢN TRỊ/);
  assert.match(adminMail.html, /998877/);
  assert.deepEqual(adminMail.attachments.map(({ cid }) => cid), ["logo@mandan", "waterfall@mandan"]);
});
