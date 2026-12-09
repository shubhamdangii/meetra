export type MemberCardDetails = {
  displayName: string;
  city: string;
  occupation: string;
  bio: string;
  words: readonly string[];
};

const WIDTH = 400;
const HEIGHT = 563;
const INK = "#304404";
const PAPER = "#fff9e9";
const YELLOW = "#f3ff25";
const GUTTER = 32;
const TEXT_WIDTH = WIDTH - GUTTER * 2;

function face(background: string) {
  const canvas = document.createElement("canvas");
  canvas.width = WIDTH;
  canvas.height = HEIGHT;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;
  ctx.fillStyle = background;
  ctx.fillRect(0, 0, WIDTH, HEIGHT);
  ctx.textBaseline = "middle";
  return { canvas, ctx };
}

function mark(ctx: CanvasRenderingContext2D, color: string) {
  ctx.fillStyle = color;
  ctx.font = "900 43px system-ui, sans-serif";
  ctx.fillText("minglos", GUTTER, 86);
  ctx.font = "700 14px system-ui, sans-serif";
  ctx.fillText("MEMBER CARD", GUTTER, 123);
}

function paintPortrait(ctx: CanvasRenderingContext2D, photo: HTMLImageElement | null, name: string) {
  const size = 192;
  const x = (WIDTH - size) / 2;
  const y = 155;
  ctx.save();
  ctx.beginPath();
  ctx.roundRect(x, y, size, size, 24);
  ctx.clip();
  ctx.fillStyle = "#e5eacb";
  ctx.fillRect(x, y, size, size);
  if (photo) {
    const crop = Math.min(photo.naturalWidth, photo.naturalHeight);
    ctx.drawImage(photo, (photo.naturalWidth - crop) / 2, (photo.naturalHeight - crop) / 2, crop, crop, x, y, size, size);
  } else {
    ctx.fillStyle = INK;
    ctx.textAlign = "center";
    ctx.font = "800 75px system-ui, sans-serif";
    ctx.fillText(Array.from(name)[0]?.toLocaleUpperCase() || "M", WIDTH / 2, y + size / 2);
  }
  ctx.restore();
}

function wrap(ctx: CanvasRenderingContext2D, value: string, maxLines: number) {
  const lines: string[] = [];
  let line = "";
  for (const word of value.trim().replace(/\s+/g, " ").split(" ")) {
    const next = line ? line + " " + word : word;
    if (line && ctx.measureText(next).width > TEXT_WIDTH) {
      lines.push(line);
      line = word;
    } else line = next;
  }
  if (line) lines.push(line);
  const visible = lines.slice(0, maxLines);
  if (lines.length > maxLines) visible[maxLines - 1] += "…";
  return visible;
}

export function drawMemberCard(details: MemberCardDetails, photo: HTMLImageElement | null) {
  const front = face(PAPER);
  const back = face(INK);
  if (!front || !back) return null;
  const f = front.ctx;
  const b = back.ctx;

  f.fillStyle = YELLOW;
  f.fillRect(0, 0, WIDTH, 145);
  mark(f, INK);
  paintPortrait(f, photo, details.displayName);
  f.fillStyle = INK;
  f.font = "800 43px system-ui, sans-serif";
  wrap(f, details.displayName || "New member", 2).forEach((text, i) => f.fillText(text, GUTTER, 392 + i * 43, TEXT_WIDTH));
  f.font = "600 24px system-ui, sans-serif";
  [details.city, details.occupation].filter(Boolean).forEach((text, i) => f.fillText(text, GUTTER, 484 + i * 34, TEXT_WIDTH));

  mark(b, YELLOW);
  b.fillStyle = PAPER;
  b.font = "800 42px system-ui, sans-serif";
  b.fillText("About me", GUTTER, 183);
  b.font = "500 25px system-ui, sans-serif";
  const bioLines = wrap(b, details.bio || "Add a bio to make this card yours.", 7);
  bioLines.forEach((text, i) => b.fillText(text, GUTTER, 231 + i * 32, TEXT_WIDTH));
  if (details.words.length) {
    b.fillStyle = YELLOW;
    b.font = "700 17px system-ui, sans-serif";
    b.fillText("THREE WORDS", GUTTER, 490);
    b.font = "700 23px system-ui, sans-serif";
    b.fillText(details.words.join(" · "), GUTTER, 525, TEXT_WIDTH);
  }

  return { front: front.canvas, back: back.canvas };
}
