import { existsSync, readFileSync } from "node:fs";
import path from "node:path";

const EMAIL_ASSETS_DIR = path.resolve("server/assets/email");
const ASSET_CACHE = new Map();

function loadCachedAttachment(filename, assetFile, cid) {
  const filePath = path.join(EMAIL_ASSETS_DIR, assetFile);
  if (!ASSET_CACHE.has(cid)) {
    ASSET_CACHE.set(
      cid,
      existsSync(filePath)
        ? { filename, path: filePath, content: readFileSync(filePath), cid }
        : null,
    );
  }
  return ASSET_CACHE.get(cid);
}

const CUSTOMER_THEME = {
  outerBg: "#eef5f4",
  cardBorder: "#dce9e7",
  topStripe: "",
  headerBg: "#103b4d",
  headerGradient: "linear-gradient(135deg, #0d3345 0%, #103b4d 60%, #145864 100%)",
  brandSub: "Cùng bạn bắt đầu cuộc chơi",
  brandSubColor: "#b9e5da",
  roleBadge: "",
  waterfallBg: "#194a46",
  kickerColor: "#168b80",
  headingColor: "#103449",
  introColor: "#526c7a",
  codeBoxBg: "#e9f8f3",
  codeBoxBorder: "#cfebe3",
  codeLabel: "MÃ BẢO MẬT",
  codeLabelColor: "#38776f",
  codeColor: "#0b5a55",
  validColor: "#355e69",
  noteBg: "",
  noteBorder: "",
  noteColor: "#6b808a",
  footerText: "Mân Đàn.FC · Đặt sân thể thao dễ dàng hơn",
  footerColor: "#7c9196",
  textColor: "#18364a",
};

function getManagementTheme(role) {
  const isAdmin = role === "admin";
  return {
    outerBg: "#fdf2f4",
    cardBorder: "#f4cfd6",
    topStripe: "linear-gradient(90deg, #881337 0%, #e11d48 52%, #f97316 100%)",
    headerBg: "#4c0519",
    headerGradient: "linear-gradient(135deg, #2b0613 0%, #7a102e 55%, #be123c 100%)",
    brandSub: "Cổng quản lý & vận hành sân thể thao",
    brandSubColor: "#fecdd3",
    roleBadge: isAdmin ? "QUẢN TRỊ VIÊN" : "CHỦ SÂN · QUẢN LÝ",
    waterfallBg: "#3a0818",
    kickerColor: "#be123c",
    headingColor: "#3b0718",
    introColor: "#6a424f",
    codeBoxBg: "#fff1f3",
    codeBoxBorder: "#fecdd3",
    codeLabel: isAdmin ? "MÃ BẢO MẬT QUẢN TRỊ" : "MÃ BẢO MẬT QUẢN LÝ",
    codeLabelColor: "#be123c",
    codeColor: "#881337",
    validColor: "#6b1b32",
    noteBg: "#fff8f8",
    noteBorder: "#f9dde2",
    noteColor: "#7e505e",
    footerText: "Mân Đàn.FC · Khu vực quản lý chủ sân & quản trị viên",
    footerColor: "#9c6d7a",
    textColor: "#3b0718",
  };
}

