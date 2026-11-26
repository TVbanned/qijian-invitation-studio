import path from "node:path";
import { chromium } from "playwright-core";

const chromePath = "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe";
const sampleUrl =
  "http://127.0.0.1:4173/@fs/D:/TraeProject/GameInvitation/.qa/sample-current.png";

const candidates = [
  {
    name: "MicrosoftYaHeiBold",
    family: '"Microsoft YaHei"',
    file: null,
  },
  {
    name: "SimHei",
    family: '"SimHei"',
    file: null,
  },
  {
    name: "FZLTDHJW",
    family: '"__candidate_fzltdhjw"',
    file: ".qa/fonts/fzltdhjw.ttf",
  },
  {
    name: "FZLTZCHJW",
    family: '"__candidate_fzltzchjw"',
    file: ".qa/fonts/fzltzchjw.ttf",
  },
  {
    name: "FZHeiJGTJW",
    family: '"__candidate_fzheijgtjw"',
    file: ".qa/fonts/fzheijgtjw.ttf",
  },
  {
    name: "FZLTZCHJW_OTF",
    family: '"__candidate_fzltzchjw_otf"',
    file: ".qa/fonts/fzltzchjw.otf",
  },
  {
    name: "FZLTHK_OTF",
    family: '"__candidate_fzlthk_otf"',
    file: ".qa/fonts/fzlthk.otf",
  },
  {
    name: "FZZZHONGJW_OTF",
    family: '"__candidate_fzzzhongjw_otf"',
    file: ".qa/fonts/fzzzhongjw.otf",
  },
];

const browser = await chromium.launch({
  executablePath: chromePath,
  headless: true,
  args: ["--no-sandbox"],
});
const page = await browser.newPage();
await page.goto("http://127.0.0.1:4176/", { waitUntil: "networkidle" });

const results = await page.evaluate(
  async ({ sampleUrl, candidates }) => {
    const loadErrors = [];
    for (const candidate of candidates) {
      if (!candidate.file) continue;
      const url = `http://127.0.0.1:4176/${candidate.file}`;
      const face = new FontFace(
        candidate.family.replaceAll('"', ""),
        `url("${url}")`,
        { weight: "700" },
      );
      try {
        await face.load();
        document.fonts.add(face);
      } catch (error) {
        loadErrors.push({
          name: candidate.name,
          error: error instanceof Error ? error.message : String(error),
        });
      }
    }

    const image = await new Promise((resolve, reject) => {
      const element = new Image();
      element.onload = () => resolve(element);
      element.onerror = reject;
      element.src = sampleUrl;
    });
    const sampleCanvas = document.createElement("canvas");
    sampleCanvas.width = image.naturalWidth;
    sampleCanvas.height = image.naturalHeight;
    const sampleContext = sampleCanvas.getContext("2d");
    sampleContext.drawImage(image, 0, 0);
    const region = sampleContext.getImageData(250, 2000, 780, 400);
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -1;
    let maxY = -1;
    const actual = new Uint8Array(780 * 400);
    for (let y = 0; y < 400; y += 1) {
      for (let x = 0; x < 780; x += 1) {
        const offset = (y * 780 + x) * 4;
        const r = region.data[offset];
        const g = region.data[offset + 1];
        const b = region.data[offset + 2];
        if (r > 180 && g > 180 && b > 180 && Math.max(r, g, b) - Math.min(r, g, b) < 35) {
          actual[y * 780 + x] = 1;
          minX = Math.min(minX, x);
          minY = Math.min(minY, y);
          maxX = Math.max(maxX, x);
          maxY = Math.max(maxY, y);
        }
      }
    }
    const actualWidth = maxX - minX + 1;
    const actualHeight = maxY - minY + 1;

    const results = [];
    for (const candidate of candidates) {
      const canvas = document.createElement("canvas");
      canvas.width = 900;
      canvas.height = 450;
      const context = canvas.getContext("2d");
      context.fillStyle = "#000";
      context.fillRect(0, 0, canvas.width, canvas.height);
      const fontSize = 158.72;
      const spacing = 9.5232;
      context.font = `700 ${fontSize}px ${candidate.family}`;
      context.fillStyle = "#fff";
      context.textBaseline = "middle";
      const characters = Array.from("贞子");
      const widths = characters.map((character) =>
        context.measureText(character).width,
      );
      const totalWidth =
        widths.reduce((sum, width) => sum + width, 0) + spacing;
      let cursor = (canvas.width - totalWidth) / 2;
      for (let index = 0; index < characters.length; index += 1) {
        context.fillText(characters[index], cursor, 225);
        cursor += widths[index] + spacing;
      }
      const pixels = context.getImageData(0, 0, canvas.width, canvas.height).data;
      let cMinX = Infinity;
      let cMinY = Infinity;
      let cMaxX = -1;
      let cMaxY = -1;
      for (let y = 0; y < canvas.height; y += 1) {
        for (let x = 0; x < canvas.width; x += 1) {
          if (pixels[(y * canvas.width + x) * 4] > 128) {
            cMinX = Math.min(cMinX, x);
            cMinY = Math.min(cMinY, y);
            cMaxX = Math.max(cMaxX, x);
            cMaxY = Math.max(cMaxY, y);
          }
        }
      }
      const candidateWidth = cMaxX - cMinX + 1;
      const candidateHeight = cMaxY - cMinY + 1;
      let intersection = 0;
      let union = 0;
      for (let y = 0; y < actualHeight; y += 1) {
        for (let x = 0; x < actualWidth; x += 1) {
          const ax = minX + x;
          const ay = minY + y;
          const cx =
            cMinX +
            Math.min(candidateWidth - 1, Math.floor((x * candidateWidth) / actualWidth));
          const cy =
            cMinY +
            Math.min(candidateHeight - 1, Math.floor((y * candidateHeight) / actualHeight));
          const actualValue = actual[ay * 780 + ax];
          const candidateValue =
            pixels[(cy * canvas.width + cx) * 4] > 128 ? 1 : 0;
          if (actualValue || candidateValue) union += 1;
          if (actualValue && candidateValue) intersection += 1;
        }
      }
      results.push({
        name: candidate.name,
        actual: { width: actualWidth, height: actualHeight },
        candidate: { width: candidateWidth, height: candidateHeight },
        totalAdvance: Number(totalWidth.toFixed(2)),
        iou: Number((intersection / union).toFixed(4)),
      });
    }
    return { results, loadErrors };
  },
  { sampleUrl, candidates },
);

console.log(JSON.stringify(results, null, 2));
await browser.close();
