import { fileURLToPath } from 'node:url';

export const emailLogo = {
  filename: 'navbar-logo.png',
  path: fileURLToPath(new URL('../../assets/navbar-logo.png', import.meta.url)),
  cid: 'logo@courtside',
  contentType: 'image/png',
  contentDisposition: 'inline' as const,
};

type EmailTemplateInput = {
  eyebrow: string;
  title: string;
  greeting: string;
  message: string;
  ctaLabel?: string;
  ctaUrl?: string;
};

const escapeHtml = (value: string) =>
  value.replace(
    /[&<>'"]/g,
    (character) =>
      ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', "'": '&#39;', '"': '&quot;' })[character] ??
      character,
  );

export const renderCourtSideEmail = (input: EmailTemplateInput) => `<!doctype html>
<html><body style="margin:0;background:#f4f5ef;color:#172019;font-family:Arial,sans-serif">
<div style="padding:32px 16px"><div style="max-width:560px;margin:auto;background:#fff;border:1px solid #dfe3d9;border-radius:20px;overflow:hidden">
<div style="padding:24px 28px;border-bottom:1px solid #dfe3d9"><img src="cid:${emailLogo.cid}" width="154" alt="CourtSide" style="display:block;width:154px;height:auto"></div>
<div style="padding:36px 28px"><p style="margin:0 0 12px;color:#6b8e23;font-size:11px;font-weight:700;letter-spacing:.16em;text-transform:uppercase">${escapeHtml(input.eyebrow)}</p>
<h1 style="margin:0 0 18px;font-size:30px;line-height:1.12;letter-spacing:-.04em">${escapeHtml(input.title)}</h1>
<p style="margin:0 0 12px;font-size:15px;line-height:1.7">${escapeHtml(input.greeting)}</p><p style="margin:0;font-size:15px;line-height:1.7;white-space:pre-line">${escapeHtml(input.message)}</p>
${input.ctaLabel && input.ctaUrl ? `<p style="margin:28px 0 0"><a href="${escapeHtml(input.ctaUrl)}" style="display:inline-block;padding:13px 18px;border-radius:999px;background:#172019;color:#fff;text-decoration:none;font-size:14px;font-weight:700">${escapeHtml(input.ctaLabel)}</a></p>` : ''}</div>
<div style="padding:18px 28px;background:#f4f5ef;color:#657066;font-size:12px">CourtSide · Find your next court.</div></div></div></body></html>`;
