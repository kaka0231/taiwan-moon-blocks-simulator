export interface StreakCardInput {
  displayName: string;
  streak: number;
  wishText?: string | null;
  timestampIso?: string;
  siteUrl?: string;
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
): void {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}

function drawMoonBlockEmblem(ctx: CanvasRenderingContext2D, cx: number, cy: number): void {
  // Left crescent (gold flat face)
  ctx.save();
  ctx.translate(cx - 88, cy);
  ctx.rotate(-0.22);
  ctx.beginPath();
  ctx.moveTo(-75, 22);
  ctx.bezierCurveTo(-48, -58, 48, -58, 75, 22);
  ctx.bezierCurveTo(36, -6, -36, -6, -75, 22);
  ctx.closePath();
  const goldGrad = ctx.createLinearGradient(-75, -50, 75, 30);
  goldGrad.addColorStop(0, "#F5D78E");
  goldGrad.addColorStop(0.55, "#D9A441");
  goldGrad.addColorStop(1, "#A87424");
  ctx.fillStyle = goldGrad;
  ctx.fill();
  ctx.strokeStyle = "#FCE9B5";
  ctx.lineWidth = 3;
  ctx.stroke();
  ctx.restore();

  // Right crescent (vermilion convex face)
  ctx.save();
  ctx.translate(cx + 88, cy);
  ctx.rotate(0.22);
  ctx.beginPath();
  ctx.moveTo(-75, 22);
  ctx.bezierCurveTo(-48, -58, 48, -58, 75, 22);
  ctx.bezierCurveTo(36, -6, -36, -6, -75, 22);
  ctx.closePath();
  const redGrad = ctx.createLinearGradient(-75, -50, 75, 30);
  redGrad.addColorStop(0, "#DF3B30");
  redGrad.addColorStop(0.55, "#A91F1A");
  redGrad.addColorStop(1, "#5E0D0A");
  ctx.fillStyle = redGrad;
  ctx.fill();
  ctx.strokeStyle = "#E8B85B";
  ctx.lineWidth = 3;
  ctx.stroke();
  ctx.restore();
}

function formatCardTime(iso?: string): string {
  const date = iso ? new Date(iso) : new Date();
  return date.toLocaleString("zh-TW", {
    timeZone: "Asia/Taipei",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  });
}

/** Generate a 1080x1350 Taiwanese temple crimson-gold streak certificate PNG data URL. */
export function generateStreakCardDataUrl(input: StreakCardInput): string {
  const W = 1080;
  const H = 1350;
  const canvas = document.createElement("canvas");
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext("2d");
  if (!ctx) return "";

  // Background crimson-ink radial gradient
  const bg = ctx.createRadialGradient(W / 2, H * 0.34, 80, W / 2, H / 2, H * 0.78);
  bg.addColorStop(0, "#4A1010");
  bg.addColorStop(0.5, "#230A09");
  bg.addColorStop(1, "#120605");
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);

  // Outer & inner ornate gold borders
  drawRoundedRect(ctx, 44, 44, W - 88, H - 88, 32);
  ctx.strokeStyle = "#D4A456";
  ctx.lineWidth = 4;
  ctx.stroke();

  drawRoundedRect(ctx, 64, 64, W - 128, H - 128, 22);
  ctx.strokeStyle = "rgba(212, 164, 86, 0.45)";
  ctx.lineWidth = 2;
  ctx.stroke();

  // Top plaque pill
  drawRoundedRect(ctx, W / 2 - 230, 118, 460, 62, 31);
  ctx.fillStyle = "rgba(169, 31, 26, 0.85)";
  ctx.fill();
  ctx.strokeStyle = "#E8B85B";
  ctx.lineWidth = 2;
  ctx.stroke();

  ctx.textAlign = "center";
  ctx.fillStyle = "#FCE9B5";
  ctx.font = '700 30px "Noto Serif TC", "Songti TC", serif';
  ctx.fillText("臺灣擲筊模擬器 · 聖筊認證", W / 2, 160);

  // Moon blocks emblem
  drawMoonBlockEmblem(ctx, W / 2, 305);

  // Subtitle
  ctx.fillStyle = "#D4B895";
  ctx.font = '600 34px "Noto Sans TC", sans-serif';
  ctx.fillText("誠心祈願・神明連允", W / 2, 420);

  // Hero Streak Number
  const numGrad = ctx.createLinearGradient(0, 460, 0, 670);
  numGrad.addColorStop(0, "#FFF1C1");
  numGrad.addColorStop(0.5, "#E8B85B");
  numGrad.addColorStop(1, "#B87A1E");
  ctx.fillStyle = numGrad;
  ctx.font = '900 205px "Noto Serif TC", Georgia, serif';
  ctx.fillText(String(input.streak), W / 2, 635);

  ctx.fillStyle = "#F5EFE6";
  ctx.font = '800 54px "Noto Serif TC", serif';
  ctx.fillText("連 續 聖 筊", W / 2, 720);

  // Probability badge (1 in 2^streak)
  const odds = Math.pow(2, input.streak).toLocaleString("en-US");
  drawRoundedRect(ctx, W / 2 - 215, 758, 430, 56, 28);
  ctx.fillStyle = "rgba(212, 164, 86, 0.16)";
  ctx.fill();
  ctx.strokeStyle = "rgba(232, 184, 91, 0.55)";
  ctx.lineWidth = 1.5;
  ctx.stroke();
  ctx.fillStyle = "#E8B85B";
  ctx.font = '600 26px "Noto Sans TC", sans-serif';
  ctx.fillText(`達成機率僅 1 / ${odds}`, W / 2, 795);

  // Divider
  ctx.beginPath();
  ctx.moveTo(180, 868);
  ctx.lineTo(W - 180, 868);
  ctx.strokeStyle = "rgba(212, 164, 86, 0.3)";
  ctx.lineWidth = 1.5;
  ctx.stroke();

  // Player Info Box
  drawRoundedRect(ctx, 130, 912, W - 260, 236, 24);
  ctx.fillStyle = "rgba(18, 9, 7, 0.72)";
  ctx.fill();
  ctx.strokeStyle = "rgba(212, 164, 86, 0.35)";
  ctx.lineWidth = 1.5;
  ctx.stroke();

  ctx.fillStyle = "#B5A798";
  ctx.font = '500 24px "Noto Sans TC", sans-serif';
  ctx.fillText("祈願香客", W / 2, 962);

  ctx.fillStyle = "#F5EFE6";
  ctx.font = '700 40px "Noto Sans TC", sans-serif';
  const safeName = (input.displayName || "虔誠香客").slice(0, 22);
  ctx.fillText(safeName, W / 2, 1018);

  const wish = (input.wishText || "誠心祈願，諸事順遂平安").trim();
  const displayWish = wish.length > 26 ? `${wish.slice(0, 26)}…` : wish;
  ctx.fillStyle = "#DFC398";
  ctx.font = '500 26px "Noto Sans TC", sans-serif';
  ctx.fillText(`「${displayWish}」`, W / 2, 1076);

  ctx.fillStyle = "#9C8D7E";
  ctx.font = '500 22px "Noto Sans TC", sans-serif';
  ctx.fillText(`達成時間：${formatCardTime(input.timestampIso)} (台灣時間 UTC+8)`, W / 2, 1122);

  // Footer URL
  ctx.fillStyle = "#D4A456";
  ctx.font = '600 24px "Noto Sans TC", sans-serif';
  ctx.fillText(input.siteUrl || "taiwan-moon-blocks-simulator.vercel.app", W / 2, 1234);

  return canvas.toDataURL("image/png");
}