function buildSecurityCodeEmail({
  address,
  code,
  sender,
  subject,
  kicker,
  headingAlt,
  intro,
  useWaterfallGif = true,
  useHeadingGif = false,
  management = false,
  role = "customer",
  confirmationUrl = "",
}) {
  let safeConfirmationUrl = "";
  if (confirmationUrl) {
    let url;
    try { url = new URL(confirmationUrl); } catch { throw new Error("Đường dẫn xác thực không hợp lệ."); }
    const allowedProtocol = url.protocol === "https:" ||
      (url.protocol === "http:" && ["localhost", "127.0.0.1"].includes(url.hostname));
    if (!allowedProtocol || url.username || url.password || url.pathname !== "/google/verify" || url.search ||
        !/^#token=[A-Za-z0-9_-]{43}$/.test(url.hash)) throw new Error("Đường dẫn xác thực không hợp lệ.");
    safeConfirmationUrl = url.href;
  } else if (!/^\d{6}$/.test(code)) throw new Error("Mã xác thực không hợp lệ.");

  const isManagement = Boolean(management || role === "owner" || role === "admin");
  const theme = isManagement ? getManagementTheme(role) : CUSTOMER_THEME;

  const logo = loadCachedAttachment("man-dan-logo.png", "logo.png", "logo@mandan");
  const waterfall = useWaterfallGif
    ? loadCachedAttachment("man-dan-waterfall.gif", "waterfall.gif", "waterfall@mandan")
    : null;
  const heading = useHeadingGif && !isManagement
    ? loadCachedAttachment("man-dan-heading.gif", "heading.gif", "heading@mandan")
    : null;
  const attachments = [logo, waterfall, heading].filter(Boolean);
  const hasLogo = Boolean(logo);
  const hasWaterfall = Boolean(waterfall);
  const hasHeading = Boolean(heading);

  return {
    from: { name: isManagement ? "Mân Đàn.FC Quản lý" : "Mân Đàn.FC", address: sender },
    to: address,
    subject,
    priority: "high",
    text: safeConfirmationUrl
      ? `Mân Đàn.FC\n\n${intro}\nXác nhận tài khoản Google: ${safeConfirmationUrl}\nLiên kết có hiệu lực trong 15 phút. Nếu bạn không thực hiện yêu cầu này, hãy bỏ qua email.`
      : `${isManagement ? "Mân Đàn.FC — Khu vực quản lý" : "Mân Đàn.FC"}\n\n${intro}: ${code}\nMã có hiệu lực trong 10 phút.\n\nKhông chia sẻ mã này với người khác. Nếu bạn không yêu cầu mã, hãy bỏ qua email này.`,
    html: `<!doctype html>
<html lang="vi">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${subject}</title>
</head>
<body style="margin:0;padding:0;background-color:${theme.outerBg};font-family:'Be Vietnam Pro','Segoe UI',Arial,sans-serif;color:${theme.textColor};">
  <div style="display:none;font-size:1px;line-height:1px;color:${theme.outerBg};max-height:0;max-width:0;opacity:0;overflow:hidden;">${safeConfirmationUrl ? "Xác nhận tài khoản Google để bắt đầu sử dụng Mân Đàn.FC." : "Mã của bạn có hiệu lực trong 10 phút."}</div>
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-collapse:collapse;background-color:${theme.outerBg};">
    <tr><td align="center" style="padding:28px 12px;">
      <table role="presentation" width="600" cellpadding="0" cellspacing="0" style="width:100%;max-width:600px;border-collapse:separate;border-spacing:0;background-color:#ffffff;border:1px solid ${theme.cardBorder};border-radius:16px;overflow:hidden;">
        ${theme.topStripe ? `<tr><td style="height:4px;line-height:4px;font-size:0;background-color:#e11d48;background-image:${theme.topStripe};">&nbsp;</td></tr>` : ""}
        <tr><td style="padding:22px 26px;background-color:${theme.headerBg};background-image:${theme.headerGradient};">
          <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-collapse:collapse;"><tr>
            ${hasLogo ? '<td width="58" style="width:58px;vertical-align:middle;"><img src="cid:logo@mandan" width="46" height="46" alt="" style="display:block;width:46px;height:46px;border:0;border-radius:10px;"></td>' : ""}
            <td style="vertical-align:middle;"><span style="display:block;color:#ffffff;font-size:20px;font-weight:bold;line-height:1.2;">Mân Đàn.FC</span><span style="display:block;margin-top:5px;color:${theme.brandSubColor};font-size:12px;line-height:1.3;">${theme.brandSub}</span></td>
            ${theme.roleBadge ? `<td align="right" style="vertical-align:middle;padding-left:10px;"><span style="display:inline-block;padding:5px 11px;border-radius:999px;background-color:rgba(255,255,255,0.14);border:1px solid rgba(254,205,211,0.45);color:#ffe4e8;font-size:10px;font-weight:bold;letter-spacing:0.8px;white-space:nowrap;">${theme.roleBadge}</span></td>` : ""}
          </tr></table>
        </td></tr>
        ${hasWaterfall ? `<tr><td style="background-color:${theme.waterfallBg};"><img src="cid:waterfall@mandan" width="600" alt="Thác nước giữa thiên nhiên" style="display:block;width:100%;max-width:600px;height:auto;border:0;"></td></tr>` : ""}
        <tr><td style="padding:30px 28px 32px;">
          <p style="margin:0 0 10px;color:${theme.kickerColor};font-size:11px;font-weight:bold;letter-spacing:1.1px;">${kicker}</p>
          <h1 style="margin:0;color:${theme.headingColor};font-size:25px;line-height:1.25;">${hasHeading ? `<img src="cid:heading@mandan" width="380" height="54" alt="${headingAlt}" style="display:block;width:100%;max-width:380px;height:auto;border:0;">` : headingAlt}</h1>
          <p style="margin:15px 0 20px;color:${theme.introColor};font-size:15px;line-height:1.65;">${intro}</p>
          ${safeConfirmationUrl ? `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-collapse:separate;border-spacing:0;background-color:${theme.codeBoxBg};border:1px solid ${theme.codeBoxBorder};border-radius:14px;"><tr><td align="center" style="padding:24px 16px;">
            <a href="${safeConfirmationUrl}" style="display:inline-block;padding:15px 28px;border-radius:10px;background-color:#10576a;color:#ffffff;font-size:15px;font-weight:bold;line-height:1.4;text-decoration:none;">Xác nhận tài khoản Google</a>
          </td></tr></table>` : `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-collapse:separate;border-spacing:0;background-color:${theme.codeBoxBg};border:1px solid ${theme.codeBoxBorder};border-radius:14px;"><tr><td align="center" style="padding:22px 12px;">
            <span style="display:block;margin-bottom:8px;color:${theme.codeLabelColor};font-size:11px;font-weight:bold;letter-spacing:1.1px;">${theme.codeLabel}</span>
            <strong style="display:block;color:${theme.codeColor};font-family:'Be Vietnam Pro','Segoe UI',Arial,sans-serif;font-size:34px;line-height:1.25;letter-spacing:8px;">${code}</strong>
          </td></tr></table>`}
          <p style="margin:18px 0 0;color:${theme.validColor};font-size:14px;line-height:1.6;"><strong>${safeConfirmationUrl ? "Liên kết có hiệu lực trong 15 phút." : "Mã có hiệu lực trong 10 phút."}</strong></p>
          ${theme.noteBg
            ? `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin-top:16px;border-collapse:separate;border-spacing:0;background-color:${theme.noteBg};border:1px solid ${theme.noteBorder};border-radius:10px;"><tr><td style="padding:12px 14px;color:${theme.noteColor};font-size:12.5px;line-height:1.6;">Không chia sẻ mã này với bất kỳ ai kể cả nhân viên hỗ trợ. Nếu bạn không yêu cầu đặt lại mật khẩu, hãy bỏ qua email này và kiểm tra bảo mật tài khoản quản lý.</td></tr></table>`
            : `<p style="margin:15px 0 0;color:${theme.noteColor};font-size:13px;line-height:1.6;">${safeConfirmationUrl ? "Không chia sẻ liên kết với người khác. Nếu bạn không thực hiện yêu cầu này, hãy bỏ qua email." : "Không chia sẻ mã với người khác. Nếu bạn không yêu cầu mã, hãy bỏ qua email này."}</p>`}
        </td></tr>
      </table>
      <p style="margin:18px 0 0;color:${theme.footerColor};font-size:12px;line-height:1.5;">${theme.footerText}</p>
    </td></tr>
  </table>
</body>
</html>`,
    attachments,
  };
}

export function createGoogleConfirmationEmail(address, confirmationUrl, sender) {
  return buildSecurityCodeEmail({
    address, sender, confirmationUrl,
    subject: "Xác nhận tài khoản Google · Mân Đàn.FC",
    kicker: "CHÀO MỪNG BẠN ĐẾN MÂN ĐÀN.FC",
    headingAlt: "Xác nhận tài khoản Google",
    intro: "Xin chào bạn, hãy xác nhận email để hoàn tất đăng nhập bằng Google và bắt đầu đặt sân.",
    useWaterfallGif: true,
  });
}

export function createVerificationEmail(address, code, sender, options = {}) {
  const isManagement = Boolean(options.management || options.role === "owner" || options.role === "admin");
  return buildSecurityCodeEmail({
    address,
    code,
    sender,
    subject: isManagement ? "Mã xác thực tài khoản quản lý Mân Đàn.FC" : "Mã xác thực tài khoản Mân Đàn.FC",
    kicker: isManagement ? "XÁC THỰC TÀI KHOẢN QUẢN LÝ" : "XÁC THỰC TÀI KHOẢN",
    headingAlt: isManagement ? "Xác thực tài khoản quản lý" : "Xác thực tài khoản của bạn",
    intro: isManagement
      ? "Xin chào bạn, hãy nhập mã dưới đây tại khu vực quản lý Mân Đàn.FC để xác thực tài khoản:"
      : "Xin chào bạn, hãy nhập mã dưới đây trên Mân Đàn.FC để xác thực tài khoản:",
    useWaterfallGif: true,
    useHeadingGif: !isManagement,
    management: isManagement,
    role: options.role || "customer",
  });
}

export function createPasswordResetEmail(address, code, sender, options = {}) {
  const role = options.role || "customer";
  const isManagement = Boolean(options.management || role === "owner" || role === "admin");
  const isAdmin = role === "admin";
  return buildSecurityCodeEmail({
    address,
    code,
    sender,
    subject: isManagement
      ? isAdmin
        ? "Mã khôi phục mật khẩu quản trị viên Mân Đàn.FC"
        : "Mã khôi phục mật khẩu chủ sân Mân Đàn.FC"
      : "Mã khôi phục mật khẩu Mân Đàn.FC",
    kicker: isManagement
      ? isAdmin
        ? "KHÔI PHỤC MẬT KHẨU · QUẢN TRỊ VIÊN"
        : "KHÔI PHỤC MẬT KHẨU · CHỦ SÂN"
      : "KHÔI PHỤC MẬT KHẨU",
    headingAlt: isManagement
      ? isAdmin
        ? "Đặt lại mật khẩu quản trị viên"
        : "Đặt lại mật khẩu tài khoản chủ sân"
      : "Đặt lại mật khẩu của bạn",
    intro: isManagement
      ? "Xin chào bạn, hãy nhập mã bảo mật dưới đây tại cổng quản lý Mân Đàn.FC để đặt lại mật khẩu mới:"
      : "Xin chào bạn, hãy nhập mã dưới đây trên Mân Đàn.FC để đặt lại mật khẩu mới:",
    useWaterfallGif: true,
    useHeadingGif: false,
    management: isManagement,
    role,
  });
}
