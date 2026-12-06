import { existsSync } from "node:fs";
import path from "node:path";

function buildSecurityCodeEmail({
  address,
  code,
  sender,
  subject,
  kicker,
  headingAlt,
  intro,
  useHeadingGif = false,
}) {
  if (!/^\d{6}$/.test(code)) throw new Error("Mã xác thực không hợp lệ.");

  const directory = path.resolve("server/assets/email");
  const logo = { filename: "man-dan-logo.png", path: path.join(directory, "logo.png"), cid: "logo@mandan" };
  const waterfall = { filename: "man-dan-waterfall.gif", path: path.join(directory, "waterfall.gif"), cid: "waterfall@mandan" };
  const heading = { filename: "man-dan-heading.gif", path: path.join(directory, "heading.gif"), cid: "heading@mandan" };
  const candidateImages = useHeadingGif ? [logo, waterfall, heading] : [logo, waterfall];
  const attachments = candidateImages.filter((image) => existsSync(image.path));
  const hasLogo = attachments.includes(logo);
  const hasWaterfall = attachments.includes(waterfall);
  const hasHeading = useHeadingGif && attachments.includes(heading);

  return {
    from: { name: "Mân Đàn.FC", address: sender },
    to: address,
    subject,
    text: `Mân Đàn.FC\n\n${intro}: ${code}\nMã có hiệu lực trong 10 phút.\n\nKhông chia sẻ mã này với người khác. Nếu bạn không yêu cầu mã, hãy bỏ qua email này.`,
    html: `<!doctype html>
<html lang="vi">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${subject}</title>
</head>
<body style="margin:0;padding:0;background-color:#eef5f4;font-family:'Be Vietnam Pro','Segoe UI',Arial,sans-serif;color:#18364a;">
  <div style="display:none;font-size:1px;line-height:1px;color:#eef5f4;max-height:0;max-width:0;opacity:0;overflow:hidden;">Mã của bạn có hiệu lực trong 10 phút.</div>
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-collapse:collapse;background-color:#eef5f4;">
    <tr><td align="center" style="padding:28px 12px;">
      <table role="presentation" width="600" cellpadding="0" cellspacing="0" style="width:100%;max-width:600px;border-collapse:separate;border-spacing:0;background-color:#ffffff;border:1px solid #dce9e7;border-radius:16px;overflow:hidden;">
        <tr><td style="padding:22px 26px;background-color:#103b4d;">
          <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-collapse:collapse;"><tr>
            ${hasLogo ? '<td width="58" style="width:58px;vertical-align:middle;"><img src="cid:logo@mandan" width="46" height="46" alt="" style="display:block;width:46px;height:46px;border:0;border-radius:10px;"></td>' : ""}
            <td style="vertical-align:middle;"><span style="display:block;color:#ffffff;font-size:20px;font-weight:bold;line-height:1.2;">Mân Đàn.FC</span><span style="display:block;margin-top:5px;color:#b9e5da;font-size:12px;line-height:1.3;">Cùng bạn bắt đầu cuộc chơi</span></td>
          </tr></table>
        </td></tr>
        ${hasWaterfall ? '<tr><td style="background-color:#194a46;"><img src="cid:waterfall@mandan" width="600" alt="Thác nước giữa thiên nhiên" style="display:block;width:100%;max-width:600px;height:auto;border:0;"></td></tr>' : ""}
        <tr><td style="padding:30px 28px 32px;">
          <p style="margin:0 0 10px;color:#168b80;font-size:11px;font-weight:bold;letter-spacing:1px;">${kicker}</p>
          <h1 style="margin:0;color:#103449;font-size:25px;line-height:1.25;">${hasHeading ? `<img src="cid:heading@mandan" width="380" height="54" alt="${headingAlt}" style="display:block;width:100%;max-width:380px;height:auto;border:0;">` : headingAlt}</h1>
          <p style="margin:15px 0 20px;color:#526c7a;font-size:15px;line-height:1.65;">${intro}</p>
          <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-collapse:separate;border-spacing:0;background-color:#e9f8f3;border:1px solid #cfebe3;border-radius:12px;"><tr><td align="center" style="padding:20px 10px;">
            <span style="display:block;margin-bottom:7px;color:#38776f;font-size:11px;font-weight:bold;letter-spacing:1px;">MÃ BẢO MẬT</span>
            <strong style="display:block;color:#0b5a55;font-family:'Be Vietnam Pro','Segoe UI',Arial,sans-serif;font-size:32px;line-height:1.3;letter-spacing:7px;">${code}</strong>
          </td></tr></table>
          <p style="margin:16px 0 0;color:#355e69;font-size:14px;line-height:1.6;"><strong>Mã có hiệu lực trong 10 phút.</strong></p>
          <p style="margin:15px 0 0;color:#6b808a;font-size:13px;line-height:1.6;">Không chia sẻ mã với người khác. Nếu bạn không yêu cầu mã, hãy bỏ qua email này.</p>
        </td></tr>
      </table>
      <p style="margin:18px 0 0;color:#7c9196;font-size:12px;line-height:1.5;">Mân Đàn.FC · Đặt sân thể thao dễ dàng hơn</p>
    </td></tr>
  </table>
</body>
</html>`,
    attachments,
  };
}

export function createVerificationEmail(address, code, sender) {
  return buildSecurityCodeEmail({
    address,
    code,
    sender,
    subject: "Mã xác thực tài khoản Mân Đàn.FC",
    kicker: "XÁC THỰC TÀI KHOẢN",
    headingAlt: "Xác thực tài khoản của bạn",
    intro: "Xin chào bạn, hãy nhập mã dưới đây trên Mân Đàn.FC để xác thực tài khoản:",
    useHeadingGif: true,
  });
}

export function createPasswordResetEmail(address, code, sender) {
  return buildSecurityCodeEmail({
    address,
    code,
    sender,
    subject: "Mã khôi phục mật khẩu Mân Đàn.FC",
    kicker: "KHÔI PHỤC MẬT KHẨU",
    headingAlt: "Đặt lại mật khẩu của bạn",
    intro: "Xin chào bạn, hãy nhập mã dưới đây trên Mân Đàn.FC để đặt lại mật khẩu mới:",
  });
}
